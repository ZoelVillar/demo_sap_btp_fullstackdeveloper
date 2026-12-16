# ADR-0008: S/4HANA vía el sandbox del SAP Business Accelerator Hub

- **Estado:** Aceptada
- **Fecha:** 16/12/2026
- **Referencia:** especificación técnico-funcional v1.1

## Contexto

La validación del proveedor requiere el maestro de Business Partners de S/4HANA.

## Decisión

Se consume la API Business Partner (A2X) del sandbox público del SAP Business Accelerator Hub con API key, en modo solo lectura. Es la única integración real de la demo.

## Alternativas evaluadas

- Mock local: no demuestra una integración real con S/4HANA.

## Consecuencias

- Integración real con una API publicada (Clean Core) sin sistema propio.
- Solo lectura: no se implementan escrituras contra S/4HANA.
