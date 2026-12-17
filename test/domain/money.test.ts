// Unit tests of srv/domain/money.ts: monetary amounts as integer cents, never through floating point.

import { formatCents, toCents } from '../../srv/domain/money';

describe('toCents', () => {
  describe('valid amounts', () => {
    it.each<[string, string | number, bigint]>([
      ['zero as text', '0', 0n],
      ['zero with decimals', '0.00', 0n],
      ['zero with one decimal', '0.0', 0n],
      ['one cent', '0.01', 1n],
      ['ten cents written with one decimal', '0.1', 10n],
      ['whole pesos', '1', 100n],
      ['one decimal', '1.5', 150n],
      ['two decimals', '1.50', 150n],
      ['the lower bound of AREA', '500000.01', 50000001n],
      ['the upper bound of AUTO', '500000.00', 50000000n],
      ['leading zeros', '007.50', 750n],
      ['a large amount', '99999999999999.99', 9999999999999999n],
      ['an amount beyond Number.MAX_SAFE_INTEGER cents', '90071992547409.93', 9007199254740993n],
      ['zero as number', 0, 0n],
      ['negative zero as number', -0, 0n],
      ['an integer number', 500000, 50000000n],
      ['a number with one decimal', 0.1, 10n],
      ['a number with two decimals', 500000.01, 50000001n],
      ['0.07 (not 6.999999 cents)', 0.07, 7n],
      ['1.1 (not 109.999 cents)', 1.1, 110n],
      ['4.35 (a classic floating-point trap)', 4.35, 435n],
      ['8.2 as number', 8.2, 820n],
      ['the largest number written without exponent', 1e20, 10000000000000000000000n],
      ['MAX_SAFE_INTEGER as number', Number.MAX_SAFE_INTEGER, 900719925474099100n],
    ])('reads %s (%p) as %p cents', (_label, amount, cents) => {
      expect(toCents(amount)).toBe(cents);
    });

    it('reads a number and its decimal text as the same amount', () => {
      for (const [text, number] of [
        ['0.01', 0.01],
        ['19.99', 19.99],
        ['500000.01', 500000.01],
        ['5000000.01', 5000000.01],
        ['123456.78', 123456.78],
      ] as const) {
        expect(toCents(number)).toBe(toCents(text));
      }
    });

    it('always returns a bigint', () => {
      expect(typeof toCents('1')).toBe('bigint');
      expect(typeof toCents(1)).toBe('bigint');
    });
  });

  describe('negative amounts', () => {
    it.each<[string | number, bigint]>([
      ['-1.00', -100n],
      ['-0.01', -1n],
      ['-0.5', -50n],
      ['-500000.01', -50000001n],
      [-1, -100n],
      [-0.5, -50n],
      [-19.99, -1999n],
    ])('reads %p as %p cents', (amount, cents) => {
      expect(toCents(amount)).toBe(cents);
    });

    it('reads negative zero text as zero cents', () => {
      expect(toCents('-0')).toBe(0n);
      expect(toCents('-0.00')).toBe(0n);
    });
  });

  describe('invalid amounts: RangeError', () => {
    it.each<[string, unknown]>([
      ['three decimals', '1.234'],
      ['three decimals on a round number', '1.000'],
      ['a number with three decimals', 500000.001],
      ['0.1 + 0.2 (floating-point noise)', 0.1 + 0.2],
      ['1.005 as number', 1.005],
      ['exponent notation in text', '1e3'],
      ['exponent notation in text, uppercase', '1E3'],
      ['a negative exponent in text', '5e-1'],
      ['a number that JavaScript prints with exponent (1e21)', 1e21],
      ['a tiny number that JavaScript prints with exponent (1e-7)', 1e-7],
      ['a huge number that JavaScript prints with exponent (1.5e300)', 1.5e300],
      ['an empty string', ''],
      ['a blank string', '   '],
      ['a leading blank', ' 1.00'],
      ['a trailing blank', '1.00 '],
      ['a trailing newline', '1.00\n'],
      ['a trailing dot', '1.'],
      ['a leading dot', '.5'],
      ['a lone dot', '.'],
      ['a lone minus', '-'],
      ['a double minus', '--1'],
      ['a plus sign', '+1'],
      ['a decimal comma', '1,50'],
      ['a thousands separator', '1,000.00'],
      ['two dots', '1.5.2'],
      ['a currency symbol', '$1.00'],
      ['letters', 'abc'],
      ['hexadecimal', '0x10'],
      ['full-width digits', '１２３'],
      ['NaN', Number.NaN],
      ['Infinity', Number.POSITIVE_INFINITY],
      ['-Infinity', Number.NEGATIVE_INFINITY],
      ['null', null],
      ['undefined', undefined],
      ['a boolean', true],
      ['an object', {}],
      ['an array', ['1.00']],
      ['a BigInt', 100n],
    ])('rejects %s', (_label, amount) => {
      expect(() => toCents(amount as never)).toThrow(RangeError);
    });

    it('names the offending value in the message', () => {
      expect(() => toCents('12.345')).toThrow(/12\.345/);
      expect(() => toCents(0.1 + 0.2)).toThrow(/0\.30000000000000004/);
    });

    it('says what was expected: at most two decimals', () => {
      expect(() => toCents('1.234')).toThrow(/at most 2 decimals/);
    });
  });
});

describe('formatCents', () => {
  it.each<[bigint, string]>([
    [0n, '0.00'],
    [1n, '0.01'],
    [9n, '0.09'],
    [10n, '0.10'],
    [99n, '0.99'],
    [100n, '1.00'],
    [101n, '1.01'],
    [150n, '1.50'],
    [50000000n, '500000.00'],
    [50000001n, '500000.01'],
    [9999999999999999n, '99999999999999.99'],
    [10n ** 30n, '10000000000000000000000000000.00'],
  ])('formats %p cents as %p', (cents, text) => {
    expect(formatCents(cents)).toBe(text);
  });

  it.each<[bigint, string]>([
    [-1n, '-0.01'],
    [-99n, '-0.99'],
    [-100n, '-1.00'],
    [-150n, '-1.50'],
    [-50000001n, '-500000.01'],
  ])('formats the negative %p cents as %p', (cents, text) => {
    expect(formatCents(cents)).toBe(text);
  });

  it('always shows two decimals', () => {
    for (const cents of [0n, 5n, 50n, 500n, 5000n]) {
      expect(formatCents(cents)).toMatch(/^\d+\.\d{2}$/);
    }
  });
});

describe('toCents and formatCents together', () => {
  it.each([
    '0.00',
    '0.01',
    '0.99',
    '1.00',
    '500000.00',
    '500000.01',
    '5000000.01',
    '-1.00',
    '-0.01',
  ])('round-trips %s', text => {
    expect(formatCents(toCents(text))).toBe(text);
  });

  it('normalizes the text: one decimal, no decimals and leading zeros come back as two decimals', () => {
    expect(formatCents(toCents('1.5'))).toBe('1.50');
    expect(formatCents(toCents('7'))).toBe('7.00');
    expect(formatCents(toCents('007.50'))).toBe('7.50');
    expect(formatCents(toCents(500000.1))).toBe('500000.10');
  });

  it('preserves the order of amounts: the comparison the rules rely on', () => {
    const ascending = [
      '0.00',
      '0.01',
      '499999.99',
      '500000.00',
      '500000.01',
      '5000000.00',
      '5000000.01',
    ];

    const cents = ascending.map(toCents);
    expect([...cents].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))).toEqual(cents);
    expect(new Set(cents).size).toBe(ascending.length);
  });

  it('keeps 500000.00 and 500000.01 exactly one cent apart', () => {
    expect(toCents('500000.01') - toCents('500000.00')).toBe(1n);
    expect(toCents(500000.01) - toCents(500000)).toBe(1n);
  });
});
