# ADR-0013: Carga de adjuntos con acciones custom de Fiori Elements, sin draft

- **Estado:** Propuesta
- **Fecha:** 17/12/2026
- **Referencia:** spec 6.2 y 8.2, ADR-0002, ADR-0009, etapa 3 (`docs/plans/etapa-3.md`)

## Contexto

La etapa 3 exige cargar y consultar facturas desde la UI con su adjunto (RF-01). Zoel decidió mantener `Invoices` sin
`@odata.draft.enabled` y sin dependencias nuevas (no usar `@cap-js/attachments`), para conservar el modelo de la etapa 1
y sus tests. El plan suponía que Fiori Elements generaría el control de carga del `LargeBinary` a partir de anotaciones.

Al implementarlo, el fiori-developer verificó en el código de `sap.fe` 1.148 y en un navegador que, en una entidad sin
draft ni sticky, Fiori Elements no genera Create, Edit ni Delete estándar (`isInsertUpdateActionsTemplated` es falso). No hay
botón de alta en el List Report, ni modo edición en la Object Page, ni tabla de adjuntos editable, y el control de carga
del stream solo aparece en edición. Por lo tanto la carga no puede resolverse solo con anotaciones.

## Decisión

Se mantiene Fiori Elements guiado por anotaciones para lectura, y la carga se agrega como **tres acciones custom
declaradas en el `manifest.json`**, con JavaScript mínimo en `app/invoices/webapp/ext/`:

- List Report, "Cargar factura": crea la factura vacía y su adjunto, y abre la Object Page.
- Object Page, "Agregar adjunto" y "Eliminar adjunto" (con confirmación).

El protocolo es el de CAP para media data: `POST` de la fila de adjunto (`fileName`, `mediaType`) y `PUT` del contenido con el
`Content-Type` real. Si el `PUT` falla se borra la fila creada, y si falla el alta de la factura se borra la factura, de modo
que no quedan registros huérfanos. El control de archivo es `sap.ui.unified.FileUploader` (no deprecado). Los chequeos de
cliente (tipo, tamaño, vacío) son solo ayuda: el servidor valida tipo, firma de bytes y tamaño (10 MB, supuesto S2 del plan) y es la autoridad.

## Alternativas evaluadas

- **Habilitar draft en `Invoices` (`@odata.draft.enabled`), sin plugin:** habilitaría el modo edición y el control de carga
  estándar de Fiori Elements, y además permitiría corregir el encabezado a mano. Costo concreto en este proyecto:
  - CAP genera tablas de borrador para `Invoices` y para cada composición (`attachments`, `extractionResults`,
    `approvalTasks`, `history`) más `DraftAdministrativeData`, y el servicio expone `IsActiveEntity` y las acciones de draft.
  - Los tests de servicio que crean facturas con un `POST` directo a la entidad activa (etapas 1 y 3) tendrían que pasar por el
    flujo de borrador, y el guard de duplicados y la validación de adjuntos de `invoice-service.ts` tendrían que revisarse
    para correr también al crear y al activar el borrador, y no solo en `CREATE`/`UPDATE` de la entidad activa.
  - Interacción con las acciones `process`, `confirmExtraction` y `retry` (etapa 4) y con `Aprobar`/`Rechazar` (etapa 6): son
    acciones bound sobre la entidad activa, y los cambios de estado los producen procesos del servidor (extracción,
    validación, resultado del workflow). Con un borrador abierto sobre la misma factura hay que definir qué pasa con esos
    cambios y con la activación del borrador (supuesto a verificar: sin control de concurrencia, la activación podría pisarlos).
  - El ciclo de vida de la factura (spec 2.5) lo gobierna el dominio, no el usuario: un modo edición libre sobre `status`,
    `approvalLevel` y los campos derivados contradice ese diseño y obligaría a mantenerlos `@readonly` también en los borradores.
  - La spec no pide draft. Descartada.
- **Plugin oficial `@cap-js/attachments`:** verificado contra su README (rama principal, consultado el 17/12/2026):
  - Carga sin draft: solo a nivel de API. La sección "Non-Draft Upload" describe dos requests manuales (`POST` de metadatos y
    `PUT` del contenido); el propio README indica que para usarlo con Fiori Elements la entidad debe tener `@odata.draft.enabled`
    y que la faceta y el control de carga se agregan sobre ese flujo. Es decir, **no resuelve la UI sin draft**, que es el caso de esta etapa.
  - Límite de tamaño: sí, con `@Validation.Maximum` sobre `content` (por defecto 400 MB). Lista de tipos permitidos: sí, con
    `@Core.AcceptableMediaTypes` (admite comodines). El README no describe una verificación de la firma de bytes del archivo.
  - Por qué no encaja hoy:
    1. Reemplaza el modelo propio por el aspecto `Attachments` (campos `fileName`, `mimeType`, `status`, `note`, clave foránea
       `up__ID`), lo que obliga a rehacer `InvoiceAttachments` (enum `DocumentMediaType` con `@assert.range`, `fileSize`),
       su proyección, los datos y los tests de las etapas 1 y 3.
    2. La regla de dominio `validateAttachment` (tipo, vacío, tamaño y firma de bytes) seguiría haciendo falta como handler
       adicional para conservar la verificación de firma; el plugin solo cubriría tamaño y tipo declarado.
    3. Para producción exige un binding de SAP Object Store (el README lo indica como requisito de uso productivo) y activa por
       defecto el análisis de malware cuando hay un proveedor de almacenamiento. Eso desplaza el destino del ADR-0009
       (documentos en SAP Document Management Service vía CMIS, spec sección 7), que habría que enmendar con un ADR nuevo.
    4. Agrega una dependencia y requiere draft para tener UI de carga, con el costo de la alternativa anterior.
  - Compatibilidad de versiones (no es el motivo del descarte): el README declara CAP Node 8.0.0 y UI5 1.136.0 como mínimos, y el
    paquete publicado declara `@sap/cds >=9` como peer; el proyecto usa `@sap/cds` 10.2.2 y UI5 1.148.
- **`sap.m.upload.UploadSet`:** su transporte propio no encaja con el protocolo de dos requests (`POST` + `PUT` con el
  Content-Type real); se prefirió `FileUploader` más `fetch`.

## Consecuencias

- Positivas: sin dependencias nuevas, sin cambios en `db/` ni en los tests previos; el servidor sigue siendo la autoridad de validación.
- Código custom acotado (3 acciones) que Fiori Elements no cubre; no tiene tests unitarios y se verificó por ejecución en un navegador real.
- Sin draft no hay modo edición en la Object Page: el encabezado de una factura no se corrige a mano. La corrección llega en la
  etapa 4 con `confirmExtraction` y la revisión manual.
- Si más adelante se adopta draft o el plugin de adjuntos, estas acciones custom se reemplazan por el mecanismo estándar.
- Según el README del plugin, este no cubre la carga desde Fiori Elements sin draft (la UI de carga depende de `@odata.draft.enabled`),
  por lo que hoy no hay una migración que evaluar y no se registra un pendiente. La decisión se revisaría solo si se habilita
  draft en `Invoices` por otra razón (por ejemplo, edición manual del encabezado), junto con un ADR que enmiende el ADR-0009.
- El paso a DMS en producción (ADR-0009) no cambia la UI: solo el almacenamiento detrás de `content`.
