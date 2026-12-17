// Unit tests of the domain errors in srv/ports/errors.ts (spec section 9: errors the domain and the adapters share).

import * as ports from '../../srv/ports';
import {
  DomainError,
  DuplicateInvoice,
  ExtractionFailed,
  LowConfidence,
  NoApplicableRule,
  ProviderUnavailable,
  SupplierNotFound,
} from '../../srv/ports';
import type { DomainErrorCode } from '../../srv/ports';

interface ErrorCase {
  label: string;
  create: () => DomainError;
  code: DomainErrorCode;
  name: string;
  /** Own properties the error exposes besides message, code and name. */
  fields: Record<string, unknown>;
  /** Fragments the message must contain. */
  messageParts: string[];
}

const cases: ErrorCase[] = [
  {
    label: 'ExtractionFailed',
    create: () => new ExtractionFailed('Unknown extraction job', 'job-7'),
    code: 'EXTRACTION_FAILED',
    name: 'ExtractionFailed',
    fields: { jobId: 'job-7' },
    messageParts: ['Unknown extraction job'],
  },
  {
    label: 'LowConfidence',
    create: () => new LowConfidence('totalAmount', 0.62, 0.8),
    code: 'LOW_CONFIDENCE',
    name: 'LowConfidence',
    fields: { fieldName: 'totalAmount', confidence: 0.62, threshold: 0.8 },
    messageParts: ['totalAmount', '0.62', '0.8'],
  },
  {
    label: 'SupplierNotFound',
    create: () => new SupplierNotFound('30712345671'),
    code: 'SUPPLIER_NOT_FOUND',
    name: 'SupplierNotFound',
    fields: { taxNumber: '30712345671' },
    messageParts: ['30712345671'],
  },
  {
    label: 'DuplicateInvoice',
    create: () => new DuplicateInvoice('b1000000-0000-4000-8000-000000000001'),
    code: 'DUPLICATE_INVOICE',
    name: 'DuplicateInvoice',
    fields: { duplicateOf: 'b1000000-0000-4000-8000-000000000001' },
    messageParts: ['b1000000-0000-4000-8000-000000000001'],
  },
  {
    label: 'ProviderUnavailable',
    create: () => new ProviderUnavailable('supplier-directory'),
    code: 'PROVIDER_UNAVAILABLE',
    name: 'ProviderUnavailable',
    fields: { provider: 'supplier-directory' },
    messageParts: ['supplier-directory', 'unavailable'],
  },
  {
    label: 'NoApplicableRule',
    create: () => new NoApplicableRule('121000.00'),
    code: 'NO_APPLICABLE_RULE',
    name: 'NoApplicableRule',
    fields: { totalAmount: '121000.00' },
    messageParts: ['121000.00'],
  },
];

describe('domain errors', () => {
  describe.each(cases)('$label', ({ create, code, name, fields, messageParts }) => {
    it('is an Error and a DomainError', () => {
      const error = create();

      expect(error).toBeInstanceOf(Error);
      expect(error).toBeInstanceOf(DomainError);
    });

    it('has the stable code of the spec', () => {
      expect(create().code).toBe(code);
    });

    it('is named after its class, so logs and stack traces read well', () => {
      const error = create();

      expect(error.name).toBe(name);
      expect(error.constructor.name).toBe(name);
      expect(String(error)).toBe(`${name}: ${error.message}`);
    });

    it('carries its data as readable properties', () => {
      expect(create()).toMatchObject(fields);
    });

    it('explains itself in the message', () => {
      const { message } = create();

      expect(message.length).toBeGreaterThan(0);
      for (const part of messageParts) expect(message).toContain(part);
    });

    it('has a stack trace', () => {
      expect(typeof create().stack).toBe('string');
    });

    it("carries no HTTP concept (status codes are the service layer's job)", () => {
      const error = create();

      for (const property of ['status', 'statusCode', 'httpStatus', 'httpCode']) {
        expect(error).not.toHaveProperty(property);
      }
    });

    it('can be caught as its own class and told apart from the other errors', async () => {
      const error = create();
      const caught = await Promise.reject(error).catch(e => e);

      expect(caught).toBe(error);
      const sameClass = cases.filter(other => caught instanceof other.create().constructor);
      expect(sameClass.map(c => c.label)).toEqual([name]);
    });
  });

  describe('codes', () => {
    it('are unique across the errors', () => {
      const codes = cases.map(c => c.code);

      expect(new Set(codes).size).toBe(codes.length);
    });

    it('are UPPER_SNAKE_CASE so that they can double as message keys', () => {
      for (const { code } of cases) expect(code).toMatch(/^[A-Z]+(_[A-Z]+)*$/);
    });

    it('are the five of the spec plus NO_APPLICABLE_RULE', () => {
      expect(cases.map(c => c.code).sort()).toEqual([
        'DUPLICATE_INVOICE',
        'EXTRACTION_FAILED',
        'LOW_CONFIDENCE',
        'NO_APPLICABLE_RULE',
        'PROVIDER_UNAVAILABLE',
        'SUPPLIER_NOT_FOUND',
      ]);
    });
  });

  describe('cause', () => {
    it('is kept by ExtractionFailed when given', () => {
      const cause = new Error('socket hang up');
      const error = new ExtractionFailed('Document AI did not answer', 'job-1', { cause });

      expect(error.cause).toBe(cause);
      expect(error.jobId).toBe('job-1');
    });

    it('is kept by ExtractionFailed when there is no job ID yet', () => {
      const cause = new Error('boom');
      const error = new ExtractionFailed('Could not submit', undefined, { cause });

      expect(error.cause).toBe(cause);
      expect(error.jobId).toBeUndefined();
    });

    it('is kept by ProviderUnavailable when given', () => {
      const cause = new Error('ECONNREFUSED');
      const error = new ProviderUnavailable('anthropic', { cause });

      expect(error.cause).toBe(cause);
      expect(error.provider).toBe('anthropic');
    });

    it.each([
      ['ExtractionFailed', () => new ExtractionFailed('x')],
      ['ProviderUnavailable', () => new ProviderUnavailable('x')],
      ['LowConfidence', () => new LowConfidence('f', 0.1, 0.8)],
      ['SupplierNotFound', () => new SupplierNotFound('1')],
      ['DuplicateInvoice', () => new DuplicateInvoice('1')],
      ['NoApplicableRule', () => new NoApplicableRule('1.00')],
    ])('is absent from %s when not given', (_label, create) => {
      expect('cause' in create()).toBe(false);
    });

    it('does not turn a missing job ID into the string "undefined"', () => {
      expect(new ExtractionFailed('x').jobId).toBeUndefined();
    });
  });

  describe('DomainError base class', () => {
    class CustomError extends DomainError {
      readonly code = 'PROVIDER_UNAVAILABLE' as const;
    }

    it('names a subclass after the subclass (new.target), not after DomainError', () => {
      const error = new CustomError('custom');

      expect(error.name).toBe('CustomError');
      expect(error).toBeInstanceOf(DomainError);
      expect(error.message).toBe('custom');
    });

    it('passes options (cause) to Error', () => {
      const cause = new Error('inner');

      expect(new CustomError('outer', { cause }).cause).toBe(cause);
    });

    it('does not make the other domain errors instances of each other', () => {
      expect(new SupplierNotFound('1')).not.toBeInstanceOf(DuplicateInvoice);
      expect(new NoApplicableRule('1.00')).not.toBeInstanceOf(ProviderUnavailable);
    });
  });

  describe('public surface of srv/ports at runtime', () => {
    it('exports only the error classes: everything else in ports/ is types', () => {
      expect(Object.keys(ports).sort()).toEqual([
        'DomainError',
        'DuplicateInvoice',
        'ExtractionFailed',
        'LowConfidence',
        'NoApplicableRule',
        'ProviderUnavailable',
        'SupplierNotFound',
      ]);
    });
  });
});
