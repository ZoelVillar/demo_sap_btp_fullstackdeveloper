---
paths:
  - "test/**"
---

# Reglas de testing

- Jest + `cds.test` para servicios OData; tests unitarios puros para `srv/domain/`.
- Estructura: `test/contract/` (contratos de puertos), `test/domain/`, `test/service/`, `test/fixtures/`.
- **Tests de contrato:** una suite por puerto, escrita una sola vez como función que recibe la implementación,
  y ejecutada contra **todas** las implementaciones del puerto disponibles localmente. Es la prueba de que
  son intercambiables (spec sección 9).
- Los tests no dependen de servicios externos: el profile `test` usa la respuesta fija de extracción y el mock
  de S/4. Un test que pegue a la red real va en un archivo `*.integration.test.ts` excluido del `npm test` por defecto.
- Casos mínimos por regla de negocio: camino feliz, borde y error (por ejemplo, CUIT con dígito verificador inválido,
  factura A con neto + IVA ≠ total, duplicado, proveedor bloqueado, confianza bajo el umbral).
- Fixtures ficticios, determinísticos y legibles. Nada de datos reales.
- Nombres descriptivos en inglés: `it('rejects an invoice when the CUIT check digit is invalid')`.
