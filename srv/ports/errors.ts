// Domain errors shared by the domain and the adapters (spec section 9).
//
// They live in ports/ and not in domain/ because adapters translate technical failures into them and
// the domain consumes them; adapters must not import from domain (services -> domain -> ports <- adapters).
// This is the only module in ports/ that carries (minimal) runtime code.
//
// No HTTP status codes here: mapping a domain error to an HTTP status or an i18n message key is the
// job of the service layer. `code` values double as stable message keys (see srv/services/_i18n).

export type DomainErrorCode =
  | 'EXTRACTION_FAILED'
  | 'LOW_CONFIDENCE'
  | 'SUPPLIER_NOT_FOUND'
  | 'DUPLICATE_INVOICE'
  | 'PROVIDER_UNAVAILABLE'
  | 'NO_APPLICABLE_RULE';

export abstract class DomainError extends Error {
  abstract readonly code: DomainErrorCode;

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

/** The extraction job failed, or the document could not be submitted to it. */
export class ExtractionFailed extends DomainError {
  readonly code = 'EXTRACTION_FAILED' as const;

  constructor(
    message: string,
    readonly jobId?: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

/** A field was extracted with a confidence below the configured threshold. */
export class LowConfidence extends DomainError {
  readonly code = 'LOW_CONFIDENCE' as const;

  constructor(
    readonly fieldName: string,
    readonly confidence: number,
    readonly threshold: number,
  ) {
    super(`Field '${fieldName}' has confidence ${confidence}, below the threshold ${threshold}`);
  }
}

/** No supplier exists for the given tax number in the supplier directory. */
export class SupplierNotFound extends DomainError {
  readonly code = 'SUPPLIER_NOT_FOUND' as const;

  constructor(readonly taxNumber: string) {
    super(`No supplier found for tax number ${taxNumber}`);
  }
}

/** An invoice with the same duplicate key already exists; `duplicateOf` is the ID of the original. */
export class DuplicateInvoice extends DomainError {
  readonly code = 'DUPLICATE_INVOICE' as const;

  constructor(readonly duplicateOf: string) {
    super(`Invoice duplicates the existing invoice ${duplicateOf}`);
  }
}

/** An external provider (LLM, S/4HANA, workflow engine, ...) is unreachable or failing. */
export class ProviderUnavailable extends DomainError {
  readonly code = 'PROVIDER_UNAVAILABLE' as const;

  constructor(
    readonly provider: string,
    options?: ErrorOptions,
  ) {
    super(`Provider '${provider}' is unavailable`, options);
  }
}

/**
 * No approval rule matched. The spec (section 9) lists four domain errors (ExtractionFailed, LowConfidence,
 * SupplierNotFound, DuplicateInvoice); ProviderUnavailable comes from rules/arquitectura.md and the stage 2 plan;
 * this one is proposed in stage 2 (to be confirmed). The decision table is maintained by the admin and can be
 * incomplete; failing closed is safer than guessing a level.
 */
export class NoApplicableRule extends DomainError {
  readonly code = 'NO_APPLICABLE_RULE' as const;

  constructor(
    readonly totalAmount: string,
    readonly reason?: string,
  ) {
    super(`No approval rule applies to a total of ${totalAmount}` + (reason ? ` (${reason})` : ''));
  }
}
