---
paths:
  - "app/**"
---

# Reglas de Fiori Elements / SAPUI5

- Antes de tocar una app, consultá `ui5-mcp` (guías de desarrollo) y `fiori-mcp` (Fiori Elements, anotaciones).
- Fiori Elements OData V4 guiado por **anotaciones CDS** (`app/<app>/annotations.cds`). Código custom solo si
  una anotación no alcanza, y justificado en el plan de la etapa.
- Apps (spec 6.2 y 8.2): `invoices` (Gestión de facturas), `approvals` (Mis aprobaciones),
  `approval-rules` (Reglas de aprobación).
- Todos los textos visibles en `i18n.properties`. Nada de textos hardcodeados.
- `manifest.json`: `crossNavigation.inbounds` con los intents de la spec 8.2
  (`SupplierInvoice-manage`, `SupplierInvoice-approve`, `ApprovalRule-maintain`) y `sap.cloud` con `public: true`
  y un nombre de servicio común. Validá el manifest con `ui5-mcp` después de cada cambio.
- Corré el UI5 linter (`ui5-mcp` o `npx ui5lint`) y corregí todo lo que reporte. Cero APIs deprecadas.
- Criticality y semantic colors para estados de la factura; accesibilidad básica (labels, tooltips de acciones).
