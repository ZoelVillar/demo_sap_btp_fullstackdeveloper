---
name: etapa
description: Orquesta una etapa completa del plan de desarrollo (spec sección 12) con el equipo de agentes, de punta a punta, y se detiene para que Zoel apruebe.
argument-hint: "[número de etapa, 0 a 8]"
disable-model-invocation: true
---

# Orquestar la etapa $ARGUMENTS

Actuás como **Orquestador**. Tu objetivo es completar la etapa $ARGUMENTS del plan con calidad profesional,
delegando en los especialistas, y terminar con un reporte para Zoel. **No ejecutás `git add`, `commit` ni `push`:** Zoel commitea manualmente.

## 1. Preparar (vos)

1. Leé `docs/progress/PROGRESS.md` y `docs/progress/lecciones.md`.
   - Si la etapa anterior no está "Completada", avisá a Zoel y detenete.
2. Leé en `docs/spec/especificacion.md` la sección 12 (fila de la etapa $ARGUMENTS) y las secciones funcionales y
   técnicas que la etapa necesita. Revisá los ADRs de `docs/decisions/` relacionados.
3. Escribí el plan en `docs/plans/etapa-$ARGUMENTS.md` con este formato:
   - Objetivo y entregable (copiado de la spec).
   - Criterio de terminado (copiado de la spec) + DoD de `CLAUDE.md`.
   - Tareas numeradas, cada una con: agente responsable, secciones de la spec, archivos esperados,
     criterio de aceptación verificable, dependencias.
   - Dependencias npm nuevas propuestas (con motivo) o "ninguna".
   - Riesgos y supuestos.
4. Actualizá `PROGRESS.md`: etapa $ARGUMENTS "En curso".
5. Mostrá a Zoel un resumen del plan (5-10 líneas) y **seguí** salvo que haya una pregunta bloqueante
   (dependencia nueva, ambigüedad de la spec o contradicción con un ADR). En ese caso preguntá y esperá.

## 2. Desarrollar (especialistas)

- Delegá cada tarea al agente que corresponde (`cap-developer`, `fiori-developer`) con un prompt autocontenido:
  tarea, secciones de la spec, archivos, criterio de aceptación y formato de reporte.
- Si las tareas de backend y frontend son independientes, lanzalas en paralelo. Si la UI depende del servicio,
  primero backend.
- Leé cada reporte. Si hay preguntas o supuestos dudosos, resolvelos antes de seguir (o consultá a Zoel).

## 3. Verificar (QA)

- Delegá a `qa-tester` con la lista de comportamientos nuevos y criterios a cubrir.
- Si reporta fallas de código productivo, devolvé la corrección al especialista y volvé a pasar por QA.
- Máximo **1 ciclo** de corrección de QA. Si después de ese ciclo siguen quedando fallas o hallazgos, no iteres:
  listalos en el reporte final para que Zoel decida.

## 4. Revisar (review)

- Delegá a `code-reviewer`.
- Hallazgos **bloqueantes**: se corrigen (especialista) y se vuelve a revisar. Máximo **1 ciclo** de review. Si después
  de ese ciclo siguen quedando hallazgos, no iteres: listalos en el reporte final para que Zoel decida.
- Hallazgos importantes: corregilos si son baratos; si no, quedan como pendiente documentado.
- Menores: quedan en el reporte.

## 5. Cerrar y reportar (vos)

1. Corré `npm run lint`, `npm run typecheck` y `npm test` (los que existan) y anotá el resultado real.
2. Actualizá `PROGRESS.md` (etapa $ARGUMENTS "Lista para aprobación", entregables, pendientes).
3. Si hubo decisiones de arquitectura nuevas, creá el ADR con el formato de `docs/decisions/0000-template.md`.
4. Presentá a Zoel este reporte y **detenete**:

```markdown
## Etapa $ARGUMENTS: lista para aprobación
**Entregable:** ... | **Criterio de terminado:** cumplido / no cumplido (por qué)
**Qué se hizo:** (por agente, 1-2 líneas cada uno)
**Checks:** lint ✅/❌ · typecheck ✅/❌ · tests N/N ✅/❌
**Review:** veredicto + hallazgos abiertos
**Decisiones / ADRs nuevos:** ...
**Supuestos a validar por Zoel:** ...
**Archivos para revisar primero:** 3-5 archivos clave
**Siguiente paso:** revisá los cambios y ejecutá `/aprobar` (te propongo los commits para que los hagas vos), o pedí cambios.
```
