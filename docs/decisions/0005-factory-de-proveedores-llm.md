# ADR-0005: Factory con registry para proveedores de LLM

- **Estado:** Aceptada
- **Fecha:** 16/12/2026
- **Referencia:** especificación técnico-funcional v1.1

## Contexto

La solución no debe quedar atada a un proveedor de LLM, y en BTP el camino natural es SAP Generative AI Hub.

## Decisión

Un puerto `LlmProvider` y un factory con registry crean el proveedor indicado en la configuración (anthropic, openai, sap-genai-hub, ollama).

## Alternativas evaluadas

- Usar directamente un único SDK de proveedor: más simple, pero acopla la solución al proveedor.

## Consecuencias

- Sumar un proveedor es registrarlo (principio abierto/cerrado).
- La salida del modelo se valida contra el esquema antes de llegar al dominio.
