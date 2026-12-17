// AdminService: maintenance of the decision table and parameters (spec 6.2, 8.1).
// Served at /odata/v4/admin.
using { kpmg.demo.invoiceintake as db } from '../../db/schema';

@path: 'admin'
@requires: 'InvoiceAdmin'
service AdminService {
  entity ApprovalRules as projection on db.ApprovalRules;
  entity Parameters    as projection on db.Parameters;
}
