import cds from '@sap/cds';
import { ApprovalTasks, Invoices } from '#cds-models/ApprovalService';

// Stage 1: approve / reject are declared (contract) and answer 501 until stage 6
// (approval workflow and business events).
const NOT_IMPLEMENTED = 501;

export class ApprovalService extends cds.ApplicationService {
  init() {
    for (const action of ['approve', 'reject']) {
      this.on(action, req =>
        req.reject(NOT_IMPLEMENTED, 'ACTION_NOT_IMPLEMENTED', undefined, [action, '6']),
      );
    }

    // Instance-based restriction for invoices (assumption S3): the senior approver sees all
    // invoices; an area approver only the ones with a task assigned to them.
    this.before('READ', Invoices, req => {
      if (req.user.is('InvoiceSeniorApprover')) return;
      const ownInvoiceIds = SELECT.from(ApprovalTasks)
        .columns('invoice_ID')
        .where({ approver: req.user.id });
      // req.query is typed as the generic Query union; for a READ it is a SELECT.
      (req.query as unknown as cds.ql.SELECT<unknown>).where({ ID: { in: ownInvoiceIds } });
    });

    return super.init();
  }
}
