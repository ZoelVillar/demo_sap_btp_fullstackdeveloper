# Demo Fullstack SAP BTP: recepción inteligente de facturas de proveedores

Demo técnica para el proceso de selección de KPMG Argentina (SAP BTP Fullstack Developer).
Aplicación CAP + Fiori Elements que recibe facturas de proveedores, extrae sus datos con IA,
las valida (reglas de Argentina + proveedor en S/4HANA) y las deriva a aprobación.

## Fuente de verdad

- **Especificación:** `docs/spec/especificacion.md` (conversión del Word v1.1). Todo lo que se construye sale de ahí.
  Leé solo las secciones que necesita la tarea; no la cargues entera si no hace falta.
- **Decisiones de arquitectura:** `docs/decisions/` (ADRs). No contradigas un ADR aceptado sin un ADR nuevo.
- **Estado del proyecto:** `docs/progress/PROGRESS.md` (etapa actual, entregables, pendientes).
- **Lecciones aprendidas:** `docs/progress/lecciones.md`. Revisalas antes de empezar una etapa.
- Si la especificación no define algo, **no lo inventes**: proponé una opción y consultá a Zoel.
- `docs/spec/` es de solo lectura para los agentes (un hook lo bloquea).

## Roles

- **Zoel (Tech Lead):** define el diseño, aprueba cada etapa y **hace él mismo los commits y el push**. Es la última palabra.
- **Sesión principal = Orquestador:** planifica, delega en subagentes, integra resultados y reporta.
  No escribe código de negocio salvo ajustes de integración menores; delega en el especialista.
- **Subagentes** (`.claude/agents/`):
  - `cap-developer`: modelo CDS, servicios, dominio, puertos y adaptadores (backend).
  - `fiori-developer`: apps Fiori Elements, anotaciones, manifest, preparación para Work Zone.
  - `qa-tester`: tests de contrato, de dominio y de servicio. No modifica código productivo.
  - `code-reviewer`: revisión de solo lectura contra esta guía, la spec y los ADRs.

## Metodología (spec-driven, por etapas)

1. Se trabaja **una etapa por vez** del plan (spec, sección 12). Comando: `/etapa <N>`.
2. Cada etapa: plan escrito en `docs/plans/etapa-<N>.md` → desarrollo por especialistas →
   QA → review → correcciones → reporte a Zoel. Máximo **1 ciclo** de corrección de QA y **1 ciclo** de review:
   si después de ese ciclo siguen quedando hallazgos, no se itera; se listan en el reporte final para que Zoel decida.
3. **Aprobación por etapa:** al terminar, el orquestador presenta el reporte y **se detiene**.
4. Con `/aprobar`, el orquestador hace los checks finales, cierra la etapa en `PROGRESS.md` y **propone** el mensaje
   de commit (Conventional Commits). **Zoel revisa, commitea y hace push manualmente.** Ningún agente toca git
   salvo comandos de lectura (`status`, `diff`, `log`, `show`).
5. Cuando Zoel corrige algo, se registra con `/leccion` y, si aplica, se actualiza una regla.

### Definición de terminado (DoD) de una etapa

- Cumple los entregables y el criterio de terminado de la etapa (spec, sección 12).
- `npm run lint`, `npm run typecheck` y `npm test` en verde (desde la etapa 0 en adelante).
- Tests nuevos para todo comportamiento nuevo; tests de contrato para cada puerto tocado.
- Review sin hallazgos **bloqueantes**.
- `PROGRESS.md` actualizado; ADR nuevo si se tomó una decisión de arquitectura.

## Stack

- SAP CAP Node.js con **TypeScript** (tipos generados con `@cap-js/cds-typer`).
- SAP Fiori Elements sobre **OData V4** (List Report / Object Page), SAPUI5.
- Persistencia local: SQLite. Producción (solo configurada): SAP HANA Cloud (HDI).
- Tests: Jest + `cds.test`. Calidad: ESLint, Prettier, UI5 linter.
- Node.js 22 LTS o superior. Sistema operativo del desarrollador: Windows.

## Arquitectura (resumen; detalle en spec sección 4 y `.claude/rules/arquitectura.md`)

- **Ports & adapters (hexagonal).** El dominio define puertos (interfaces TypeScript) y nunca importa adaptadores.
- Puertos: `DocumentExtraction`, `SupplierDirectory`, `ApprovalWorkflow`, `ApprovalPolicy`, `LlmProvider`.
  Persistencia, messaging y adjuntos usan los mecanismos nativos de CAP.
- **El adaptador lo elige la configuración** (`cds.requires` + profiles `development`, `test`, `production`),
  nunca un `if (env)` en el código.
- Servicios de BTP **simulados localmente** respetando su contrato (spec sección 7). Solo S/4HANA es real (sandbox).
- `LlmProvider` se resuelve con un factory con registry (spec 4.4).

## Estructura de carpetas (objetivo)

```text
db/                      modelo CDS y datos de prueba (csv)
srv/
  services/              servicios CAP (cds + handlers .ts)
  domain/                reglas de negocio puras (sin CAP ni I/O cuando sea posible)
  ports/                 interfaces de los puertos
  adapters/              implementaciones por puerto (extraction/, llm/, suppliers/, workflow/)
  external/              modelos importados con `cds import` (API_BUSINESS_PARTNER)
app/                     apps Fiori Elements (invoices/, approvals/, approval-rules/)
test/                    contract/, domain/, service/, fixtures/
docs/                    spec/, decisions/, plans/, progress/
```

## Convenciones

- **Idioma:** código, identificadores, comentarios de código y commits en **inglés**.
  Documentación, planes, reportes y textos para Zoel en **español**. Textos de UI vía i18n.
- **Commits:** los hace Zoel. El orquestador propone mensajes con Conventional Commits (`feat(cap): ...`, `test(contract): ...`). Ver `.claude/rules/git.md`.
- **Nombres:** entidades CDS en PascalCase plural (`Invoices`), elementos en camelCase,
  archivos TS en kebab-case, clases en PascalCase, eventos de negocio en PascalCase pasado (`InvoiceExtracted`).
- Sin dependencias nuevas sin justificarlas en el plan de la etapa. `npm install` siempre pide confirmación.

## Fuentes técnicas (obligatorio antes de escribir código SAP)

- **CAP:** usá el MCP `cds-mcp` (`search_docs`, `search_model`) antes de usar una API de CAP o tocar el modelo.
- **UI5 / Fiori:** usá `ui5-mcp` (guías, referencia de API, linter, validación de manifest) y `fiori-mcp`
  (Fiori Elements y anotaciones).
- **No inventes APIs, anotaciones ni opciones de configuración.** Si no lo verificaste en un MCP o en la doc oficial,
  marcalo como supuesto en el reporte.

## Reglas inviolables

- Nunca leer, escribir ni commitear secretos. Credenciales solo en `.env` (fuera de git); `.env.example` documenta las variables.
- Nunca modificar `docs/spec/`.
- **Nunca ejecutar `git add`, `git commit`, `git push` ni comandos que reescriban historia.** Git es de Zoel; los agentes solo leen (`status`, `diff`, `log`, `show`).
- El sandbox de S/4HANA es de **solo lectura**: no implementar operaciones de escritura contra S/4.
- Facturas y datos de prueba siempre **ficticios**.
- Los mocks respetan el contrato del servicio real (forma del payload, asincronía, errores). Si un mock simplifica algo, se documenta.
- Si una tarea contradice la spec o un ADR, frená y consultá.

## Comandos

- `npm run watch`: levanta el servidor CAP en modo desarrollo (`cds watch`, con reload) en
  `http://localhost:4004`. Profile `development`: SQLite en archivo (`db.sqlite`). Antes del primer
  `watch`, y después de cambiar el modelo, corré `npx cds deploy` (`cds watch` no despliega solo en
  archivo, a diferencia de `:memory:`).
- `npm test`: corre la suite de Jest (`ts-jest`) sobre `test/` (`contract/`, `domain/`, `service/`), con
  `NODE_ENV=test` → profile `test`: SQLite en memoria (se deploya sola en cada corrida).
- `npm run lint`: ESLint (flat config, `eslint.config.mjs`) sobre todo el repo salvo `app/**` (apps Fiori,
  fuera del alcance de este linter), con reglas de `typescript-eslint` para `.ts` y Prettier desactivando
  las reglas de estilo en conflicto.
- `npm run typecheck`: `tsc --noEmit` contra `srv/**/*.ts` y `test/**/*.ts` (modo `strict`).
- `npm run format` / `npm run format:check`: Prettier sobre `srv/**/*.ts`, `test/**/*.ts` y `*.{js,mjs,json}` (acotado a propósito:
  no toca `docs/spec/` ni los `.md`, hooks y agentes de etapas previas).
- `npm run build`: **pendiente, etapa 7** (generación del MTA con `mbt build`). Hoy solo imprime un recordatorio.

Nota técnica: los handlers `.ts` se escriben con `import`/`export` (clases que extienden `cds.ApplicationService`,
tipadas con `@cap-js/cds-types`); `cds watch` los ejecuta vía `tsx` (devDependency del proyecto).
