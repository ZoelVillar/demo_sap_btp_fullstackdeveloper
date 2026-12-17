// Port ApprovalPolicy (spec 4.3, 6.3): decides the approval level of a validated invoice.
// Types only. Domain logic driven by the ApprovalRules decision table; in BTP it could be delegated
// to a Build Process Automation decision, hence the asynchronous signature.

import type { ApprovalLevel } from '#cds-models/kpmg/demo/invoiceintake';

export type { ApprovalLevel };

/**
 * Monetary amount as a decimal string ('500000.01') or a number holding at most two decimals.
 * Implementations must not do floating-point arithmetic on it.
 */
export type DecimalAmount = string | number;

export interface ApprovalInvoice {
  /** Invoice total in ARS (the decision table is expressed in pesos; other currencies are flagged for review earlier). */
  totalAmount: DecimalAmount;
}

export interface ApprovalSupplierInfo {
  /** True when the supplier has no approved invoices yet (spec 6.3, rule 1). */
  isNew: boolean;
}

export interface ApprovalPolicy {
  /**
   * @throws NoApplicableRule when no rule of the decision table matches, or when the supplier is new and no
   * NewSupplier rule is in force (fail closed: a new supplier never falls through to the amount rules).
   * @throws RangeError when the total is not a valid amount.
   */
  determineLevel(invoice: ApprovalInvoice, supplier: ApprovalSupplierInfo): Promise<ApprovalLevel>;
}
