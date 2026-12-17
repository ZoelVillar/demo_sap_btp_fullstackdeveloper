# Etapa 2: Puertos y mocks

## Objetivo y entregable (spec sección 12)

**Entregable:** Contratos TypeScript, implementaciones de test y tests de contrato.
**Criterio de terminado:** Suite de contrato en verde.

Alcance: definir los 5 puertos (`DocumentExtraction`, `SupplierDirectory`, `ApprovalWorkflow`, `ApprovalPolicy`,
`LlmProvider`) como interfaces en `srv/ports/`, una implementación determinística por puerto para el profile `test`
(en `srv/adapters/` o `srv/domain/` según corresponda), los errores de dominio y una suite de contrato por puerto.
**Fuera de alcance:** adaptador LLM real y factory (etapa 4), sandbox de S/4 y modelo importado (etapa 5),
workflow local con entidades/eventos y tabla de decisión leída de la base (etapa 6). Los servicios CAP siguen sin
consumir los puertos.

## Criterio de terminado + DoD (CLAUDE.md)

- Una suite de contrato por puerto, escrita una vez como función que recibe la implementación y ejecutada contra
  todas las implementaciones locales disponibles del puerto.
- `npm run lint`, `npm run typecheck`, `npm test` en verde (los 82 tests previos siguen pasando).
- Tests nuevos para todo comportamiento nuevo (incluidos errores de dominio y resolución por profile).
- Review sin hallazgos bloqueantes.
- `PROGRESS.md` actualizado; ADR nuevo si se decide la forma de resolver adaptadores por profile (tarea 4).

## Tareas

### 1. Contratos de los puertos y errores de dominio (cap-developer)

- **Spec:** 4.3, 4.4, 5.2, 7, 9; `.claude/rules/arquitectura.md` (tabla de contratos); ADR-0003, 0004, 0005, 0006.
- **Archivos:** `srv/ports/document-extraction.ts`, `supplier-directory.ts`, `approval-workflow.ts`,
  `approval-policy.ts`, `llm-provider.ts`, `errors.ts`, `index.ts`.
- **Contenido:**
  - `DocumentExtraction`: `submit(document) → jobId`; `getResult(jobId) → { status: PENDING|DONE|FAILED, fields[] }`,
    cada campo con `name`, `value`, `confidence` (0 a 1). Tipos `ExtractionDocument`, `ExtractionField`.
  - `SupplierDirectory`: `findByTaxNumber(cuit) → { exists, blocked, businessPartner, name } | null`.
  - `ApprovalWorkflow`: `startApproval({ definitionId, context }) → instanceId` (payload alineado al API trigger de BPA).
  - `ApprovalPolicy`: `determineLevel(invoice, supplierInfo) → AUTO | AREA | SENIOR`.
  - `LlmProvider`: `extractStructured({ document, mimeType, instructions, jsonSchema }) → { data, provider, model, usage?, latencyMs }`.
  - Errores de dominio: `ExtractionFailed`, `LowConfidence`, `SupplierNotFound`, `DuplicateInvoice`, `ProviderUnavailable`
    (clase base con `code`; sin códigos HTTP).
  - Solo interfaces y tipos (más las clases de error, ver supuesto S2). Sin imports del runtime de CAP ni de adapters.
- **Aceptación:** `npm run typecheck` verde; `srv/ports/` no importa nada de `srv/adapters/`, `srv/domain/` ni `@sap/cds`
  (verificable con grep); la tabla de `arquitectura.md` se actualiza si los nombres cambian.
- **Dependencias:** ninguna.

### 2. Implementaciones locales de test (cap-developer)

- **Spec:** 4.5 (columna `test`), 5.1, 6.3, 7; `arquitectura.md` (reglas para adaptadores).
- **Archivos:**
  - `srv/adapters/extraction/fixed-response-extraction.ts`: job asincrónico simulado (PENDING → DONE/FAILED) con respuesta fija
    por documento de prueba y confianza por campo; permite forzar FAILED.
  - `srv/adapters/suppliers/in-memory-supplier-directory.ts`: directorio ficticio (existe, bloqueado, no existe).
  - `srv/adapters/workflow/in-memory-approval-workflow.ts`: crea instancias en memoria con el payload de BPA.
  - `srv/adapters/llm/fixed-llm-provider.ts`: devuelve datos fijos con `provider`, `model`, `latencyMs`.
  - `srv/domain/approval/rule-table-approval-policy.ts`: evalúa una lista de reglas por prioridad (spec 6.3), recibida por
    constructor. En la etapa 6 se agrega la carga desde `ApprovalRules`.
  - Cada archivo con comentario de cabecera: qué servicio real simula y qué simplifica.
- **Aceptación:** cada implementación cumple su interfaz (typecheck) y es determinística; datos 100 % ficticios
  (CUIT con dígito verificador válido); sin acceso a red ni a la base.
- **Dependencias:** tarea 1.

### 3. Tests de contrato (qa-tester)

- **Spec:** 9; `.claude/rules/testing.md`.
- **Archivos:** `test/contract/<puerto>.contract.ts` (función `runXContract(name, factory)`), y
  `test/contract/<puerto>.test.ts` que la ejecuta contra cada implementación; fixtures en `test/fixtures/`.
- **Cobertura mínima por puerto:** camino feliz, borde y error. Ejemplos: extracción PENDING→DONE, FAILED y jobId
  desconocido; confianza en [0,1]; proveedor existente, bloqueado e inexistente (`null`), CUIT mal formado; workflow con
  `definitionId` + contexto, instanceIds distintos; política: regla por prioridad, proveedor nuevo → SENIOR sin importar
  el monto, bordes de rango (500.000 y 500.000,01), sin regla aplicable; LLM: forma del resultado y salida acorde al esquema.
  Tests unitarios de los errores de dominio.
- **Aceptación:** suite en verde; las suites de contrato no referencian clases concretas (solo reciben la implementación).
- **Dependencias:** tareas 1 y 2.

### 4. Resolución de adaptadores por profile (cap-developer)

- **Spec:** 4.1, 4.5; ADR-0003; `arquitectura.md` ("Cómo se elige un adaptador").
- **Antes:** consultar `cds-mcp` (`search_docs`) cómo registrar servicios con `impl` por profile en `cds.requires` y
  `cds.connect.to`. Si `cds-mcp` sigue caído, marcarlo como supuesto en el reporte.
- **Contenido:** registrar en `package.json` > `cds.requires` los puertos con implementación del profile `test`
  (y `development` donde ya haya implementación local; los demás quedan para sus etapas), sin `if (env)` en el código.
  Si la forma exige que los adaptadores extiendan `cds.Service` o una decisión no trivial, crear `ADR-0012`.
- **Aceptación:** un test con `cds.test` (profile `test`) obtiene cada puerto vía `cds.connect.to('<Nombre>')` y recibe la
  implementación de test; `grep` no encuentra condicionales por entorno en `srv/`.
- **Dependencias:** tareas 1 y 2.

### 5. Verificación de arquitectura (qa-tester, dentro de la tarea 3)

- Test automatizado que falla si `srv/domain/` o `srv/ports/` importa de `srv/adapters/` (dirección de dependencias).

## Dependencias npm nuevas

Ninguna.

## Riesgos y supuestos

- **S1.** Los nombres de métodos quedan fijados en `srv/ports/` (la tabla de `arquitectura.md` los anticipa); si cambian,
  se actualiza esa tabla.
- **S2.** Las clases de error viven en `srv/ports/errors.ts` (no en `srv/domain/`) porque adapters y dominio las comparten y
  `adapters` no puede importar `domain` (`services → domain → ports ← adapters`). Es lo único con lógica mínima en `ports/`.
- **S3.** `ApprovalPolicy` se implementa en esta etapa como evaluador puro de una lista de reglas; la tabla de decisión
  completa (lectura de `ApprovalRules`, eventos) es de la etapa 6.
- **S4.** `SupplierDirectory` de test es un mock en memoria; el "mock de CAP sobre el modelo importado" (spec 4.5) llega en
  la etapa 5 con `cds import`. Cuando existan las implementaciones real y de sandbox, la suite de contrato las cubre sin cambios.
- **S5.** `LlmProvider` y su factory con registry: solo el puerto y una implementación fija ahora; el registry y los
  proveedores reales son de la etapa 4.
- **R1.** `cds-mcp` estuvo caído en la etapa 1; el mecanismo de `impl` por profile podría quedar sin verificar contra la doc.
- **R2.** Los adaptadores que extiendan `cds.Service` quedan acoplados al runtime; mitigación: lógica en clases puras y
  envoltorio fino.
