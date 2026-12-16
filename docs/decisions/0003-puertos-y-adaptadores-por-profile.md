# ADR-0003: Puertos y adaptadores resueltos por profile de CAP

- **Estado:** Aceptada
- **Fecha:** 16/12/2026
- **Referencia:** especificación técnico-funcional v1.1

## Contexto

No hay cuenta SAP BTP durante el desarrollo, pero la solución tiene que quedar lista para usar los servicios reales.

## Decisión

El dominio define puertos (interfaces) y cada integración tiene implementaciones intercambiables. La implementación activa la decide `cds.requires` según el profile (`development`, `test`, `production`).

## Alternativas evaluadas

- Llamadas directas a cada servicio: acopla el dominio a la infraestructura e impide desarrollar sin BTP.
- Condicionales por entorno en el código: dispersa la lógica de configuración y es difícil de testear.

## Consecuencias

- Se puede desarrollar y testear sin BTP.
- El paso a producción es configuración (instancias, destinos y bindings), no código de negocio.
- Cada puerto necesita tests de contrato que corran contra todas sus implementaciones.
