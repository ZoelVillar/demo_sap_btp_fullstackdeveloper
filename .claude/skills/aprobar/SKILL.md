---
name: aprobar
description: Cierra la etapa en curso después de que Zoel la aprobó. Verifica, actualiza el progreso y propone los commits para que Zoel los haga manualmente.
argument-hint: "[comentario opcional de Zoel]"
disable-model-invocation: true
allowed-tools: Bash(git status), Bash(git status *), Bash(git diff), Bash(git diff *), Bash(git log *)
---

# Cerrar la etapa en curso (Zoel commitea)

Zoel aprobó la etapa. Comentario: $ARGUMENTS

**No ejecutes `git add`, `git commit` ni `git push`.** Zoel los hace manualmente.

1. Identificá la etapa "Lista para aprobación" en `docs/progress/PROGRESS.md`. Si no hay ninguna, avisá y detenete.
2. Corré `npm run lint`, `npm run typecheck` y `npm test` (los que existan). Si algo falla, reportalo y detenete:
   la etapa no se cierra con checks en rojo.
3. Revisá `git status`: avisá si hay `.env`, `node_modules`, artefactos generados o archivos ajenos a la etapa.
4. Actualizá `PROGRESS.md`: etapa "Completada", fecha y resumen de una línea. Si el comentario de Zoel es una
   corrección o preferencia, registralo en `docs/progress/lecciones.md`.
5. Proponé a Zoel 1 a 3 commits coherentes, con Conventional Commits en inglés (ver `.claude/rules/git.md`),
   sin trailers de IA. Para cada commit mostrá:
   - Los archivos que incluye.
   - El mensaje completo (título + cuerpo de 2-4 líneas + `Stage: <N>`).
   - Los comandos listos para copiar en PowerShell, por ejemplo:

```powershell
git add <archivos>
git commit -m "feat(cap): add invoice domain model and OData services" -m "Stage: 1"
git push
```

6. Cerrá con el siguiente paso: después de su push, `/clear` y `/etapa <N+1>`.
