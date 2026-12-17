// Contract suite of the SupplierDirectory port (spec 4.3, 5.2, 7). Read-only lookup by CUIT.
//
// Receives the implementation through a factory and no concrete class is referenced: the suppliers the
// implementation knows are described by `scenarios`. The outage case needs an implementation that can be put
// out of service, so it is a separate suite (`runSupplierDirectoryUnavailableContract`).

import { ProviderUnavailable } from '../../srv/ports';
import type { SupplierDirectory } from '../../srv/ports';

export interface KnownSupplier {
  taxNumber: string;
  businessPartner: string;
  name: string;
}

export interface SupplierContractScenarios {
  /** A supplier that exists and is not blocked. */
  existing: KnownSupplier;
  /** A supplier that exists and is blocked in the ERP. */
  blocked: KnownSupplier;
  /** A well-formed CUIT (11 digits, valid check digit) that is not in the directory. */
  unknownTaxNumber: string;
}

/** Values that are not an 11-digit CUIT without separators. They must answer null, never throw. */
const MALFORMED_TAX_NUMBERS: ReadonlyArray<[label: string, value: string]> = [
  ['empty', ''],
  ['blank', '   '],
  ['too short (10 digits)', '3070001001'],
  ['too long (12 digits)', '307000100111'],
  ['with hyphens', '30-70001001-1'],
  ['with a leading space', ' 30700010011'],
  ['with a trailing newline', '30700010011\n'],
  ['with a letter', '3070001001O'],
  ['alphabetic', 'ABCDEFGHIJK'],
  ['a single digit', '3'],
  ['an SQL-looking string', "30700010011' OR '1'='1"],
  ['an OData-looking filter', "30700010011') or (BusinessPartner ne ''"],
  ['an object key', '__proto__'],
  ['another object key', 'constructor'],
];

export function runSupplierDirectoryContract(
  name: string,
  factory: () => SupplierDirectory | Promise<SupplierDirectory>,
  scenarios: SupplierContractScenarios,
): void {
  describe(`SupplierDirectory contract: ${name}`, () => {
    let directory: SupplierDirectory;

    beforeEach(async () => {
      directory = await factory();
    });

    describe('supplier that exists', () => {
      it('returns the record with exists, blocked, businessPartner and name', async () => {
        const info = await directory.findByTaxNumber(scenarios.existing.taxNumber);

        expect(info).toStrictEqual({
          exists: true,
          blocked: false,
          businessPartner: scenarios.existing.businessPartner,
          name: scenarios.existing.name,
        });
      });

      it('returns a Business Partner number as a non-empty string', async () => {
        const info = await directory.findByTaxNumber(scenarios.existing.taxNumber);

        expect(typeof info?.businessPartner).toBe('string');
        expect((info?.businessPartner ?? '').length).toBeGreaterThan(0);
      });

      it('answers the same record on every lookup', async () => {
        const first = await directory.findByTaxNumber(scenarios.existing.taxNumber);
        const second = await directory.findByTaxNumber(scenarios.existing.taxNumber);

        expect(second).toStrictEqual(first);
      });

      it('hands out copies: altering a returned record does not change later lookups', async () => {
        const first = await directory.findByTaxNumber(scenarios.existing.taxNumber);
        const pristine = structuredClone(first);
        Object.assign(first as object, { blocked: true, name: 'tampered', businessPartner: '0' });

        expect(await directory.findByTaxNumber(scenarios.existing.taxNumber)).toStrictEqual(
          pristine,
        );
      });

      it('looks several suppliers up concurrently without mixing the answers', async () => {
        const [existing, blocked, unknown] = await Promise.all([
          directory.findByTaxNumber(scenarios.existing.taxNumber),
          directory.findByTaxNumber(scenarios.blocked.taxNumber),
          directory.findByTaxNumber(scenarios.unknownTaxNumber),
        ]);

        expect(existing?.name).toBe(scenarios.existing.name);
        expect(blocked?.name).toBe(scenarios.blocked.name);
        expect(unknown).toBeNull();
      });
    });

    describe('supplier that is blocked', () => {
      it('returns the record flagged as blocked, still existing', async () => {
        const info = await directory.findByTaxNumber(scenarios.blocked.taxNumber);

        expect(info).toStrictEqual({
          exists: true,
          blocked: true,
          businessPartner: scenarios.blocked.businessPartner,
          name: scenarios.blocked.name,
        });
      });

      it('does not mix it up with a supplier that is not blocked', async () => {
        const existing = await directory.findByTaxNumber(scenarios.existing.taxNumber);
        const blocked = await directory.findByTaxNumber(scenarios.blocked.taxNumber);

        expect(blocked?.businessPartner).not.toBe(existing?.businessPartner);
        expect(blocked?.name).not.toBe(existing?.name);
      });
    });

    describe('supplier that does not exist', () => {
      it('answers null for a well-formed CUIT that is not in the directory', async () => {
        await expect(directory.findByTaxNumber(scenarios.unknownTaxNumber)).resolves.toBeNull();
      });

      it('answers null (not undefined, not an exception) so callers can test with === null', async () => {
        const info = await directory.findByTaxNumber(scenarios.unknownTaxNumber);

        expect(info).toBe(null);
      });

      it('answers null for a CUIT with an invalid check digit: that rule belongs to the domain', async () => {
        // Same digits as the existing supplier with the last digit changed: no record, no validation here.
        const { taxNumber } = scenarios.existing;
        const lastDigit = Number(taxNumber.slice(-1));
        const wrongCheckDigit = `${taxNumber.slice(0, -1)}${(lastDigit + 1) % 10}`;

        await expect(directory.findByTaxNumber(wrongCheckDigit)).resolves.toBeNull();
      });
    });

    describe('malformed tax number', () => {
      it.each(MALFORMED_TAX_NUMBERS)(
        'answers null for a value that is %s',
        async (_label, value) => {
          await expect(directory.findByTaxNumber(value)).resolves.toBeNull();
        },
      );

      it('does not match a known CUIT written with separators', async () => {
        const { taxNumber } = scenarios.existing;
        const withSeparators = `${taxNumber.slice(0, 2)}-${taxNumber.slice(2, 10)}-${taxNumber.slice(10)}`;

        await expect(directory.findByTaxNumber(withSeparators)).resolves.toBeNull();
      });
    });
  });
}

/**
 * The directory cannot be reached (spec 5.2: S/4HANA down). `factory` must return an implementation in that state.
 */
export function runSupplierDirectoryUnavailableContract(
  name: string,
  factory: () => SupplierDirectory | Promise<SupplierDirectory>,
  scenarios: Pick<SupplierContractScenarios, 'existing'>,
): void {
  describe(`SupplierDirectory contract, service down: ${name}`, () => {
    it('rejects a lookup with ProviderUnavailable instead of answering null', async () => {
      const directory = await factory();

      await expect(directory.findByTaxNumber(scenarios.existing.taxNumber)).rejects.toBeInstanceOf(
        ProviderUnavailable,
      );
    });

    it('names the provider and carries a stable code in the domain error', async () => {
      const directory = await factory();
      const error = await directory.findByTaxNumber(scenarios.existing.taxNumber).catch(e => e);

      expect(error).toMatchObject({ code: 'PROVIDER_UNAVAILABLE', name: 'ProviderUnavailable' });
      expect(typeof error.provider).toBe('string');
      expect(error.provider.length).toBeGreaterThan(0);
    });
  });
}
