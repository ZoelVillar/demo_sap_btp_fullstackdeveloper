# Lecciones aprendidas

Correcciones y aprendizajes de Zoel durante el desarrollo. Cada lección termina en una regla accionable y,
si corresponde, en un cambio en `CLAUDE.md`, `.claude/rules/`, un agente o un hook. Para agregar una: `/leccion <texto>`.

| Fecha | Etapa | Qué pasó | Regla resultante | Dónde quedó |
|---|---|---|---|---|
| 2026-12-17 | 2 | El ADR-0012 afirmaba que `impl` con `./` resuelve relativo al `.cds`, según la lectura del runtime; la doc oficial dice que es relativo a la raíz del proyecto | Con `cds-mcp` caído, contrastar el mecanismo contra la documentación oficial (cap.cloud.sap) antes de escribir el ADR; separar en el ADR lo documentado de lo verificado solo por ejecución | ADR-0012, PROGRESS (pendientes) |
