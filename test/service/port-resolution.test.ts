// Stage 2, task 4: the ports are resolved by configuration. Under cds.test (profile `test`) every port obtained
// through cds.connect.to('<Port>') is the local implementation registered in package.json > cds.requires
// (ADR-0003, ADR-0012). The other profiles are covered in port-resolution-profiles.test.ts.

import cds from '@sap/cds';
import fs from 'node:fs';
import path from 'node:path';
import FixedResponseExtractionService from '../../srv/adapters/extraction/fixed-response-extraction.service';
import FixedLlmProviderService from '../../srv/adapters/llm/fixed-llm-provider.service';
import InMemorySupplierDirectoryService from '../../srv/adapters/suppliers/in-memory-supplier-directory.service';
import InMemoryApprovalWorkflowService from '../../srv/adapters/workflow/in-memory-approval-workflow.service';
import ApprovalPolicyService from '../../srv/services/approval-policy.service';
import type {
  ApprovalPolicy,
  ApprovalWorkflow,
  DocumentExtraction,
  LlmProvider,
  SupplierDirectory,
} from '../../srv/ports';
import { NoApplicableRule } from '../../srv/ports';
import { extractionDocuments } from '../fixtures/extraction-documents';
import { freezeDate, projectRoot, resolvePort } from '../fixtures/cap-port';
import { llmDocument, twoFieldSchema } from '../contract/llm-provider.contract';

type Constructor = new (...args: never[]) => cds.Service;

/** Ports registered per profile (integration ports) and at root (domain logic). */
const profilePorts: ReadonlyArray<{ name: string; impl: string; wrapper: Constructor }> = [
  {
    name: 'DocumentExtraction',
    impl: './srv/adapters/extraction/fixed-response-extraction.service',
    wrapper: FixedResponseExtractionService,
  },
  {
    name: 'SupplierDirectory',
    impl: './srv/adapters/suppliers/in-memory-supplier-directory.service',
    wrapper: InMemorySupplierDirectoryService,
  },
  {
    name: 'ApprovalWorkflow',
    impl: './srv/adapters/workflow/in-memory-approval-workflow.service',
    wrapper: InMemoryApprovalWorkflowService,
  },
  {
    name: 'LlmProvider',
    impl: './srv/adapters/llm/fixed-llm-provider.service',
    wrapper: FixedLlmProviderService,
  },
];
const rootPort = {
  name: 'ApprovalPolicy',
  impl: './srv/services/approval-policy.service',
  wrapper: ApprovalPolicyService as Constructor,
};
const allPorts = [...profilePorts, rootPort];

describe('port resolution under profile test', () => {
  cds.test(projectRoot);

  it('runs under the profile test and not under production', () => {
    expect(cds.env.profiles).toContain('test');
    expect(cds.env.profiles).not.toContain('production');
  });

  it('gives the profile test the last word: CAP adds `development` before it, so [test] overrides [development]', () => {
    const { profiles } = cds.env;

    expect(profiles.at(-1)).toBe('test');
  });

  describe.each(allPorts)('$name', ({ name, impl, wrapper }) => {
    it('is configured in cds.requires with the implementation of the profile', () => {
      expect(cds.requires[name]).toBeDefined();
      expect((cds.requires[name] as { impl?: string }).impl).toBe(impl);
    });

    it('is handed out by cds.connect.to as the thin CAP wrapper of that implementation', async () => {
      const service = await cds.connect.to(name);

      expect(service).toBeInstanceOf(cds.Service);
      expect(service).toBeInstanceOf(wrapper);
      expect(service.constructor.name).toBe(wrapper.name);
    });

    it('resolves the `./srv/...` impl from the project root, as the CAP documentation says', async () => {
      // The documented form: a leading ./ means "relative to the project root", no extension.
      expect(impl).toMatch(/^\.\/srv\/[^.]+(\.service)?$/);
      const service = await cds.connect.to(name);

      // The class CAP loaded is the default export of the file that path points to, resolved from the root.
      const loaded = jest.requireActual<{ default: Constructor }>(
        path.join(projectRoot, impl),
      ).default;
      expect(service).toBeInstanceOf(loaded);
      expect(loaded).toBe(wrapper);
    });

    it('is a single instance per process: connect.to answers the same object every time', async () => {
      const first = await cds.connect.to(name);
      const second = await cds.connect.to(name);

      expect(second).toBe(first);
      expect(cds.services[name]).toBe(first);
    });

    it('is not part of the CDS model, so it is not served over HTTP', () => {
      const definitions = Object.keys(cds.model?.definitions ?? {});

      expect(definitions.filter(d => d === name || d.endsWith(`.${name}`))).toEqual([]);
    });

    it('has an implementation file on disk', () => {
      const base = path.join(projectRoot, impl);

      expect(fs.existsSync(`${base}.ts`) || fs.existsSync(`${base}.js`)).toBe(true);
    });
  });

  describe('each resolved port answers through its interface', () => {
    it('DocumentExtraction: submit and getResult', async () => {
      const extraction = await resolvePort<DocumentExtraction>('DocumentExtraction');

      const jobId = await extraction.submit(extractionDocuments.valid);
      const statuses = [
        (await extraction.getResult(jobId)).status,
        (await extraction.getResult(jobId)).status,
      ];
      expect(statuses).toEqual(['PENDING', 'DONE']);
    });

    it('SupplierDirectory: findByTaxNumber', async () => {
      const directory = await resolvePort<SupplierDirectory>('SupplierDirectory');

      expect(await directory.findByTaxNumber('30700010011')).toMatchObject({
        exists: true,
        blocked: false,
        name: 'Ferreteria Los Andes SA',
      });
      expect(await directory.findByTaxNumber('30712345671')).toBeNull();
    });

    it('ApprovalWorkflow: startApproval', async () => {
      const workflow = await resolvePort<ApprovalWorkflow>('ApprovalWorkflow');

      await expect(workflow.startApproval({ definitionId: 'p', context: {} })).resolves.toMatch(
        /^[0-9a-f-]{36}$/,
      );
    });

    it('LlmProvider: extractStructured', async () => {
      const llm = await resolvePort<LlmProvider>('LlmProvider');

      const result = await llm.extractStructured({
        document: llmDocument,
        mimeType: 'application/pdf',
        instructions: 'Extract the header fields',
        jsonSchema: twoFieldSchema,
      });
      expect(result).toMatchObject({ provider: 'fixed', model: 'fixed-response-v1' });
    });

    describe('ApprovalPolicy: determineLevel with the example table of spec 6.3', () => {
      let restoreClock: () => void;
      afterEach(() => restoreClock());

      it('decides by amount while the table is in force', async () => {
        restoreClock = freezeDate('2026-06-15T12:00:00.000Z');
        const policy = await resolvePort<ApprovalPolicy>('ApprovalPolicy');

        await expect(
          policy.determineLevel({ totalAmount: '500000.01' }, { isNew: false }),
        ).resolves.toBe('AREA');
      });

      it('reads the clock of the moment: before 2026-01-01 the table is not in force yet', async () => {
        restoreClock = freezeDate('2025-12-31T23:59:59.999Z');
        const policy = await resolvePort<ApprovalPolicy>('ApprovalPolicy');

        await expect(
          policy.determineLevel({ totalAmount: '500000.01' }, { isNew: false }),
        ).rejects.toBeInstanceOf(NoApplicableRule);
      });
    });
  });

  describe('a name that is not registered', () => {
    it('fails with the configuration error of CAP, naming the missing entry', async () => {
      await expect(cds.connect.to('SomeUnregisteredPort')).rejects.toThrow(
        /Didn't find a configuration for 'cds\.requires\.SomeUnregisteredPort'/,
      );
    });
  });
});

describe('the registration in package.json (where the profile picks the adapter)', () => {
  interface Entry {
    impl?: string;
  }
  const requires = (
    JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8')) as {
      cds: { requires: Record<string, unknown> };
    }
  ).cds.requires;
  const TEST_DOUBLE = /\/(fixed-|in-memory-)/;

  /** `cds.requires.<name>` at root (profile-independent). */
  const atRoot = (name: string) => requires[name] as Entry | undefined;
  /** `cds.requires.[<profile>].<name>`. */
  const inProfile = (profile: string, name: string) =>
    (requires[`[${profile}]`] as Record<string, Entry> | undefined)?.[name];
  const rootEntries = Object.entries(requires)
    .filter(([key]) => !key.startsWith('['))
    .map(([, entry]) => entry as Entry);
  const productionEntries = Object.values(
    (requires['[production]'] ?? {}) as Record<string, Entry>,
  );

  it.each(profilePorts)('registers $name under [test] and not at root', ({ name, impl }) => {
    expect(inProfile('test', name)?.impl).toBe(impl);
    expect(atRoot(name)).toBeUndefined();
  });

  it('registers ApprovalPolicy at root, once, and not per profile', () => {
    expect(atRoot('ApprovalPolicy')?.impl).toBe(rootPort.impl);
    for (const profile of ['development', 'test', 'production']) {
      expect(inProfile(profile, 'ApprovalPolicy')).toBeUndefined();
    }
  });

  it('never registers a test double at root or under [production]', () => {
    const impls = [...rootEntries, ...productionEntries]
      .map(entry => entry.impl)
      .filter((impl): impl is string => typeof impl === 'string');

    expect(impls.length).toBeGreaterThan(0); // at least ApprovalPolicy: the check is not vacuous
    for (const impl of impls) expect(impl).not.toMatch(TEST_DOUBLE);
  });

  it('writes every impl as ./srv/... without extension (relative to the project root, ADR-0012)', () => {
    const impls = [
      atRoot('ApprovalPolicy')?.impl,
      ...profilePorts.map(p => inProfile('test', p.name)?.impl),
    ];

    expect(impls).toHaveLength(5);
    expect(impls.every(impl => typeof impl === 'string')).toBe(true);
    for (const impl of impls) {
      expect(impl).toMatch(/^\.\/srv\//);
      expect(impl).not.toMatch(/\.(ts|js)$/);
    }
  });

  it('names the policy wrapper approval-policy.service, like the port wrappers (not an OData service)', () => {
    expect(atRoot('ApprovalPolicy')?.impl).toBe('./srv/services/approval-policy.service');
    expect(fs.existsSync(path.join(projectRoot, 'srv/services/approval-policy.service.ts'))).toBe(
      true,
    );
    expect(fs.existsSync(path.join(projectRoot, 'srv/services/approval-policy-service.ts'))).toBe(
      false,
    );
  });
});
