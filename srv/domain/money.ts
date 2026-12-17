// Safe decimal handling for monetary amounts: amounts are parsed from their decimal text into integer
// cents (bigint) so that comparisons never go through floating point.

import type { DecimalAmount } from '../ports';

const AMOUNT_PATTERN = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;

/**
 * Converts an amount with at most two decimals ('500000.01', 500000.01) into integer cents.
 * Numbers are read through their shortest decimal representation, so 500000.01 yields 50000001n exactly.
 * @throws RangeError when the value is not a finite amount with at most two decimals (this also rejects
 * numbers such as 0.1 + 0.2 and exponent notation, which signal a floating-point calculation upstream).
 */
export function toCents(amount: DecimalAmount): bigint {
  const text = typeof amount === 'number' ? String(amount) : amount;
  const match = typeof text === 'string' ? AMOUNT_PATTERN.exec(text) : null;
  if (!match) {
    throw new RangeError(`Invalid amount: ${String(amount)} (expected at most 2 decimals)`);
  }
  const [, sign, units, decimals = ''] = match;
  const cents = BigInt(units) * 100n + BigInt(decimals.padEnd(2, '0'));
  return sign ? -cents : cents;
}

/** Formats integer cents back into a decimal string with two decimals ('500000.01'). */
export function formatCents(cents: bigint): string {
  const abs = cents < 0n ? -cents : cents;
  const units = abs / 100n;
  const decimals = String(abs % 100n).padStart(2, '0');
  return `${cents < 0n ? '-' : ''}${units}.${decimals}`;
}
