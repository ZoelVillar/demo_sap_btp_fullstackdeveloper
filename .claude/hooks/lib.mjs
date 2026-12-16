// Shared helpers for Claude Code hooks (cross-platform: Windows, macOS, Linux).
import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';

export async function readInput() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function projectRoot(input) {
  return process.env.CLAUDE_PROJECT_DIR || input?.cwd || process.cwd();
}

/** Path relative to the project root, always with forward slashes. */
export function rel(root, filePath) {
  return relative(root, resolve(root, filePath)).split(sep).join('/');
}

/** Exit code 2: blocks the action (PreToolUse) or sends the message back to Claude (PostToolUse/Stop). */
export function block(message) {
  process.stderr.write(`${message}\n`);
  process.exit(2);
}

export function hasBin(root, name) {
  const bin = join(root, 'node_modules', '.bin');
  return existsSync(join(bin, name)) || existsSync(join(bin, `${name}.cmd`));
}

export function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

/** Runs a command through the platform shell so npx/npm resolve on Windows (.cmd shims). */
export function run(root, command, timeoutMs = 120000) {
  const res = spawnSync(command, { cwd: root, shell: true, encoding: 'utf8', timeout: timeoutMs });
  return {
    ok: res.status === 0,
    output: `${res.stdout || ''}${res.stderr || ''}`.trim(),
    timedOut: res.error?.code === 'ETIMEDOUT',
  };
}

export function tail(text, max = 3500) {
  return text.length > max ? `...\n${text.slice(-max)}` : text;
}

export function quote(p) {
  return `"${p.replace(/"/g, '\\"')}"`;
}
