// Stage 0 smoke handler for SetupSmokeService (see setup-smoke-service.cds).
import cds from '@sap/cds';

export class SetupSmokeService extends cds.ApplicationService {
  init() {
    this.on('ping', () => 'pong');
    return super.init();
  }
}
