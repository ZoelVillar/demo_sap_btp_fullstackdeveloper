// Direction of dependencies (stage 2, task 5; .claude/rules/arquitectura.md, ADR-0003, ADR-0012):
//
//     services -> domain -> ports <- adapters
//
// The rules are checked against the real sources under srv/ (parsing their imports), and the checker itself is
// checked against synthetic sources, so that a green run cannot come from a checker that sees nothing.

import path from 'node:path';
import {
  checkLayerRules,
  layerOf,
  listSourceFiles,
  parseImports,
  readSource,
  repoRoot,
  stripComments,
  toRepoPath,
  type Layer,
} from '../fixtures/source-files';

const srvFiles = listSourceFiles(path.join(repoRoot, 'srv')).map(absolute => ({
  repoPath: toRepoPath(absolute),
  source: readSource(absolute),
}));
const filesOf = (layer: Layer) => srvFiles.filter(f => layerOf(f.repoPath) === layer);
const violationsIn = (layer: Layer) =>
  filesOf(layer).flatMap(f => checkLayerRules(f.repoPath, f.source));

describe('dependency direction of srv/ (services -> domain -> ports <- adapters)', () => {
  describe('the checker is looking at the real code', () => {
    it.each<[Layer, number]>([
      ['ports', 7],
      ['domain', 3],
      ['adapters', 9],
      ['services', 4],
    ])('finds the files of srv/%s (at least %i)', (layer, minimum) => {
      expect(filesOf(layer).length).toBeGreaterThanOrEqual(minimum);
    });

    it('reads imports from those files', () => {
      const withImports = srvFiles.filter(f => parseImports(f.source).length > 0);

      expect(withImports.length).toBeGreaterThan(10);
      // Known imports that must be seen, or the rules below would pass for the wrong reason.
      const imports = (repoPath: string) =>
        parseImports(srvFiles.find(f => f.repoPath === repoPath)?.source ?? '').map(
          i => i.specifier,
        );
      expect(imports('srv/adapters/extraction/fixed-response-extraction.ts')).toEqual(
        expect.arrayContaining(['../../ports', '../sequential-id']),
      );
      expect(imports('srv/domain/approval/rule-table-approval-policy.ts')).toEqual(
        expect.arrayContaining(['#cds-models/kpmg/demo/invoiceintake', '../../ports', '../money']),
      );
      expect(imports('srv/ports/index.ts')).toEqual(
        expect.arrayContaining(['./document-extraction', './errors']),
      );
      expect(imports('srv/services/approval-policy.service.ts')).toEqual(
        expect.arrayContaining(['@sap/cds', '../domain/approval/rule-table-approval-policy']),
      );
    });
  });

  describe('srv/ports', () => {
    it('imports nothing from adapters, domain, services or the CAP runtime', () => {
      expect(violationsIn('ports')).toEqual([]);
    });

    it('uses the generated CDS models only as a type, and only in approval-policy.ts', () => {
      const importers = filesOf('ports')
        .filter(f => parseImports(f.source).some(i => i.specifier.startsWith('#cds-models/')))
        .map(f => f.repoPath);

      expect(importers).toEqual(['srv/ports/approval-policy.ts']);
    });
  });

  describe('srv/domain', () => {
    it('imports nothing from adapters, services or the CAP runtime', () => {
      expect(violationsIn('domain')).toEqual([]);
    });

    it('uses the generated CDS models only as types', () => {
      const valueImports = filesOf('domain').flatMap(f =>
        parseImports(f.source)
          .filter(i => i.specifier.startsWith('#cds-models/') && !i.typeOnly)
          .map(i => `${f.repoPath}:${i.line}`),
      );

      expect(valueImports).toEqual([]);
    });
  });

  describe('srv/adapters', () => {
    it('imports nothing from domain or services', () => {
      expect(violationsIn('adapters')).toEqual([]);
    });
  });

  describe('srv/services', () => {
    it('imports nothing from adapters: ports are obtained with cds.connect.to', () => {
      expect(violationsIn('services')).toEqual([]);
    });

    it('may import the domain (approval-policy.service.ts does)', () => {
      const policyService = srvFiles.find(
        f => f.repoPath === 'srv/services/approval-policy.service.ts',
      );
      const specifiers = parseImports(policyService?.source ?? '').map(i => i.specifier);

      expect(specifiers).toContain('../domain/approval/rule-table-approval-policy');
      expect(
        checkLayerRules('srv/services/approval-policy.service.ts', policyService?.source ?? ''),
      ).toEqual([]);
    });
  });

  describe('the checker itself', () => {
    const check = (repoPath: string, source: string) => checkLayerRules(repoPath, source);

    describe('srv/ports', () => {
      it.each([
        ['an adapter', "import { X } from '../adapters/extraction/fixed-response-extraction';"],
        ['the domain', "import { toCents } from '../domain/money';"],
        ['a service', "import type { S } from '../services/approval-policy.service';"],
        ['the CAP runtime', "import cds from '@sap/cds';"],
        ['a CAP runtime subpath', "import { x } from '@sap/cds/lib/something';"],
        ['an npm package', "import { z } from 'zod';"],
        ['a Node.js built-in', "import fs from 'node:fs';"],
        ['an adapter, as a re-export', "export * from '../adapters/llm/fixed-llm-provider';"],
        [
          'an adapter, as a type re-export',
          "export type * from '../adapters/llm/fixed-llm-provider';",
        ],
        ['an adapter, with require', "const a = require('../adapters/x');"],
        ['an adapter, with a dynamic import', "const a = await import('../adapters/x');"],
        [
          'the generated models as a value',
          "import { ApprovalLevel } from '#cds-models/kpmg/demo/invoiceintake';",
        ],
      ])('flags an import of %s', (_label, source) => {
        expect(check('srv/ports/new-port.ts', source)).toHaveLength(1);
      });

      it('allows imports between ports', () => {
        const source = "import type { A } from './errors';\nexport * from './document-extraction';";

        expect(check('srv/ports/index.ts', source)).toEqual([]);
      });

      it('allows `import type` of the generated models in approval-policy.ts only', () => {
        const source = "import type { ApprovalLevel } from '#cds-models/kpmg/demo/invoiceintake';";

        expect(check('srv/ports/approval-policy.ts', source)).toEqual([]);
        expect(check('srv/ports/llm-provider.ts', source)).toHaveLength(1);
        expect(check('srv/ports/llm-provider.ts', source)[0]).toContain('approval-policy.ts');
      });

      it('does not allow a value import of the generated models even in approval-policy.ts', () => {
        const source = "import { ApprovalLevel } from '#cds-models/kpmg/demo/invoiceintake';";

        expect(check('srv/ports/approval-policy.ts', source)).toHaveLength(1);
      });
    });

    describe('srv/domain', () => {
      it.each([
        [
          'an adapter',
          'srv/domain/money.ts',
          "import { FixedLlmProvider } from '../adapters/llm/fixed-llm-provider';",
        ],
        [
          'an adapter from a subfolder',
          'srv/domain/approval/some-rule.ts',
          "import { x } from '../../adapters/suppliers/in-memory-supplier-directory';",
        ],
        ['a service', 'srv/domain/money.ts', "import { s } from '../services/invoice-service';"],
        ['the CAP runtime', 'srv/domain/money.ts', "import cds from '@sap/cds';"],
        ['the CAP runtime with require', 'srv/domain/money.ts', "const cds = require('@sap/cds');"],
        ['a CAP plugin', 'srv/domain/money.ts', "import x from '@cap-js/sqlite';"],
        [
          'the generated models as a value',
          'srv/domain/money.ts',
          "import { Invoices } from '#cds-models/kpmg/demo/invoiceintake';",
        ],
      ])('flags an import of %s', (_label, repoPath, source) => {
        expect(check(repoPath, source)).toHaveLength(1);
      });

      it('allows ports, the rest of the domain, packages and `import type` of the generated models', () => {
        const source = [
          "import type { ApprovalPolicy } from '../../ports';",
          "import { NoApplicableRule } from '../../ports';",
          "import { toCents } from '../money';",
          "import type { RuleCondition } from '#cds-models/kpmg/demo/invoiceintake';",
          "import { z } from 'zod';",
        ].join('\n');

        expect(check('srv/domain/approval/some-rule.ts', source)).toEqual([]);
      });

      it('resolves relative paths from the importing file (../ports from srv/domain is srv/ports)', () => {
        expect(check('srv/domain/money.ts', "import type { D } from '../ports';")).toEqual([]);
        expect(check('srv/domain/money.ts', "import type { D } from './adapters/x';")).toEqual([]);
        expect(check('srv/domain/a/b.ts', "import { x } from '../../adapters/x';")).toHaveLength(1);
      });
    });

    describe('srv/adapters', () => {
      it.each([
        ['the domain', "import { toCents } from '../../domain/money';"],
        [
          'a domain policy',
          "import { RuleTableApprovalPolicy } from '../../domain/approval/rule-table-approval-policy';",
        ],
        ['a service', "import { S } from '../../services/approval-policy.service';"],
        ['the domain, with require', "const m = require('../../domain/money');"],
        ['the domain, as a re-export', "export { toCents } from '../../domain/money';"],
      ])('flags an import of %s', (_label, source) => {
        expect(check('srv/adapters/extraction/some-adapter.ts', source)).toHaveLength(1);
      });

      it('allows ports, other adapters, the CAP runtime and packages', () => {
        const source = [
          "import cds from '@sap/cds';",
          "import type { DocumentExtraction } from '../../ports';",
          "import { ExtractionFailed } from '../../ports';",
          "import { sequentialId } from '../sequential-id';",
          "import { helper } from './other-adapter';",
          "import Anthropic from '@anthropic-ai/sdk';",
        ].join('\n');

        expect(check('srv/adapters/extraction/some-adapter.ts', source)).toEqual([]);
      });
    });

    describe('srv/services', () => {
      it.each([
        ['an adapter', "import { FixedLlmProvider } from '../adapters/llm/fixed-llm-provider';"],
        [
          'a thin CAP wrapper of an adapter',
          "import Wrapper from '../adapters/extraction/fixed-response-extraction.service';",
        ],
        [
          'an adapter, as a type',
          "import type { SupplierRecord } from '../adapters/suppliers/in-memory-supplier-directory';",
        ],
        ['an adapter, as a re-export', "export * from '../adapters/llm/fixed-llm-provider';"],
        ['an adapter, with require', "const a = require('../adapters/x');"],
        ['an adapter, with a dynamic import', "const a = await import('../adapters/x');"],
      ])('flags an import of %s', (_label, source) => {
        const violations = check('srv/services/invoice-service.ts', source);

        expect(violations).toHaveLength(1);
        expect(violations[0]).toContain('cds.connect.to');
      });

      it('resolves relative paths from the importing file (a nested service reaches srv/adapters with ../../)', () => {
        expect(
          check('srv/services/sub/x.ts', "import { a } from '../../adapters/x';"),
        ).toHaveLength(1);
        expect(check('srv/services/sub/x.ts', "import { a } from '../adapters/x';")).toEqual([]);
      });

      it('allows the domain, the ports, the CAP runtime and packages', () => {
        const source = [
          "import cds from '@sap/cds';",
          "import type { ApprovalPolicy } from '../ports';",
          "import { RuleTableApprovalPolicy } from '../domain/approval/rule-table-approval-policy';",
          "import { exampleApprovalRules } from '../domain/approval/example-rules';",
          "import { helper } from './other-service';",
          "import type { Invoices } from '#cds-models/kpmg/demo/invoiceintake';",
          "import { z } from 'zod';",
        ].join('\n');

        expect(check('srv/services/approval-policy.service.ts', source)).toEqual([]);
      });

      it('names the file, the line and the import it objects to', () => {
        const source = [
          "import cds from '@sap/cds';",
          '',
          "import { a } from '../adapters/a';",
        ].join('\n');

        expect(check('srv/services/s.ts', source)).toEqual([
          expect.stringMatching(
            /^srv\/services\/s\.ts:3 imports '\.\.\/adapters\/a' \(srv\/adapters\): srv\/services must not import srv\/adapters/,
          ),
        ]);
      });
    });

    describe('what it reads', () => {
      it('does not judge files outside srv/ or the srv/ folders without a layer rule', () => {
        const source = "import { a } from '../adapters/x';\nimport { d } from '../domain/y';";

        expect(check('test/fixtures/helper.ts', source)).toEqual([]);
        expect(check('srv/external/model.ts', source)).toEqual([]);
      });

      it('sees an import split over several lines', () => {
        const source = [
          'import {',
          '  FixedLlmProvider,',
          '  defaultInvoiceData,',
          "} from '../adapters/llm/fixed-llm-provider';",
        ].join('\n');

        expect(check('srv/domain/x.ts', source)).toHaveLength(1);
      });

      it('sees `export { A, B } from` spread over lines', () => {
        const source = ['export {', '  A,', '  B,', "} from '../adapters/x';"].join('\n');

        expect(check('srv/ports/x.ts', source)).toHaveLength(1);
      });

      it('sees a side-effect import', () => {
        expect(check('srv/ports/x.ts', "import '../adapters/register';")).toHaveLength(1);
      });

      it('reports the line of the violation and what was imported', () => {
        const source = [
          "import type { A } from './errors';",
          '',
          "import { B } from '../adapters/b';",
        ].join('\n');

        expect(check('srv/ports/x.ts', source)).toEqual([
          expect.stringMatching(
            /^srv\/ports\/x\.ts:3 imports '\.\.\/adapters\/b' \(srv\/adapters\)/,
          ),
        ]);
      });

      it('reports every violation of a file, in line order', () => {
        const source = [
          "import cds from '@sap/cds';",
          "import { a } from '../adapters/a';",
          "import { d } from '../domain/d';",
        ].join('\n');

        const violations = check('srv/ports/x.ts', source);
        expect(violations).toHaveLength(3);
        expect(violations.map(v => /:(\d+) /.exec(v)?.[1])).toEqual(['1', '2', '3']);
      });

      it('ignores imports that are only in comments', () => {
        const source = [
          "// import { a } from '../adapters/a';",
          "/* import { b } from '../adapters/b'; */",
          '/**',
          " * @example import { c } from '../adapters/c';",
          ' */',
          "import type { ok } from './errors';",
        ].join('\n');

        expect(check('srv/ports/x.ts', source)).toEqual([]);
        expect(parseImports(source).map(i => i.specifier)).toEqual(['./errors']);
      });

      it('is not fooled by an apostrophe in a comment before an import', () => {
        const source = ["// it's the adapter's turn", "import { a } from '../adapters/a';"].join(
          '\n',
        );

        expect(check('srv/ports/x.ts', source)).toHaveLength(1);
      });

      it('does not mistake a string that contains // for a comment', () => {
        const source = [
          "const url = 'https://example.org/a';",
          "import { a } from '../adapters/a';",
        ].join('\n');

        expect(check('srv/ports/x.ts', source)).toHaveLength(1);
      });

      it('does not take code that merely contains the word "from" for an import', () => {
        const source = [
          "export const names = Array.from('abc');",
          "export const fromCents = 'x';",
          "export const message = 'imported from ../adapters/x';",
        ].join('\n');

        expect(parseImports(source)).toEqual([]);
      });

      it('knows `import type` from a value import', () => {
        const source =
          "import type { A } from './a';\nimport { B } from './b';\nexport type * from './c';\nexport * from './d';";

        expect(parseImports(source).map(i => [i.specifier, i.typeOnly])).toEqual([
          ['./a', true],
          ['./b', false],
          ['./c', true],
          ['./d', false],
        ]);
      });

      it('takes require() and import() as value imports', () => {
        const source = "const a = require('./a');\nconst b = await import('./b');";

        expect(parseImports(source).map(i => [i.specifier, i.typeOnly])).toEqual([
          ['./a', false],
          ['./b', false],
        ]);
      });

      it('keeps line numbers when it strips block comments', () => {
        const source = ['/*', ' * one', ' * two', ' */', "import { a } from '../adapters/a';"].join(
          '\n',
        );

        expect(parseImports(source)[0].line).toBe(5);
        expect(stripComments(source).split('\n')).toHaveLength(5);
      });
    });
  });
});
