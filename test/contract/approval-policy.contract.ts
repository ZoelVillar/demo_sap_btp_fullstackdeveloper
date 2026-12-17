// Contract suites of the ApprovalPolicy port (spec 4.3, 6.3): which approval level a validated invoice needs.
//
// Two suites, because not every implementation can be configured from the outside:
//  - runApprovalPolicyContract: behaviour against the example decision table of spec 6.3. Any implementation
//    loaded with that table must pass it (the pure class, the CAP wrapper, and later the ApprovalRules-backed one).
//  - runConfigurableApprovalPolicyContract: how a decision table is evaluated (priority, validity window, open
//    bounds, no rule). Needs a factory that takes the rules and the clock.
//
// No concrete class is referenced. The example table is repeated here on purpose (it is the spec, not the code).

import { NoApplicableRule } from '../../srv/ports';
import type { ApprovalLevel, ApprovalPolicy, DecimalAmount } from '../../srv/ports';

/** One row of the decision table, as the ApprovalRules entity stores it. */
export interface PolicyRule {
  priority: number;
  condition: 'NewSupplier' | 'AmountRange';
  amountFrom?: DecimalAmount | null;
  amountTo?: DecimalAmount | null;
  level: ApprovalLevel;
  validFrom?: string | null;
  validTo?: string | null;
}

const established = { isNew: false };
const newSupplier = { isNew: true };

/** Any value, typed away, to send what a JavaScript caller could send. */
const wrong = (value: unknown): never => value as never;

export function runApprovalPolicyContract(
  name: string,
  factory: () => ApprovalPolicy | Promise<ApprovalPolicy>,
): void {
  describe(`ApprovalPolicy contract (spec 6.3 table): ${name}`, () => {
    let policy: ApprovalPolicy;

    beforeEach(async () => {
      policy = await factory();
    });

    describe('established supplier: level by amount range', () => {
      it.each<[DecimalAmount, ApprovalLevel]>([
        ['0.00', 'AUTO'],
        ['0.01', 'AUTO'],
        ['1000.00', 'AUTO'],
        ['499999.99', 'AUTO'],
        ['500000.00', 'AUTO'],
        ['500000.01', 'AREA'],
        ['500000.02', 'AREA'],
        ['2500000.00', 'AREA'],
        ['5000000.00', 'AREA'],
        ['5000000.01', 'SENIOR'],
        ['5000000.02', 'SENIOR'],
        ['99999999.99', 'SENIOR'],
      ])('total %s needs %s', async (totalAmount, expected) => {
        await expect(policy.determineLevel({ totalAmount }, established)).resolves.toBe(expected);
      });

      it('applies the upper bound of AUTO (500000.00) and the lower bound of AREA (500000.01) with no gap', async () => {
        const auto = await policy.determineLevel({ totalAmount: '500000.00' }, established);
        const area = await policy.determineLevel({ totalAmount: '500000.01' }, established);

        expect([auto, area]).toEqual(['AUTO', 'AREA']);
      });

      it('applies the upper bound of AREA (5000000.00) and the lower bound of SENIOR (5000000.01) with no gap', async () => {
        const area = await policy.determineLevel({ totalAmount: '5000000.00' }, established);
        const senior = await policy.determineLevel({ totalAmount: '5000000.01' }, established);

        expect([area, senior]).toEqual(['AREA', 'SENIOR']);
      });
    });

    describe('new supplier: SENIOR whatever the amount (priority 1)', () => {
      it.each<DecimalAmount>([
        '0.00',
        '0.01',
        '1.00',
        '500000.00',
        '500000.01',
        '5000000.00',
        '5000000.01',
        '99999999.99',
      ])('total %s needs SENIOR', async totalAmount => {
        await expect(policy.determineLevel({ totalAmount }, newSupplier)).resolves.toBe('SENIOR');
      });

      it('does not need SENIOR for the same small total once the supplier is established', async () => {
        const forNew = await policy.determineLevel({ totalAmount: '1000.00' }, newSupplier);
        const forEstablished = await policy.determineLevel({ totalAmount: '1000.00' }, established);

        expect([forNew, forEstablished]).toEqual(['SENIOR', 'AUTO']);
      });
    });

    describe('amount given as text or as number', () => {
      it.each<[string, DecimalAmount, DecimalAmount]>([
        ['0.01', '0.01', 0.01],
        ['500000 (integer)', '500000', 500000],
        ['500000.00 against 500000', '500000.00', 500000],
        ['500000.01', '500000.01', 500000.01],
        ['one decimal, 500000.1', '500000.1', 500000.1],
        ['5000000.01', '5000000.01', 5000000.01],
      ])('gives the same level for %s as text and as number', async (_label, text, number) => {
        const fromText = await policy.determineLevel({ totalAmount: text }, established);
        const fromNumber = await policy.determineLevel({ totalAmount: number }, established);

        expect(fromNumber).toBe(fromText);
      });

      it('reads the number 500000.01 as 500000.01 (AREA), not as 500000.00 (AUTO)', async () => {
        await expect(policy.determineLevel({ totalAmount: 500000.01 }, established)).resolves.toBe(
          'AREA',
        );
      });

      it('reads the number 5000000.01 as 5000000.01 (SENIOR), not as 5000000.00 (AREA)', async () => {
        await expect(policy.determineLevel({ totalAmount: 5000000.01 }, established)).resolves.toBe(
          'SENIOR',
        );
      });

      it('accepts leading zeros in the text', async () => {
        await expect(
          policy.determineLevel({ totalAmount: '000500000.01' }, established),
        ).resolves.toBe('AREA');
      });
    });

    describe('invalid amount: RangeError', () => {
      it.each<[string, unknown]>([
        ['three decimals as text', '500000.001'],
        ['three decimals as number', 500000.001],
        ['a sum that picked up floating-point noise (0.1 + 0.2)', 0.1 + 0.2],
        ['one third as text', '0.333'],
        ['an exponent in the text', '5e5'],
        ['an exponent in a huge number', 1e21],
        ['a tiny number written with exponent', 1e-7],
        ['thousands separators', '1,000.00'],
        ['a decimal comma', '1000,50'],
        ['a currency symbol', '$1000.00'],
        ['surrounding blanks', ' 1000.00 '],
        ['an empty string', ''],
        ['a word', 'free'],
        ['a trailing dot', '100.'],
        ['a leading dot', '.5'],
        ['a plus sign', '+100.00'],
        ['NaN', Number.NaN],
        ['Infinity', Number.POSITIVE_INFINITY],
        ['-Infinity', Number.NEGATIVE_INFINITY],
        ['null', null],
        ['undefined', undefined],
        ['an object', { value: '100.00' }],
        ['a BigInt', 100n],
      ])('rejects %s with RangeError', async (_label, totalAmount) => {
        await expect(
          policy.determineLevel({ totalAmount: wrong(totalAmount) }, established),
        ).rejects.toThrow(RangeError);
      });

      it('rejects an invalid amount for a new supplier too (it is validated before the rules)', async () => {
        await expect(policy.determineLevel({ totalAmount: '10.001' }, newSupplier)).rejects.toThrow(
          RangeError,
        );
      });

      it('names the offending value in the message', async () => {
        const error = await policy
          .determineLevel({ totalAmount: '10.001' }, established)
          .catch(e => e);

        expect(error.message).toContain('10.001');
      });
    });

    describe('amount outside every range', () => {
      it('fails closed on a negative total for an established supplier (no silent AUTO)', async () => {
        await expect(
          policy.determineLevel({ totalAmount: '-1.00' }, established),
        ).rejects.toBeInstanceOf(NoApplicableRule);
      });

      it('still sends a negative total of a new supplier to SENIOR', async () => {
        await expect(policy.determineLevel({ totalAmount: '-1.00' }, newSupplier)).resolves.toBe(
          'SENIOR',
        );
      });
    });

    describe('result', () => {
      it('is always one of AUTO, AREA or SENIOR', async () => {
        const levels = await Promise.all(
          ['0.00', '500000.01', '5000000.01'].map(totalAmount =>
            policy.determineLevel({ totalAmount }, established),
          ),
        );

        for (const level of levels) expect(['AUTO', 'AREA', 'SENIOR']).toContain(level);
      });

      it('is deterministic: the same input gives the same level every time', async () => {
        const levels = await Promise.all(
          Array.from({ length: 5 }, () =>
            policy.determineLevel({ totalAmount: '500000.01' }, established),
          ),
        );

        expect(new Set(levels)).toEqual(new Set(['AREA']));
      });

      it('does not modify the invoice or the supplier info it receives', async () => {
        const invoice = { totalAmount: '500000.01' };
        const supplier = { isNew: false };

        await policy.determineLevel(invoice, supplier);

        expect(invoice).toEqual({ totalAmount: '500000.01' });
        expect(supplier).toEqual({ isNew: false });
      });
    });
  });
}

/** Business time zone of the decision table: a rule takes effect on the Argentine calendar day (UTC-3, no DST). */
export const BUSINESS_TIME_ZONE = 'America/Argentina/Buenos_Aires';

/**
 * Evaluation of a decision table. `factory` builds a policy loaded with `rules`, reading "now" from `now`, and
 * computing "today" (for the validity window of each rule) as the calendar day of that instant in `timeZone`;
 * without a `timeZone` the policy must use the business time zone, America/Argentina/Buenos_Aires.
 *
 * Evaluation order (spec 5.2, 6.3): NewSupplier rules first, then amount rules, whatever the priority numbers;
 * inside each group the lowest `priority` wins.
 */
export function runConfigurableApprovalPolicyContract(
  name: string,
  factory: (
    rules: readonly PolicyRule[],
    now: () => Date,
    timeZone?: string,
  ) => ApprovalPolicy | Promise<ApprovalPolicy>,
): void {
  const JUNE_15 = () => new Date('2026-06-15T12:00:00.000Z');

  const total = (totalAmount: DecimalAmount) => ({ totalAmount });
  const range = (
    priority: number,
    level: ApprovalLevel,
    amountFrom: DecimalAmount | null,
    amountTo: DecimalAmount | null,
    extra: Partial<PolicyRule> = {},
  ): PolicyRule => ({
    priority,
    condition: 'AmountRange',
    amountFrom,
    amountTo,
    level,
    ...extra,
  });

  describe(`ApprovalPolicy contract (decision table evaluation): ${name}`, () => {
    describe('priority', () => {
      it('uses the rule with the lowest priority number when several match', async () => {
        const policy = await factory(
          [range(2, 'AUTO', '0.00', '100.00'), range(1, 'SENIOR', '0.00', '100.00')],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('50.00'), established)).resolves.toBe('SENIOR');
      });

      it('does not depend on the order the rules are listed in', async () => {
        const rules = [
          range(30, 'SENIOR', '1000.00', null),
          range(10, 'AUTO', '0.00', '500.00'),
          range(20, 'AREA', '500.01', '999.99'),
          range(5, 'SENIOR', '0.00', '1.00'),
        ];

        for (const ordering of [
          rules,
          [...rules].reverse(),
          [rules[2], rules[0], rules[3], rules[1]],
        ]) {
          const policy = await factory(ordering, JUNE_15);
          expect(await policy.determineLevel(total('0.50'), established)).toBe('SENIOR');
          expect(await policy.determineLevel(total('250.00'), established)).toBe('AUTO');
          expect(await policy.determineLevel(total('750.00'), established)).toBe('AREA');
          expect(await policy.determineLevel(total('1000.00'), established)).toBe('SENIOR');
        }
      });

      it('does not let an amount rule outrank NewSupplier because of its priority number (spec 5.2)', async () => {
        const policy = await factory(
          [
            {
              priority: 1,
              condition: 'AmountRange',
              amountFrom: '0.00',
              amountTo: '100.00',
              level: 'AUTO',
            },
            { priority: 2, condition: 'NewSupplier', level: 'SENIOR' },
          ],
          JUNE_15,
        );

        // The new supplier goes to the senior approver whatever the amount, even where an amount rule has priority 1.
        await expect(policy.determineLevel(total('50.00'), newSupplier)).resolves.toBe('SENIOR');
        await expect(policy.determineLevel(total('150.00'), newSupplier)).resolves.toBe('SENIOR');
        // The established supplier is not affected: it follows the amount.
        await expect(policy.determineLevel(total('50.00'), established)).resolves.toBe('AUTO');
      });

      it('falls through to the next rule when the first one does not match', async () => {
        const policy = await factory(
          [
            { priority: 1, condition: 'NewSupplier', level: 'SENIOR' },
            range(2, 'AUTO', '0.00', '100.00'),
          ],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('50.00'), established)).resolves.toBe('AUTO');
      });

      it('keeps the order given for rules with the same priority (the first one wins)', async () => {
        const policy = await factory(
          [range(1, 'AREA', '0.00', '100.00'), range(1, 'SENIOR', '0.00', '100.00')],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('50.00'), established)).resolves.toBe('AREA');
      });

      it('accepts negative and large priority numbers and orders them numerically', async () => {
        const policy = await factory(
          [
            range(10, 'AUTO', null, null),
            range(9, 'AREA', null, null),
            range(-1, 'SENIOR', null, null),
          ],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('1.00'), established)).resolves.toBe('SENIOR');
      });
    });

    describe('new supplier rules are evaluated before amount rules, whatever the priority numbers', () => {
      const newSupplierRule = (
        priority: number,
        level: ApprovalLevel,
        extra: Partial<PolicyRule> = {},
      ): PolicyRule => ({ priority, condition: 'NewSupplier', level, ...extra });

      it.each<[string, number, number]>([
        ['0 against 1', 0, 1],
        ['1 against 2', 1, 2],
        ['1 against 1000', 1, 1000],
        ['-50 against 0', -50, 0],
        ['-1000000 against 999999', -1_000_000, 999_999],
      ])(
        'an amount rule with a lower priority number does not beat the NewSupplier rule (%s)',
        async (_label, amountPriority, newSupplierPriority) => {
          const policy = await factory(
            [
              range(amountPriority, 'AUTO', '0.00', '100.00'),
              newSupplierRule(newSupplierPriority, 'SENIOR'),
            ],
            JUNE_15,
          );

          await expect(policy.determineLevel(total('50.00'), newSupplier)).resolves.toBe('SENIOR');
        },
      );

      it('does not depend on how the rules are listed', async () => {
        const rules = [
          range(0, 'AUTO', '0.00', '100.00'),
          range(1, 'AREA', '100.01', null),
          newSupplierRule(9, 'SENIOR'),
        ];

        for (const ordering of [rules, [...rules].reverse(), [rules[1], rules[2], rules[0]]]) {
          const policy = await factory(ordering, JUNE_15);
          expect(await policy.determineLevel(total('50.00'), newSupplier)).toBe('SENIOR');
          expect(await policy.determineLevel(total('5000.00'), newSupplier)).toBe('SENIOR');
          expect(await policy.determineLevel(total('50.00'), established)).toBe('AUTO');
          expect(await policy.determineLevel(total('5000.00'), established)).toBe('AREA');
        }
      });

      it('takes the level from the rule, it is not hardcoded to SENIOR', async () => {
        const policy = await factory(
          [range(0, 'AUTO', '0.00', null), newSupplierRule(5, 'AREA')],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('50.00'), newSupplier)).resolves.toBe('AREA');
        await expect(policy.determineLevel(total('9999999.00'), newSupplier)).resolves.toBe('AREA');
        await expect(policy.determineLevel(total('50.00'), established)).resolves.toBe('AUTO');
      });

      it.each<ApprovalLevel>(['AUTO', 'AREA', 'SENIOR'])(
        'returns %s when that is the level of the NewSupplier rule',
        async level => {
          const policy = await factory(
            [range(1, 'SENIOR', '0.00', null), newSupplierRule(2, level)],
            JUNE_15,
          );

          await expect(policy.determineLevel(total('10.00'), newSupplier)).resolves.toBe(level);
        },
      );

      it('keeps following the amount for an established supplier, with the NewSupplier rule in the table', async () => {
        const policy = await factory(
          [
            newSupplierRule(0, 'SENIOR'),
            range(1, 'AUTO', '0.00', '100.00'),
            range(2, 'AREA', '100.01', null),
          ],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('100.00'), established)).resolves.toBe('AUTO');
        await expect(policy.determineLevel(total('100.01'), established)).resolves.toBe('AREA');
      });

      describe('fail closed: a new supplier with no NewSupplier rule in force', () => {
        const rejectsWithNoRule = async (policy: ApprovalPolicy, amount: DecimalAmount) => {
          const error = await policy.determineLevel(total(amount), newSupplier).catch(e => e);
          expect(error).toBeInstanceOf(NoApplicableRule);
          return error as NoApplicableRule;
        };

        it('fails when no NewSupplier rule exists, even if an amount rule covers the total', async () => {
          const policy = await factory(
            [range(1, 'AUTO', '0.00', '100.00'), range(2, 'AREA', '100.01', null)],
            JUNE_15,
          );

          await rejectsWithNoRule(policy, '50.00');
          await rejectsWithNoRule(policy, '500.00');
        });

        it('fails when the NewSupplier rule has ended, even with an amount rule of lower priority number', async () => {
          const policy = await factory(
            [
              newSupplierRule(5, 'SENIOR', { validTo: '2026-06-14' }),
              range(1, 'AUTO', '0.00', '100.00'),
            ],
            JUNE_15,
          );

          await rejectsWithNoRule(policy, '50.00');
        });

        it('fails when the NewSupplier rule has not started yet, even with an amount rule of lower priority number', async () => {
          const policy = await factory(
            [
              newSupplierRule(5, 'SENIOR', { validFrom: '2026-06-16' }),
              range(0, 'AREA', '0.00', '100.00'),
            ],
            JUNE_15,
          );

          await rejectsWithNoRule(policy, '50.00');
        });

        it('says in the error that no NewSupplier rule is in force', async () => {
          const policy = await factory([range(1, 'AUTO', '0.00', null)], JUNE_15);
          const error = await rejectsWithNoRule(policy, '50.00');

          expect(error.code).toBe('NO_APPLICABLE_RULE');
          expect(error.message).toMatch(/NewSupplier/);
        });

        it('does not fail a known supplier in the same table: it follows the amount', async () => {
          const tables: PolicyRule[][] = [
            [range(1, 'AUTO', '0.00', '100.00')],
            [
              newSupplierRule(1, 'SENIOR', { validTo: '2026-06-14' }),
              range(2, 'AUTO', '0.00', '100.00'),
            ],
            [
              newSupplierRule(1, 'SENIOR', { validFrom: '2026-06-16' }),
              range(2, 'AUTO', '0.00', '100.00'),
            ],
          ];

          for (const rules of tables) {
            const policy = await factory(rules, JUNE_15);
            await expect(policy.determineLevel(total('50.00'), established)).resolves.toBe('AUTO');
          }
        });

        it('applies the NewSupplier rule once it is in force (the same table, the clock moves)', async () => {
          let current = new Date('2026-06-15T12:00:00.000Z');
          const policy = await factory(
            [
              newSupplierRule(1, 'SENIOR', { validFrom: '2026-06-16' }),
              range(0, 'AUTO', '0.00', null),
            ],
            () => current,
          );

          await rejectsWithNoRule(policy, '50.00');
          current = new Date('2026-06-16T12:00:00.000Z');
          expect(await policy.determineLevel(total('50.00'), newSupplier)).toBe('SENIOR');
        });

        it('fails again once the NewSupplier rule ends (the same table, the clock moves)', async () => {
          let current = new Date('2026-06-15T12:00:00.000Z');
          const policy = await factory(
            [newSupplierRule(1, 'AREA', { validTo: '2026-06-15' }), range(0, 'AUTO', '0.00', null)],
            () => current,
          );

          expect(await policy.determineLevel(total('50.00'), newSupplier)).toBe('AREA');
          current = new Date('2026-06-16T12:00:00.000Z');
          await rejectsWithNoRule(policy, '50.00');
        });

        it('fails closed just before validFrom in Buenos Aires and applies just after (03:00 UTC)', async () => {
          const rules = [
            newSupplierRule(1, 'AREA', { validFrom: '2026-06-15' }),
            range(0, 'AUTO', '0.00', null),
          ];
          const before = await factory(rules, () => new Date('2026-06-15T02:59:59.999Z'));
          const after = await factory(rules, () => new Date('2026-06-15T03:00:00.000Z'));

          await rejectsWithNoRule(before, '50.00');
          expect(await after.determineLevel(total('50.00'), newSupplier)).toBe('AREA');
        });

        it('fails closed just after validTo in Buenos Aires and still applies on its last millisecond', async () => {
          const rules = [
            newSupplierRule(1, 'AREA', { validTo: '2026-06-15' }),
            range(0, 'AUTO', '0.00', null),
          ];
          const last = await factory(rules, () => new Date('2026-06-16T02:59:59.999Z'));
          const next = await factory(rules, () => new Date('2026-06-16T03:00:00.000Z'));

          expect(await last.determineLevel(total('50.00'), newSupplier)).toBe('AREA');
          await rejectsWithNoRule(next, '50.00');
        });

        it('gives the NewSupplier rule level, not the amount level, when it is in force', async () => {
          const policy = await factory(
            [
              range(0, 'AUTO', '0.00', null),
              newSupplierRule(9, 'AREA', { validFrom: '2026-06-15' }),
            ],
            JUNE_15,
          );

          await expect(policy.determineLevel(total('50.00'), newSupplier)).resolves.toBe('AREA');
          await expect(policy.determineLevel(total('50.00'), established)).resolves.toBe('AUTO');
        });
      });

      it('fails with NoApplicableRule when the NewSupplier rule is out of force and no amount rule covers the total', async () => {
        const policy = await factory(
          [
            newSupplierRule(1, 'SENIOR', { validTo: '2026-06-14' }),
            range(2, 'AUTO', '0.00', '100.00'),
          ],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('100.01'), newSupplier)).rejects.toBeInstanceOf(
          NoApplicableRule,
        );
      });

      it('uses the NewSupplier rule even when no amount rule covers the total', async () => {
        const policy = await factory(
          [range(1, 'AUTO', '0.00', '100.00'), newSupplierRule(2, 'AREA')],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('100.01'), newSupplier)).resolves.toBe('AREA');
      });

      it('lets the lowest priority number win among NewSupplier rules', async () => {
        const policy = await factory(
          [newSupplierRule(3, 'AREA'), newSupplierRule(1, 'SENIOR'), newSupplierRule(2, 'AUTO')],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('50.00'), newSupplier)).resolves.toBe('SENIOR');
      });

      it('moves on to the next NewSupplier rule when the first one is out of force', async () => {
        const policy = await factory(
          [
            newSupplierRule(1, 'SENIOR', { validTo: '2026-06-14' }),
            newSupplierRule(3, 'AREA'),
            range(0, 'AUTO', '0.00', null),
          ],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('50.00'), newSupplier)).resolves.toBe('AREA');
      });

      it('keeps the given order among NewSupplier rules with the same priority', async () => {
        const policy = await factory(
          [newSupplierRule(1, 'AREA'), newSupplierRule(1, 'SENIOR')],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('50.00'), newSupplier)).resolves.toBe('AREA');
      });

      it('lets the lowest priority number win among amount rules for a known supplier', async () => {
        const policy = await factory(
          [
            range(5, 'SENIOR', '0.00', '100.00'),
            range(2, 'AREA', '0.00', '100.00'),
            newSupplierRule(9, 'SENIOR', { validTo: '2026-01-01' }),
          ],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('50.00'), established)).resolves.toBe('AREA');
      });

      it('does not change the result for a supplier that is not new, whatever the NewSupplier priority', async () => {
        for (const priority of [-100, 0, 1, 2, 100]) {
          const policy = await factory(
            [newSupplierRule(priority, 'SENIOR'), range(1, 'AUTO', '0.00', '100.00')],
            JUNE_15,
          );

          expect(await policy.determineLevel(total('50.00'), established)).toBe('AUTO');
        }
      });

      it('still validates the amount of a new supplier before choosing a rule', async () => {
        const policy = await factory([newSupplierRule(1, 'SENIOR')], JUNE_15);

        await expect(policy.determineLevel(total('50.001'), newSupplier)).rejects.toThrow(
          RangeError,
        );
      });
    });

    describe('amount bounds', () => {
      it('includes both ends of the range', async () => {
        const policy = await factory([range(1, 'AREA', '100.00', '200.00')], JUNE_15);

        await expect(policy.determineLevel(total('100.00'), established)).resolves.toBe('AREA');
        await expect(policy.determineLevel(total('200.00'), established)).resolves.toBe('AREA');
        await expect(policy.determineLevel(total('99.99'), established)).rejects.toBeInstanceOf(
          NoApplicableRule,
        );
        await expect(policy.determineLevel(total('200.01'), established)).rejects.toBeInstanceOf(
          NoApplicableRule,
        );
      });

      it('treats a missing lower bound as no lower bound', async () => {
        const policy = await factory([range(1, 'AUTO', null, '100.00')], JUNE_15);

        await expect(policy.determineLevel(total('0.00'), established)).resolves.toBe('AUTO');
        await expect(policy.determineLevel(total('-500.00'), established)).resolves.toBe('AUTO');
        await expect(policy.determineLevel(total('100.00'), established)).resolves.toBe('AUTO');
        await expect(policy.determineLevel(total('100.01'), established)).rejects.toBeInstanceOf(
          NoApplicableRule,
        );
      });

      it('treats a missing upper bound as no upper bound', async () => {
        const policy = await factory([range(1, 'SENIOR', '100.00', null)], JUNE_15);

        await expect(policy.determineLevel(total('100.00'), established)).resolves.toBe('SENIOR');
        await expect(policy.determineLevel(total('99999999999.99'), established)).resolves.toBe(
          'SENIOR',
        );
        await expect(policy.determineLevel(total('99.99'), established)).rejects.toBeInstanceOf(
          NoApplicableRule,
        );
      });

      it('treats undefined bounds like null bounds', async () => {
        const policy = await factory(
          [{ priority: 1, condition: 'AmountRange', level: 'AREA' }],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('123.45'), established)).resolves.toBe('AREA');
      });

      it('accepts the bounds of a rule as numbers or as text', async () => {
        const policy = await factory([range(1, 'AREA', 100.5, '200.25')], JUNE_15);

        await expect(policy.determineLevel(total('100.50'), established)).resolves.toBe('AREA');
        await expect(policy.determineLevel(total(200.25), established)).resolves.toBe('AREA');
        await expect(policy.determineLevel(total('100.49'), established)).rejects.toBeInstanceOf(
          NoApplicableRule,
        );
      });

      it('accepts a range collapsed to a single amount', async () => {
        const policy = await factory([range(1, 'AUTO', '10.00', '10.00')], JUNE_15);

        await expect(policy.determineLevel(total('10.00'), established)).resolves.toBe('AUTO');
        await expect(policy.determineLevel(total('10.01'), established)).rejects.toBeInstanceOf(
          NoApplicableRule,
        );
      });

      it('ignores the amount bounds of a NewSupplier rule', async () => {
        const policy = await factory(
          [
            {
              priority: 1,
              condition: 'NewSupplier',
              amountFrom: '1.00',
              amountTo: '2.00',
              level: 'SENIOR',
            },
          ],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('999.00'), newSupplier)).resolves.toBe('SENIOR');
      });
    });

    describe('validity window (clock injected)', () => {
      const inEffect = (extra: Partial<PolicyRule>) =>
        [range(1, 'SENIOR', '0.00', null, extra), range(2, 'AUTO', '0.00', null)] as const;

      it('skips a rule that starts tomorrow and uses the next one', async () => {
        const policy = await factory(inEffect({ validFrom: '2026-06-16' }), JUNE_15);

        await expect(policy.determineLevel(total('10.00'), established)).resolves.toBe('AUTO');
      });

      it('applies a rule from the day it starts (validFrom is inclusive)', async () => {
        const policy = await factory(inEffect({ validFrom: '2026-06-15' }), JUNE_15);

        await expect(policy.determineLevel(total('10.00'), established)).resolves.toBe('SENIOR');
      });

      it('skips a rule that ended yesterday', async () => {
        const policy = await factory(inEffect({ validTo: '2026-06-14' }), JUNE_15);

        await expect(policy.determineLevel(total('10.00'), established)).resolves.toBe('AUTO');
      });

      it('applies a rule on its last day (validTo is inclusive)', async () => {
        const policy = await factory(inEffect({ validTo: '2026-06-15' }), JUNE_15);

        await expect(policy.determineLevel(total('10.00'), established)).resolves.toBe('SENIOR');
      });

      it('applies a rule inside its window and skips it once the clock moves out of it', async () => {
        let current = new Date('2026-06-15T12:00:00.000Z');
        const policy = await factory(
          inEffect({ validFrom: '2026-06-01', validTo: '2026-06-30' }),
          () => current,
        );

        expect(await policy.determineLevel(total('10.00'), established)).toBe('SENIOR');
        // 2026-07-01 00:00 in Buenos Aires is 03:00 UTC.
        current = new Date('2026-07-01T03:00:00.000Z');
        expect(await policy.determineLevel(total('10.00'), established)).toBe('AUTO');
        // 2026-05-31 23:59:59.999 in Buenos Aires is 2026-06-01 02:59:59.999 UTC.
        current = new Date('2026-06-01T02:59:59.999Z');
        expect(await policy.determineLevel(total('10.00'), established)).toBe('AUTO');
        current = new Date('2026-06-01T03:00:00.000Z');
        expect(await policy.determineLevel(total('10.00'), established)).toBe('SENIOR');
      });

      describe('the day is the Argentine day (America/Argentina/Buenos_Aires, UTC-3), not the UTC day', () => {
        const levelAt = async (
          rules: readonly PolicyRule[],
          instant: string,
          timeZone?: string,
          supplier = established,
        ) => {
          const policy = await factory(rules, () => new Date(instant), timeZone);
          return policy.determineLevel(total('10.00'), supplier);
        };

        it('names the business time zone America/Argentina/Buenos_Aires', () => {
          expect(BUSINESS_TIME_ZONE).toBe('America/Argentina/Buenos_Aires');
        });

        it('keeps a rule ending on 2026-12-31 in force at 02:30 UTC of 2027-01-01 (still 31 December in Buenos Aires)', async () => {
          const rules = inEffect({ validTo: '2026-12-31' });

          expect(await levelAt(rules, '2027-01-01T02:30:00.000Z')).toBe('SENIOR');
          // The same instant is already 2027-01-01 in UTC: the rule has ended there.
          expect(await levelAt(rules, '2027-01-01T02:30:00.000Z', 'UTC')).toBe('AUTO');
        });

        it('does not start a rule of 2026-01-01 at 00:00 UTC (it is 31 December 2025 at 21:00 in Buenos Aires)', async () => {
          const rules = inEffect({ validFrom: '2026-01-01' });

          expect(await levelAt(rules, '2026-01-01T00:00:00.000Z')).toBe('AUTO');
          expect(await levelAt(rules, '2026-01-01T00:00:00.000Z', 'UTC')).toBe('SENIOR');
          // It starts at 00:00 Argentine time, which is 03:00 UTC.
          expect(await levelAt(rules, '2026-01-01T03:00:00.000Z')).toBe('SENIOR');
        });

        it('starts a rule exactly at 00:00 Argentine time (03:00 UTC), to the millisecond', async () => {
          const rules = inEffect({ validFrom: '2026-06-15' });

          expect(await levelAt(rules, '2026-06-15T02:59:59.999Z')).toBe('AUTO');
          expect(await levelAt(rules, '2026-06-15T03:00:00.000Z')).toBe('SENIOR');
        });

        it('ends a rule exactly at 24:00 Argentine time (03:00 UTC of the next day), to the millisecond', async () => {
          const rules = inEffect({ validTo: '2026-06-15' });

          expect(await levelAt(rules, '2026-06-16T02:59:59.999Z')).toBe('SENIOR');
          expect(await levelAt(rules, '2026-06-16T03:00:00.000Z')).toBe('AUTO');
          // 21:00 to 24:00 of the 15th in Buenos Aires are already the 16th in UTC.
          expect(await levelAt(rules, '2026-06-16T01:00:00.000Z')).toBe('SENIOR');
        });

        it('applies the same offset in southern summer and in winter (Argentina has no daylight saving time)', async () => {
          for (const day of ['2026-01-15', '2026-07-15']) {
            const rules = inEffect({ validFrom: day });

            expect(await levelAt(rules, `${day}T02:59:59.999Z`)).toBe('AUTO');
            expect(await levelAt(rules, `${day}T03:00:00.000Z`)).toBe('SENIOR');
          }
        });

        it('applies the Argentine day to a NewSupplier rule as well', async () => {
          const rules: PolicyRule[] = [
            { priority: 1, condition: 'NewSupplier', level: 'SENIOR', validTo: '2026-12-31' },
            range(2, 'AUTO', '0.00', null),
          ];

          expect(await levelAt(rules, '2027-01-01T02:30:00.000Z', undefined, newSupplier)).toBe(
            'SENIOR',
          );
          // In UTC the rule has ended on that instant: no NewSupplier rule in force, so it fails closed.
          await expect(
            levelAt(rules, '2027-01-01T02:30:00.000Z', 'UTC', newSupplier),
          ).rejects.toBeInstanceOf(NoApplicableRule);
        });

        it('uses the time zone it is given instead: UTC moves the day boundary to 00:00 UTC', async () => {
          const rules = inEffect({ validFrom: '2027-01-01' });

          expect(await levelAt(rules, '2027-01-01T00:00:00.000Z', 'UTC')).toBe('SENIOR');
          expect(await levelAt(rules, '2026-12-31T23:59:59.999Z', 'UTC')).toBe('AUTO');
          // In Buenos Aires the same first instant is still 31 December.
          expect(await levelAt(rules, '2027-01-01T00:00:00.000Z')).toBe('AUTO');
        });

        it('accepts a zone east of UTC: Asia/Tokyo (UTC+9) is on the 15th from 15:00 UTC of the 14th', async () => {
          const rules = inEffect({ validFrom: '2026-06-15' });

          expect(await levelAt(rules, '2026-06-14T14:59:59.999Z', 'Asia/Tokyo')).toBe('AUTO');
          expect(await levelAt(rules, '2026-06-14T15:00:00.000Z', 'Asia/Tokyo')).toBe('SENIOR');
        });

        it('follows daylight saving time of a zone that has it: America/New_York', async () => {
          // Summer (EDT, UTC-4): the day starts at 04:00 UTC. Winter (EST, UTC-5): at 05:00 UTC.
          const summer = inEffect({ validFrom: '2026-07-15' });
          const winter = inEffect({ validFrom: '2026-01-15' });

          expect(await levelAt(summer, '2026-07-15T03:59:59.999Z', 'America/New_York')).toBe(
            'AUTO',
          );
          expect(await levelAt(summer, '2026-07-15T04:00:00.000Z', 'America/New_York')).toBe(
            'SENIOR',
          );
          expect(await levelAt(winter, '2026-01-15T04:59:59.999Z', 'America/New_York')).toBe(
            'AUTO',
          );
          expect(await levelAt(winter, '2026-01-15T05:00:00.000Z', 'America/New_York')).toBe(
            'SENIOR',
          );
        });
      });

      it('treats missing dates as an open window', async () => {
        const policy = await factory(
          inEffect({ validFrom: null, validTo: null }),
          () => new Date('1999-12-31T00:00:00.000Z'),
        );

        await expect(policy.determineLevel(total('10.00'), established)).resolves.toBe('SENIOR');
      });

      it('applies the validity window to a NewSupplier rule as well (an ended rule fails closed)', async () => {
        const policy = await factory(
          [
            { priority: 1, condition: 'NewSupplier', level: 'SENIOR', validTo: '2026-06-14' },
            range(2, 'AUTO', '0.00', null),
          ],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('10.00'), newSupplier)).rejects.toBeInstanceOf(
          NoApplicableRule,
        );
        await expect(policy.determineLevel(total('10.00'), established)).resolves.toBe('AUTO');
      });

      it('fails with NoApplicableRule when every matching rule is out of its window', async () => {
        const policy = await factory(
          [range(1, 'AUTO', '0.00', null, { validFrom: '2027-01-01' })],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('10.00'), established)).rejects.toBeInstanceOf(
          NoApplicableRule,
        );
      });
    });

    describe('no applicable rule', () => {
      it('fails with NoApplicableRule when the table is empty', async () => {
        const policy = await factory([], JUNE_15);

        await expect(policy.determineLevel(total('100.00'), established)).rejects.toBeInstanceOf(
          NoApplicableRule,
        );
        await expect(policy.determineLevel(total('100.00'), newSupplier)).rejects.toBeInstanceOf(
          NoApplicableRule,
        );
      });

      it('fails with NoApplicableRule when no rule matches the amount', async () => {
        const policy = await factory([range(1, 'AUTO', '0.00', '100.00')], JUNE_15);

        await expect(policy.determineLevel(total('100.01'), established)).rejects.toBeInstanceOf(
          NoApplicableRule,
        );
      });

      it('fails with NoApplicableRule when only a NewSupplier rule exists and the supplier is established', async () => {
        const policy = await factory(
          [{ priority: 1, condition: 'NewSupplier', level: 'SENIOR' }],
          JUNE_15,
        );

        await expect(policy.determineLevel(total('1.00'), established)).rejects.toBeInstanceOf(
          NoApplicableRule,
        );
      });

      it('reports the code and the normalized total in the domain error', async () => {
        const policy = await factory([], JUNE_15);
        const error = await policy.determineLevel(total(121000), established).catch(e => e);

        expect(error).toMatchObject({
          code: 'NO_APPLICABLE_RULE',
          name: 'NoApplicableRule',
          totalAmount: '121000.00',
        });
        expect(error.message).toContain('121000.00');
      });

      it('is not a RangeError: a missing rule is a business condition, a bad amount is a bug', async () => {
        const policy = await factory([], JUNE_15);
        const error = await policy.determineLevel(total('1.00'), established).catch(e => e);

        expect(error).not.toBeInstanceOf(RangeError);
      });

      it('validates the amount before looking for a rule, even with an empty table', async () => {
        const policy = await factory([], JUNE_15);

        await expect(policy.determineLevel(total('1.001'), established)).rejects.toThrow(
          RangeError,
        );
      });
    });

    describe('rules are copied at construction', () => {
      it('is not affected by changes the caller makes to the rules array afterwards', async () => {
        const rules = [range(1, 'AUTO', '0.00', null)];
        const policy = await factory(rules, JUNE_15);

        rules.length = 0;

        await expect(policy.determineLevel(total('10.00'), established)).resolves.toBe('AUTO');
      });

      it('is not affected by changes the caller makes to a rule object afterwards', async () => {
        const rule = range(1, 'AUTO', '0.00', null);
        const policy = await factory([rule], JUNE_15);

        rule.level = 'SENIOR';
        rule.amountTo = '1.00';

        await expect(policy.determineLevel(total('10.00'), established)).resolves.toBe('AUTO');
      });
    });
  });
}
