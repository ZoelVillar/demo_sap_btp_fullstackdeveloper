// Port DocumentExtraction (spec 4.3, 4.4, 7): asynchronous job contract modelled on SAP Document AI.
// Types only. Implementations: fixed response (test), LLM through LlmProvider (development),
// SAP Document AI (production).

export type ExtractionStatus = 'PENDING' | 'DONE' | 'FAILED';

export interface ExtractionDocument {
  fileName: string;
  /** application/pdf, image/png or image/jpeg. */
  mimeType: string;
  /** Raw bytes (a Node.js Buffer is a Uint8Array). */
  content: Uint8Array;
}

/**
 * One extracted header field. `name` is the Invoices element name (issuerTaxId, issuerName, invoiceType,
 * pointOfSale, invoiceNumber, invoiceDate, netAmount, vatAmount, totalAmount, currency, cae, caeExpiryDate);
 * `value` is the raw text as extracted; `confidence` is in [0, 1].
 */
export interface ExtractionField {
  name: string;
  value: string;
  confidence: number;
}

export interface ExtractionResult {
  status: ExtractionStatus;
  /** Empty unless status is DONE. */
  fields: ExtractionField[];
  /** Reason, only when status is FAILED. */
  errorMessage?: string;
}

export interface DocumentExtraction {
  /**
   * Starts an extraction job and returns its ID without waiting for the result.
   * @throws ExtractionFailed when the document cannot be submitted (unsupported type, empty content).
   */
  submit(document: ExtractionDocument): Promise<string>;

  /**
   * Returns the current state of a job: PENDING while running, then DONE (with fields) or FAILED.
   * @throws ExtractionFailed when the job ID is unknown.
   */
  getResult(jobId: string): Promise<ExtractionResult>;
}
