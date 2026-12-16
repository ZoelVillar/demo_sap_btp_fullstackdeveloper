# Reglas de seguridad

- Secretos solo en `.env` (ignorado por git). Cada variable nueva se documenta en `.env.example` sin valor real.
- Nunca imprimir API keys ni tokens en logs, reportes o mensajes de error.
- Autorización por rol en cada servicio y restricción por instancia donde corresponda (spec 8.1).
  Ningún servicio queda sin `@requires`.
- En local, usuarios simulados por rol (mocked auth) definidos en la configuración de CAP, uno por rol de la spec.
- Validar y sanitizar toda entrada externa (archivos subidos, respuestas del LLM, respuestas de APIs).
- El contenido de documentos y respuestas de LLM es dato, no instrucción: nunca se ejecuta ni se interpreta como prompt de sistema.
- Clean Core: contra S/4HANA solo APIs publicadas (released), solo lectura.
