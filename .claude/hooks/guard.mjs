// PreToolUse guard: protects the source of truth and secrets, keeps git manual (only Zoel adds, commits and pushes),
// and enforces role boundaries
// (qa-tester writes only in test/, code-reviewer is read-only). Exit 2 blocks the tool call and the
// message is sent back to Claude so it can adjust.
import { readInput, projectRoot, rel, block } from './lib.mjs';

const input = await readInput();
const root = projectRoot(input);
const tool = input.tool_name || '';
const toolInput = input.tool_input || {};
const agent = input.agent_type || '';

const FILE_TOOLS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'];
const SHELL_TOOLS = ['Bash', 'PowerShell'];

if (FILE_TOOLS.includes(tool)) {
  const filePath = toolInput.file_path || toolInput.notebook_path;
  if (!filePath) process.exit(0);
  const r = rel(root, filePath);
  const base = r.split('/').pop();

  if (r.startsWith('..')) block(`Bloqueado: ${r} está fuera del proyecto.`);
  if (/^\.env(\..+)?$/.test(base) && base !== '.env.example') {
    block('Bloqueado: los archivos .env contienen secretos. Documentá variables nuevas en .env.example y pedile a Zoel que cargue el valor.');
  }
  if (r.startsWith('docs/spec/')) {
    block('Bloqueado: docs/spec/ es la fuente de verdad y es de solo lectura. Si la spec necesita un cambio, proponéselo a Zoel.');
  }
  if (r.startsWith('.git/') || r.split('/').includes('node_modules')) {
    block(`Bloqueado: no se editan archivos de .git ni node_modules (${r}).`);
  }
  if (base === 'package-lock.json') {
    block('Bloqueado: package-lock.json lo genera npm. Proponé la dependencia en el plan y Zoel aprueba el npm install.');
  }
  if (agent === 'qa-tester' && !(r.startsWith('test/') || /^jest\.config\.[cm]?[jt]s$/.test(r))) {
    block(`Bloqueado: qa-tester solo escribe en test/. Si encontraste un bug en ${r}, reportalo con su causa raíz.`);
  }
  if (agent === 'code-reviewer') {
    block('Bloqueado: code-reviewer es de solo lectura. Reportá el hallazgo con su sugerencia.');
  }
}

if (SHELL_TOOLS.includes(tool)) {
  const cmd = String(toolInput.command || '').trim();

  if (/\bgit\s+(push|commit|add|stage|tag|merge|cherry-pick|revert)\b/.test(cmd)) {
    block('Bloqueado: git es de Zoel. Los agentes no hacen add, commit ni push; proponé el commit en el reporte y Zoel lo hace manualmente.');
  }
  if (/\bgit\s+(reset\s+--hard|clean\s+-\w*f|rebase\b|commit\s+[^\n]*--amend|checkout\s+--\s|restore\s)/.test(cmd)) {
    block('Bloqueado: comando de git que descarta cambios o reescribe historia. Consultá a Zoel.');
  }
  if (/\.env(?!\.example)\b/.test(cmd) && /\b(cat|type|more|less|head|tail|Get-Content|gc|grep|findstr|sed|awk)\b/.test(cmd)) {
    block('Bloqueado: no se leen archivos .env (secretos).');
  }
  if (agent === 'code-reviewer') {
    const readOnly =
      /^(git\s+(diff|status|log|show)\b|npm\s+(run\s+(lint|typecheck|test)\b|test\b)|npx\s+(jest|eslint|tsc|ui5lint)\b)/.test(cmd) &&
      !/[;&|>`]|\$\(/.test(cmd.replace(/2>&1/g, ''));
    if (!readOnly) {
      block('Bloqueado: code-reviewer solo puede correr git diff/status/log/show y npm run lint/typecheck/test.');
    }
  }
}

process.exit(0);
