# ADR-0006: Workflow local en CAP con el contrato de BPA

- **Estado:** Aceptada
- **Fecha:** 16/12/2026
- **Referencia:** especificación técnico-funcional v1.1

## Contexto

La aprobación es parte central del flujo y SAP Build Process Automation no está disponible localmente.

## Decisión

El puerto `ApprovalWorkflow` se implementa localmente con entidades CAP y una bandeja de tareas. El payload de entrada sigue el API trigger de BPA (`definitionId` + contexto) y la decisión vuelve como evento.

## Alternativas evaluadas

- Motor BPMN externo: suma otra plataforma y desvía el foco.
- Solo registrar el disparo del proceso: no muestra el ciclo completo de aprobación.

## Consecuencias

- Se demuestra tarea, decisión y callback sin otra plataforma.
- En producción se reemplaza por BPA cambiando la configuración.
