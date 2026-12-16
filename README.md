# Demo Fullstack SAP BTP: recepción inteligente de facturas de proveedores

Demo técnica para KPMG Argentina. Aplicación SAP CAP (Node.js + TypeScript) y SAP Fiori Elements que recibe
facturas de proveedores, extrae sus datos con IA, las valida contra reglas de Argentina y contra el maestro de
proveedores de S/4HANA, y las deriva a aprobación según una regla configurable.

- **Especificación (fuente de verdad):** [`docs/spec/especificacion.md`](docs/spec/especificacion.md) (y el Word original en la misma carpeta).
- **Decisiones de arquitectura:** [`docs/decisions/`](docs/decisions/README.md).
- **Estado:** [`docs/progress/PROGRESS.md`](docs/progress/PROGRESS.md).

## Desarrollo asistido por IA

El proyecto se construye con Claude Code y un equipo de agentes especializados, siguiendo la sección 11 de la spec.

```text
Zoel (Tech Lead) ── spec + CLAUDE.md
   │  /etapa N
   ▼
Orquestador (sesión principal) ── plan en docs/plans/etapa-N.md
   ├─► cap-developer     (CAP, dominio, puertos, adaptadores)   + cds-mcp
   ├─► fiori-developer   (Fiori Elements, anotaciones, manifest) + ui5-mcp, fiori-mcp
   ├─► qa-tester         (tests; solo escribe en test/)
   └─► code-reviewer     (solo lectura)
   │  reporte de etapa
   ▼
Zoel revisa ── /aprobar ──► checks + commits propuestos ──► Zoel commitea y hace push
```

### Qué hay en el repo

| Pieza | Ubicación | Para qué |
|---|---|---|
| Contexto del proyecto | `CLAUDE.md` | Rol de cada uno, metodología, stack, arquitectura, convenciones y reglas inviolables. Se carga en cada sesión. |
| Reglas por área | `.claude/rules/` | Arquitectura, CAP, Fiori, testing (se cargan solo al tocar esos archivos), git y seguridad. |
| Agentes | `.claude/agents/` | Definición de rol, proceso, límites y formato de reporte de cada especialista. |
| Comandos | `.claude/skills/` | `/etapa`, `/aprobar`, `/revisar`, `/estado`, `/adr`, `/leccion`. |
| Hooks | `.claude/hooks/` + `.claude/settings.json` | Controles determinísticos (ver abajo). |
| Permisos | `.claude/settings.json` | Qué corre sin preguntar, qué pide confirmación y qué está prohibido. |
| MCP de SAP | `.mcp.json` | CAP (`@cap-js/mcp-server`), UI5 (`@ui5/mcp-server`) y Fiori (`@sap-ux/fiori-mcp-server`). |
| Trazabilidad | `docs/decisions/`, `docs/plans/`, `docs/progress/` | ADRs, planes por etapa, estado y lecciones aprendidas. |

### Hooks (controles que no dependen de que el modelo "se acuerde")

| Hook | Evento | Qué hace |
|---|---|---|
| `session-context.mjs` | SessionStart (inicio, resume, compactación) | Inyecta la metodología y el estado actual del proyecto. |
| `guard.mjs` | PreToolUse | Bloquea editar `docs/spec/`, `.env`, `.git`, `node_modules` y `package-lock.json`; bloquea `git add`, `commit`, `push` y comandos que reescriben historia (git es manual); limita a `qa-tester` a `test/` y deja a `code-reviewer` en solo lectura. |
| `post-edit.mjs` | PostToolUse (Edit/Write) | Feedback inmediato: JSON válido, ESLint en TS/JS y compilación de CDS. |
| `quality-gate.mjs` | Stop | Si hay cambios sin commitear en `db/`, `srv/`, `app/` o `test/`, corre `typecheck` y `test`; si fallan, el agente sigue corrigiendo. |

Para saltear el quality gate temporalmente: definí la variable de entorno `CLAUDE_SKIP_QUALITY_GATE=1` antes de abrir Claude Code.

## Metodología de AI Engineering aplicada

1. **Spec-driven:** la especificación y los ADRs definen qué se construye; los agentes no inventan alcance.
2. **Context engineering:** `CLAUDE.md` corto y estable, reglas que se cargan solo cuando aplican, y cada agente lee
   únicamente las secciones de la spec que su tarea necesita.
3. **Separación de responsabilidades:** quien escribe el código no es quien lo valida (QA y reviewer independientes).
4. **Guardrails en dos capas:** instrucciones (probabilísticas) + hooks y permisos (determinísticos).
5. **Fuentes oficiales:** los agentes verifican APIs en los MCP de SAP en lugar de escribir de memoria.
6. **Quality gates:** lint, typecheck y tests automáticos; review con severidades; definición de terminado por etapa.
7. **Human in the loop:** aprobación por etapa; los commits y el push los hace Zoel manualmente después de revisar.
8. **Mejora continua:** cada corrección se registra con `/leccion` y se convierte en una regla, un cambio de agente o un hook.
9. **Trazabilidad:** plan por etapa, ADRs y un commit por etapa con Conventional Commits, hecho por Zoel.

## Puesta en marcha

### Requisitos

- Windows con [Git for Windows](https://git-scm.com/downloads/win) (Claude Code usa Git Bash para el Bash tool).
- Node.js 22 LTS o superior y npm.
- Claude Code instalado y con sesión iniciada.
- API key de Anthropic (u otro proveedor) para la extracción con LLM, a partir de la etapa 4.
- API key del [SAP Business Accelerator Hub](https://api.sap.com) para el sandbox de S/4HANA, a partir de la etapa 5.

### Primeros pasos

1. Copiá `.env.example` a `.env` (las claves se completan cuando lleguen sus etapas).
2. Abrí una terminal en la carpeta del proyecto y ejecutá `claude`.
3. La primera vez, Claude Code pide confiar en la carpeta, aprobar los hooks y aprobar los servidores MCP de `.mcp.json`: aceptalos.
4. Verificá: `/agents` (deben aparecer los 4 agentes), `/mcp` (3 servidores conectados) y `/estado`.
5. Arrancá con `/etapa 0`.

### Ciclo de trabajo

| Paso | Comando | Resultado |
|---|---|---|
| Ver dónde estamos | `/estado` | Etapa actual, pendientes y próximo paso |
| Ejecutar una etapa | `/etapa <N>` | Plan, desarrollo, QA, review y reporte. Se detiene antes de commitear |
| Pedir una revisión puntual | `/revisar [foco]` | Review de solo lectura de los cambios actuales |
| Aprobar la etapa | `/aprobar [comentario]` | Checks finales, progreso actualizado y commits propuestos con los comandos listos para que los ejecutes vos |
| Registrar una corrección | `/leccion <texto>` | Lección + propuesta de regla para que no se repita |
| Registrar una decisión | `/adr <título>` | ADR nuevo a partir de la plantilla |

### Consejos de uso (plan Pro)

- Una etapa por sesión: después de `/aprobar` y de tu commit y push, usá `/clear` antes de la siguiente etapa. El hook de inicio
  vuelve a cargar el estado del proyecto.
- Los subagentes usan Sonnet para equilibrar calidad y consumo.
- Si una etapa es grande, pedile al orquestador que la divida en dos tandas.
