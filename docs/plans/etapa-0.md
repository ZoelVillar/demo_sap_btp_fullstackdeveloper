# Etapa 0: Setup

## Objetivo y entregable (spec sección 12)

**Entregable:** Proyecto CAP con TypeScript, linters, CLAUDE.md, agentes y hooks.
**Criterio de terminado:** El proyecto levanta y los hooks se ejecutan.

El sistema de agentes (`CLAUDE.md`, `.claude/`, `.mcp.json`, `docs/`) ya existe (commit `94fba1d`). Esta etapa
inicializa el proyecto CAP en sí: `package.json`, TypeScript, linters, Jest y los scripts mínimos, de forma
que `cds watch` levante un servicio trivial y la suite de calidad (`lint`, `typecheck`, `test`) corra en verde.

## Criterio de terminado + DoD (CLAUDE.md)

- El proyecto levanta (`cds watch` sirve un servicio sin error) y los hooks (`guard.mjs`, `quality-gate.mjs`,
  `post-edit.mjs`, `session-context.mjs`) se ejecutan sin romperse con la estructura nueva.
- `npm run lint`, `npm run typecheck` y `npm test` en verde.
- Test nuevo (smoke) para el comportamiento nuevo (el servicio arranca y responde).
- Review sin hallazgos bloqueantes.
- `PROGRESS.md` actualizado. No se anticipa ADR nuevo (ADR-0001 ya cubre CAP + TypeScript); si surge una decisión
  no cubierta (p. ej. versión de ESLint flat config vs. legacy), se documenta.

## Tareas

### 1. Inicializar el proyecto CAP con TypeScript (cap-developer)

- **Secciones de spec:** 4.1, 4.5 (tabla de profiles), 12 (fila etapa 0); ADR-0001.
- **Antes de escribir config:** consultar `cds-mcp` (`search_docs`) para los comandos y la estructura
  recomendada de un proyecto CAP con TypeScript (`cds-typer`, layout de `package.json`, `.cdsrc.json` vs.
  sección `cds` en `package.json`).
- **Archivos esperados:**
  - `package.json` (scripts `watch`, `test`, `lint`, `typecheck`, `build`; sección `cds` con profiles
    `development`, `test`, `production` como placeholders vacíos — los adaptadores reales se cablean en
    etapas 2+).
  - `tsconfig.json` (target/module acordes a Node 22, `strict: true`).
  - `db/schema.cds` mínimo (puede estar vacío o con un comentario) y `db/data/.gitkeep`.
  - `srv/services/` con un servicio trivial de humo (p. ej. una entidad o endpoint que demuestre que CAP
    levanta) — sin lógica de negocio real; eso empieza en la etapa 1. (`srv/services/` y no `srv/service.cds`
    suelto, para seguir la estructura objetivo de `CLAUDE.md` y `.claude/rules/arquitectura.md`; como el
    descubrimiento de modelos de CAP no es recursivo, `srv/service.cds` queda como punto de entrada que hace
    `using from './services/<archivo>'`.)
  - `.cdsrc.json` o equivalente si `cds-mcp` lo recomienda.
  - `eslint.config.mjs` (flat config) + `.prettierrc` + `.prettierignore`.
  - `jest.config.ts` o `jest.config.js` apuntando a `test/`.
  - Carpetas vacías con `.gitkeep` donde falten: `srv/domain/`, `srv/ports/`, `srv/adapters/`, `srv/external/`,
    `app/`, `test/contract/`, `test/domain/`, `test/service/`, `test/fixtures/`.
- **Criterio de aceptación:** `npx cds watch` arranca sin error (puede detenerse manualmente); `npm run
  typecheck` y `npm run lint` corren (aunque sea sobre poco código) sin errores de configuración.
- **Dependencias:** ninguna de otras tareas.

### 2. Documentar comandos en CLAUDE.md (cap-developer, al cerrar la tarea 1)

- Actualizar la sección "## Comandos" de `CLAUDE.md` con los scripts reales (`npm run watch`, `npm test`,
  `npm run lint`, `npm run typecheck`; `npm run build` queda documentado como pendiente hasta la etapa 7/MTA).
- **Criterio de aceptación:** la sección ya no dice "Se definen en la etapa 0"; lista los comandos reales.
- **Dependencias:** tarea 1.

### 3. Test de humo (qa-tester)

- **Secciones de spec:** 12 (criterio "el proyecto levanta"); regla `testing.md`.
- **Archivo esperado:** `test/service/smoke.test.ts` usando `cds.test` para levantar el servicio de la tarea 1
  y verificar que responde (p. ej. metadata OData 200 OK).
- **Criterio de aceptación:** `npm test` ejecuta este test y pasa.
- **Dependencias:** tarea 1.

## Dependencias npm nuevas propuestas

Ninguna dependencia existe hoy (no hay `package.json`). Propuesta para la etapa 0 — **requiere confirmación
de Zoel antes de correr `npm install`** (regla de CLAUDE.md):

**Runtime**
- `@sap/cds` — runtime CAP (motivo: ADR-0001).
- `@cap-js/sqlite` — persistencia SQLite para development/test (spec 4.5).

**Dev**
- `@sap/cds-dk` — CLI de CAP (`cds watch`, `cds typer`, etc.), como devDependency para no depender de una
  instalación global.
- `typescript` — ADR-0001.
- `@cap-js/cds-typer` — tipos generados del modelo CDS (ADR-0001, regla `cap.md`).
- `eslint`, `typescript-eslint`, `@eslint/js`, `eslint-config-prettier` — lint (CLAUDE.md DoD).
- `prettier` — formato (CLAUDE.md stack).
- `jest`, `ts-jest`, `@types/jest`, `@types/node` — tests (CLAUDE.md stack, regla `testing.md`).

**Dev (sumadas durante la ejecución de la etapa, aprobadas por Zoel aparte):**
- `tsx` — sin ella, `@sap/cds-dk` no puede ejecutar los handlers `.ts` con `import`/`export`; cae a un
  soporte nativo de Node más limitado (solo `require`/`module.exports`).
- `@cap-js/cds-types` — tipos de la API de `@sap/cds` (`cds.ApplicationService`, `Request`, etc.); sin ella
  `import cds from '@sap/cds'` no tipa nada (TS7016).

- `@cap-js/cds-test` — desde `@sap/cds@10.x`, `cds.test` (el helper que usa la regla `testing.md` para los
  tests de servicio) vive en este paquete separado.

No se agrega aún nada de LLM, S/4 ni UI5: esos puertos y SDKs entran en las etapas 2-5 cuando haya un puerto
que los necesite, con su propia justificación en el plan de esa etapa.

## Riesgos y supuestos

- **Supuesto:** el "servicio trivial de humo" de la tarea 1 no es el modelo de negocio (eso es la etapa 1);
  es solo evidencia de que CAP + TypeScript levantan. Si Zoel prefiere que la etapa 0 no incluya ninguna
  entidad (ni siquiera trivial), se ajusta y el criterio "el proyecto levanta" se prueba solo con `cds watch`
  sin servicio.
- **Supuesto:** ESLint flat config (`eslint.config.mjs`) en vez de `.eslintrc`, por ser el formato actual de
  ESLint 9. Se verifica con `cds-mcp`/doc oficial si CAP recomienda otra cosa.
- **Riesgo:** versiones de `@sap/cds`/`@sap/cds-dk` incompatibles entre sí o con Node 22 — se fija a las
  últimas versiones estables compatibles y se documenta la versión elegida en el reporte.
- **Riesgo:** los hooks (`guard.mjs`, `quality-gate.mjs`) asumen rutas (`db/`, `srv/`, `app/`, `test/`,
  `package.json`) que esta etapa crea por primera vez; hay que verificar que no se rompan al correr con
  `node_modules` presente.
