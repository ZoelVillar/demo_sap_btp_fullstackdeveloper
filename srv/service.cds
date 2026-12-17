// Entry point for the srv/ model. CAP's zero-config model discovery looks
// for a top-level srv/service.cds (or srv/services.cds); it does not scan
// srv/services/ recursively on its own, so every service is referenced here.
using from './services/invoice-service';
using from './services/approval-service';
using from './services/admin-service';
