// Static analysis helpers for the architecture tests: list the sources under srv/, strip comments, read the
// imports and judge them against the layer rules (services -> domain -> ports <- adapters, ADR-0003 / ADR-0012).
//
// Deliberately small: regular expressions over comment-free text, no TypeScript compiler. Known limit: a regular
// expression literal that contains a quote character confuses the comment stripper. The sources under srv/ have
// none, and the architecture tests check that the stripper is not blind (see architecture.test.ts).

import fs from 'node:fs';
import path from 'node:path';

export const repoRoot = path.resolve(__dirname, '../..');

/** Absolute paths of the files under `dir` with one of the extensions, sorted, skipping node_modules. */
export function listSourceFiles(dir: string, extensions: readonly string[] = ['.ts']): string[] {
  const found: string[] = [];
  const visit = (current: string): void => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules') visit(full);
      } else if (extensions.includes(path.extname(entry.name))) {
        found.push(full);
      }
    }
  };
  visit(dir);
  return found.sort();
}

/** Path relative to the repository root, with forward slashes (stable across operating systems). */
export function toRepoPath(absolute: string): string {
  return path.relative(repoRoot, absolute).split(path.sep).join('/');
}

export function readSource(absolute: string): string {
  return fs.readFileSync(absolute, 'utf8');
}

/**
 * Replaces comments with nothing (line breaks are kept, so line numbers stay right). Strings are left as they are:
 * a comment marker inside a string is not a comment.
 */
export function stripComments(source: string): string {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    const next = source[i + 1];
    if (c === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i++;
    } else if (c === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
    } else if (c === '"' || c === "'" || c === '`') {
      out += c;
      i++;
      while (i < source.length && source[i] !== c) {
        if (source[i] === '\\') {
          out += source.slice(i, i + 2);
          i += 2;
        } else {
          out += source[i++];
        }
      }
      if (i < source.length) out += source[i++];
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

export interface ImportRef {
  specifier: string;
  /** `import type ...` or `export type ...`: erased at compile time, nothing is loaded at runtime. */
  typeOnly: boolean;
  line: number;
}

// import 'x' | import a from 'x' | import type { A } from 'x' | export * from 'x' | export type * from 'x' | export { A } from 'x'
const STATIC_IMPORT = /\b(?:import|export)\s+(type\s+)?(?:[^'";]*?\bfrom\s*)?(['"])([^'"\r\n]+)\2/g;
// require('x') | import('x')
const DYNAMIC_IMPORT = /\b(?:require|import)\s*\(\s*(['"`])([^'"`\r\n]+)\1\s*\)/g;

function lineOf(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) if (text[i] === '\n') line++;
  return line;
}

/** Imports, re-exports, require() and import() of a source file, ignoring anything in comments. */
export function parseImports(source: string): ImportRef[] {
  const code = stripComments(source);
  const refs: ImportRef[] = [];
  for (const m of code.matchAll(STATIC_IMPORT)) {
    refs.push({ specifier: m[3], typeOnly: m[1] !== undefined, line: lineOf(code, m.index) });
  }
  for (const m of code.matchAll(DYNAMIC_IMPORT)) {
    refs.push({ specifier: m[2], typeOnly: false, line: lineOf(code, m.index) });
  }
  return refs.sort((a, b) => a.line - b.line);
}

export type Layer = 'ports' | 'domain' | 'adapters' | 'services' | 'external' | 'other';
type TargetKind = Layer | 'cds-runtime' | 'cds-models' | 'node-builtin' | 'package';

export function layerOf(repoPath: string): Layer | null {
  const match = /^srv\/([^/]+)\//.exec(repoPath);
  if (!match) return null;
  return ['ports', 'domain', 'adapters', 'services', 'external'].includes(match[1])
    ? (match[1] as Layer)
    : 'other';
}

function classify(fromRepoPath: string, specifier: string): TargetKind {
  if (specifier.startsWith('.')) {
    const target = path.posix.normalize(
      path.posix.join(path.posix.dirname(fromRepoPath), specifier),
    );
    return layerOf(`${target}/`) ?? 'other';
  }
  if (
    specifier === '@sap/cds' ||
    specifier.startsWith('@sap/cds/') ||
    specifier.startsWith('@cap-js/')
  ) {
    return 'cds-runtime';
  }
  if (specifier.startsWith('#cds-models/')) return 'cds-models';
  if (specifier.startsWith('node:')) return 'node-builtin';
  return 'package';
}

const KIND_LABEL: Record<TargetKind, string> = {
  ports: 'srv/ports',
  domain: 'srv/domain',
  adapters: 'srv/adapters',
  services: 'srv/services',
  external: 'srv/external',
  other: 'a path outside the srv layers',
  'cds-runtime': 'the CAP runtime',
  'cds-models': 'the generated CDS models',
  'node-builtin': 'a Node.js built-in',
  package: 'an npm package',
};

/** The only file of srv/ports allowed to import (types of) the generated CDS models. */
export const PORTS_FILE_ALLOWED_CDS_MODELS = 'srv/ports/approval-policy.ts';

/**
 * Judges the imports of one file of srv/ against the layer rules. Returns one message per violation
 * ("<file>:<line> imports '<specifier>' (<what it is>): <rule>"); an empty list means the file complies.
 *
 *  - ports: only other ports; plus `import type` of '#cds-models/...' in srv/ports/approval-policy.ts.
 *  - domain: no adapters, services or CAP runtime; '#cds-models/...' only as `import type`.
 *  - adapters: no domain and no services.
 *  - services: no adapters (a service gets its ports with cds.connect.to, never by importing the implementation);
 *    it may import the domain and the ports.
 */
export function checkLayerRules(repoPath: string, source: string): string[] {
  const layer = layerOf(repoPath);
  if (layer !== 'ports' && layer !== 'domain' && layer !== 'adapters' && layer !== 'services') {
    return [];
  }

  const violations: string[] = [];
  for (const ref of parseImports(source)) {
    const kind = classify(repoPath, ref.specifier);
    const where = `${repoPath}:${ref.line} imports '${ref.specifier}' (${KIND_LABEL[kind]})`;
    const report = (rule: string): number => violations.push(`${where}: ${rule}`);

    if (layer === 'ports') {
      if (kind === 'ports') continue;
      if (kind === 'cds-models') {
        if (!ref.typeOnly) report('ports may only use the generated models as `import type`');
        else if (repoPath !== PORTS_FILE_ALLOWED_CDS_MODELS)
          report(`only ${PORTS_FILE_ALLOWED_CDS_MODELS} may import types of the generated models`);
        continue;
      }
      report('srv/ports holds contracts only and may import nothing but other ports');
    } else if (layer === 'domain') {
      if (kind === 'adapters' || kind === 'services' || kind === 'cds-runtime') {
        report('srv/domain must not depend on adapters, services or the CAP runtime');
      } else if (kind === 'cds-models' && !ref.typeOnly) {
        report(
          'srv/domain may only use the generated models as `import type` (a value import loads the CAP runtime)',
        );
      }
    } else if (layer === 'adapters') {
      if (kind === 'domain' || kind === 'services') {
        report(
          'srv/adapters must not depend on srv/domain or srv/services (services -> domain -> ports <- adapters)',
        );
      }
    } else if (kind === 'adapters') {
      report(
        'srv/services must not import srv/adapters: get the port with cds.connect.to(<Port>) (ADR-0012)',
      );
    }
  }
  return violations;
}

export interface EnvironmentConditional {
  label: string;
  line: number;
  text: string;
}

/**
 * Path prefixes (repository-relative, forward slashes) of the only modules that may read environment variables.
 * Explicit on purpose: widening it is a decision to be made here, in a test, and not by accident in a source file.
 * The folder does not exist yet; it is created in stage 4 (ANTHROPIC_API_KEY, LLM_PROVIDER, LLM_MODEL) and used again
 * in stage 5 (S4_SANDBOX_API_KEY).
 */
export const ENVIRONMENT_READ_ALLOWLIST: readonly string[] = ['srv/config/'];

/** True when the file belongs to a module allowed to read environment variables (see the allowlist). */
export function mayReadEnvironmentVariables(repoPath: string): boolean {
  if (path.posix.normalize(repoPath) !== repoPath) return false; // no `..` tricks to land inside the allowlist
  return ENVIRONMENT_READ_ALLOWLIST.some(prefix => repoPath.startsWith(prefix));
}

type Pattern = { label: string; regex: RegExp };

/** Ways to ask "which environment am I in?": forbidden in every file, the configuration module included. */
const ENVIRONMENT_SELECTION_PATTERNS: readonly Pattern[] = [
  { label: 'NODE_ENV', regex: /\bNODE_ENV\b/ },
  { label: 'CDS_* variable', regex: /\bCDS_[A-Z0-9_]*\b/ },
  { label: 'cds environment access', regex: /\bcds\s*\.\s*env\b/ },
];

/** Any read of the process environment: forbidden outside the allowlist. */
const ENVIRONMENT_READ_PATTERNS: readonly Pattern[] = [
  { label: 'process environment access', regex: /\bprocess\s*\.\s*env\b/ },
  { label: 'process environment access', regex: /\bprocess\s*\[\s*['"`]env['"`]\s*\]/ },
  // const { env } = process; const { env: e, cwd } = process;  (may span lines)
  { label: 'process environment access', regex: /\{[^}]*\benv\b[^}]*\}\s*=\s*process\b/ },
];

function scan(code: string, patterns: readonly Pattern[]): EnvironmentConditional[] {
  const lines = code.split('\n');
  const found: EnvironmentConditional[] = [];
  for (const { label, regex } of patterns) {
    for (const match of code.matchAll(new RegExp(regex.source, 'g'))) {
      const line = lineOf(code, match.index);
      found.push({ label, line, text: lines[line - 1].trim() });
    }
  }
  return found;
}

/**
 * Looks for environment-dependent behaviour (ADR-0003, ADR-0012: the implementation of a port is chosen by CAP
 * configuration and profile, never by the environment the code runs in). Two kinds of finding:
 *
 *  - selection by environment (NODE_ENV, any CDS_* variable, cds.env): forbidden in every file.
 *  - any other read of the process environment: forbidden except in the modules of the allowlist
 *    (`mayReadEnvironmentVariables`), where credentials and provider settings are read from named variables.
 *    A dynamic read (an expression as the key) cannot be checked statically and is left to the review.
 *
 * Comments are ignored; strings are not (a conservative choice). `repoPath` is the file's path relative to the
 * repository root; without it the file is treated as outside the allowlist.
 */
export function findEnvironmentConditionals(
  source: string,
  repoPath = '',
): EnvironmentConditional[] {
  const code = stripComments(source);
  const found = scan(code, ENVIRONMENT_SELECTION_PATTERNS);
  if (!mayReadEnvironmentVariables(repoPath)) found.push(...scan(code, ENVIRONMENT_READ_PATTERNS));
  return found.sort((a, b) => a.line - b.line);
}
