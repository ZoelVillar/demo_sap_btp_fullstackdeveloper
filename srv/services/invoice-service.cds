// InvoiceService: invoice intake for the accounts-payable clerk (spec 6.2, 8.1).
// Served at /odata/v4/invoice.
using { kpmg.demo.invoiceintake as db } from '../../db/schema';

@path: 'invoice'
@requires: 'InvoiceClerk'
service InvoiceService {

  entity Invoices as projection on db.Invoices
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
}

// Fields driven by the process (extraction, validation, decision) cannot be set by clients.
annotate InvoiceService.Invoices with {
  status            @readonly;
  approvalLevel     @readonly;
  observationReason @readonly;
  duplicateOf       @readonly;
};
