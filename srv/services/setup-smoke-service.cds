// Stage 0 smoke service.
//
// Purpose: prove that CAP + TypeScript boot correctly (cds watch, OData
// metadata, a handler written in TypeScript). It carries no business logic
// and no business entities: the real services (InvoiceService, ApprovalService,
// AdminService) are defined in Stage 1 (see docs/spec/especificacion.md, section 6.2).
// It is expected to be removed once Stage 1 adds the real services.
@requires: 'authenticated-user'
service SetupSmokeService {
  /** Returns a fixed string to prove the service is up and responding. */
  function ping() returns String;
}
