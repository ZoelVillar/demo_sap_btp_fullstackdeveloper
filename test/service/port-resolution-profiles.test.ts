// Stage 2, task 4, the other side: outside the profile `test` the test doubles must not be what a port resolves to.
//
// A profile is fixed when CAP loads its configuration, so it cannot be switched inside the Jest process. Each
// profile is therefore inspected in its own short-lived Node process (no network, no database, no server): the
// child loads the project configuration under NODE_ENV=<profile>, reports what `cds.requires` holds for every
// port and what cds.connect.to answers for the ports that have no registration.
//
// The implementations themselves are TypeScript, which a plain Node process cannot load; so registered ports are
// only inspected (their `impl` path), never connected.

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { projectRoot } from '../fixtures/cap-port';

const run = promisify(execFile);

const INTEGRATION_PORTS = [
  'DocumentExtraction',
  'SupplierDirectory',
  'ApprovalWorkflow',
  'LlmProvider',
];
const ALL_PORTS = [...INTEGRATION_PORTS, 'ApprovalPolicy'];
const TEST_DOUBLE = /\/(fixed-|in-memory-)/;

interface ProfileReport {
  profiles: string[];
  /** `impl` of each port as configured; undefined = no registration for the port in this profile. */
  impl: Record<string, string | null | undefined>;
  /** For ports without registration: the first line of the error cds.connect.to rejects with. */
  connectError: Record<string, string>;
}

const PROBE = `
const cds = require('@sap/cds');
(async () => {
  const ports = ${JSON.stringify(ALL_PORTS)};
  const report = { profiles: cds.env.profiles, impl: {}, connectError: {} };
  for (const name of ports) {
    const config = cds.requires[name];
    report.impl[name] = config ? (config.impl ?? null) : undefined;
    if (!config) {
      try {
        await cds.connect.to(name);
        report.connectError[name] = 'RESOLVED';
      } catch (e) {
        report.connectError[name] = String(e && e.message).split('\\n')[0];
      }
    }
  }
  console.log('REPORT:' + JSON.stringify(report));
})();
`;

async function inspectProfile(profile: string): Promise<ProfileReport> {
  const environment: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: profile };
  delete environment.CDS_ENV;
  delete environment.JEST_WORKER_ID;

  const { stdout } = await run(process.execPath, ['-e', PROBE], {
    cwd: projectRoot,
    env: environment,
    timeout: 60_000,
    windowsHide: true,
  });
  const line = stdout.split(/\r?\n/).find(l => l.startsWith('REPORT:'));
  if (!line) throw new Error(`The probe printed no report for profile ${profile}: ${stdout}`);
  return JSON.parse(line.slice('REPORT:'.length)) as ProfileReport;
}

describe.each(['production', 'development'])('port resolution under profile %s', profile => {
  let report: ProfileReport;

  beforeAll(async () => {
    report = await inspectProfile(profile);
  }, 90_000);

  it('is really running under that profile', () => {
    expect(report.profiles).toContain(profile);
    expect(report.profiles).not.toContain('test');
  });

  it('registers ApprovalPolicy at root, as in every profile (domain logic, ADR-0012)', () => {
    expect(report.impl.ApprovalPolicy).toBe('./srv/services/approval-policy.service');
  });

  it.each(INTEGRATION_PORTS)('%s is either unregistered or registered with a real file', port => {
    const impl = report.impl[port];

    if (impl === undefined) {
      expect(report.connectError[port]).toContain(
        `Didn't find a configuration for 'cds.requires.${port}'`,
      );
    } else {
      expect(typeof impl).toBe('string');
      expect(impl).toMatch(/^\.\/srv\//); // documented form: relative to the project root
      const base = path.join(projectRoot, impl as string);
      expect(fs.existsSync(`${base}.ts`) || fs.existsSync(`${base}.js`)).toBe(true);
    }
  });

  it.each(INTEGRATION_PORTS)(
    '%s is not served by a test double that leaked from the test profile',
    port => {
      const impl = report.impl[port];

      // `development` may legitimately use a local double later (spec 4.5: local workflow). `production` never.
      if (profile === 'production' && typeof impl === 'string')
        expect(impl).not.toMatch(TEST_DOUBLE);
      if (profile === 'development' && typeof impl === 'string') {
        expect(impl).not.toMatch(
          /fixed-response-extraction|fixed-llm-provider|in-memory-supplier-directory/,
        );
      }
    },
  );

  it('never resolves a port that has no registration (no silent default implementation)', () => {
    for (const port of ALL_PORTS) {
      if (report.impl[port] === undefined) expect(report.connectError[port]).not.toBe('RESOLVED');
    }
  });
});
