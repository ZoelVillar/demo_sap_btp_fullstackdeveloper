// Unit tests of RuleTableApprovalPolicy that do not fit the port contract: malformed rules, the clock, and the
// example decision table (spec 6.3) that the CAP wrapper uses until stage 6.

import fs from 'node:fs';
import path from 'node:path';
import { exampleApprovalRules } from '../../srv/domain/approval/example-rules';
import { formatCents } from '../../srv/domain/money';
import {
  DEFAULT_TIME_ZONE,
  RuleTableApprovalPolicy,
  type ApprovalRule,
} from '../../srv/domain/approval/rule-table-approval-policy';
import { NoApplicableRule } from '../../srv/ports';
import { freezeDate } from '../fixtures/cap-port';

const established = { isNew: false };
const JUNE_15 = () => new Date('2026-06-15T12:00:00.000Z');

const amountRule = (overrides: Partial<ApprovalRule> = {}): ApprovalRule => ({
  priority: 1,
  condition: 'AmountRange',
  amountFrom: '0.00',
  amountTo: '100.00',
  level: 'AUTO',
  ...overrides,
});

describe('RuleTableApprovalPolicy: malformed rules fail at construction (RangeError)', () => {
  it.each<[string, unknown]>([
    ['a fractional priority', 1.5],
    ['a NaN priority', Number.NaN],
    ['an infinite priority', Number.POSITIVE_INFINITY],
    ['a priority given as text', '1'],
    ['a missing priority', undefined],
    ['a null priority', null],
  ])('rejects %s', (_label, priority) => {
    expect(
      () => new RuleTableApprovalPolicy([amountRule({ priority: priority as number })]),
    ).toThrow(RangeError);
  });

  it.each<[string, unknown]>([
    ['an unknown condition', 'Weekend'],
    ['a condition in the wrong case', 'newsupplier'],
    ['an empty condition', ''],
    ['a missing condition', undefined],
    ['a null condition', null],
  ])('rejects %s', (_label, condition) => {
    expect(
      () => new RuleTableApprovalPolicy([amountRule({ condition: condition as never })]),
    ).toThrow(/Unknown rule condition/);
  });

  it.each<[string, string]>([
    ['a date without zero padding', '2026-1-1'],
    ['a date written day first', '01/01/2026'],
    ['a date with a time', '2026-01-01T00:00:00Z'],
    ['a date with two-digit year', '26-01-01'],
    ['an empty string', ''],
    ['a word', 'tomorrow'],
  ])('rejects validFrom as %s (%p)', (_label, validFrom) => {
    expect(() => new RuleTableApprovalPolicy([amountRule({ validFrom })])).toThrow(RangeError);
    expect(() => new RuleTableApprovalPolicy([amountRule({ validFrom })])).toThrow(/ISO date/);
  });

  it.each<[string, string]>([
    ['a date without zero padding', '2026-12-1'],
    ['a date written day first', '31/12/2026'],
    ['a date with a time', '2026-12-31T23:59:59Z'],
    ['an empty string', ''],
  ])('rejects validTo as %s (%p)', (_label, validTo) => {
    expect(() => new RuleTableApprovalPolicy([amountRule({ validTo })])).toThrow(RangeError);
  });

  it.each<[string, string]>([
    ['month 13', '2026-13-01'],
    ['day 45', '2026-01-45'],
    ['February 30', '2026-02-30'],
  ])('rejects a validity date that is not a real calendar date: %s (%p)', (_label, validFrom) => {
    // The port documents "RangeError when a rule is malformed (bad date ...)": a shape check alone lets these in.
    expect(() => new RuleTableApprovalPolicy([amountRule({ validFrom })])).toThrow(RangeError);
    expect(() => new RuleTableApprovalPolicy([amountRule({ validTo: validFrom })])).toThrow(
      RangeError,
    );
  });

  it.each<[string, string]>([
    ['a leap day', '2024-02-29'],
    ['the last day of February in a common year', '2026-02-28'],
    ['the last day of a 31-day month', '2026-12-31'],
    ['the last day of a 30-day month', '2026-04-30'],
    ['the first day of the year', '2026-01-01'],
  ])('accepts a real calendar date: %s (%p)', (_label, date) => {
    expect(() => new RuleTableApprovalPolicy([amountRule({ validFrom: date })])).not.toThrow();
    expect(() => new RuleTableApprovalPolicy([amountRule({ validTo: date })])).not.toThrow();
  });

  it.each<[string, string]>([
    ['February 29 of a common year', '2026-02-29'],
    ['April 31', '2026-04-31'],
    ['day 00', '2026-05-00'],
    ['month 00', '2026-00-10'],
  ])('rejects a day that does not exist: %s (%p)', (_label, validTo) => {
    expect(() => new RuleTableApprovalPolicy([amountRule({ validTo })])).toThrow(RangeError);
  });

  describe('validity window with the end before the start', () => {
    it('rejects validFrom one day after validTo and says which rule and which dates', () => {
      const rules = [
        amountRule({ priority: 1 }),
        amountRule({ priority: 7, validFrom: '2026-06-16', validTo: '2026-06-15' }),
      ];

      expect(() => new RuleTableApprovalPolicy(rules)).toThrow(RangeError);
      expect(() => new RuleTableApprovalPolicy(rules)).toThrow(/priority 7/);
      expect(() => new RuleTableApprovalPolicy(rules)).toThrow(/2026-06-16/);
      expect(() => new RuleTableApprovalPolicy(rules)).toThrow(/2026-06-15/);
    });

    it('rejects a window that ends a year before it starts', () => {
      expect(
        () =>
          new RuleTableApprovalPolicy([
            amountRule({ validFrom: '2027-01-01', validTo: '2026-01-01' }),
          ]),
      ).toThrow(RangeError);
    });

    it('rejects it for a NewSupplier rule as well', () => {
      const rule: ApprovalRule = {
        priority: 1,
        condition: 'NewSupplier',
        level: 'SENIOR',
        validFrom: '2026-07-01',
        validTo: '2026-06-30',
      };

      expect(() => new RuleTableApprovalPolicy([rule])).toThrow(RangeError);
    });

    it('compares real dates, not text: a later month with a smaller day is still later', () => {
      expect(
        () =>
          new RuleTableApprovalPolicy([
            amountRule({ validFrom: '2026-02-28', validTo: '2026-03-01' }),
          ]),
      ).not.toThrow();
      expect(
        () =>
          new RuleTableApprovalPolicy([
            amountRule({ validFrom: '2026-03-01', validTo: '2026-02-28' }),
          ]),
      ).toThrow(RangeError);
    });

    it('accepts a window of a single day (validFrom equal to validTo)', async () => {
      const policy = new RuleTableApprovalPolicy(
        [amountRule({ validFrom: '2026-06-15', validTo: '2026-06-15' })],
        JUNE_15,
      );

      await expect(policy.determineLevel({ totalAmount: '1.00' }, established)).resolves.toBe(
        'AUTO',
      );
    });

    it('applies a single-day window only on that day', async () => {
      const rules = [amountRule({ validFrom: '2026-06-15', validTo: '2026-06-15' })];
      // The Argentine day runs from 03:00 UTC to 03:00 UTC of the next day.
      const dayBefore = new RuleTableApprovalPolicy(
        rules,
        () => new Date('2026-06-15T02:59:59.999Z'),
      );
      const dayAfter = new RuleTableApprovalPolicy(
        rules,
        () => new Date('2026-06-16T03:00:00.000Z'),
      );

      await expect(
        dayBefore.determineLevel({ totalAmount: '1.00' }, established),
      ).rejects.toBeInstanceOf(NoApplicableRule);
      await expect(
        dayAfter.determineLevel({ totalAmount: '1.00' }, established),
      ).rejects.toBeInstanceOf(NoApplicableRule);
    });

    it('accepts an open end or an open start next to a single date', () => {
      expect(
        () => new RuleTableApprovalPolicy([amountRule({ validFrom: '2026-06-15' })]),
      ).not.toThrow();
      expect(
        () => new RuleTableApprovalPolicy([amountRule({ validTo: '2026-06-15' })]),
      ).not.toThrow();
      expect(
        () => new RuleTableApprovalPolicy([amountRule({ validFrom: null, validTo: '2026-06-15' })]),
      ).not.toThrow();
    });
  });

  describe('approval level outside AUTO, AREA and SENIOR', () => {
    it.each<[string, unknown]>([
      ['an unknown level', 'ROOT'],
      ['a level in the wrong case', 'senior'],
      ['a level with a blank', 'AUTO '],
      ['an empty level', ''],
      ['a missing level', undefined],
      ['a null level', null],
      ['a number', 1],
      ['an object key from Object.prototype', 'constructor'],
      ['an object key from Object.prototype (__proto__)', '__proto__'],
    ])('rejects %s', (_label, level) => {
      expect(() => new RuleTableApprovalPolicy([amountRule({ level: level as never })])).toThrow(
        RangeError,
      );
      expect(() => new RuleTableApprovalPolicy([amountRule({ level: level as never })])).toThrow(
        /Unknown approval level/,
      );
    });

    it.each(['AUTO', 'AREA', 'SENIOR'] as const)('accepts %s', level => {
      expect(() => new RuleTableApprovalPolicy([amountRule({ level })])).not.toThrow();
    });

    it('rejects it for a NewSupplier rule as well', () => {
      const rule = {
        priority: 1,
        condition: 'NewSupplier',
        level: 'ROOT',
      } as unknown as ApprovalRule;

      expect(() => new RuleTableApprovalPolicy([rule])).toThrow(/Unknown approval level/);
    });

    it('fails at construction, so a bad level never comes out of determineLevel', () => {
      const rules = [
        amountRule({ priority: 1 }),
        amountRule({ priority: 2, level: 'ROOT' as never }),
      ];

      expect(() => new RuleTableApprovalPolicy(rules)).toThrow(RangeError);
    });
  });

  it.each<[string, Partial<ApprovalRule>]>([
    ['amountFrom with three decimals', { amountFrom: '1.001' }],
    ['amountTo with three decimals', { amountTo: '100.001' }],
    ['amountFrom that is not a number', { amountFrom: 'abc' }],
    ['amountTo that is not a number', { amountTo: 'abc' }],
    ['amountFrom with floating-point noise', { amountFrom: 0.1 + 0.2 }],
    ['amountTo with exponent notation', { amountTo: '1e3' }],
    ['amountFrom with a thousands separator', { amountFrom: '1,000.00' }],
  ])('rejects %s', (_label, overrides) => {
    expect(() => new RuleTableApprovalPolicy([amountRule(overrides)])).toThrow(RangeError);
  });

  it('rejects a range whose lower bound is above the upper bound and says which rule', () => {
    const rules = [
      amountRule({ priority: 1 }),
      amountRule({ priority: 3, amountFrom: '200.00', amountTo: '100.00' }),
    ];

    expect(() => new RuleTableApprovalPolicy(rules)).toThrow(RangeError);
    expect(() => new RuleTableApprovalPolicy(rules)).toThrow(/priority 3/);
  });

  it('rejects a range that is one cent upside down', () => {
    expect(
      () => new RuleTableApprovalPolicy([amountRule({ amountFrom: '100.01', amountTo: '100.00' })]),
    ).toThrow(RangeError);
  });

  it('accepts a range collapsed to one amount and bounds given as numbers', () => {
    expect(
      () => new RuleTableApprovalPolicy([amountRule({ amountFrom: 10, amountTo: '10.00' })]),
    ).not.toThrow();
  });

  it('reports the first problem even when the table has many valid rules before it', () => {
    const rules = [
      amountRule({ priority: 1 }),
      amountRule({ priority: 2 }),
      amountRule({ priority: 2.5 }),
    ];

    expect(() => new RuleTableApprovalPolicy(rules)).toThrow(/priority/);
  });

  it('accepts an empty table (every determination then fails with NoApplicableRule)', async () => {
    const policy = new RuleTableApprovalPolicy([], JUNE_15);

    await expect(
      policy.determineLevel({ totalAmount: '1.00' }, established),
    ).rejects.toBeInstanceOf(NoApplicableRule);
  });
});

describe('RuleTableApprovalPolicy: clock', () => {
  it('fails with RangeError when the clock answers an invalid date', async () => {
    const policy = new RuleTableApprovalPolicy([amountRule()], () => new Date(Number.NaN));

    await expect(policy.determineLevel({ totalAmount: '1.00' }, established)).rejects.toThrow(
      RangeError,
    );
  });

  it('reads the clock on every determination, not once at construction', async () => {
    const clock = jest.fn(() => new Date('2026-06-15T12:00:00.000Z'));
    const policy = new RuleTableApprovalPolicy([amountRule()], clock);

    await policy.determineLevel({ totalAmount: '1.00' }, established);
    await policy.determineLevel({ totalAmount: '2.00' }, established);

    expect(clock).toHaveBeenCalledTimes(2);
  });

  describe('default clock (the real one, frozen here)', () => {
    let restoreClock: () => void;
    afterEach(() => restoreClock());

    it('applies the example table from 2026-01-01 in Buenos Aires (03:00 UTC)', async () => {
      restoreClock = freezeDate('2026-01-01T03:00:00.000Z');
      const policy = new RuleTableApprovalPolicy(exampleApprovalRules);

      await expect(policy.determineLevel({ totalAmount: '10.00' }, established)).resolves.toBe(
        'AUTO',
      );
    });

    it('does not apply the example table at 00:00 UTC of 2026-01-01: it is still 31 December in Buenos Aires', async () => {
      restoreClock = freezeDate('2026-01-01T00:00:00.000Z');
      const policy = new RuleTableApprovalPolicy(exampleApprovalRules);

      await expect(
        policy.determineLevel({ totalAmount: '10.00' }, established),
      ).rejects.toBeInstanceOf(NoApplicableRule);
    });

    it('does not apply the example table before 2026-01-01', async () => {
      restoreClock = freezeDate('2026-01-01T02:59:59.999Z');
      const policy = new RuleTableApprovalPolicy(exampleApprovalRules);

      await expect(
        policy.determineLevel({ totalAmount: '10.00' }, established),
      ).rejects.toBeInstanceOf(NoApplicableRule);
      await expect(
        policy.determineLevel({ totalAmount: '10.00' }, { isNew: true }),
      ).rejects.toBeInstanceOf(NoApplicableRule);
    });

    it('uses the default time zone with the real clock as well: 2027-01-01 02:30 UTC is 31 December 2026', async () => {
      restoreClock = freezeDate('2027-01-01T02:30:00.000Z');
      const policy = new RuleTableApprovalPolicy([
        amountRule({ validFrom: '2026-12-31', validTo: '2026-12-31' }),
      ]);

      await expect(policy.determineLevel({ totalAmount: '1.00' }, established)).resolves.toBe(
        'AUTO',
      );
    });
  });
});

describe('RuleTableApprovalPolicy: time zone of the validity window', () => {
  const rules = [amountRule({ validFrom: '2026-12-31', validTo: '2026-12-31' })];
  const instant = () => new Date('2027-01-01T02:30:00.000Z'); // 31 Dec 23:30 in Buenos Aires, 1 Jan 02:30 in UTC
  const determine = (policy: RuleTableApprovalPolicy) =>
    policy.determineLevel({ totalAmount: '1.00' }, established);

  it('defaults to America/Argentina/Buenos_Aires', () => {
    expect(DEFAULT_TIME_ZONE).toBe('America/Argentina/Buenos_Aires');
  });

  it('uses the default zone when none is given: the instant is still 31 December', async () => {
    await expect(determine(new RuleTableApprovalPolicy(rules, instant))).resolves.toBe('AUTO');
  });

  it('uses the default zone when it is given explicitly as undefined', async () => {
    await expect(determine(new RuleTableApprovalPolicy(rules, instant, undefined))).resolves.toBe(
      'AUTO',
    );
  });

  it('is the same as passing the default zone by name', async () => {
    const byName = new RuleTableApprovalPolicy(rules, instant, DEFAULT_TIME_ZONE);

    await expect(determine(byName)).resolves.toBe('AUTO');
  });

  it('moves the day when the zone is UTC: the same instant is already 1 January', async () => {
    const utc = new RuleTableApprovalPolicy(rules, instant, 'UTC');

    await expect(determine(utc)).rejects.toBeInstanceOf(NoApplicableRule);
  });

  it('moves the day for a zone east of UTC (Asia/Tokyo): 1 January 11:30', async () => {
    const tokyo = new RuleTableApprovalPolicy(rules, instant, 'Asia/Tokyo');

    await expect(determine(tokyo)).rejects.toBeInstanceOf(NoApplicableRule);
  });

  it('accepts the aliases of the same zone', async () => {
    const alias = new RuleTableApprovalPolicy(rules, instant, 'America/Buenos_Aires');

    await expect(determine(alias)).resolves.toBe('AUTO');
  });

  it('takes the zone as the fixed UTC-3 of Argentina all year: no shift between January and July', async () => {
    for (const [from, instantUtc] of [
      ['2026-01-10', '2026-01-10T03:00:00.000Z'],
      ['2026-07-10', '2026-07-10T03:00:00.000Z'],
    ] as const) {
      const policy = new RuleTableApprovalPolicy(
        [amountRule({ validFrom: from })],
        () => new Date(instantUtc),
      );

      await expect(determine(policy)).resolves.toBe('AUTO');
      const oneMsBefore = new RuleTableApprovalPolicy(
        [amountRule({ validFrom: from })],
        () => new Date(Date.parse(instantUtc) - 1),
      );
      await expect(determine(oneMsBefore)).rejects.toBeInstanceOf(NoApplicableRule);
    }
  });

  it.each([
    'Mars/Olympus_Mons',
    'Buenos_Aires',
    '',
    ' ',
    'UTC+3',
    'America/Argentina/Buenos_Aires ',
    '-03:00x',
  ])('rejects the invalid time zone %p with RangeError at construction', timeZone => {
    expect(() => new RuleTableApprovalPolicy(rules, instant, timeZone)).toThrow(RangeError);
    expect(() => new RuleTableApprovalPolicy(rules, instant, timeZone)).toThrow(/time zone/i);
  });

  it('names the offending zone in the message and keeps the original error as cause', () => {
    let error: unknown;
    try {
      new RuleTableApprovalPolicy(rules, instant, 'Mars/Olympus_Mons');
    } catch (e) {
      error = e;
    }

    expect(error).toBeInstanceOf(RangeError);
    expect((error as RangeError).message).toContain('Mars/Olympus_Mons');
    expect((error as RangeError).cause).toBeInstanceOf(Error);
  });

  it('rejects an invalid zone even with an empty table: it fails at construction, not at first use', () => {
    expect(() => new RuleTableApprovalPolicy([], instant, 'Nowhere/Land')).toThrow(RangeError);
  });

  it('does not throw for a valid zone that is not the default', () => {
    expect(() => new RuleTableApprovalPolicy(rules, instant, 'Europe/Madrid')).not.toThrow();
    expect(() => new RuleTableApprovalPolicy(rules, instant, 'UTC')).not.toThrow();
  });

  it('reads the clock in the zone on every call: a clock that moves across midnight changes the day', async () => {
    let current = new Date('2026-06-15T02:59:59.999Z'); // 14 June 23:59:59.999 in Buenos Aires
    const policy = new RuleTableApprovalPolicy(
      [amountRule({ validFrom: '2026-06-15' })],
      () => current,
    );

    await expect(determine(policy)).rejects.toBeInstanceOf(NoApplicableRule);
    current = new Date('2026-06-15T03:00:00.000Z');
    await expect(determine(policy)).resolves.toBe('AUTO');
  });
});

describe('RuleTableApprovalPolicy: new supplier rules go first (spec 5.2)', () => {
  const newSupplier = { isNew: true };

  it('keeps a new supplier on SENIOR with the example table even when its priority number is the largest', async () => {
    const reprioritized = exampleApprovalRules.map(rule =>
      rule.condition === 'NewSupplier' ? { ...rule, priority: 99 } : rule,
    );
    const policy = new RuleTableApprovalPolicy(reprioritized, JUNE_15);

    for (const totalAmount of ['0.01', '500000.00', '500000.01', '5000000.01']) {
      await expect(policy.determineLevel({ totalAmount }, newSupplier)).resolves.toBe('SENIOR');
    }
    await expect(policy.determineLevel({ totalAmount: '0.01' }, established)).resolves.toBe('AUTO');
  });

  it('reads the level of the NewSupplier rule from the table, not from a constant', async () => {
    const lenient = exampleApprovalRules.map(rule =>
      rule.condition === 'NewSupplier' ? { ...rule, level: 'AREA' as const } : rule,
    );
    const policy = new RuleTableApprovalPolicy(lenient, JUNE_15);

    await expect(policy.determineLevel({ totalAmount: '10.00' }, newSupplier)).resolves.toBe(
      'AREA',
    );
    await expect(policy.determineLevel({ totalAmount: '9000000.00' }, newSupplier)).resolves.toBe(
      'AREA',
    );
  });

  describe('fail closed: a new supplier with no NewSupplier rule in force', () => {
    const failure = async (policy: RuleTableApprovalPolicy, supplier = newSupplier) =>
      policy.determineLevel({ totalAmount: '10.00' }, supplier).catch(e => e);

    it('throws NoApplicableRule when the example table has no NewSupplier rule, and says so', async () => {
      const withoutNewSupplier = exampleApprovalRules.filter(r => r.condition !== 'NewSupplier');
      const error = await failure(new RuleTableApprovalPolicy(withoutNewSupplier, JUNE_15));

      expect(error).toBeInstanceOf(NoApplicableRule);
      expect(error.code).toBe('NO_APPLICABLE_RULE');
      expect(error.totalAmount).toBe('10.00');
      expect(error.message).toMatch(/NewSupplier/);
      expect(error.message).toMatch(/no NewSupplier rule is in force/);
    });

    it.each<[string, Partial<ApprovalRule>]>([
      ['has ended', { validTo: '2026-06-14' }],
      ['has not started yet', { validFrom: '2026-06-16' }],
    ])('throws NoApplicableRule when the NewSupplier rule %s', async (_label, validity) => {
      const rules = exampleApprovalRules.map(rule =>
        rule.condition === 'NewSupplier' ? { ...rule, ...validity } : rule,
      );
      const error = await failure(new RuleTableApprovalPolicy(rules, JUNE_15));

      expect(error).toBeInstanceOf(NoApplicableRule);
      expect(error.message).toMatch(/NewSupplier/);
    });

    it('throws for a new supplier even when an amount rule of lower priority number covers the total', async () => {
      const policy = new RuleTableApprovalPolicy([amountRule({ priority: 0 })], JUNE_15);

      await expect(failure(policy)).resolves.toBeInstanceOf(NoApplicableRule);
    });

    it('does not mention NewSupplier when a known supplier finds no rule', async () => {
      const policy = new RuleTableApprovalPolicy([amountRule()], JUNE_15);
      const error = await policy
        .determineLevel({ totalAmount: '500.00' }, established)
        .catch(e => e);

      expect(error).toBeInstanceOf(NoApplicableRule);
      expect(error.message).not.toMatch(/NewSupplier/);
    });

    it('does not fail a known supplier when the table has no NewSupplier rule', async () => {
      const withoutNewSupplier = exampleApprovalRules.filter(r => r.condition !== 'NewSupplier');
      const policy = new RuleTableApprovalPolicy(withoutNewSupplier, JUNE_15);

      await expect(policy.determineLevel({ totalAmount: '10.00' }, established)).resolves.toBe(
        'AUTO',
      );
      await expect(policy.determineLevel({ totalAmount: '600000.00' }, established)).resolves.toBe(
        'AREA',
      );
    });
  });
});

describe('exampleApprovalRules (spec 6.3)', () => {
  it('lists the four rules of the spec in priority order', () => {
    expect(
      exampleApprovalRules.map(r => [
        r.priority,
        r.condition,
        r.amountFrom ?? null,
        r.amountTo ?? null,
        r.level,
      ]),
    ).toEqual([
      [1, 'NewSupplier', null, null, 'SENIOR'],
      [2, 'AmountRange', '0.00', '500000.00', 'AUTO'],
      [3, 'AmountRange', '500000.01', '5000000.00', 'AREA'],
      [4, 'AmountRange', '5000000.01', null, 'SENIOR'],
    ]);
  });

  it('has distinct priorities and all rules valid from 2026-01-01 with no end', () => {
    expect(new Set(exampleApprovalRules.map(r => r.priority)).size).toBe(
      exampleApprovalRules.length,
    );
    for (const rule of exampleApprovalRules) {
      expect(rule.validFrom).toBe('2026-01-01');
      expect(rule.validTo ?? null).toBeNull();
    }
  });

  it('leaves no gap between consecutive amount ranges: every cent around the borders has a level', async () => {
    const policy = new RuleTableApprovalPolicy(exampleApprovalRules, JUNE_15);
    const borders = [50000000n, 500000000n]; // 500000.00 and 5000000.00, in cents

    for (const border of borders) {
      for (let cents = border - 2n; cents <= border + 2n; cents++) {
        const totalAmount = formatCents(cents);
        await expect(policy.determineLevel({ totalAmount }, established)).resolves.toMatch(
          /^(AUTO|AREA|SENIOR)$/,
        );
      }
    }
  });

  it('is the same table as the ApprovalRules seed in test/data', () => {
    const csv = fs
      .readFileSync(
        path.resolve(__dirname, '../data/kpmg.demo.invoiceintake-ApprovalRules.csv'),
        'utf8',
      )
      .trim()
      .split(/\r?\n/);
    const [header, ...rows] = csv.map(line => line.split(','));
    const column = (row: string[], name: string) => row[header.indexOf(name)] || null;

    const seed = rows.map(row => ({
      priority: Number(column(row, 'priority')),
      condition: column(row, 'condition'),
      amountFrom: column(row, 'amountFrom'),
      amountTo: column(row, 'amountTo'),
      level: column(row, 'level'),
      validFrom: column(row, 'validFrom'),
      validTo: column(row, 'validTo'),
    }));
    const example = exampleApprovalRules.map(r => ({
      priority: r.priority,
      condition: r.condition,
      amountFrom: r.amountFrom ?? null,
      amountTo: r.amountTo ?? null,
      level: r.level,
      validFrom: r.validFrom ?? null,
      validTo: r.validTo ?? null,
    }));

    expect(example).toEqual(seed);
  });
});
