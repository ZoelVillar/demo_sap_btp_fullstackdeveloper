// UI annotations of the "Supplier invoice management" app (spec 6.2, 8.2; ADR-0002).
// Field labels come from db/labels.cds; the texts below live in app/invoices/_i18n (en, es).
using InvoiceService from '../../srv/services/invoice-service';

// ---------------------------------------------------------------------------------------------
// Invoices: list report + object page
// ---------------------------------------------------------------------------------------------
annotate InvoiceService.Invoices with @(
  // Invoices follow the process lifecycle: the clerk never deletes them from the UI. UI-only hint:
  // it is not a server restriction (the app removes an invoice it just created if its upload fails).
  UI.DeleteHidden: true,

  UI.HeaderInfo: {
    TypeName      : '{i18n>invoice}',
    TypeNamePlural: '{i18n>invoices}',
    Title         : { Value: issuerName },
    Description   : { Value: issuerTaxId }
  },

  UI.SelectionFields: [
    status,
    issuerTaxId,
    issuerName,
    invoiceType,
    invoiceDate
  ],

  UI.PresentationVariant: {
    SortOrder     : [{ Property: invoiceDate, Descending: true }],
    Visualizations: ['@UI.LineItem']
  },

  UI.LineItem: [
    { Value: issuerTaxId,   ![@UI.Importance]: #High },
    { Value: issuerName,    ![@UI.Importance]: #High },
    { Value: invoiceType,   ![@UI.Importance]: #Medium },
    { Value: pointOfSale,   ![@UI.Importance]: #Medium },
    { Value: invoiceNumber, ![@UI.Importance]: #High },
    { Value: invoiceDate,   ![@UI.Importance]: #High },
    { Value: totalAmount,   ![@UI.Importance]: #High },
    {
      Value                    : status,
      Criticality              : statusCriticality,
      CriticalityRepresentation: #WithIcon,
      ![@UI.Importance]        : #High
    }
  ],

  // Header: the two facts the clerk looks for first.
  UI.DataPoint #Status: {
    Value      : status,
    Title      : '{i18n>status}',
    Criticality: statusCriticality
  },
  UI.DataPoint #Total: {
    Value: totalAmount,
    Title: '{i18n>totalAmount}'
  },
  UI.HeaderFacets: [
    { $Type: 'UI.ReferenceFacet', ID: 'HeaderStatus', Target: '@UI.DataPoint#Status' },
    { $Type: 'UI.ReferenceFacet', ID: 'HeaderTotal',  Target: '@UI.DataPoint#Total' }
  ],

  UI.Facets: [
    {
      $Type : 'UI.ReferenceFacet',
      ID    : 'GeneralData',
      Label : '{i18n>generalData}',
      Target: '@UI.FieldGroup#General'
    },
    {
      $Type : 'UI.ReferenceFacet',
      ID    : 'Amounts',
      Label : '{i18n>amounts}',
      Target: '@UI.FieldGroup#Amounts'
    },
    {
      $Type : 'UI.ReferenceFacet',
      ID    : 'Attachments',
      Label : '{i18n>attachments}',
      Target: 'attachments/@UI.PresentationVariant'
    },
    {
      $Type : 'UI.ReferenceFacet',
      ID    : 'ExtractionResults',
      Label : '{i18n>extractionResults}',
      Target: 'extractionResults/@UI.LineItem'
    },
    {
      $Type : 'UI.ReferenceFacet',
      ID    : 'ApprovalTasks',
      Label : '{i18n>approvalTasks}',
      Target: 'approvalTasks/@UI.LineItem'
    },
    {
      $Type : 'UI.ReferenceFacet',
      ID    : 'History',
      Label : '{i18n>history}',
      Target: 'history/@UI.PresentationVariant'
    }
  ],

  UI.FieldGroup #General: {
    Data: [
      { Value: issuerTaxId },
      { Value: issuerName },
      { Value: invoiceType },
      { Value: pointOfSale },
      { Value: invoiceNumber },
      { Value: invoiceDate },
      { Value: cae },
      { Value: caeExpiryDate },
      { Value: status, Criticality: statusCriticality },
      { Value: approvalLevel },
      { Value: observationReason }
    ]
  },

  UI.FieldGroup #Amounts: {
    Data: [
      { Value: netAmount },
      { Value: vatAmount },
      { Value: totalAmount },
      { Value: currency }
    ]
  }
);

// Amounts are shown with the document currency (ISO 4217 code).
annotate InvoiceService.Invoices with {
  netAmount   @Measures.ISOCurrency: currency;
  vatAmount   @Measures.ISOCurrency: currency;
  totalAmount @Measures.ISOCurrency: currency;
};

// ---------------------------------------------------------------------------------------------
// Attachments (editable table: the clerk adds the original PDF/PNG/JPG)
// ---------------------------------------------------------------------------------------------
annotate InvoiceService.InvoiceAttachments with @(
  UI.PresentationVariant: {
    SortOrder     : [{ Property: createdAt, Descending: true }],
    Visualizations: ['@UI.LineItem']
  },
  UI.LineItem: [
    { Value: fileName,  ![@UI.Importance]: #High },
    { Value: mediaType, ![@UI.Importance]: #Medium },
    { Value: fileSize,  ![@UI.Importance]: #Medium },
    { Value: content,   ![@UI.Importance]: #High },
    { Value: createdAt, ![@UI.Importance]: #Low }
  ]
);

// ---------------------------------------------------------------------------------------------
// Read-only tables: extraction results, approval tasks, history. Without draft, Fiori Elements does not
// template Create/Edit/Delete, so these tables are display-only by construction.
// (written by the process in later stages, never typed in by hand here)
// ---------------------------------------------------------------------------------------------
annotate InvoiceService.ExtractionResults with @(
  UI.LineItem: [
    { Value: fieldName,         ![@UI.Importance]: #High },
    { Value: value,             ![@UI.Importance]: #High },
    { Value: confidence,        ![@UI.Importance]: #High },
    { Value: manuallyCorrected, ![@UI.Importance]: #Medium }
  ]
);

annotate InvoiceService.ApprovalTasks with @(
  UI.LineItem: [
    { Value: level,     ![@UI.Importance]: #High },
    { Value: approver,  ![@UI.Importance]: #High },
    { Value: status,    ![@UI.Importance]: #High },
    { Value: decision,  ![@UI.Importance]: #Medium },
    { Value: comment,   ![@UI.Importance]: #Medium },
    { Value: decidedAt, ![@UI.Importance]: #Medium }
  ]
);

annotate InvoiceService.InvoiceHistory with @(
  UI.PresentationVariant: {
    SortOrder     : [{ Property: at, Descending: true }],
    Visualizations: ['@UI.LineItem']
  },
  UI.LineItem: [
    { Value: at,      ![@UI.Importance]: #High },
    { Value: status,  ![@UI.Importance]: #High },
    { Value: event,   ![@UI.Importance]: #High },
    { Value: user,    ![@UI.Importance]: #Medium },
    { Value: details, ![@UI.Importance]: #Medium }
  ]
);
