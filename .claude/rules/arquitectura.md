---
paths:
  - "srv/**"
  - "test/**"
---

# Reglas de arquitectura: ports & adapters

Referencia: spec secciones 4 y 7, ADR-0003 y ADR-0005.

## Capas y dependencias

- `srv/domain/` contiene reglas de negocio: ciclo de vida, validaciones (CUIT, duplicados, importes),
  `ApprovalPolicy`. Depende solo de `srv/ports/` y de tipos. **Nunca importa** de `srv/adapters/`.
- `srv/ports/` contiene solo interfaces y tipos (contratos). Sin lógica, sin imports de CAP runtime.
- `srv/adapters/` implementa puertos. Puede depender de CAP, SDKs y HTTP. Nunca lo importa el dominio.
- `srv/services/` son los servicios CAP expuestos: traducen request ↔ dominio. Lógica de negocio mínima.
- Dirección de dependencias: `services → domain → ports ← adapters`.

## Cómo se elige un adaptador

- Cada puerto con integración externa se registra en `cds.requires` con implementación por profile
  (`development`, `test`, `production`). El código obtiene la implementación con `cds.connect.to('<Nombre>')`
  y la usa a través de la interfaz del puerto.
- Prohibido elegir implementaciones con `if (process.env.NODE_ENV ...)` u otros condicionales en el código.
- Verificá con `cds-mcp` (`search_docs`) la forma vigente de registrar servicios con `impl` por profile antes de escribirla.

## Contratos de los puertos (spec 4.3, 4.4 y 7)

| Puerto | Contrato mínimo | Implementaciones |
|---|---|---|
| `DocumentExtraction` | Asincrónico tipo job: `submit(document) → jobId`, `getResult(jobId) → { status: PENDING \| DONE \| FAILED, fields[] }`. Cada campo con `name`, `value`, `confidence` (0 a 1). | test: respuesta fija · development: LLM vía factory · production: SAP Document AI |
| `SupplierDirectory` | `findByTaxNumber(cuit) → { exists, blocked, businessPartner, name } \| null` | test: mock de CAP sobre el modelo importado · development: sandbox API Hub · production: destino a S/4HANA |
| `ApprovalWorkflow` | `startApproval({ definitionId, context }) → instanceId`; la decisión vuelve como evento (`InvoiceApproved` / `InvoiceRejected`). Payload alineado al API trigger de BPA. | development/test: workflow local en CAP · production: SAP Build Process Automation |
| `ApprovalPolicy` | `determineLevel(invoice, supplierInfo) → AUTO \| AREA \| SENIOR` según tabla `ApprovalRules` por prioridad. | Lógica de dominio (tabla en CAP) |
| `LlmProvider` | `extractStructured({ document, mimeType, instructions, jsonSchema }) → { data, provider, model, usage?, latencyMs }` | Factory con registry: anthropic, openai, sap-genai-hub, ollama |

Los nombres exactos de métodos se fijan en la etapa 2 y quedan en `srv/ports/`. Si cambian, se actualiza esta tabla.

## Reglas para adaptadores

- Validar la respuesta externa contra el esquema y mapear a tipos del dominio (capa anticorrupción).
- Traducir errores técnicos a errores de dominio (`ExtractionFailed`, `LowConfidence`, `SupplierNotFound`,
  `DuplicateInvoice`, `ProviderUnavailable`). El dominio no ve códigos HTTP.
- Timeouts explícitos y reintentos acotados con backoff. Sin reintentos infinitos.
- Log estructurado con el ID de factura como correlación. En LLM: proveedor, modelo, latencia, tokens.
- Los mocks y simulaciones documentan en un comentario de cabecera qué servicio real simulan y qué simplifican.

## Factory de LLM (spec 4.4)

- Registry `Map<string, (cfg) => LlmProvider>`. Agregar un proveedor = registrarlo; no tocar código existente.
- Proveedor, modelo y credenciales vienen de configuración y variables de entorno; nunca hardcodeados.
- Salida estructurada validada contra el esquema; un reintento acotado si es inválida, después error de dominio.
