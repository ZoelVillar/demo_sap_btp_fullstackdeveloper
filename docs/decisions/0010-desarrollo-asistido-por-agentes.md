# ADR-0010: Desarrollo spec-driven con agentes de IA y aprobación por etapa

- **Estado:** Aceptada
- **Fecha:** 16/12/2026
- **Referencia:** especificación técnico-funcional v1.1

## Contexto

La demo se desarrolla con Claude Code y tiene que demostrar un proceso de ingeniería gobernado, no código generado sin control.

## Decisión

Desarrollo spec-driven: la especificación y CLAUDE.md son la fuente de verdad. Un orquestador delega en subagentes especializados (CAP, Fiori, QA, review) con permisos acotados, hooks de calidad y aprobación humana por etapa antes de cada commit.

## Alternativas evaluadas

- Una sola sesión de IA sin roles: menos control de calidad y sin separación entre quien escribe y quien valida.
- Aprobación por tarea: más control, pero mucho más lento.

## Consecuencias

- Historial de git con un commit por etapa que refleja el proceso. Los commits y el push los hace Zoel manualmente, después de revisar cada etapa; los agentes no ejecutan comandos de git que modifiquen el repositorio.
- Zoel valida cada etapa; las correcciones se registran como lecciones y reglas.
