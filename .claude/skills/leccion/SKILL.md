---
name: leccion
description: Registra una corrección o aprendizaje de Zoel y propone cómo convertirlo en una regla permanente para los agentes.
argument-hint: "[qué salió mal o qué hay que hacer distinto]"
disable-model-invocation: true
---

Zoel registra una lección: $ARGUMENTS

1. Agregá una entrada a `docs/progress/lecciones.md` con: fecha, etapa, qué pasó, regla resultante (una línea, accionable).
2. Decidí dónde tiene que vivir la regla para que no se repita el error:
   - Convención general → `CLAUDE.md`.
   - Específica de un área → el archivo correspondiente en `.claude/rules/`.
   - Específica de un rol → la definición del agente en `.claude/agents/`.
   - Determinística y verificable por script → proponé un hook.
3. Mostrá el cambio propuesto (diff) y aplicalo **solo** si Zoel lo confirma.
