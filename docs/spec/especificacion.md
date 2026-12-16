# Especificación técnico-funcional: Demo Fullstack SAP BTP

> **Fuente de verdad del proyecto.** Versión 1.1 (16/12/2026), autor: Zoel Villar.
> Este archivo es la conversión a Markdown de `Demo Fullstack SAP BTP - Documento tecnico-funcional.docx`
> (misma carpeta). Los agentes lo leen, **no lo modifican**. Cualquier cambio de alcance lo decide Zoel,
> se actualiza primero el Word y después este archivo.

Recepción inteligente de facturas de proveedores · Preparado para KPMG Argentina (Consulting / Technology).

# 1. Introducción

## 1.1 Propósito del documento

Este documento describe la solución que voy a construir como demo técnica para el proceso de selección de SAP BTP Fullstack Developer en KPMG. Funciona como especificación técnico-funcional: define qué hace la aplicación, cómo está diseñada y por qué se tomaron las decisiones principales. Es la base sobre la que se desarrolla la solución, tanto en mi trabajo directo como en el de los agentes de IA que uso durante el desarrollo (sección 11).

## 1.2 Objetivo de la demo

Mostrar una aplicación fullstack sobre el stack de SAP BTP resolviendo un caso de negocio concreto, con foco en tres aspectos:

- Desarrollo con Fiori Elements y CAP, con integración real a SAP S/4HANA a través de una API publicada.

- Diseño de la integración con servicios de BTP (Document AI, Build Process Automation, Event Mesh, Document Management Service y HANA Cloud). Como no hay una cuenta BTP disponible, en la demo cada servicio se simula con una implementación local que no es de SAP y que respeta el contrato del servicio real. La arquitectura permite reemplazar cada simulación por el servicio real con un cambio de configuración.

- Uso de IA generativa en dos planos: dentro de la solución, para extraer los datos de las facturas, y en el proceso de desarrollo, con un flujo de agentes sobre Claude Code.

## 1.3 Alcance

**Incluido**

- Carga de facturas en PDF o imagen y gestión de adjuntos.
- Extracción automática de los datos de cabecera, con revisión manual cuando hace falta.
- Validaciones de negocio para Argentina (CUIT, duplicados, importes).
- Validación del proveedor contra S/4HANA (Business Partner).
- Regla de decisión configurable y circuito de aprobación con bandeja de tareas.
- Eventos de negocio entre las etapas del proceso.
- Simulación local de los servicios de BTP, respetando el contrato de cada uno.
- Seguridad por roles y preparación para SAP Build Work Zone.
- Empaquetado MTA para Cloud Foundry (build, sin deploy).

**Fuera de alcance**

- Deploy productivo en una cuenta SAP BTP.
- Uso de los servicios reales de BTP: Document AI, BPA, Event Mesh, DMS, HANA Cloud y Generative AI Hub.
- Posiciones de la factura e imputación contable.
- Contabilización de la factura en S/4HANA: solo se lee el maestro de proveedores.
- Validación del CAE contra ARCA.
- Migración de aplicaciones NEO a Cloud Foundry.
- Extensión de aplicaciones Fiori estándar.

## 1.4 Supuestos y restricciones

- No cuento con una cuenta SAP BTP durante el desarrollo. Por eso cada servicio de BTP se consume a través de un puerto con dos implementaciones: una local, que es la que usa la demo, y otra para BTP, que queda definida y se activa por configuración (profiles de CAP).

- La API de S/4HANA se consume desde el sandbox público del SAP Business Accelerator Hub, que es de solo lectura y requiere una API key personal.

- La extracción local usa un LLM externo mediante API key. Las facturas de prueba tienen datos ficticios.

- Ninguna implementación local es un servicio de SAP: Document AI se simula con un LLM, BPA con un workflow en CAP, Event Mesh con el messaging local de CAP, DMS con adjuntos en la base de datos y HANA Cloud con SQLite. Todas respetan el contrato del servicio real. Las diferencias están documentadas en la sección 7.

# 2. Caso de negocio

## 2.1 Contexto

Una empresa argentina recibe por mail decenas de facturas de proveedores por día, en PDF o como foto. Hoy el equipo de cuentas a pagar carga los datos a mano, verifica que el proveedor exista y pide la aprobación por mail según el monto. El proceso es lento, tiene errores de tipeo, no deja trazabilidad y no hay reglas claras sobre quién aprueba qué.

## 2.2 Solución propuesta

Una aplicación diseñada para SAP BTP que recibe la factura, extrae sus datos con IA, los valida contra las reglas fiscales locales y contra el maestro de proveedores de S/4HANA, y la deriva al aprobador que corresponde según una regla configurable. Cada paso queda registrado y publica un evento de negocio, para que otros sistemas puedan reaccionar sin acoplarse a la aplicación.

## 2.3 Roles

| **Rol**                         | **Qué hace en la aplicación**                                                                 |
|---------------------------------|-----------------------------------------------------------------------------------------------|
| **Analista de cuentas a pagar** | Carga facturas, revisa las extracciones con baja confianza y corrige las facturas observadas. |
| **Aprobador de área**           | Aprueba o rechaza las facturas que le corresponden según la regla de decisión.                |
| **Aprobador senior (Finanzas)** | Aprueba facturas de monto alto o de proveedores nuevos.                                       |
| **Administrador**               | Mantiene la tabla de reglas de aprobación y los parámetros, como el umbral de confianza.      |

## 2.4 Particularidades de Argentina

| **Dato**                  | **Regla**                                                                                                                                   |
|---------------------------|---------------------------------------------------------------------------------------------------------------------------------------------|
| **CUIT del emisor**       | 11 dígitos con dígito verificador (módulo 11). Se valida formato y dígito antes de consultar S/4HANA.                                       |
| **Tipo de comprobante**   | Factura A, B o C. En la A el IVA está discriminado y se valida que neto más IVA sea igual al total. En la B y la C se valida solo el total. |
| **Número de comprobante** | Punto de venta (5 dígitos) y número (8 dígitos). Junto con el CUIT y el tipo forman la clave para detectar duplicados.                      |
| **CAE y vencimiento**     | Se extraen y se guardan. La validación contra ARCA queda fuera de alcance.                                                                  |
| **Moneda**                | ARS por defecto. Una factura en otra moneda se marca para revisión.                                                                         |

## 2.5 Ciclo de vida de la factura

La factura recorre estos estados: **Cargada**, **En extracción**, **Requiere revisión** (confianza baja o campos faltantes), **Error de extracción**, **Extraída**, **Observada** (falló una validación), **Validada**, **En aprobación** y los estados finales **Aprobada** o **Rechazada**. Las transiciones se detallan en la sección 5.

# 3. Requerimientos funcionales

| **ID**    | **Requerimiento**                                                                                                       | **Prioridad** |
|-----------|-------------------------------------------------------------------------------------------------------------------------|---------------|
| **RF-01** | Cargar una factura en PDF, PNG o JPG y asociarla como adjunto.                                                          | Alta          |
| **RF-02** | Extraer los datos de cabecera: CUIT, razón social, tipo, punto de venta, número, fecha, neto, IVA, total, moneda y CAE. | Alta          |
| **RF-03** | Enviar a revisión manual las extracciones con confianza menor al umbral o con campos obligatorios faltantes.            | Alta          |
| **RF-04** | Validar CUIT, duplicados y consistencia de importes.                                                                    | Alta          |
| **RF-05** | Validar que el proveedor exista en S/4HANA y no esté bloqueado.                                                         | Alta          |
| **RF-06** | Determinar el nivel de aprobación con una tabla de decisión mantenible sin código.                                      | Alta          |
| **RF-07** | Generar la tarea de aprobación y permitir aprobar o rechazar con comentario.                                            | Alta          |
| **RF-08** | Publicar un evento de negocio en cada cambio de estado relevante.                                                       | Media         |
| **RF-09** | Registrar el historial de cada factura: estado, usuario, fecha y evento.                                                | Media         |
| **RF-10** | Mantener las reglas de aprobación y los parámetros desde una app de administración.                                     | Media         |

# 4. Arquitectura de la solución

## 4.1 Visión general

La solución es una extensión side-by-side sobre SAP BTP, alineada con Clean Core: S/4HANA no se modifica y solo se consume a través de APIs publicadas. Se organiza en tres capas: presentación con Fiori Elements, servicios CAP y un dominio que concentra las reglas de negocio. El dominio no conoce a ningún servicio externo. Se comunica a través de puertos (interfaces TypeScript), y cada puerto tiene implementaciones intercambiables que CAP resuelve según el profile activo. En la demo están activas las implementaciones locales, que simulan los servicios de BTP. Las implementaciones de BTP quedan definidas y se activan por configuración, sin tocar el código de negocio.

## 4.2 Por qué puertos y adaptadores

La arquitectura hexagonal (ports & adapters) resuelve tres problemas concretos de este proyecto:

- Permite desarrollar y probar sin una cuenta BTP, sin escribir código pensado para un mock.

- Hace explícito el contrato de cada integración, lo que ordena el trabajo de los agentes de IA y las revisiones de código.

- Reduce el paso a producción a configuración: instancias, destinos y bindings.

CAP ya ofrece este mecanismo de forma nativa: el código llama a un servicio por su nombre lógico y la configuración por profile decide qué implementación responde. La arquitectura aprovecha ese mecanismo en lugar de reinventarlo.

![Arquitectura de la solución: capas y puertos. Local es la implementación que usa la demo; BTP, la que se activa en producción.](img/figura-1-arquitectura.png)

*Figura 1. Arquitectura de la solución: capas y puertos. Local es la implementación que usa la demo; BTP, la que se activa en producción.*

## 4.3 Puertos

Cada puerto tiene una implementación local, que es la que usa la demo, y otra para BTP, como muestra la figura 1. ApprovalPolicy es la excepción: es lógica de dominio que se resuelve con una tabla de decisión en CAP y que, en BTP, puede delegarse en una decisión de Build Process Automation. La sección 7 detalla el contrato de cada integración.

## 4.4 Factory de proveedores de LLM

La implementación local de DocumentExtraction usa un LLM. Para no atar la solución a un proveedor agrego un segundo nivel de abstracción: un puerto LlmProvider y un factory con registro (registry) que crea el proveedor indicado en la configuración. Sumar un proveedor nuevo es registrarlo, sin modificar el código existente (principio abierto/cerrado).

![Segundo nivel de abstracción: factory de proveedores de LLM.](img/figura-2-factory-llm.png)

*Figura 2. Segundo nivel de abstracción: factory de proveedores de LLM.*

- El proveedor, el modelo y las credenciales se toman del profile y de variables de entorno.

- El adaptador le pide al modelo una salida estructurada según un esquema de campos, equivalente al esquema de extracción de Document AI.

- La respuesta se valida contra el esquema y se mapea a un ExtractionResult del dominio (capa anticorrupción). Si no es válida hay un reintento acotado y después un error de dominio.

- El adaptador replica el contrato asincrónico de Document AI (job con estados PENDING, DONE y FAILED) y devuelve un nivel de confianza por campo.

- En BTP el proveedor natural es SAP Generative AI Hub, que suma gobierno de modelos, filtrado de contenido y enmascaramiento de datos.

Uso un LLM en lugar de una respuesta fija porque la extracción con IA generativa es la misma técnica que SAP Document AI aplica sobre esquemas. El LLM no es SAP Document AI: lo simula respetando su contrato. Así la demo muestra un comportamiento realista (documentos distintos, confianza variable, errores) y no un caso ideal. La respuesta fija se mantiene para los tests, que tienen que ser determinísticos.

## 4.5 Configuración por profile

| **Componente**        | **development**     | **test**            | **production**              |
|-----------------------|---------------------|---------------------|-----------------------------|
| **Persistencia**      | SQLite (archivo)    | SQLite en memoria   | HANA Cloud                  |
| **Messaging**         | File-based          | Local en memoria    | Event Mesh                  |
| **Extracción**        | LLM (Claude)        | Respuesta fija      | Document AI                 |
| **Proveedores (S/4)** | Sandbox del API Hub | Mock de CAP         | S/4HANA vía destino         |
| **Workflow**          | Local en CAP        | Local en CAP        | Build Process Automation    |
| **Documentos**        | Adjuntos en la base | Adjuntos en la base | Document Management Service |

La demo se ejecuta con los profiles development y test. El profile production queda configurado, pero no se ejecuta porque requiere una cuenta BTP.

Cuando haya una cuenta BTP disponible, el profile hybrid de CAP permite correr la aplicación local contra servicios reales (por ejemplo, Document AI o HANA Cloud) antes de desplegar.

# 5. Flujo de la aplicación

## 5.1 Flujo principal

1.  **Carga.** El analista sube el PDF desde la app. El documento se guarda en DocumentStorage.

2.  **Extracción.** Se crea un job en DocumentExtraction. Si falta un campo obligatorio o la confianza está debajo del umbral, el analista corrige y confirma, como en la pantalla de validación de Document AI.

3.  **Validación.** El dominio valida CUIT, duplicados e importes, y consulta en S/4HANA que el proveedor exista y no esté bloqueado.

4.  **Decisión.** ApprovalPolicy evalúa la tabla de decisión: aprobación automática, aprobador de área o aprobador senior.

5.  **Aprobación.** ApprovalWorkflow crea la tarea. La decisión del aprobador vuelve como evento y actualiza la factura, igual que el callback de un proceso de BPA.

![Flujo principal de una factura, con los eventos que se publican en cada paso.](img/figura-3-flujo.png)

*Figura 3. Flujo principal de una factura, con los eventos que se publican en cada paso.*

## 5.2 Flujos alternativos

| **Situación**                                            | **Comportamiento**                                                                                                                                 |
|----------------------------------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------|
| **Extracción fallida**                                   | Estado Error de extracción. El analista puede reintentar o cargar los datos a mano.                                                                |
| **Proveedor inexistente, bloqueado o factura duplicada** | La factura queda Observada con el motivo (y la referencia a la original, si es duplicada). No se inicia la aprobación.                             |
| **Proveedor nuevo**                                      | Se deriva siempre al aprobador senior, sin importar el monto.                                                                                      |
| **S/4HANA no disponible**                                | Reintento con backoff. Si persiste, la factura queda en Extraída y la validación se reintenta más tarde: nada se aprueba sin validar el proveedor. |

## 5.3 Eventos de negocio

| **Evento**                            | **Emisor**       | **Consumidores**           | **Datos principales**          |
|---------------------------------------|------------------|----------------------------|--------------------------------|
| **InvoiceUploaded**                   | InvoiceService   | Extracción                 | ID de factura y adjunto        |
| **InvoiceExtracted**                  | InvoiceService   | Validación                 | Campos extraídos y confianza   |
| **InvoiceValidated**                  | InvoiceService   | ApprovalPolicy y workflow  | Proveedor e importe            |
| **ApprovalRequested**                 | ApprovalWorkflow | Bandeja de tareas          | Nivel y aprobador              |
| **InvoiceApproved / InvoiceRejected** | ApprovalService  | InvoiceService e historial | Decisión, comentario y usuario |

En la demo, los eventos viajan por el messaging local de CAP. En BTP viajarían por SAP Event Mesh sin cambiar el código que los emite o los consume. Usan el formato CloudEvents con un namespace propio de la aplicación. Los consumidores son idempotentes: si un evento llega dos veces, no se procesa dos veces.

# 6. Modelo de datos y servicios

## 6.1 Entidades

Todas las entidades usan los aspectos estándar de CAP (cuid y managed) para identificadores y datos de auditoría.

| **Entidad**            | **Contenido**                                                                                                                                                |
|------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Invoices**           | Cabecera de la factura: CUIT y razón social del proveedor, tipo, punto de venta, número, fecha, neto, IVA, total, moneda, CAE, estado y nivel de aprobación. |
| **InvoiceAttachments** | Documento original (PDF o imagen) asociado a la factura.                                                                                                     |
| **ExtractionResults**  | Valor y confianza de cada campo extraído, e indicador de corrección manual.                                                                                  |
| **ApprovalTasks**      | Tarea de aprobación: nivel, aprobador, estado, decisión, comentario y fechas.                                                                                |
| **ApprovalRules**      | Tabla de decisión: condición, rango de importe, nivel resultante, prioridad y vigencia.                                                                      |
| **InvoiceHistory**     | Historial de estados y eventos de cada factura.                                                                                                              |

## 6.2 Servicios OData V4

| **Servicio**        | **App**              | **Rol**       | **Operaciones principales**                                                                   |
|---------------------|----------------------|---------------|-----------------------------------------------------------------------------------------------|
| **InvoiceService**  | Gestión de facturas  | Analista      | Alta y consulta de facturas, adjuntos y acciones Procesar, Confirmar extracción y Reintentar. |
| **ApprovalService** | Mis aprobaciones     | Aprobadores   | Tareas propias y acciones Aprobar y Rechazar.                                                 |
| **AdminService**    | Reglas de aprobación | Administrador | Mantenimiento de las reglas y los parámetros.                                                 |

## 6.3 Regla de decisión

La regla aplica el mismo concepto que las Business Rules de BPA: una tabla que el administrador mantiene sin tocar código. Las reglas se evalúan por prioridad. Valores de ejemplo:

| **Prioridad** | **Condición**                            | **Nivel de aprobación** |
|---------------|------------------------------------------|-------------------------|
| 1             | Proveedor nuevo (sin facturas aprobadas) | Aprobador senior        |
| 2             | Total hasta \$ 500.000                   | Aprobación automática   |
| 3             | Total entre \$ 500.000,01 y \$ 5.000.000 | Aprobador de área       |
| 4             | Total mayor a \$ 5.000.000               | Aprobador senior        |

# 7. Integraciones: servicio real e implementación local

Salvo S/4HANA, que se consume de verdad a través del sandbox, ninguna implementación local es un servicio de SAP: son simulaciones que respetan el contrato del servicio real. Gracias a los puertos, reemplazarlas por el servicio real es un cambio de configuración, no de código de negocio. Para cada integración se detalla qué contrato respeta la simulación y qué cambia al usar el servicio real.

| **Servicio**                        | **Contrato del servicio real**                                                                                                   | **Implementación local (demo)**                                                                 | **Qué cambia en BTP**                                                                             |
|-------------------------------------|----------------------------------------------------------------------------------------------------------------------------------|-------------------------------------------------------------------------------------------------|---------------------------------------------------------------------------------------------------|
| **SAP S/4HANA (Business Partner)**  | API OData Business Partner (A2X). Solo APIs publicadas.                                                                          | Sandbox del SAP Business Accelerator Hub con API key, de solo lectura. Es una integración real. | Destino a S/4HANA: communication arrangement en S/4HANA Cloud o Cloud Connector si es on-premise. |
| **SAP Document AI**                 | Job asincrónico: se envía el documento, se consulta el estado (PENDING, DONE, FAILED) y se obtienen los campos con su confianza. | Simulación: adaptador LLM con el mismo contrato y el mismo esquema de campos.                   | Instancia, service key y destino con OAuth2. Calidad real del modelo y límites del plan.          |
| **SAP Build Process Automation**    | API trigger: se crea una instancia de proceso con su definitionId y un contexto. Las tareas llegan a la bandeja del usuario.     | Simulación: workflow en CAP con el mismo payload de entrada y eventos de salida.                | Modelar y desplegar el proceso, destino con OAuth2 y bandeja My Inbox en Work Zone.               |
| **SAP Event Mesh**                  | Colas y suscripciones a topics.                                                                                                  | Simulación: messaging file-based de CAP.                                                        | Instancia, binding y colas. El código que emite y consume eventos no cambia.                      |
| **SAP Document Management Service** | Repositorio CMIS (integration option).                                                                                           | Simulación: adjuntos en la base de datos.                                                       | Instancia, repositorio y plugin de CAP para DMS.                                                  |
| **SAP HANA Cloud**                  | Contenedor HDI.                                                                                                                  | Sustituto: SQLite.                                                                              | Instancia de HANA Cloud y despliegue HDI desde el MTA.                                            |
| **SAP Generative AI Hub**           | Acceso gobernado a modelos: orquestación, filtrado y enmascaramiento.                                                            | Sustituto: proveedor Anthropic a través del factory.                                            | Registrar el proveedor de Generative AI Hub y cambiar la configuración.                           |

La implementación local no cubre la autenticación entre servicios, los tiempos reales de respuesta, las cuotas de los planes ni la calidad del modelo de Document AI. Son los primeros puntos a validar al pasar a una cuenta BTP (sección 13).

# 8. Seguridad, roles y SAP Build Work Zone

## 8.1 Roles

| **Role template**     | **Role collection** | **Acceso**                         |
|-----------------------|---------------------|------------------------------------|
| InvoiceClerk          | INV_Clerk           | InvoiceService                     |
| InvoiceApprover       | INV_Approver        | ApprovalService, nivel de área     |
| InvoiceSeniorApprover | INV_SeniorApprover  | ApprovalService, todos los niveles |
| InvoiceAdmin          | INV_Admin           | AdminService                       |

Las restricciones se declaran en el modelo CDS, a nivel de servicio y de instancia: cada aprobador ve solo sus tareas. En local se prueban con usuarios simulados por rol. En BTP, los role templates se definen en xs-security.json y se agrupan en role collections.

## 8.2 Preparación para SAP Build Work Zone

Sin una cuenta BTP no se puede armar el sitio, pero la aplicación queda lista para integrarse:

- Cada app define su intent de navegación (objeto semántico y acción) en el manifest, que es lo que Work Zone convierte en tile.

- Las apps declaran el nombre de servicio de sap.cloud, necesario para que el HTML5 Application Repository y Work Zone las reconozcan.

- El MTA define managed approuter y HTML5 Application Repository.

- Los roles de la aplicación se mapean a role collections, que en Work Zone se asignan a los roles del sitio.

| **App**              | **Intent**              | **Tile**                | **Rol**       |
|----------------------|-------------------------|-------------------------|---------------|
| Gestión de facturas  | SupplierInvoice-manage  | Facturas de proveedores | Analista      |
| Mis aprobaciones     | SupplierInvoice-approve | Mis aprobaciones        | Aprobadores   |
| Reglas de aprobación | ApprovalRule-maintain   | Reglas de aprobación    | Administrador |

Estructura prevista del sitio: un content provider con las tres apps, un catálogo Facturas de proveedores, un grupo para la página de inicio y tres roles de sitio alineados con las role collections.

# 9. Calidad y buenas prácticas

| **Práctica**                       | **Cómo se aplica**                                                                                                                                   |
|------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------|
| **TypeScript y tipos generados**   | Interfaces para cada puerto y tipos del modelo CDS generados con cds-typer.                                                                          |
| **Tests de contrato**              | La misma suite corre contra todas las implementaciones de un puerto. Es la prueba de que son intercambiables.                                        |
| **Tests de servicio y de dominio** | cds.test sobre los servicios OData y tests unitarios de las reglas (CUIT, importes, decisión).                                                       |
| **Errores de dominio**             | ExtractionFailed, LowConfidence, SupplierNotFound y DuplicateInvoice. El dominio no conoce errores HTTP.                                             |
| **Resiliencia**                    | Timeouts, reintentos con backoff e idempotencia en los consumidores de eventos.                                                                      |
| **Observabilidad**                 | Logs estructurados con el ID de factura como correlación. En el adaptador LLM se registran proveedor, modelo, latencia y tokens.                     |
| **Calidad de la UI**               | UI5 linter y validación del manifest. Fiori Elements guiado por anotaciones.                                                                         |
| **Secretos**                       | API keys locales en un .env fuera del repositorio. En BTP, credenciales desde bindings y Destination Service.                                        |
| **Estándares y code review**       | ESLint, Prettier, conventional commits y un CLAUDE.md con las convenciones del proyecto. Revisión automática y revisión humana antes de cada commit. |

# 10. Decisiones de arquitectura

| **Decisión**                                     | **Alternativas evaluadas**                                   | **Motivo**                                                                                                                           |
|--------------------------------------------------|--------------------------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------|
| **CAP Node.js con TypeScript**                   | JavaScript; CAP Java                                         | Contratos explícitos para puertos y adaptadores, y tipos del modelo CDS. Es el runtime en el que tengo más experiencia.              |
| **Fiori Elements (OData V4)**                    | SAPUI5 freestyle                                             | Apps transaccionales estándar: menos código, consistencia con las guías Fiori y mantenimiento por anotaciones.                       |
| **Puertos y adaptadores resueltos por profile**  | Llamadas directas a cada servicio; condicionales por entorno | Testabilidad, independencia de BTP durante el desarrollo y paso a producción solo por configuración, con el mecanismo nativo de CAP. |
| **LLM como implementación local de Document AI** | Respuesta JSON fija                                          | Comportamiento realista con documentos variados y confianza por campo. La respuesta fija queda para los tests.                       |
| **Factory con registry para proveedores LLM**    | Un único SDK de proveedor                                    | Independencia del proveedor y camino directo a Generative AI Hub.                                                                    |
| **Workflow local con el contrato de BPA**        | Motor BPMN externo; solo registrar el disparo                | Muestra el ciclo completo (tarea, decisión y callback) sin sumar otra plataforma.                                                    |
| **Eventos entre etapas**                         | Llamadas síncronas encadenadas                               | Desacople, tolerancia a fallas y posibilidad de que otros sistemas se suscriban.                                                     |
| **S/4HANA vía sandbox del API Hub**              | Mock local                                                   | Integración real con una API publicada de S/4HANA sin necesitar un sistema propio.                                                   |
| **DMS con adjuntos locales**                     | Alfresco Community (CMIS) en Docker                          | El costo de configuración no compensa el valor para la demo.                                                                         |

# 11. Desarrollo asistido por IA

## 11.1 Enfoque

El desarrollo sigue un enfoque spec-driven: este documento y un archivo CLAUDE.md con las convenciones del proyecto son la fuente de verdad. Uso Claude Code con subagentes especializados, cada uno con permisos acotados y con servidores MCP de SAP para trabajar con contexto oficial de CAP, UI5 y Fiori. Yo defino el diseño, reviso cada entrega y apruebo cada commit.

![Flujo de agentes de desarrollo con revisión humana.](img/figura-4-agentes.png)

*Figura 4. Flujo de agentes de desarrollo con revisión humana.*

## 11.2 Agentes y controles

- **Orquestador:** planifica cada etapa y delega. No hace commits sin mi aprobación.

- **Agente CAP:** modelo CDS, servicios, handlers y adaptadores, con el CAP MCP server. Respeta los contratos de los puertos.

- **Agente Fiori:** apps Fiori Elements y anotaciones, con los MCP servers de UI5 y Fiori. Valida con UI5 linter.

- **Agente QA:** escribe y ejecuta tests. No modifica código productivo: reporta las fallas.

- **Agente Reviewer:** solo lectura. Revisa contra el CLAUDE.md (seguridad, Clean Core, APIs deprecadas) y entrega hallazgos priorizados.

- **Controles:** hooks que corren lint y tests después de cada edición, un commit por etapa con conventional commits y revisión humana obligatoria. La IA acelera el trabajo, pero el diseño y la validación final son míos.

# 12. Plan de desarrollo

Orden de construcción por etapas. Cada etapa termina con tests en verde, revisión y commit.

| **Etapa**                   | **Entregable**                                                      | **Criterio de terminado**                          |
|-----------------------------|---------------------------------------------------------------------|----------------------------------------------------|
| **0. Setup**                | Proyecto CAP con TypeScript, linters, CLAUDE.md, agentes y hooks    | El proyecto levanta y los hooks se ejecutan        |
| **1. Modelo y servicios**   | Entidades, servicios OData y roles con usuarios simulados           | Servicios expuestos y restricciones probadas       |
| **2. Puertos y mocks**      | Contratos TypeScript, implementaciones de test y tests de contrato  | Suite de contrato en verde                         |
| **3. App de facturas**      | List Report y Object Page con adjuntos                              | Carga y consulta de facturas desde la UI           |
| **4. Extracción**           | Adaptador LLM, factory de proveedores y revisión manual             | Factura de prueba extraída con confianza por campo |
| **5. Validaciones y S/4**   | Reglas de Argentina e integración con el sandbox de S/4HANA         | Proveedor validado contra la API real              |
| **6. Aprobación y eventos** | Eventos, tabla de decisión, workflow local y bandeja                | Flujo completo de punta a punta                    |
| **7. Preparación BTP**      | mta.yaml, xs-security.json, approuter, intents y profile production | El build del MTA genera el .mtar                   |
| **8. Cierre**               | README, guion de la demo y revisión final                           | Demo reproducible desde cero                       |

# 13. Camino a producción en SAP BTP

Pasos para llevar la solución a una cuenta BTP, en este orden:

1.  Crear la subcuenta con Cloud Foundry y asignar los entitlements: HANA Cloud, Document AI, BPA, Event Mesh, DMS, Work Zone y Generative AI Hub (SAP AI Core).

2.  Crear las instancias de servicio y los destinos a S/4HANA, Document AI y BPA.

3.  Validar con el profile hybrid: la aplicación local contra los servicios reales, empezando por Document AI y HANA Cloud.

4.  Modelar y desplegar en BPA el proceso de aprobación con su API trigger y la regla de decisión.

5.  Desplegar el MTA y configurar el sitio de Work Zone con sus roles.

6.  Asignar las role collections y probar de punta a punta con usuarios reales.

Ninguno de estos pasos requiere cambiar el código de negocio. Ese es el criterio con el que está diseñada la arquitectura.
