# Etapa 3: App de facturas

## Objetivo y entregable (spec sección 12)

**Entregable:** List Report y Object Page con adjuntos.
**Criterio de terminado:** Carga y consulta de facturas desde la UI.

Alcance: app Fiori Elements OData V4 `app/invoices` (Gestión de facturas, spec 6.2 y 8.2) sobre `InvoiceService`:
List Report con filtros y estado con semantic colors, Object Page con cabecera, importes, adjuntos (carga y descarga),
resultados de extracción (solo lectura), tareas de aprobación e historial (solo lectura), y la preparación para
Work Zone (intent `SupplierInvoice-manage`, `sap.cloud`). Más los ajustes mínimos de backend que la UI necesita:
validación de adjuntos y criticality del estado.

**Fuera de alcance:** extracción y las acciones `process` / `confirmExtraction` / `retry` (etapa 4; siguen devolviendo 501
y **no se muestran** en la UI), validaciones de Argentina y S/4 (etapa 5), eventos, historial escrito por el proceso,
apps de aprobaciones y reglas (etapas 6 y 7), `approuter` y `mta.yaml` (etapa 7).

## Decisión ya tomada (Zoel, 2026-12-17)

Adjuntos **nativos, sin draft y sin dependencias nuevas**: se mantiene el modelo de la etapa 1 (`InvoiceAttachments` con
`LargeBinary` + `@Core.MediaType`, ADR-0009) e `Invoices` sin `@odata.draft.enabled`, de modo que los 82 tests de servicio
de la etapa 1 no cambian. La carga va por anotaciones. Si el control de carga no rinde en la tabla editable, fallback
acotado: un fragmento custom mínimo con `sap.m.upload.UploadSet`, justificado en el reporte (ADR-0002 lo permite si una
anotación no alcanza).

## Criterio de terminado + DoD (CLAUDE.md)

- Desde la UI (`cds watch`, usuario `clerk`): crear una factura, adjuntar un PDF/PNG/JPG, verla en la lista y abrirla en la
  Object Page con el adjunto descargable. Los datos de prueba existentes se ven con su estado en colores.
- `npm run lint`, `npm run typecheck` y `npm test` en verde (los 1001 tests previos siguen pasando).
- UI5 linter y validación del manifest sin errores.
- Tests nuevos para todo comportamiento nuevo (validación de adjuntos, criticality, manifest/i18n de la app).
- Review sin hallazgos bloqueantes.
- `PROGRESS.md` actualizado; ADR nuevo si se toma una decisión de arquitectura (p. ej. si hace falta el fallback custom).

## Tareas

### 1. Backend de adjuntos y criticality (cap-developer)

- **Spec:** 2.4, 2.5, 6.1, 6.2, 8.1, 9; ADR-0009; `.claude/rules/cap.md`, `seguridad.md` (validar archivos subidos).
- **Antes de escribir:** leer la guía de CAP "Serving Media Data" (https://cap.cloud.sap/docs/guides/services/media-data)
  y verificar en `node_modules/@sap/cds` cómo llega `content` en un `PUT` (stream) a un handler y quién escribe `mediaType`
  y `fileName`. `cds-mcp` está caído: dejar marcado como supuesto lo que se verifique solo por ejecución.
- **Archivos esperados:**
  - `srv/domain/attachments/attachment-rules.ts`: regla pura `validateAttachment({ mediaType, size, header })`
    (tipo permitido PDF/PNG/JPG, tamaño máximo, firma de bytes: `%PDF`, `\x89PNG`, `\xFF\xD8\xFF`). Sin CAP ni I/O.
    El límite de tamaño es una constante nombrada y documentada (supuesto S2).
  - `srv/services/invoice-service.ts` (+ `.cds` si hace falta): handler que valida la carga con la regla de dominio,
    calcula `fileSize` en el servidor (el cliente no lo define) y rechaza con mensajes i18n (`srv/services/_i18n/`, en y es).
  - `srv/services/invoice-service.cds`: elemento calculado `statusCriticality : Integer` en la proyección de `Invoices`
    (CASE sobre `status`: Approved → 3, Rejected/Observed/ExtractionFailed → 1, NeedsReview/Extracting → 2,
    InApproval/Uploaded/Extracted/Validated → 0 o 5 según defina el fiori-developer con la guía SAP; sin cambiar `db/`).
    `@readonly` en `fileSize` y `mediaType` si el servidor los fija; `@Core.AcceptableMediaTypes` en `content`.
  - Si hace falta ajustar el límite del body parser de CAP para la carga, hacerlo en `package.json` > `cds.server`
    documentándolo (no por `if (env)`).
- **Aceptación:** `PUT /odata/v4/invoice/InvoiceAttachments(<id>)/content` acepta PDF/PNG/JPG válidos, rechaza con 4xx y
  mensaje i18n un tipo no permitido, una firma que no coincide con el tipo declarado y un archivo mayor al límite;
  `GET .../content` devuelve los bytes con su `Content-Type`; `statusCriticality` viene en el `$metadata` y en las lecturas;
  una factura se crea sin campos de cabecera (los completa la extracción en la etapa 4) y queda en `Uploaded`;
  la restricción `@requires: 'InvoiceClerk'` se mantiene; `typecheck` y los tests previos en verde.
- **Dependencias:** ninguna.

### 2. App Fiori Elements `invoices` (fiori-developer)

- **Spec:** 2.3, 2.5, 6.2, 8.2; ADR-0002; `.claude/rules/fiori.md`.
- **Antes de escribir:** `ui5-mcp` `get_guidelines` (ya consultadas por el orquestador, volver a pedirlas) y `get_api_reference`;
  `fiori-mcp` si está disponible (hoy no está expuesto en esta sesión: marcar como supuesto lo no verificado por MCP).
- **Archivos esperados:**
  - `app/invoices/webapp/manifest.json`, `Component.js`, `index.html` (ComponentSupport, sin script inline),
    `i18n/i18n.properties` y `i18n_es.properties`, `ui5.yaml` mínimo (para linter y herramientas).
  - `app/invoices/annotations.cds` (+ `app/index.cds` con `using from './invoices/annotations'`): `@UI.SelectionFields`,
    `@UI.LineItem` (CUIT, razón social, tipo, número, fecha, total con moneda, estado con criticality), `@UI.HeaderInfo`,
    `@UI.Facets` (datos generales, importes, adjuntos, extracción, tareas de aprobación, historial),
    `@Measures.ISOCurrency` en importes, `@UI.PresentationVariant` ordenado por fecha descendente.
  - Tablas de extracción, aprobación e historial en solo lectura; el campo `confidence` visible junto al valor.
  - Adjuntos: tabla editable con control de carga por anotaciones y descarga del archivo; fallback acotado según la decisión tomada.
- **Reglas:** todos los textos por i18n (en/es); `manifest.json` con `sap.app.dataSources` apuntando a `/odata/v4/invoice/`,
  `crossNavigation.inbounds` con `SupplierInvoice-manage` y `sap.cloud` con `public: true` y servicio común (spec 8.2);
  las acciones `process`, `confirmExtraction` y `retry` **no aparecen** en la UI; sin APIs deprecadas.
- **Aceptación:** `run_manifest_validation` y `run_ui5_linter` sin errores; la app se sirve desde `cds watch` y aparece en la
  página inicial de CAP; el List Report muestra las 8 facturas de prueba con su estado en color; la Object Page abre cada una;
  se puede crear una factura y adjuntar un archivo. Lo que no pueda verificarse sin navegador se lista para validación manual de Zoel.
- **Dependencias:** tarea 1 (criticality y validación de adjuntos).

### 3. Tests (qa-tester)

- **Spec:** 9; `.claude/rules/testing.md`.
- **Archivos:** `test/service/invoice-attachments.test.ts`, `test/domain/attachment-rules.test.ts`,
  `test/ui/invoices-app.test.ts` (manifest, i18n, anotaciones); fixtures de archivos mínimos ficticios en `test/fixtures/`.
- **Cobertura mínima:**
  - Dominio: PDF/PNG/JPG válidos, firma que no coincide, tipo no permitido, tamaño en el borde (límite y límite + 1), archivo vacío.
  - Servicio: carga y descarga de cada tipo (bytes idénticos y `Content-Type`), `fileSize` fijado por el servidor aunque el
    cliente envíe otro, rechazo de tipo, firma y tamaño, 403 para un usuario sin `InvoiceClerk` y 401 anónimo,
    `$expand=attachments`, creación de factura sin cabecera (`Uploaded`), duplicado sigue dando 409,
    `statusCriticality` para los 10 estados.
  - App: `manifest.json` válido (dataSource, intent `SupplierInvoice-manage`, `sap.cloud`), mismas claves en `i18n.properties` e
    `i18n_es.properties`, claves usadas en el manifest y las anotaciones que existen, `@UI.LineItem` y `@UI.Facets` presentes en el modelo compilado.
- **Aceptación:** suite en verde, sin red y determinística. No modifica código productivo: las fallas se reportan con causa raíz.
- **Dependencias:** tareas 1 y 2.

### 4. Review (code-reviewer)

Revisión de solo lectura contra `CLAUDE.md`, reglas, spec y ADRs: seguridad de la carga (límites, firma, nada de ejecutar
contenido), `@requires` intacto, i18n completo, sin textos hardcodeados, manifest y Work Zone según 8.2, sin cambios en `db/` ni `docs/spec/`.

## Cambios respecto del plan (registrados al cierre)

- **R2 se materializó:** sin draft, Fiori Elements no genera Create/Edit/Delete ni el control de carga, por lo que se usaron
  3 acciones custom por manifest (`ext/`), con `FileUploader` y protocolo POST + PUT (ADR-0013).
- **Cierre del review (1 ciclo):** `ApprovalTasks` pasó a `@readonly` en `InvoiceService` y se bloquea la escritura anidada
  (deep insert/update) de `approvalTasks` e `history` (400 `NESTED_ENTITY_READ_ONLY`); log en el rollback del cliente y
  `encodeURIComponent` en las URLs.

## Dependencias npm nuevas

**Ninguna.** Una app Fiori Elements sin código TypeScript se sirve estática desde `app/` con `cds watch`, por lo que no hace falta
`cds-plugin-ui5` (las guías de `ui5-mcp` lo piden para proyectos UI5 con build propio). Si el fiori-developer encuentra que sí es
necesaria, lo propone antes de instalar (`npm install` pide confirmación).

## Riesgos y supuestos

- **R1. `cds-mcp` caído y `fiori-mcp` no disponible.** Lo no verificado contra la doc oficial se marca como supuesto en los reportes
  (la guía de media data de capire se lee vía web).
- **R2. Carga en Object Page sin draft.** Fiori Elements V4 genera un control de carga para un `Edm.Stream`, pero no está
  confirmado que lo haga en las filas de una tabla en modo creación sin draft (el stream se sube con un `PUT` posterior al
  alta del padre). Si falla, fallback: crear primero la factura y adjuntar después, o el fragmento `UploadSet` descrito arriba.
  Cualquiera de los dos se documenta en el reporte (y en un ADR si hay código custom).
- **R3. Verificación visual limitada.** No hay un navegador automatizado asegurado en esta sesión; lo que el linter, el
  manifest y los tests no cubran queda como checklist de validación manual para Zoel.
- **R4. `mediaType` y `fileName` del adjunto.** Hay que confirmar quién los completa en una carga por stream (cliente o runtime);
  si no los completa el runtime, el handler los toma de los encabezados de la carga.
- **R5. Límite del body parser.** Puede rechazar archivos grandes antes de llegar al handler; se verifica por ejecución.
- **S1.** Las acciones de la etapa 4 no se muestran en la UI (un botón que devuelve 501 sería un defecto de demo).
- **S2 (a validar por Zoel).** Límite de tamaño por adjunto: **10 MB** como constante. La spec no define el límite; si se prefiere
  configurable, pasa a `Parameters` (ADR-0011) en una etapa posterior.
- **S3.** El historial no lo escribe nadie todavía (lo hace el proceso de las etapas 4 a 6): para facturas nuevas la pestaña
  de historial queda vacía; las de prueba traen historial por CSV.
- **S4.** `statusCriticality` es un elemento calculado de la proyección del servicio (no cambia `db/` ni la base).
