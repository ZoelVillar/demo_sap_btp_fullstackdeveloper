// SessionStart hook: injects the methodology and the current project state at the start of every
// session and after each compaction, so the orchestrator never loses track of where it is.
// Exit 0: stdout is added to Claude's context.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readInput, projectRoot } from './lib.mjs';

const input = await readInput();
const root = projectRoot(input);
const progressPath = join(root, 'docs', 'progress', 'PROGRESS.md');

const lines = [
  'Contexto del proyecto (hook SessionStart):',
  '- Sos el Orquestador de la demo "Recepción inteligente de facturas de proveedores" (ver CLAUDE.md).',
  '- Fuente de verdad: docs/spec/especificacion.md (solo lectura). Decisiones: docs/decisions/.',
  '- Flujo: /etapa <N> → reporte a Zoel → /aprobar (cierra la etapa y propone commits). Zoel hace add, commit y push manualmente; los agentes nunca.',
  '- Delegá en cap-developer, fiori-developer, qa-tester y code-reviewer según CLAUDE.md.',
];

if (existsSync(progressPath)) {
  const progress = readFileSync(progressPath, 'utf8').split('\n').slice(0, 45).join('\n');
  lines.push('', 'Estado actual (docs/progress/PROGRESS.md, extracto):', progress);
}

process.stdout.write(`${lines.join('\n')}\n`);
process.exit(0);
