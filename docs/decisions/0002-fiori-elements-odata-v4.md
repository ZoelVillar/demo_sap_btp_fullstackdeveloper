# ADR-0002: Fiori Elements sobre OData V4 para las apps

- **Estado:** Aceptada
- **Fecha:** 16/12/2026
- **Referencia:** especificación técnico-funcional v1.1

## Contexto

Las tres apps son transaccionales estándar: lista, detalle, acciones y una tabla de mantenimiento.

## Decisión

Se usan apps SAP Fiori Elements (List Report / Object Page) sobre OData V4, guiadas por anotaciones CDS.

## Alternativas evaluadas

- SAPUI5 freestyle: más control visual, pero más código para mantener y menos consistencia con las guías Fiori.

## Consecuencias

- Menos código y mantenimiento por anotaciones.
- Una extensión custom solo se agrega si una anotación no alcanza, y se justifica en el plan de la etapa.
