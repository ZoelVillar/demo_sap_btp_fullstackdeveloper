// Stop hook: quality gate at the end of each turn of the main session.
// If there are uncommitted changes in db/, srv/, app/, test/ or package.json, it runs
// `npm run typecheck` and `npm test` (when those scripts exist). If something fails, exit 2 sends
// the output back to Claude so it keeps working on the fix (only once per turn, see stop_hook_active).
// Set CLAUDE_SKIP_QUALITY_GATE=1 to skip it temporarily.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { readInput, projectRoot, block, readJson, run, tail } from './lib.mjs';

const input = await readInput();
if (input.stop_hook_active) process.exit(0);
if (process.env.CLAUDE_SKIP_QUALITY_GATE === '1') process.exit(0);

const root = projectRoot(input);
const pkg = readJson(join(root, 'package.json'));
if (!pkg || !existsSync(join(root, 'node_modules'))) process.exit(0);

const status = spawnSync('git', ['status', '--porcelain', '--', 'db', 'srv', 'app', 'test', 'package.json'], {
  cwd: root,
  encoding: 'utf8',
});
if (status.status !== 0 || !status.stdout.trim()) process.exit(0);

for (const script of ['typecheck', 'test']) {
  if (!pkg.scripts?.[script]) continue;
  const res = run(root, `npm run ${script} --silent`, 240000);
  if (res.timedOut) {
    process.stderr.write(`Quality gate: npm run ${script} superó el tiempo límite; no se bloquea el turno.\n`);
    process.exit(0);
  }
  if (!res.ok) {
    block(
      `Quality gate: \`npm run ${script}\` falló con los cambios sin commitear. ` +
        `Corregilo antes de dar la tarea por terminada (o explicá por qué es esperado).\n${tail(res.output)}`,
    );
  }
}

process.exit(0);
