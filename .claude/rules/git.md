# Reglas de git y commits

- **Los commits y el push los hace Zoel manualmente**, después de revisar la etapa. Ningún agente ejecuta
  `git add`, `git commit`, `git push`, `git reset`, `git rebase` ni nada que modifique el repositorio
  (un hook y los permisos lo bloquean). Los agentes solo usan `git status`, `git diff`, `git log` y `git show`.
- El orquestador **propone** los mensajes de commit en Conventional Commits, en inglés:
  `<type>(<scope>): <description>`. Tipos: `feat`, `fix`, `test`, `refactor`, `docs`, `chore`, `build`, `ci`.
  Scopes sugeridos: `cap`, `domain`, `ports`, `extraction`, `llm`, `suppliers`, `workflow`, `fiori`, `security`, `mta`, `agents`.
- Un commit por etapa o pocos commits coherentes. El cuerpo menciona la etapa: `Stage: <N>`.
- Los mensajes propuestos no llevan firmas ni trailers de IA (por ejemplo, `Co-Authored-By`).
- Antes de proponer el commit, verificar con `git status` que no haya `.env`, `node_modules`, binarios generados
  ni archivos ajenos a la etapa.
