# ADR-0012: Puertos resueltos como servicios CAP finos sobre clases puras

- **Estado:** Propuesta (los puntos marcados "aceptado por Zoel" ya fueron decididos; Zoel cambia el estado del ADR)
- **Fecha:** 17/12/2026
- **Referencia:** especificación 4.1, 4.5, 5.2 y 9; ADR-0003; etapa 2, tarea 4

## Contexto

El ADR-0003 decide que la implementación de cada puerto la elige el profile de CAP (`cds.requires`) y que el código la
obtiene con `cds.connect.to('<Nombre>')`. Falta fijar la forma concreta. `cds-mcp` no estuvo disponible (riesgo R1 del plan
`docs/plans/etapa-2.md`), así que la forma se contrastó con la documentación oficial publicada y con el runtime instalado.

**Qué está documentado** (https://cap.cloud.sap/docs/node.js/cds-connect, sección `cds.requires.<srv>.impl`): `impl` indica
el módulo que implementa el servicio, y "Prefix the module path in `impl` with `./` to refer to a file relative to your
project root". Es la forma que se usa acá (`./srv/...`).

**Qué no figura en esa página** y se verificó solo leyendo `node_modules/@sap/cds/lib/srv/factory.js` y
`lib/srv/cds-connect.js` (`@sap/cds` 10.2.2) y ejecutándolo con `cds.test` y con `cds.connect.to` bajo `NODE_ENV=test`,
`development` y `production`: que el módulo pueda exportar la clase como `export default`, que la clase sea una subclase de
`cds.Service`, y que `cds.requires` se mezcle por profile (`[test]`) con las entradas de nivel raíz. Queda pendiente de
contrastar con capire cuando `cds-mcp` responda.

Lo observado en el runtime:

- `cds.connect.to(name)` toma `cds.requires.<name>` (con los profiles ya mezclados) y, si define `impl` sin `kind`,
  carga ese módulo y lo instancia.
- Si `impl` es una clase que extiende `cds.Service`, se instancia como servicio. El módulo puede exportar la clase como
  `default`.
- Una clase plana no funciona: se probó con `cds.connect.to` y falla (`TypeError: Cannot destructure property 'impl' of
  'srv.options'`), porque la inicialización espera un `cds.Service`.
- La instancia se guarda en `cds.services[name]`: hay una sola por proceso.
- Los métodos propios de una subclase de `cds.Service` se invocan directamente (`srv.submit(...)`). Cuando el servicio no
  está en el modelo CDS no se agregan handlers ni stubs, así que no hay colisión con los métodos de la clase base.
- Con el prefijo `./`, `factory.js` resuelve la ruta relativa al archivo `.cds` del servicio si este está definido en el
  modelo; si no lo está (es el caso de los puertos, que no son servicios CDS), queda relativa a la raíz del proyecto, que
  es lo que dice la documentación. Se verificó por ejecución que `./srv/...` resuelve los cinco puertos. La forma sin
  `./` también resuelve (`factory.js`), pero se usa `./` por ser la documentada. Si algún día un puerto se declarara en el
  modelo CDS, `./` pasaría a ser relativo a su `.cds`.

Además, la regla de dependencias (`services -> domain -> ports <- adapters`) impide que un adaptador importe el dominio, y
`ApprovalPolicy` es lógica de dominio.

## Decisión

Cada puerto se registra en `package.json` > `cds.requires.<NombreDelPuerto>.impl` con la ruta de un **envoltorio fino**:
una clase `default` que extiende `cds.Service`, implementa la interfaz del puerto y delega cada método en una **clase pura**
(sin CAP) que contiene la lógica. Los tests de contrato corren contra la clase pura **y** contra el servicio resuelto con
`cds.connect.to` (es la prueba de que el envoltorio no altera el contrato); además hay tests de resolución por profile.

- Implementaciones de integración (`DocumentExtraction`, `SupplierDirectory`, `ApprovalWorkflow`, `LlmProvider`): se
  registran por profile (`[test]`, y luego `[development]` y `[production]` en sus etapas). El envoltorio vive junto al
  adaptador: `srv/adapters/<puerto>/<nombre>.service.ts`.
- `ApprovalPolicy` es lógica de dominio y no cambia por profile: se registra una sola vez, a nivel raíz de
  `cds.requires`, y su envoltorio vive en `srv/services/approval-policy.service.ts` (los servicios sí pueden importar el
  dominio). **No es un servicio OData**: no tiene definición CDS ni se expone por HTTP; el sufijo `.service.ts` sigue la
  convención de los envoltorios de los adaptadores. Registrarlo a nivel raíz hasta la etapa 6 (con la tabla de ejemplo de
  la spec 6.3 embebida) fue **aceptado por Zoel**.
- Los consumidores obtienen el puerto con `cds.connect.to('<Nombre>')` y lo tratan como la interfaz del puerto (no hay
  `if` por entorno). `connect.to` devuelve un `cds.Service`, así que hace falta una conversión de tipo
  (`as unknown as Puerto`): hoy vive en un único lugar, `test/fixtures/cap-port.ts` (`resolvePort`). En la etapa 4,
  cuando el primer servicio de producción consuma un puerto, se evaluará un helper tipado de producción.
- `impl` se escribe con el prefijo `./` y la ruta desde la raíz del proyecto, sin extensión
  (`./srv/adapters/extraction/fixed-response-extraction.service`), tal como indica la documentación.
- Excepción en `srv/ports/`: `approval-policy.ts` hace `import type` de `ApprovalLevel` desde `#cds-models/...` (tipos
  generados por cds-typer) para no redefinir a mano un tipo que genera el modelo. Es una importación solo de tipos: no
  importa `@sap/cds` y no deja código en runtime. La otra excepción de `ports/` es `errors.ts` (clases de error).
- `NoApplicableRule` (error de dominio propuesto en esta etapa, no está en la spec) **falla cerrado**: si ninguna regla
  aplica, `determineLevel` lanza el error y no hay fallback a `SENIOR`. En la etapa 6 el servicio lo traducirá a factura
  `Observed` con el motivo. **Aceptado por Zoel.**
- Invariante de evaluación de `RuleTableApprovalPolicy`: las reglas `NewSupplier` se evalúan **siempre antes** que las
  `AmountRange`, sin importar el número de `priority` (spec 5.2: el proveedor nuevo se deriva al senior "sin importar el
  monto"); dentro de cada grupo manda la prioridad (menor número primero). El nivel sale de la tabla, no está fijado en el
  código. **Falla cerrada también acá (decisión de Zoel):** si el proveedor es nuevo y no hay ninguna regla `NewSupplier`
  vigente (inexistente, vencida o aún no vigente), `determineLevel` lanza `NoApplicableRule` y nunca cae a las reglas de
  monto (spec 5.2: un proveedor nuevo no se aprueba sin pasar por el senior). Una regla de monto con prioridad menor
  tampoco puede tapar a la de proveedor nuevo. La validación de `AdminService` en la etapa 6 (siempre una regla
  `NewSupplier` vigente con nivel SENIOR) queda como segunda capa.
- Vigencia de las reglas (`validFrom` / `validTo`, días inclusivos): "hoy" se calcula en la zona horaria
  `America/Argentina/Buenos_Aires` (UTC-3, sin horario de verano), no en UTC. La zona es el tercer parámetro del
  constructor (`new RuleTableApprovalPolicy(rules, now, timeZone)`); una zona inválida lanza `RangeError`. El día se arma con
  `Intl.DateTimeFormat('en-CA', { timeZone, ... })`, sin librerías nuevas.
- Etapa 4: el `LlmProvider` de `development` será un envoltorio `*.service.ts` que delega en el factory con registry
  (ADR-0005); el registry no cambia la forma de registrar el puerto.

### Política de configuración (aceptada por Zoel)

- La **selección** de la implementación nunca depende de `NODE_ENV`, `CDS_ENV` ni de `cds.env`: la decide únicamente
  `cds.requires` por profile.
- Una vez elegida, el adaptador **puede leer variables de entorno nombradas** para credenciales y parámetros del
  proveedor (por ejemplo `LLM_PROVIDER`, `LLM_MODEL`, `ANTHROPIC_API_KEY`, `S4_SANDBOX_API_KEY`), siempre centralizadas en un
  módulo de configuración bajo `srv/config/**` (allowlist fijada por `test/domain/no-environment-conditionals.test.ts`;
  un `config` dentro de `srv/adapters/` no cuenta) y documentadas en `.env.example` sin valores reales. Ningún otro código
  lee `process.env`.

## Alternativas evaluadas

- Clase plana como `impl`: evitaría extender `cds.Service`, pero `cds.connect.to` la rechaza (ver Contexto).
- Adaptadores que extienden `cds.Service` con la lógica adentro: acopla la lógica al runtime y obliga a levantar CAP para
  testearla.
- `kinds` personalizados (un `kind` por implementación): agrega una capa de configuración sin ventaja para cinco puertos.
- Registry propio fuera de CAP: reinventa el mecanismo que la spec (4.2) pide aprovechar.
- Resolver la vigencia en UTC: más simple, pero entre las 21:00 y las 24:00 de Argentina evaluaría las reglas contra el día
  siguiente.

## Consecuencias

- Se testea la lógica sin CAP y la resolución por profile con `cds.test`; el paso a producción es configuración.
- Costo: un archivo envoltorio de ~15 líneas por puerto, y las implementaciones reales (etapas 4, 5, 6) lo repiten.
- El estado de los dobles en memoria (jobs, instancias) vive tanto como el proceso: los tests que lo necesiten limpio deben
  crear la clase pura, no reutilizar el servicio resuelto.
- Hasta la etapa 6 `ApprovalPolicy` usa la tabla de ejemplo de la spec 6.3 incluida en el código; luego se cargará de
  `ApprovalRules`.
- En `development` y `production` solo está registrado `ApprovalPolicy`; los demás puertos se registran cuando exista su
  implementación (etapas 4, 5 y 6). Pedirlos antes falla con el error de CAP "Didn't find a configuration".
- La tabla de reglas puede tener huecos de monto: la política falla cerrado y el servicio (etapa 6) debe traducirlo; el
  `AdminService` debería validar que la tabla quede completa.
