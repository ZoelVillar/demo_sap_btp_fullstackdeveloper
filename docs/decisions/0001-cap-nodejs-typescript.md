# ADR-0001: Backend en CAP Node.js con TypeScript

- **Estado:** Aceptada
- **Fecha:** 16/12/2026
- **Referencia:** especificación técnico-funcional v1.1

## Contexto

La demo necesita contratos explícitos entre el dominio y las integraciones (puertos y adaptadores) y tipos derivados del modelo CDS.

## Decisión

Se usa SAP CAP sobre Node.js con TypeScript y tipos generados con `@cap-js/cds-typer`.

## Alternativas evaluadas

- JavaScript con JSDoc: más simple, pero los contratos no se verifican en compilación.
- CAP Java: válido en BTP, pero es el runtime con menos experiencia del autor y agrega complejidad de build.

## Consecuencias

- Los puertos se expresan como interfaces verificadas por el compilador.
- Se agrega un paso de typecheck al pipeline local (`npm run typecheck`).
