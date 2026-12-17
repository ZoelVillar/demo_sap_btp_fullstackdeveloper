# Estado del proyecto

**Etapa actual:** 1 (Modelo y servicios) · **Estado:** Pendiente
**Próximo comando:** `/etapa 1`

| Etapa | Entregable (spec sección 12) | Estado | Fecha |
|---|---|---|---|
| 0. Setup | Proyecto CAP con TypeScript, linters, CLAUDE.md, agentes y hooks | Completada: CAP + TypeScript levanta, lint/typecheck/tests (3) en verde | 2026-12-17 |
| 1. Modelo y servicios | Entidades, servicios OData y roles con usuarios simulados | Pendiente | |
| 2. Puertos y mocks | Contratos TypeScript, implementaciones de test y tests de contrato | Pendiente | |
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

- Etapa 1: entrada `imports` para `#cds-models/*` en `package.json` y generación de tipos previa al typecheck.
- Etapa 1: usuarios simulados por rol (spec 8.1).
- Etapa 1: cada `.cds` nuevo en `srv/services/` se referencia desde `srv/service.cds`.
- Verificar contra la documentación de CAP lo resuelto sin `cds-mcp` (caído durante la etapa).
- `npm audit`: 21 vulnerabilidades (18 moderadas, 3 altas); el arreglo forzado cambia `@sap/cds-dk` de forma incompatible.

## Hallazgos de review sin resolver

- Menor: Prettier instalado sin script `format` / `format:check`.
