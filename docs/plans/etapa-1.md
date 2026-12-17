# Etapa 1: Modelo y servicios

## Objetivo y entregable (spec sección 12)

**Entregable:** Entidades, servicios OData y roles con usuarios simulados.
**Criterio de terminado:** Servicios expuestos y restricciones probadas.

Alcance: solo estructura de datos, servicios, autorización y datos de prueba. **Sin lógica de negocio**
(extracción, validaciones, decisión, workflow y eventos son de las etapas 2 a 6). Las acciones de
`InvoiceService` (Procesar, Confirmar extracción, Reintentar) y de `ApprovalService` (Aprobar, Rechazar) se
**declaran** y quedan como stubs que responden `501` con mensaje claro; su implementación llega en etapas 4 y 6.

## Criterio de terminado + DoD (CLAUDE.md)

- Los tres servicios (`InvoiceService`, `ApprovalService`, `AdminService`) exponen `$metadata` y sus entidades.
- Restricciones por rol y por instancia probadas con tests de servicio (permitido y denegado por cada rol).
- `npm run lint`, `npm run typecheck`, `npm test` en verde.
- Tests nuevos para todo el comportamiento nuevo. No hay puertos tocados (no aplican tests de contrato).
- Review sin hallazgos bloqueantes.
- `PROGRESS.md` actualizado; ADR solo si se toma una decisión de arquitectura no cubierta.

## Tareas

### 1. Modelo de datos (cap-developer)

- **Spec:** 2.4, 2.5, 6.1; ADR-0009.
- **Antes:** consultar `cds-mcp` (`search_docs`, `search_model`) para aspectos `cuid`/`managed`, enums, composiciones,
  `@Core.MediaType` y adjuntos en base.
- **Archivos:** `db/schema.cds` (o `db/*.cds` referenciados desde él), reemplazando el placeholder de la etapa 0.
- **Contenido:** `Invoices`, `InvoiceAttachments`, `ExtractionResults`, `ApprovalTasks`, `ApprovalRules`,
  `InvoiceHistory`, todas con `cuid` y `managed`, namespace `kpmg.demo.invoiceintake`.
  - `Invoices`: CUIT y razón social del emisor, tipo (A/B/C), punto de venta (5 dígitos), número (8), fecha, neto, IVA,
    total, moneda (default `ARS`), CAE y vencimiento, estado (enum de 2.5: Cargada, En extracción, Requiere revisión,
    Error de extracción, Extraída, Observada, Validada, En aprobación, Aprobada, Rechazada), nivel de aprobación
    (`AUTO | AREA | SENIOR`), motivo de observación y referencia a factura duplicada.
  - `InvoiceAttachments`: archivo en `LargeBinary` con `mediaType` (PDF/PNG/JPG), nombre y tamaño, compuesto en la factura.
  - `ExtractionResults`: por campo, valor, confianza (0 a 1) y marca de corrección manual.
  - `ApprovalTasks`: nivel, aprobador (id de usuario), estado, decisión, comentario, fechas.
  - `ApprovalRules`: condición, rango de importe (desde/hasta), nivel resultante, prioridad, vigencia (desde/hasta).
  - `InvoiceHistory`: estado, usuario, fecha, evento.
  - Restricción de unicidad de la clave de duplicado (CUIT + tipo + punto de venta + número) como índice/constraint.
- **Aceptación:** `npx cds compile db` sin errores; `cds deploy` crea las tablas en SQLite; tipos generados por cds-typer.
- **Dependencias:** ninguna.

### 2. Servicios OData y autorización (cap-developer)

- **Spec:** 6.2, 8.1; `.claude/rules/seguridad.md`.
- **Archivos:** `srv/services/invoice-service.cds|.ts`, `approval-service.cds|.ts`, `admin-service.cds|.ts`;
  referenciarlos desde `srv/service.cds`; **retirar** `setup-smoke-service.*` y su test (reemplazado por los tests nuevos).
- **Contenido:**
  - `InvoiceService` (`@requires: 'InvoiceClerk'`): `Invoices` (alta, consulta, edición), `InvoiceAttachments`,
    `ExtractionResults`, `InvoiceHistory` (solo lectura); acciones `process`, `confirmExtraction`, `retry` (stubs 501).
  - `ApprovalService` (`@requires: ['InvoiceApprover','InvoiceSeniorApprover']`): `ApprovalTasks` con restricción por
    instancia (cada aprobador ve solo sus tareas; el senior ve todos los niveles); acciones `approve`, `reject`
    (stubs 501). Lectura de facturas relacionadas, solo lectura.
  - `AdminService` (`@requires: 'InvoiceAdmin'`): CRUD de `ApprovalRules` y de los parámetros (ver supuesto S1).
  - Ningún servicio sin `@requires`. Textos de UI y etiquetas vía i18n (`_i18n/`).
  - Generación de tipos: entrada `imports` `#cds-models/*` en `package.json` y paso de generación previo a `typecheck`
    (pendiente heredado de la etapa 0).
- **Aceptación:** `$metadata` de los tres servicios responde 200 con el rol correcto; 401 sin credenciales; 403 con rol incorrecto.
- **Dependencias:** tarea 1.

### 3. Usuarios simulados y datos de prueba (cap-developer)

- **Spec:** 8.1, 6.3 (valores de ejemplo de reglas); CLAUDE.md (datos ficticios).
- **Archivos:** `package.json`/`.cdsrc.json` (`cds.requires.auth` con `kind: mocked` y un usuario por rol),
  `db/data/*.csv`.
- **Contenido:** usuarios `clerk`, `approver`, `senior`, `admin` (más un segundo aprobador de área para probar la restricción
  por instancia), cada uno con su rol; sin credenciales reales. Datos: las 4 reglas de 6.3, facturas ficticias en distintos
  estados (CUIT ficticios con dígito verificador válido), tareas de ambos aprobadores. Los CSV se cargan solo en
  development y test.
- **Aceptación:** `cds watch` levanta con los usuarios; las facturas de prueba son consultables con el rol clerk.
- **Dependencias:** tareas 1 y 2.

### 4. Tests de servicio (qa-tester)

- **Spec:** 6.2, 8.1.
- **Archivos:** `test/service/invoice-service.test.ts`, `approval-service.test.ts`, `admin-service.test.ts`.
- **Cobertura:** por servicio y rol: permitido, 403 con otro rol, 401 anónimo; restricción por instancia (approver A no ve
  tareas de approver B, senior ve todas); alta de factura y de adjunto; clave de duplicado rechazada; acciones stub
  responden 501; ApprovalRules solo editables por admin.
- **Aceptación:** todos en verde con `npm test`; el test smoke de la etapa 0 se reemplaza.
- **Dependencias:** tareas 1 a 3.

### 5. Revisión (code-reviewer) y cierre (orquestador)

- Review contra CLAUDE.md, reglas, spec 6 y 8.1, ADR-0003 y ADR-0009. Cierre con lint, typecheck, tests y PROGRESS.md.

## Dependencias npm nuevas

Ninguna prevista. (`@cap-js/cds-typer` y `@cap-js/cds-types` ya están instalados.)

## Riesgos y supuestos

- **S1 (a validar por Zoel):** la spec 6.2 dice que `AdminService` mantiene "reglas y parámetros", pero 6.1 no lista una
  entidad de parámetros. Supuesto: una entidad mínima `Parameters` (clave, valor, descripción) con el umbral de confianza
  (`confidenceThreshold`, ejemplo 0.8) sembrado en CSV. Si Zoel prefiere diferirla a la etapa 4, se quita sin impacto.
- **S2:** los roles de CAP se nombran como los role templates de 8.1 (`InvoiceClerk`, `InvoiceApprover`,
  `InvoiceSeniorApprover`, `InvoiceAdmin`), para que `xs-security.json` (etapa 7) no requiera renombrar.
- **S3:** la restricción por instancia se apoya en `$user.id` contra el campo de aprobador de `ApprovalTasks`; el senior
  accede sin filtro. Los niveles se resuelven por rol, no por una tabla de usuarios.
- **S4:** acciones declaradas con stubs 501 para que el contrato OData quede fijo desde ahora; se documenta en el código.
- **R1:** `cds-mcp` falló en la etapa 0; si vuelve a caer, lo no verificado se marca como supuesto en el reporte.
- **R3 (datos de prueba y production):** los CSV viven en `test/data/` y se cargan por `cds.requires.db.data: ["test/data"]`
  definido solo en el profile `development` (que `NODE_ENV=test` también activa; solo `production` lo excluye).
  Verificado en `node_modules/@sap/cds/lib/dbs/cds-deploy.js` (`deploy.resources`) y con `cds env get`: en production
  `db.data` queda en `db/data` y `db/csv` (`db/data` solo tiene `.gitkeep`). **No verificado:** que `cds build`
  para HANA/HDI (generación de `.hdbtabledata`) respete lo mismo; revisar en la etapa 7 que el artefacto de producción no incluya datos.
- **R4 (autenticación en production):** los usuarios mocked están solo en `[development]`. Con `NODE_ENV=production`
  CAP resuelve `auth` a `jwt` (XSUAA) y **exige el binding XSUAA/IAS**; no hay fallback a mocked ni se agregó configuración
  de production (etapa 7: `xs-security.json`, binding). Verificado con `cds env get requires.auth`.
- **R5 (restricción de facturas en ApprovalService):** el `where exists approvalTasks[...]` declarativo se descartó porque
  `$expand=approvalTasks` desde la factura no aplica la restricción de la entidad destino y filtraba tareas de otros aprobadores
  (verificado con requests reales). `ApprovalService.Invoices` excluye todas las composiciones y `duplicateOf`, y el filtro
  por instancia se aplica en un handler `before READ` (`approval-service.ts`). `@odata.navigable: false` no sirve: solo oculta del `$metadata`.
- **R2:** el hook `guard`/`quality-gate` puede bloquear ediciones en `db/`; ante un bloqueo, se reporta y no se esquiva.
