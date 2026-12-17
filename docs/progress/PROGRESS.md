# Estado del proyecto

**Etapa actual:** 4 (Extracción) · **Estado:** Pendiente
**Próximo comando:** `/etapa 4` (incluir los obligatorios de "Pendientes abiertos"); etapa 3 cerrada, plan en `docs/plans/etapa-3.md`

| Etapa | Entregable (spec sección 12) | Estado | Fecha |
|---|---|---|---|
| 0. Setup | Proyecto CAP con TypeScript, linters, CLAUDE.md, agentes y hooks | Completada: CAP + TypeScript levanta, lint/typecheck/tests (3) en verde | 2026-12-17 |
| 1. Modelo y servicios | Entidades, servicios OData y roles con usuarios simulados | Completada: 3 servicios OData con roles simulados y restricción por instancia, 82/82 tests, lint/typecheck verdes | 2026-12-17 |
| 2. Puertos y mocks | Contratos TypeScript, implementaciones de test y tests de contrato | Completada: 5 puertos con dobles de test, política con proveedor nuevo primero y falla cerrada, 1001/1001 tests (15 suites), lint/typecheck verdes; ADR-0012 propuesto | 2026-12-17 |
| 3. App de facturas | List Report y Object Page con adjuntos | Completada: app `invoices` (List Report + Object Page), carga con acciones custom sin draft (ADR-0013 propuesto), validación de adjuntos en el servidor, 1284/1284 tests (20 suites), lint/typecheck verdes; validación visual manual de Zoel pendiente (ver pendientes) | 2026-12-17 |
| 4. Extracción | Adaptador LLM, factory de proveedores y revisión manual | Pendiente (con 4 obligatorios heredados de la etapa 3, ver pendientes) | |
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

- Etapa 3: `cds-mcp` caído y `fiori-mcp` no expuesto; lo de adjuntos (el runtime copia el `Content-Type` del PUT a `mediaType`, `@readonly` en `fileSize` no impide que el servidor lo escriba, `Core.AcceptableMediaTypes`) se verificó por ejecución y leyendo `node_modules/@sap/cds`, no contra capire.
- Etapa 3: validar a mano en navegador (`npm run watch`, `http://localhost:4004/invoices/webapp/index.html`, usuario `clerk`): carga de PDF/PNG/JPG, rechazo de `.txt` y de archivo > 10 MB, descarga, "Agregar/Eliminar adjunto", colores de estado, idioma es/en. Reiniciar el servidor (el 4004 en marcha tiene el modelo viejo).
- Etapa 3: supuesto S2, límite de 10 MB por adjunto (constante `MAX_ATTACHMENT_SIZE_BYTES`); la spec no lo define.
- **Etapa 4, OBLIGATORIOS del plan** (decisión de Zoel, 2026-12-17; el plan `docs/plans/etapa-4.md` debe incluirlos como tareas con criterio de aceptación):
  1. Restringir el `DELETE` de `Invoices` por estado (hoy se permite en cualquier estado; `UI.DeleteHidden` es solo una pista de UI), con test de servicio.
  2. `ExtractionResults` de solo lectura para el clerk en `InvoiceService`: la corrección manual pasa solo por `confirmExtraction` (marca `manuallyCorrected` y deja historial). Sin draft no hay modo edición en la Object Page (ADR-0013), así que la UI de corrección necesita esa acción o una acción custom. Con test de servicio.
  3. Textos traducidos para el estado de la factura en lista, cabecera y filtro (hoy se ve el código crudo, p. ej. `InApproval`): code list `InvoiceStatuses` con textos i18n en/es y `@Common.Text`; toca `db/`, posible ADR corto.
  4. Título legible en facturas nuevas (hoy una factura recién cargada se ve como "Objeto sin nombre" hasta que la extracción completa `issuerName`).
- Etapa 4 (menor): `PATCH mediaType: null` en un adjunto se acepta y deja una fila sin tipo ni contenido (residual no explotable, documentado en test).
- Etapa 7: el `AttachmentApi.js` pide el token CSRF con `model.getHttpHeaders()`, que puede no traerlo en la primera escritura de la sesión; con el approuter (que valida CSRF) habría que pedirlo explícitamente (`GET` con `X-CSRF-Token: Fetch`). Verificar también el trato de claves NULL en el índice único `duplicateKey` en HANA, el tamaño de `LargeBinary` y el límite del body parser detrás del approuter.
- Etapa 3: mapeo de criticality: `Validated` pasó a 5 (azul, información) por pedido de Zoel, para distinguirlo de `Approved` (3, verde). Zoel valida el resto de los colores en la UI.

## Hallazgos de review sin resolver

- Menor (etapa 3): `index.html` standalone con `<title>` y `lang` fijos y dependencia del CDN `ui5.sap.com`; `FileUploader` del diálogo sin `Label`/`ariaLabelledBy`; el `fetch` de carga sin timeout ni `AbortController`; el límite del body JSON (100 kb) depende del default de CAP, sin config explícita; el `readCapped` lee el stream antes de validar el tipo (aceptable).
- Menor (etapa 3): `ext/AttachmentApi.js` y `ext/InvoiceActions.js` sin tests de comportamiento (solo chequeos estáticos en `test/ui`); se recomienda testear `AttachmentApi.js` con `fetch` mockeado y un shim de `sap.ui.define`.
- Los cambios de proceso en `CLAUDE.md` y `.claude/skills/etapa/SKILL.md` (1 ciclo de QA y de review) son ajenos a la etapa 3: conviene commitearlos aparte.

- Menor: algunas aserciones de los contratos son condicionales (`if (usage !== undefined)`); aceptable, reforzar si se puede.
- Menor: falta un test que proteja `test/fixtures/normalize-cwd.ts` (si se rompe, vuelven los 401 en las suites con `cds.test`).
- Menor: `timeZone` null explícito en `RuleTableApprovalPolicy` lanza `RangeError` pero no tiene test.

- Menor: los scripts `format` / `format:check` existen pero están acotados a `srv/**/*.ts`, `test/**/*.ts` y `*.{js,mjs,json}`. `prettier --check .` marca 23 archivos de etapas previas (`.claude/**`, `docs/**` incluida `docs/spec/`, `README.md`, 3 hooks `.mjs`); no se tocaron (`docs/spec/` es de solo lectura).
