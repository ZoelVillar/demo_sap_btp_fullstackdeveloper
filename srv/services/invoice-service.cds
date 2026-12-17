// InvoiceService: invoice intake for the accounts-payable clerk (spec 6.2, 8.1).
// Served at /odata/v4/invoice.
using { kpmg.demo.invoiceintake as db } from '../../db/schema';

@path: 'invoice'
@requires: 'InvoiceClerk'
service InvoiceService {

  // statusCriticality maps the status to the Fiori semantic colors
  // (0 neutral, 1 negative, 2 critical, 3 positive, 5 information). Computed in the projection,
  // so the persistence model stays untouched.
  entity Invoices as projection on db.Invoices {
    *,
    case status
      when 'Approved'         then 3
      when 'Rejected'         then 1
      when 'Observed'         then 1
      when 'ExtractionFailed' then 1
      when 'NeedsReview'      then 2
      when 'Extracting'       then 5
      when 'Extracted'        then 5
      when 'Validated'        then 5
      when 'InApproval'       then 5
      else 0
    end as statusCriticality : Integer @readonly
  }
    actions {
      /** Starts extraction (implemented in stage 4; stub answers 501). */
      action process();
      /** Confirms the extracted data after manual review (stage 4; stub 501). */
      action confirmExtraction();
      /** Retries a failed extraction (stage 4; stub 501). */
      action retry();
    };

  entity InvoiceAttachments as projection on db.InvoiceAttachments;
  entity ExtractionResults  as projection on db.ExtractionResults;

  @readonly
  entity InvoiceHistory as projection on db.InvoiceHistory;

  // Tasks are created and decided only by the workflow (ApprovalService); the clerk reads them.
  @readonly
  entity ApprovalTasks as projection on db.ApprovalTasks;
}

// Fields driven by the process (extraction, validation, decision) cannot be set by clients.
annotate InvoiceService.Invoices with {
  status            @readonly;
  approvalLevel     @readonly;
  observationReason @readonly;
  duplicateOf       @readonly;
};

// fileSize is measured by the server on upload (see invoice-service.ts), never set by clients.
// mediaType stays writable on purpose (clients create the row with it before the PUT of the
// content); the handler checks it against the real bytes and refuses to change it afterwards
// without new content. Making it @readonly would also drop it from the creation payload.
annotate InvoiceService.InvoiceAttachments with {
  fileSize @readonly;
  content   @Core.AcceptableMediaTypes: ['application/pdf', 'image/png', 'image/jpeg'];
};
