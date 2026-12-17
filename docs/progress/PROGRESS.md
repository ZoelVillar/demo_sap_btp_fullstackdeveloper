# Estado del proyecto

**Etapa actual:** 3 (App de facturas) · **Estado:** Pendiente
**Próximo comando:** `/etapa 3`

| Etapa | Entregable (spec sección 12) | Estado | Fecha |
|---|---|---|---|
| 0. Setup | Proyecto CAP con TypeScript, linters, CLAUDE.md, agentes y hooks | Completada: CAP + TypeScript levanta, lint/typecheck/tests (3) en verde | 2026-12-17 |
| 1. Modelo y servicios | Entidades, servicios OData y roles con usuarios simulados | Completada: 3 servicios OData con roles simulados y restricción por instancia, 82/82 tests, lint/typecheck verdes | 2026-12-17 |
| 2. Puertos y mocks | Contratos TypeScript, implementaciones de test y tests de contrato | Completada: 5 puertos con dobles de test, política con proveedor nuevo primero y falla cerrada, 1001/1001 tests (15 suites), lint/typecheck verdes; ADR-0012 propuesto | 2026-12-17 |
| 3. App de facturas | List Report y Object Page con adjuntos | Pendiente | |
| 4. Extracción | Adaptador LLM, factory de proveedores y revisión manual | Pendiente | |
| 5. Validaciones y S/4 | Reglas de Argentina e integración con el sandbox de S/4HANA | Pendiente | |
| 6. Aprobación y eventos | Eventos, tabla de decisión, workflow local y bandeja | Pendiente | |
| 7. Preparación BTP | mta.yaml, xs-security.json, approuter, intents y profile production | Pendiente | |
| 8. Cierre | README, guion de la demo y revisión final | Pendiente | |

Estados posibles: Pendiente · En curso · Lista para aprobación · Completada.

## Notas de la etapa 0

El sistema de agentes (CLAUDE.md, `.claude/`, `.mcp.json`, docs) ya está creado. La etapa 0 consiste en
inicializar el proyecto CAP con TypeScript, ESLint, Prettier, Jest, los scripts `watch`, `test`, `lint`,
`typecheck` y documentarlos en la sección "Comandos" de CLAUDE.md.

## Pendientes abiertos

- Cada `.cds` nuevo en `srv/services/` se referencia desde `srv/service.cds`.
- Etapa 1: `cds-mcp` `search_docs` caído; sintaxis verificada por ejecución y lectura de `node_modules/@sap/cds`, no contra capire (`@assert.unique`, `@assert.range`, mocked users, `imports`, `db.data`).
- Etapa 7: confirmar que `cds build` para HDI respeta `db.data` (datos de prueba en `test/data`, fuera de producción) y que production exige binding XSUAA/IAS (plan, R3 y R4).
- Etapa 4/5: `confidence` y `manuallyCorrected` son editables por el clerk; restringir cuando haya lógica.
- Verificar contra la documentación de CAP lo resuelto sin `cds-mcp` (caído durante la etapa).
- `npm audit`: 21 vulnerabilidades (18 moderadas, 3 altas); el arreglo forzado cambia `@sap/cds-dk` de forma incompatible.

- Etapa 2: `cds-mcp` sigue caído; `cds.requires.<Puerto>.impl` con prefijo `./` (relativo a la raíz del proyecto) está en la doc oficial (cds-connect, `cds.requires.<srv>.impl`); que la clase sea una subclase de `cds.Service`, el `export default` y el merge de `cds.requires` por profile no figuran en esa página y se verificaron solo leyendo `node_modules/@sap/cds/lib/srv/factory.js` y por ejecución (ADR-0012, plan R1).
- Etapa 4: `LlmProvider` de `development` será un envoltorio que delega en el factory (ADR-0005); evaluar un helper tipado de producción para `cds.connect.to` (hoy la conversión `as unknown as Port` vive en `test/fixtures/cap-port.ts`). Las lecturas de variables de entorno (credenciales) deben ir en un módulo de configuración con allowlist (política aceptada por Zoel, ADR-0012). Al crear `srv/config/`, agregar al test de arquitectura la regla "domain y ports no importan `srv/config`".
- Etapa 6: `ApprovalPolicy` está registrada a nivel raíz (todos los profiles, incluido production) con la tabla de ejemplo embebida: reemplazarla por la lectura de `ApprovalRules`. El servicio debe traducir `NoApplicableRule` a factura Observada con motivo; `AdminService` debería validar que la tabla no deje huecos y que exista siempre una regla `NewSupplier` vigente con nivel SENIOR (segunda capa: la política ya falla cerrado con `NoApplicableRule` si un proveedor nuevo no tiene regla `NewSupplier` vigente, ADR-0012).
- Etapa 7: verificar que los `impl` sin extensión (`./srv/...`) resuelven tras `cds build` con TypeScript, y que `cds build` / `cds add mta` ignoran las entradas de `cds.requires` sin `kind`.
- Entorno: el hook `quality-gate` lanza `npm test` con la unidad en minúscula (`f:/...`), lo que rompía todas las suites con `cds.test` (401). Se corrige con `test/fixtures/normalize-cwd.ts` (`setupFiles` de Jest). Si reaparece en otra herramienta, revisar el directorio de trabajo.

## Hallazgos de review sin resolver

- Menor: algunas aserciones de los contratos son condicionales (`if (usage !== undefined)`); aceptable, reforzar si se puede.
- Menor: falta un test que proteja `test/fixtures/normalize-cwd.ts` (si se rompe, vuelven los 401 en las suites con `cds.test`).
- Menor: `timeZone` null explícito en `RuleTableApprovalPolicy` lanza `RangeError` pero no tiene test.

- Menor: los scripts `format` / `format:check` existen pero están acotados a `srv/**/*.ts`, `test/**/*.ts` y `*.{js,mjs,json}`. `prettier --check .` marca 23 archivos de etapas previas (`.claude/**`, `docs/**` incluida `docs/spec/`, `README.md`, 3 hooks `.mjs`); no se tocaron (`docs/spec/` es de solo lectura).
