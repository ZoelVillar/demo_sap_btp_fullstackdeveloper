# ADR-0009: DMS simulado con adjuntos locales

- **Estado:** Aceptada
- **Fecha:** 16/12/2026
- **Referencia:** especificación técnico-funcional v1.1

## Contexto

SAP Document Management Service no está disponible localmente.

## Decisión

Los documentos se guardan como adjuntos en la base de datos local. El contrato CMIS de DMS queda documentado para el paso a producción.

## Alternativas evaluadas

- Alfresco Community (CMIS) en Docker: más fiel, pero el costo de configuración no compensa el valor para la demo.

## Consecuencias

- Configuración mínima.
- En producción se reemplaza por DMS con el plugin de CAP correspondiente.
