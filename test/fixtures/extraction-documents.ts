// Fictitious documents for the DocumentExtraction tests. The file names select the built-in fixtures of the
// fixed-response test double; the content is a few bytes of text (no real invoice is ever read).

import { FIXED_EXTRACTION_FILES } from '../../srv/adapters/extraction/fixed-response-extraction';
import type { ExtractionDocument } from '../../srv/ports';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

export function pdfNamed(fileName: string): ExtractionDocument {
  return { fileName, mimeType: 'application/pdf', content: bytes('%PDF-1.4 fictitious invoice') };
}

export const extractionDocuments = {
  valid: pdfNamed(FIXED_EXTRACTION_FILES.valid),
  lowConfidence: pdfNamed(FIXED_EXTRACTION_FILES.lowConfidence),
  failing: pdfNamed(FIXED_EXTRACTION_FILES.failing),
  /** A file name with no built-in fixture: the double falls back to the valid response. */
  unlisted: pdfNamed('invoice-not-in-any-fixture.pdf'),
};

/** Field values of the built-in valid invoice (same fictitious data as test/data and the supplier directory). */
export const validInvoiceFieldValues: Readonly<Record<string, string>> = {
  issuerTaxId: '30700010011',
  issuerName: 'Ferreteria Los Andes SA',
  invoiceType: 'A',
  pointOfSale: '00001',
  invoiceNumber: '00000101',
  invoiceDate: '2026-11-03',
  netAmount: '100000.00',
  vatAmount: '21000.00',
  totalAmount: '121000.00',
  currency: 'ARS',
  cae: '70123456789012',
  caeExpiryDate: '2026-11-13',
};
