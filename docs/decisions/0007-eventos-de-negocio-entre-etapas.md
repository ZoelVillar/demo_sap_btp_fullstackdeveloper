# ADR-0007: Eventos de negocio entre las etapas del proceso

- **Estado:** Aceptada
- **Fecha:** 16/12/2026
- **Referencia:** especificación técnico-funcional v1.1

## Contexto

Las etapas del proceso (carga, extracción, validación, aprobación) tienen que poder evolucionar y fallar de forma independiente.

## Decisión

Cada cambio de estado relevante publica un evento de negocio (spec 5.3) por el messaging de CAP; en BTP, por SAP Event Mesh.

## Alternativas evaluadas

- Llamadas síncronas encadenadas: más simples, pero acoplan etapas y propagan fallas.

## Consecuencias

- Desacople y tolerancia a fallas; otros sistemas pueden suscribirse.
- Los consumidores deben ser idempotentes.
