// Entry point for the srv/ model. CAP's zero-config model discovery looks
// for a top-level srv/service.cds (or srv/services.cds); it does not scan
// srv/services/ recursively on its own. This file just re-exports what is
// actually defined under srv/services/ (see .claude/rules/arquitectura.md).
using from './services/setup-smoke-service';
