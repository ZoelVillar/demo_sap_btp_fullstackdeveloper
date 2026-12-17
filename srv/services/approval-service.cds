// ApprovalService: "My approvals" for approvers (spec 6.2, 8.1). Served at /odata/v4/approval.
// Instance-based restriction (assumption S3): an area approver only sees tasks whose
// `approver` equals their user id; the senior approver sees every task.
using { kpmg.demo.invoiceintake as db } from '../../db/schema';

@path: 'approval'
@requires: ['InvoiceApprover', 'InvoiceSeniorApprover']
service ApprovalService {

  @restrict: [
    { grant: ['READ', 'approve', 'reject'], to: 'InvoiceApprover', where: 'approver = $user' },
    { grant: ['READ', 'approve', 'reject'], to: 'InvoiceSeniorApprover' }
  ]
  entity ApprovalTasks as projection on db.ApprovalTasks
    excluding { createdBy, modifiedBy }
    actions {
      /** Approves the task (implemented in stage 6; stub answers 501). */
      action approve(comment : String);
      /** Rejects the task (stage 6; stub answers 501). */
      action reject(comment : String);
    };

  // Related invoices, read-only. The per-instance filter (area approvers only see invoices
  // they have a task for) is applied in approval-service.ts: a declarative `where exists
  // approvalTasks[...]` needs the association in the projection, and an $expand on it does
  // NOT apply the ApprovalTasks restriction (verified: it leaked other approvers' tasks).
  // All compositions and duplicateOf are excluded so nobody can navigate or $expand from an
  // invoice into attachments, extraction results, history or other approvers' tasks.
  @readonly
  @restrict: [{ grant: 'READ', to: ['InvoiceApprover', 'InvoiceSeniorApprover'] }]
  entity Invoices as projection on db.Invoices
    excluding { createdBy, modifiedBy, attachments, extractionResults, history, approvalTasks, duplicateOf };
}

// @readonly blocks only CRUD writes (POST/PATCH/DELETE answer 405); it does not block bound
// actions. approve / reject stay available because they are authorized by the @restrict on the
// entity above, so an approver can act only on tasks assigned to them (others answer 403).
// Verified at runtime: foreign approve -> 403, own approve -> 501 stub, POST -> 405.
annotate ApprovalService.ApprovalTasks with @readonly;
