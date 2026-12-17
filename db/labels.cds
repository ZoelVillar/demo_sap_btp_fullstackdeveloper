// UI labels for the domain model. Texts live in db/_i18n (default: English, es: Spanish).
using { kpmg.demo.invoiceintake as m } from './schema';

annotate m.Invoices with {
  issuerTaxId       @title: '{i18n>issuerTaxId}';
  issuerName        @title: '{i18n>issuerName}';
  invoiceType       @title: '{i18n>invoiceType}';
  pointOfSale       @title: '{i18n>pointOfSale}';
  invoiceNumber     @title: '{i18n>invoiceNumber}';
  invoiceDate       @title: '{i18n>invoiceDate}';
  netAmount         @title: '{i18n>netAmount}';
  vatAmount         @title: '{i18n>vatAmount}';
  totalAmount       @title: '{i18n>totalAmount}';
  currency          @title: '{i18n>currency}';
  cae               @title: '{i18n>cae}';
  caeExpiryDate     @title: '{i18n>caeExpiryDate}';
  status            @title: '{i18n>status}';
  approvalLevel     @title: '{i18n>approvalLevel}';
  observationReason @title: '{i18n>observationReason}';
  duplicateOf       @title: '{i18n>duplicateOf}';
};

annotate m.InvoiceAttachments with {
  fileName  @title: '{i18n>fileName}';
  mediaType @title: '{i18n>mediaType}';
  fileSize  @title: '{i18n>fileSize}';
  content   @title: '{i18n>content}';
};

annotate m.ExtractionResults with {
  fieldName         @title: '{i18n>fieldName}';
  value             @title: '{i18n>value}';
  confidence        @title: '{i18n>confidence}';
  manuallyCorrected @title: '{i18n>manuallyCorrected}';
};

annotate m.ApprovalTasks with {
  level     @title: '{i18n>level}';
  approver  @title: '{i18n>approver}';
  status    @title: '{i18n>status}';
  decision  @title: '{i18n>decision}';
  comment   @title: '{i18n>comment}';
  decidedAt @title: '{i18n>decidedAt}';
};

annotate m.ApprovalRules with {
  priority   @title: '{i18n>priority}';
  condition  @title: '{i18n>condition}';
  amountFrom @title: '{i18n>amountFrom}';
  amountTo   @title: '{i18n>amountTo}';
  level      @title: '{i18n>level}';
  validFrom  @title: '{i18n>validFrom}';
  validTo    @title: '{i18n>validTo}';
};

annotate m.InvoiceHistory with {
  status  @title: '{i18n>status}';
  event   @title: '{i18n>event}';
  user    @title: '{i18n>user}';
  at      @title: '{i18n>at}';
  details @title: '{i18n>details}';
};

annotate m.Parameters with {
  name        @title: '{i18n>paramName}';
  value       @title: '{i18n>value}';
  description @title: '{i18n>description}';
};
