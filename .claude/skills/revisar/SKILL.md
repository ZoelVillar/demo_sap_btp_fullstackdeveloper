---
name: revisar
description: Ejecuta una code review de solo lectura de los cambios sin commitear, contra CLAUDE.md, las reglas, la spec y los ADRs.
argument-hint: "[foco opcional, por ejemplo: seguridad, arquitectura, fiori]"
disable-model-invocation: true
context: fork
agent: code-reviewer
---

Revisá los cambios sin commitear del repositorio siguiendo tu checklist completo.
Foco adicional pedido por Zoel (si lo hay): $ARGUMENTS

Devolvé el reporte con el formato de tu definición (veredicto + tabla de hallazgos por severidad + checks).
