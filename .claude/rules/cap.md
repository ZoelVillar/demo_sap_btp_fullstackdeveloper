---
paths:
  - "db/**"
  - "srv/**"
  - "package.json"
---

# Reglas de CAP (Node.js + TypeScript)

- Antes de usar una API de CAP o cambiar el modelo, consultá `cds-mcp` (`search_docs`, `search_model`).
- Entidades con los aspectos estándar `cuid` y `managed` de `@sap/cds/common` (spec 6.1).
- Usá tipos generados por `@cap-js/cds-typer`; no definas a mano tipos que ya genera el modelo.
- Consultas con CQL (`SELECT`, `INSERT`, `UPDATE`) del runtime de CAP. Nada de SQL crudo.
- Handlers: `before` para validar, `on` para implementar acciones, `after` para enriquecer.
  Errores de negocio con `req.error` / `req.reject` y códigos de mensaje i18n, no strings sueltos.
- Acciones bound para operaciones sobre una instancia (`process`, `confirmExtraction`, `retry`, `approve`, `reject`).
- Estados de la factura como enum CDS; las transiciones válidas se controlan en el dominio (spec 2.5 y 5).
- Autorización declarativa en CDS (`@requires`, `@restrict`) por servicio y por instancia (spec 8.1).
- Eventos de negocio con `srv.emit` / `srv.on` sobre el servicio de messaging de CAP; nombres de la spec 5.3.
  Los consumidores son idempotentes.
- Datos de prueba en `db/data/*.csv`, siempre ficticios (CUIT válidos de ejemplo, razones sociales inventadas).
- Servicios remotos importados con `cds import` en `srv/external/`; nunca edites a mano el modelo importado.
- Configuración en `package.json` > `cds.requires`, separada por profiles. Sin credenciales en el repo.
