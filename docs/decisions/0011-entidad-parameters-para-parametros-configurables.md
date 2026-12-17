# ADR-0011: Entidad Parameters para parámetros configurables

- **Estado:** Aceptada
- **Fecha:** 17/12/2026
- **Referencia:** especificación v1.1, secciones 2.3, 6.1 y 6.2; etapa 1

## Contexto

La spec asigna al administrador el mantenimiento de "las reglas y los parámetros, como el umbral de confianza"
(2.3, RF-10 y `AdminService` en 6.2). La lista de entidades de 6.1 no incluye una entidad para esos parámetros,
así que la spec no define dónde se guardan. La etapa 4 necesita el umbral de confianza para decidir qué extracciones
van a revisión manual (RF-03).

## Decisión

Se agrega la entidad `Parameters` (clave `name`, `value`, `description`, con el aspecto `managed`), expuesta para
mantenimiento por `AdminService`. Guarda parámetros configurables como pares clave-valor. El primero es
`confidenceThreshold` (valor inicial 0.8). Zoel validó este supuesto (S1) en la aprobación de la etapa 1.

## Alternativas evaluadas

- Variables de entorno o configuración de CAP: el administrador no podría mantener el valor desde la app, y la spec
  pide mantenerlo "sin código".
- Columnas de umbral dentro de `ApprovalRules`: mezcla dos conceptos con ciclos de vida distintos. El umbral de
  confianza no depende de una regla de aprobación.
- Diferir la entidad a la etapa 4: deja a `AdminService` sin parámetros que mantener, contra lo que dice 6.2.

## Consecuencias

- El umbral y futuros parámetros se mantienen sin tocar código.
- Los valores son texto (`String(255)`): quien los consume convierte y valida el tipo. Un valor mal cargado
  puede romper al consumidor si no se valida.
- La spec 6.1 no lista esta entidad. La spec es de solo lectura para los agentes, así que la diferencia queda
  documentada solo en este ADR.
