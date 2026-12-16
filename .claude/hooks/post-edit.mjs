// PostToolUse fast feedback after each edit: JSON syntax, ESLint for TS/JS and CDS compilation.
// Only runs the tools that are already installed in the project (from stage 0 on).
// Exit 2 sends the errors back to Claude so it fixes them right away.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readInput, projectRoot, rel, block, hasBin, run, tail, quote } from './lib.mjs';

const input = await readInput();
const root = projectRoot(input);
const filePath = input.tool_input?.file_path;
if (!filePath) process.exit(0);

const r = rel(root, filePath);
const abs = join(root, r);
if (r.startsWith('..') || !existsSync(abs)) process.exit(0);
if (r.split('/').includes('node_modules') || r.startsWith('gen/') || r.startsWith('docs/')) process.exit(0);

const ext = r.slice(r.lastIndexOf('.')).toLowerCase();

// 1. JSON must parse (manifest.json, package.json, .mcp.json, settings). tsconfig allows comments: skip it.
if (ext === '.json' && !/(^|\/)tsconfig.*\.json$/.test(r) && !r.endsWith('package-lock.json')) {
  try {
    JSON.parse(readFileSync(abs, 'utf8'));
  } catch (e) {
    block(`JSON inválido en ${r}: ${e.message}`);
  }
}

// 2. ESLint on the edited file.
if (['.ts', '.js', '.mjs', '.cjs'].includes(ext) && !r.startsWith('.claude/') && hasBin(root, 'eslint')) {
  const res = run(root, `npx --no-install eslint ${quote(r)}`, 90000);
  if (!res.ok && !res.timedOut) block(`ESLint encontró problemas en ${r}:\n${tail(res.output)}`);
}

// 3. CDS must compile.
if (ext === '.cds' && hasBin(root, 'cds')) {
  const res = run(root, `npx --no-install cds compile ${quote(r)} --to csn`, 90000);
  if (!res.ok && !res.timedOut) block(`El archivo CDS ${r} no compila:\n${tail(res.output)}`);
}

process.exit(0);
