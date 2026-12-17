// Domain implementation of the ApprovalPolicy port: evaluates a decision table by priority (spec 6.3).
//
// Real counterpart: the ApprovalRules decision table maintained by the admin (and, in BTP, optionally a
// Build Process Automation decision). What is simplified here: the rules are handed in through the
// constructor; loading them from the ApprovalRules entity is stage 6. The class is pure (no CAP, no I/O),
// and deterministic provided the clock is.
//
// Evaluation order (invariant): NewSupplier rules are always evaluated before AmountRange rules, whatever
// their priority numbers (spec 5.2: a new supplier goes to the senior approver "sin importar el monto"),
// and within each group the lower `priority` goes first. The level always comes from the table; nothing is
// hardcoded. Fail closed: if the supplier is new and no NewSupplier rule is in force (missing, expired or not
// yet valid), determineLevel throws NoApplicableRule; it never falls through to the AmountRange rules.

import type { ApprovalLevel, RuleCondition } from '#cds-models/kpmg/demo/invoiceintake';
import type {
  ApprovalInvoice,
  ApprovalPolicy,
  ApprovalSupplierInfo,
  DecimalAmount,
} from '../../ports';
import { NoApplicableRule } from '../../ports';
import { formatCents, toCents } from '../money';

/** One row of the decision table; mirrors the ApprovalRules entity. */
export interface ApprovalRule {
  /** Lower number = evaluated first, within its condition group (NewSupplier rules always go before AmountRange). */
  priority: number;
  condition: RuleCondition;
  /** Inclusive lower bound of the total; null/undefined = no lower bound. Only for AmountRange. */
  amountFrom?: DecimalAmount | null;
  /** Inclusive upper bound of the total; null/undefined = no upper bound. Only for AmountRange. */
  amountTo?: DecimalAmount | null;
  level: ApprovalLevel;
  /** First day (inclusive) the rule applies, ISO date (YYYY-MM-DD); null/undefined = always valid from the past. */
  validFrom?: string | null;
  /** Last day (inclusive) the rule applies, ISO date; null/undefined = no end. */
  validTo?: string | null;
}

interface CompiledRule {
  priority: number;
  condition: RuleCondition;
  fromCents?: bigint;
  toCents?: bigint;
  level: ApprovalLevel;
  validFrom?: string;
  validTo?: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const APPROVAL_LEVELS: ReadonlySet<string> = new Set(['AUTO', 'AREA', 'SENIOR']);

/** True for real calendar dates only: the round trip rejects 2026-13-01 and rolled-over days like 2026-02-30. */
function isCalendarDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Business time zone of the decision table: rules take effect on the Argentine calendar day. */
export const DEFAULT_TIME_ZONE = 'America/Argentina/Buenos_Aires';

export class RuleTableApprovalPolicy implements ApprovalPolicy {
  private readonly rules: readonly CompiledRule[];
  private readonly dayFormat: Intl.DateTimeFormat;

  /**
   * @param rules decision table. Evaluation order: NewSupplier rules first, then AmountRange rules, each group
   * by ascending `priority` (ties keep the given order); the row order of the input is irrelevant. A new
   * supplier needs an in-force NewSupplier rule, otherwise `determineLevel` throws NoApplicableRule.
   * @param now clock used to check the validity window of each rule.
   * @param timeZone IANA time zone in which "today" is computed for `validFrom` / `validTo` (inclusive days).
   * Default America/Argentina/Buenos_Aires (UTC-3, no daylight saving), so a rule that starts on a given day
   * is in force from 00:00 Argentine time, not from 21:00 of the day before.
   * @throws RangeError when a rule is malformed (bad amount, bad or reversed dates, bounds reversed,
   * unknown condition, unknown level) or when `timeZone` is not a valid IANA time zone. Rules will come from
   * SQLite, which does not enforce the enums.
   */
  constructor(
    rules: readonly ApprovalRule[],
    private readonly now: () => Date = () => new Date(),
    timeZone: string = DEFAULT_TIME_ZONE,
  ) {
    try {
      this.dayFormat = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
    } catch (cause) {
      throw new RangeError(`Invalid time zone '${String(timeZone)}'`, { cause });
    }

    const compiled = rules.map(compile);
    const byPriority = (a: CompiledRule, b: CompiledRule) => a.priority - b.priority;
    this.rules = [
      ...compiled.filter(r => r.condition === 'NewSupplier').sort(byPriority),
      ...compiled.filter(r => r.condition === 'AmountRange').sort(byPriority),
    ];
  }

  async determineLevel(
    invoice: ApprovalInvoice,
    supplier: ApprovalSupplierInfo,
  ): Promise<ApprovalLevel> {
    const total = toCents(invoice.totalAmount);
    const today = this.today();
    const inForce = (rule: CompiledRule) =>
      !(rule.validFrom && today < rule.validFrom) && !(rule.validTo && today > rule.validTo);

    // Fail closed for a new supplier: the amount rules must never decide in its place (spec 5.2).
    if (supplier.isNew && !this.rules.some(r => r.condition === 'NewSupplier' && inForce(r))) {
      throw new NoApplicableRule(formatCents(total), 'no NewSupplier rule is in force');
    }

    for (const rule of this.rules) {
      if (inForce(rule) && matches(rule, total, supplier)) return rule.level;
    }
    throw new NoApplicableRule(formatCents(total));
  }

  /** Current day as YYYY-MM-DD in the configured time zone (built from the parts, not from the locale layout). */
  private today(): string {
    const parts = Object.fromEntries(
      this.dayFormat.formatToParts(this.now()).map(part => [part.type, part.value]),
    );
    return `${parts.year}-${parts.month}-${parts.day}`;
  }
}

function matches(rule: CompiledRule, total: bigint, supplier: ApprovalSupplierInfo): boolean {
  switch (rule.condition) {
    case 'NewSupplier':
      return supplier.isNew;
    case 'AmountRange':
      return (
        (rule.fromCents === undefined || total >= rule.fromCents) &&
        (rule.toCents === undefined || total <= rule.toCents)
      );
  }
}

function compile(rule: ApprovalRule): CompiledRule {
  if (!Number.isInteger(rule.priority)) {
    throw new RangeError(`Rule priority must be an integer, got ${String(rule.priority)}`);
  }
  if (rule.condition !== 'NewSupplier' && rule.condition !== 'AmountRange') {
    throw new RangeError(`Unknown rule condition '${String(rule.condition)}'`);
  }
  if (!APPROVAL_LEVELS.has(rule.level)) {
    throw new RangeError(`Unknown approval level '${String(rule.level)}'`);
  }
  for (const date of [rule.validFrom, rule.validTo]) {
    if (date != null && !isCalendarDate(date)) {
      throw new RangeError(`Rule validity must be a real ISO date (YYYY-MM-DD), got '${date}'`);
    }
  }
  // Both are valid ISO dates here, so comparing the strings compares the days.
  if (rule.validFrom != null && rule.validTo != null && rule.validFrom > rule.validTo) {
    throw new RangeError(
      `Rule with priority ${rule.priority}: validFrom (${rule.validFrom}) is after validTo (${rule.validTo})`,
    );
  }

  const compiled: CompiledRule = {
    priority: rule.priority,
    condition: rule.condition,
    level: rule.level,
    validFrom: rule.validFrom ?? undefined,
    validTo: rule.validTo ?? undefined,
  };
  if (rule.condition === 'AmountRange') {
    if (rule.amountFrom != null) compiled.fromCents = toCents(rule.amountFrom);
    if (rule.amountTo != null) compiled.toCents = toCents(rule.amountTo);
    if (
      compiled.fromCents !== undefined &&
      compiled.toCents !== undefined &&
      compiled.fromCents > compiled.toCents
    ) {
      throw new RangeError(
        `Rule with priority ${rule.priority}: amountFrom is greater than amountTo`,
      );
    }
  }
  return compiled;
}
