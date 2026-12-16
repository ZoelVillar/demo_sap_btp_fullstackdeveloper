---
name: adr
description: Crea un Architecture Decision Record nuevo en docs/decisions a partir de la plantilla.
argument-hint: "[título de la decisión]"
disable-model-invocation: true
---

Creá un ADR para la decisión: $ARGUMENTS

1. Buscá el próximo número libre en `docs/decisions/` (formato `NNNN-titulo-en-kebab-case.md`).
2. Usá la estructura de `docs/decisions/0000-template.md`. Estado inicial: "Propuesta".
3. Completá contexto, decisión, alternativas evaluadas (al menos dos) y consecuencias con lo que surge de la
   conversación y de la spec. No inventes requisitos.
4. Agregá la fila al índice de `docs/decisions/README.md`.
5. Pedí a Zoel que la acepte o la ajuste. Solo él cambia el estado a "Aceptada".
