// ADR-0003 / ADR-0012 / .claude/rules/arquitectura.md: the implementation behind a port is chosen by configuration
// (cds.requires + profiles), never by the environment the code runs in. This test reads the sources under srv/ and
// fails when any of them asks which environment it runs in.
//
// What is forbidden, and why it is not "all environment variables":
//  - Selecting by environment (NODE_ENV, any CDS_* variable, cds.env) is forbidden in EVERY file of srv/.
//  - Reading other environment variables is needed: credentials and provider settings never live in the repository
//    (.claude/rules/seguridad.md). Stage 4 reads ANTHROPIC_API_KEY, LLM_PROVIDER and LLM_MODEL for the LLM factory;
//    stage 5 reads S4_SANDBOX_API_KEY for the S/4HANA sandbox. Those reads are allowed ONLY in the configuration
//    module (srv/config/**, which does not exist yet), through an explicit allowlist, so that every other file keeps
//    getting its settings from there (or from cds.requires) and cannot branch on the environment.
//    Any other `process.env.X` in srv/ outside that allowlist still fails.

import path from 'node:path';
import {
  ENVIRONMENT_READ_ALLOWLIST,
  findEnvironmentConditionals,
  listSourceFiles,
  mayReadEnvironmentVariables,
  readSource,
  repoRoot,
  toRepoPath,
} from '../fixtures/source-files';

const files = listSourceFiles(path.join(repoRoot, 'srv'), ['.ts', '.js', '.mjs', '.cjs']);

describe('no environment conditionals in srv/', () => {
  it('reads the sources it is supposed to check', () => {
    const names = files.map(toRepoPath);

    expect(names.length).toBeGreaterThanOrEqual(20);
    expect(names).toEqual(
      expect.arrayContaining([
        'srv/adapters/extraction/fixed-response-extraction.service.ts',
        'srv/domain/approval/rule-table-approval-policy.ts',
        'srv/ports/index.ts',
        'srv/services/approval-policy.service.ts',
      ]),
    );
  });

  it('finds no environment selection and no read of the process environment outside the allowlist', () => {
    const findings = files.flatMap(file => {
      const repoPath = toRepoPath(file);
      return findEnvironmentConditionals(readSource(file), repoPath).map(
        f => `${repoPath}:${f.line} ${f.label}: ${f.text}`,
      );
    });

    expect(findings).toEqual([]);
  });

  describe('the allowlist', () => {
    it('is explicit: the configuration module and nothing else', () => {
      expect(ENVIRONMENT_READ_ALLOWLIST).toEqual(['srv/config/']);
    });

    it.each(['srv/config/llm.ts', 'srv/config/llm/anthropic.ts', 'srv/config/s4/sandbox.ts'])(
      'covers %s',
      repoPath => {
        expect(mayReadEnvironmentVariables(repoPath)).toBe(true);
      },
    );

    it.each([
      'srv/adapters/llm/anthropic.ts',
      'srv/adapters/config/llm.ts',
      'srv/domain/config/llm.ts',
      'srv/services/invoice-service.ts',
      'srv/ports/index.ts',
      'srv/config-extra/llm.ts',
      'srv/configuration.ts',
      'srv/config.ts',
      'srv/other/../adapters/x.ts',
      'srv/config/../adapters/x.ts',
      'test/config/llm.ts',
      'config/llm.ts',
      '',
    ])('does not cover %p', repoPath => {
      expect(mayReadEnvironmentVariables(repoPath)).toBe(false);
    });
  });

  describe('the detector: selection by environment (forbidden everywhere)', () => {
    const outside = 'srv/adapters/llm/some-adapter.ts';
    const inside = 'srv/config/llm.ts';

    it.each([
      ['a NODE_ENV comparison', "if (process.env.NODE_ENV === 'test') {}", 'NODE_ENV'],
      ['NODE_ENV through brackets', "const m = process.env['NODE_ENV'];", 'NODE_ENV'],
      ['a NODE_ENV constant', "const NODE_ENV = 'test';", 'NODE_ENV'],
      ['CDS_ENV', 'const profile = CDS_ENV;', 'CDS_* variable'],
      ['another CDS_ variable', 'const p = process.env.CDS_CONFIG;', 'CDS_* variable'],
      [
        'a CDS_ variable through brackets',
        "const p = process.env['CDS_PROFILES'];",
        'CDS_* variable',
      ],
      ['a destructured CDS_ variable', 'const { CDS_ENV } = process.env;', 'CDS_* variable'],
      ['a CDS environment read', 'const profiles = cds.env.profiles;', 'cds environment access'],
      ['a CDS environment read with spaces', 'cds . env . requires', 'cds environment access'],
    ])('flags %s, outside and inside the allowlist', (_label, source, label) => {
      expect(findEnvironmentConditionals(source, outside).map(f => f.label)).toContain(label);
      expect(findEnvironmentConditionals(source, inside).map(f => f.label)).toContain(label);
    });

    it('is not fooled by names that merely contain those words', () => {
      const source = [
        'const environment = 1;',
        'const NODE_ENVIRONMENT_NAME = 2;',
        'const MY_CDS_ENV = 3;',
        'const cdsEnvironment = 4;',
        'const processing = 5;',
        'const cds_lower = 6;',
      ].join('\n');

      expect(findEnvironmentConditionals(source, outside)).toEqual([]);
      expect(findEnvironmentConditionals(source, inside)).toEqual([]);
    });
  });

  describe('the detector: reading the process environment (only inside the allowlist)', () => {
    const outsideFiles = [
      'srv/adapters/llm/some-adapter.ts',
      'srv/adapters/config/llm.ts',
      'srv/domain/approval/some-rule.ts',
      'srv/services/some-service.ts',
      'srv/ports/some-port.ts',
      'srv/config-extra/llm.ts',
    ];
    const variables = ['ANTHROPIC_API_KEY', 'LLM_PROVIDER', 'LLM_MODEL', 'S4_SANDBOX_API_KEY'];

    it.each(variables)('allows reading %s in srv/config', variable => {
      const source = `export const value = process.env.${variable};`;

      expect(findEnvironmentConditionals(source, 'srv/config/llm.ts')).toEqual([]);
      expect(findEnvironmentConditionals(source, 'srv/config/nested/deep.ts')).toEqual([]);
    });

    it.each(variables)('flags reading %s anywhere else', variable => {
      const source = `export const value = process.env.${variable};`;

      for (const repoPath of outsideFiles) {
        const found = findEnvironmentConditionals(source, repoPath);
        expect({ repoPath, labels: found.map(f => f.label) }).toEqual({
          repoPath,
          labels: ['process environment access'],
        });
      }
    });

    it('flags a file whose path is not given (it counts as outside the allowlist)', () => {
      expect(findEnvironmentConditionals('const k = process.env.ANTHROPIC_API_KEY;')).toHaveLength(
        1,
      );
    });

    it.each([
      ['a named read', 'const k = process.env.LLM_MODEL;'],
      ['a read through brackets', "const k = process.env['LLM_MODEL'];"],
      ['a read through double-quoted brackets', 'const k = process.env["LLM_MODEL"];'],
      ['a read through template brackets', 'const k = process.env[`LLM_MODEL`];'],
      ['a process bracket read', "const e = process['env'];"],
      ['a dynamic read', 'const k = process.env[name];'],
      ['the whole environment', 'const all = { ...process.env };'],
      ['a destructured variable', 'const { LLM_MODEL } = process.env;'],
      ['a destructured environment', 'const { env } = process;'],
      ['a destructured environment next to other members', 'const { env: e, cwd } = process;'],
      ['a multi-line destructured environment', 'const {\n  cwd,\n  env,\n} = process;'],
      ['a default value', "const k = process.env.LLM_MODEL ?? 'fixed';"],
    ])('flags %s outside the allowlist and allows it inside', (_label, source) => {
      expect(findEnvironmentConditionals(source, 'srv/adapters/llm/some-adapter.ts')).not.toEqual(
        [],
      );
      expect(findEnvironmentConditionals(source, 'srv/config/llm.ts')).toEqual([]);
    });

    it('still flags NODE_ENV and CDS_* in the allowlist when they sit next to allowed reads', () => {
      const source = [
        'const key = process.env.ANTHROPIC_API_KEY;',
        'const mode = process.env.NODE_ENV;',
        'const model = process.env.LLM_MODEL;',
        'const profile = process.env.CDS_ENV;',
      ].join('\n');

      const found = findEnvironmentConditionals(source, 'srv/config/llm.ts');
      expect(found.map(f => [f.line, f.label])).toEqual([
        [2, 'NODE_ENV'],
        [4, 'CDS_* variable'],
      ]);
    });

    it('does not let a path with .. reach the allowlist', () => {
      const source = 'const k = process.env.ANTHROPIC_API_KEY;';

      expect(findEnvironmentConditionals(source, 'srv/config/../adapters/x.ts')).toHaveLength(1);
    });
  });

  describe('the detector: what it reads', () => {
    it('ignores mentions in comments, everywhere', () => {
      const source = [
        '// the profile is picked by configuration, not by NODE_ENV or process.env.CDS_ENV',
        '/* never read process.env here */',
        '/**',
        ' * @see cds.env.requires',
        ' */',
        'export const ok = 1;',
      ].join('\n');

      expect(findEnvironmentConditionals(source, 'srv/adapters/x.ts')).toEqual([]);
      expect(findEnvironmentConditionals(source, 'srv/config/x.ts')).toEqual([]);
    });

    it('reports the line and the text of the finding, in line order', () => {
      const source = [
        'export const a = 1;',
        '',
        "if (process.env.NODE_ENV === 'production') run();",
        'const k = process.env.ANTHROPIC_API_KEY;',
      ].join('\n');

      const found = findEnvironmentConditionals(source, 'srv/adapters/x.ts');
      expect(found.map(f => f.line)).toEqual([3, 3, 4]);
      expect(found[0].text).toBe("if (process.env.NODE_ENV === 'production') run();");
      expect(found.map(f => f.label).sort()).toEqual([
        'NODE_ENV',
        'process environment access',
        'process environment access',
      ]);
    });

    it('reports a multi-line destructuring on the line where it starts', () => {
      const source = ['const {', '  cwd,', '  env,', '} = process;'].join('\n');

      const found = findEnvironmentConditionals(source, 'srv/adapters/x.ts');
      expect(found).toHaveLength(1);
      expect(found[0].line).toBe(1);
    });

    it('does not take a plain use of the word process for an environment read', () => {
      const source = [
        'process.exit(1);',
        'const t = process.hrtime();',
        'const p = process.cwd();',
      ].join('\n');

      expect(findEnvironmentConditionals(source, 'srv/adapters/x.ts')).toEqual([]);
    });
  });
});
