# ADR-0004: LLM como implementación local de Document AI

- **Estado:** Aceptada
- **Fecha:** 16/12/2026
- **Referencia:** especificación técnico-funcional v1.1

## Contexto

La extracción de datos de facturas es el núcleo funcional de la demo y SAP Document AI no está disponible localmente.

## Decisión

La implementación local de `DocumentExtraction` usa un LLM que respeta el contrato de Document AI (job asincrónico, esquema de campos, confianza por campo). Los tests usan una respuesta fija.

## Alternativas evaluadas

- Respuesta JSON fija también en desarrollo: no muestra un comportamiento realista.

## Consecuencias

- Comportamiento realista con documentos variados y confianza variable.
- Requiere una API key de LLM en `.env` y datos de prueba ficticios.
- El LLM no es SAP Document AI: lo simula, y así se comunica en la demo.
