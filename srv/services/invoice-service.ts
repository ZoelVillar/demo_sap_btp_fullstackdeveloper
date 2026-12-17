import cds from '@sap/cds';
import { Invoices } from '#cds-models/InvoiceService';

// Stage 1: actions are declared so the OData contract is fixed, but not implemented yet.
// process / confirmExtraction / retry arrive in stage 4 (extraction) and stage 5 (validation).
const NOT_IMPLEMENTED = 501;

export class InvoiceService extends cds.ApplicationService {
  init() {
    for (const action of ['process', 'confirmExtraction', 'retry']) {
      this.on(action, req =>
        req.reject(NOT_IMPLEMENTED, 'ACTION_NOT_IMPLEMENTED', undefined, [action, '4']),
      );
    }

    // Duplicate key guard (spec 2.4). The DB unique constraint is the backstop; this check
    // turns the violation into a clean 409 instead of a raw database error. The richer
    // duplicate handling (DuplicateInvoice, link to the original) belongs to stage 5.
    this.before(['CREATE', 'UPDATE'], Invoices, async req => {
      const { ID } = req.data;
      const current = ID ? await SELECT.one.from(Invoices).where({ ID }) : undefined;
      const key = {
        issuerTaxId: req.data.issuerTaxId ?? current?.issuerTaxId,
        invoiceType: req.data.invoiceType ?? current?.invoiceType,
        pointOfSale: req.data.pointOfSale ?? current?.pointOfSale,
        invoiceNumber: req.data.invoiceNumber ?? current?.invoiceNumber,
      };
      if (Object.values(key).some(v => v == null)) return;
      const clash = await SELECT.one.from(Invoices).columns('ID').where(key);
      if (clash && clash.ID !== ID) req.reject(409, 'DUPLICATE_INVOICE');
    });

    return super.init();
  }
}
