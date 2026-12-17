// Domain model of the invoice intake demo (spec 2.4, 2.5, 6.1; ADR-0009).
// Business logic (validation, decision, workflow) lives in later stages: this file
// only defines structure. UI labels live in labels.cds + _i18n/.
using { cuid, managed } from '@sap/cds/common';

namespace kpmg.demo.invoiceintake;

/** Invoice lifecycle (spec 2.5). Values are stable technical codes; labels come from i18n. */
@assert.range
type InvoiceStatus : String(20) enum {
  Uploaded;
  Extracting;
  NeedsReview;
  ExtractionFailed;
  Extracted;
  Observed;
  Validated;
  InApproval;
  Approved;
  Rejected;
}

/** Argentine voucher type (spec 2.4). */
@assert.range
type InvoiceType : String(1) enum {
  A;
  B;
  C;
}

/** Approval level resulting from the decision table (spec 6.3). */
@assert.range
type ApprovalLevel : String(10) enum {
  AUTO;
  AREA;
  SENIOR;
}

@assert.range
type TaskStatus : String(10) enum {
  Open;
  Approved;
  Rejected;
  Cancelled;
}

/** Condition kinds understood by the decision table (spec 6.3). */
@assert.range
type RuleCondition : String(20) enum {
  NewSupplier;
  AmountRange;
}

/** Accepted document formats (PDF/PNG/JPG). @assert.range makes the CAP runtime reject values outside the enum
 *  (named enums are not validated without it). */
@assert.range
type DocumentMediaType : String(20) enum {
  pdf  = 'application/pdf';
  png  = 'image/png';
  jpeg = 'image/jpeg';
}

type TaxId : String(11);
type Amount : Decimal(15, 2);

// Duplicate key (spec 2.4): issuer CUIT + voucher type + point of sale + number.
// @assert.unique makes CAP check it at runtime and creates a DB unique constraint.
@assert.unique.duplicateKey: [issuerTaxId, invoiceType, pointOfSale, invoiceNumber]
entity Invoices : cuid, managed {
  issuerTaxId        : TaxId;
  issuerName         : String(120);
  invoiceType        : InvoiceType;
  pointOfSale        : String(5);
  invoiceNumber      : String(8);
  invoiceDate        : Date;
  netAmount          : Amount;
  vatAmount          : Amount;
  totalAmount        : Amount;
  currency           : String(3) default 'ARS';
  cae                : String(14);
  caeExpiryDate      : Date;
  status             : InvoiceStatus default #Uploaded;
  approvalLevel      : ApprovalLevel;
  observationReason  : String(500);
  duplicateOf        : Association to Invoices;
  attachments        : Composition of many InvoiceAttachments on attachments.invoice = $self;
  extractionResults  : Composition of many ExtractionResults on extractionResults.invoice = $self;
  approvalTasks      : Composition of many ApprovalTasks on approvalTasks.invoice = $self;
  history            : Composition of many InvoiceHistory on history.invoice = $self;
}

/** Original document, stored in the local DB (DMS simulation, ADR-0009). */
entity InvoiceAttachments : cuid, managed {
  invoice   : Association to Invoices;
  fileName  : String(255);
  mediaType : DocumentMediaType @Core.IsMediaType;
  fileSize  : Integer;
  content   : LargeBinary @Core.MediaType: mediaType @Core.ContentDisposition.Filename: fileName;
}

/** One row per extracted field. Confidence is in [0, 1]. */
entity ExtractionResults : cuid, managed {
  invoice         : Association to Invoices;
  fieldName       : String(60);
  value           : String(500);
  confidence      : Decimal(4, 3);
  manuallyCorrected : Boolean default false;
}

entity ApprovalTasks : cuid, managed {
  invoice   : Association to Invoices;
  level     : ApprovalLevel;
  approver  : String(255); // user id; matched against $user.id for instance-based restriction
  status    : TaskStatus default #Open;
  decision  : String(10);  // 'APPROVED' | 'REJECTED' once decided
  comment   : String(1000);
  decidedAt : Timestamp;
}

/** Decision table maintained by the admin without code changes (spec 6.3). */
entity ApprovalRules : cuid, managed {
  priority   : Integer;
  condition  : RuleCondition;
  amountFrom : Amount;
  amountTo   : Amount;
  level      : ApprovalLevel;
  validFrom  : Date;
  validTo    : Date;
}

entity InvoiceHistory : cuid, managed {
  invoice : Association to Invoices;
  status  : InvoiceStatus;
  event   : String(60);
  user    : String(255);
  at      : Timestamp;
  details : String(500);
}

/**
 * Minimal key/value parameters (assumption S1 of docs/plans/etapa-1.md).
 * Keyed by name, so no cuid.
 */
entity Parameters : managed {
  key name    : String(60);
  value       : String(255);
  description : String(255);
}

using from './labels';
