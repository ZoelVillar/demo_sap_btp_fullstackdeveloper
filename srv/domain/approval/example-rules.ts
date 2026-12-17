// Example decision table of spec 6.3 (same values as the ApprovalRules seed in test/data).
// Used until stage 6 loads the rules from the ApprovalRules entity. Amounts are in ARS.

import type { ApprovalRule } from './rule-table-approval-policy';

export const exampleApprovalRules: readonly ApprovalRule[] = [
  { priority: 1, condition: 'NewSupplier', level: 'SENIOR', validFrom: '2026-01-01' },
  {
    priority: 2,
    condition: 'AmountRange',
    amountFrom: '0.00',
    amountTo: '500000.00',
    level: 'AUTO',
    validFrom: '2026-01-01',
  },
  {
    priority: 3,
    condition: 'AmountRange',
    amountFrom: '500000.01',
    amountTo: '5000000.00',
    level: 'AREA',
    validFrom: '2026-01-01',
  },
  {
    priority: 4,
    condition: 'AmountRange',
    amountFrom: '5000000.01',
    level: 'SENIOR',
    validFrom: '2026-01-01',
  },
];
