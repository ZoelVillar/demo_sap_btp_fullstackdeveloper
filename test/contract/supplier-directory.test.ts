// SupplierDirectory: the contract suite run against every local implementation, plus the behaviours that are
// specific to the in-memory test double.

import cds from '@sap/cds';
import {
  BLOCKED_SUPPLIER_TAX_NUMBER,
  defaultSuppliers,
  InMemorySupplierDirectory,
  UNKNOWN_SUPPLIER_TAX_NUMBER,
} from '../../srv/adapters/suppliers/in-memory-supplier-directory';
import type { SupplierDirectory } from '../../srv/ports';
import { projectRoot, resolvePort } from '../fixtures/cap-port';
import {
  runSupplierDirectoryContract,
  runSupplierDirectoryUnavailableContract,
  type SupplierContractScenarios,
} from './supplier-directory.contract';

const scenarios: SupplierContractScenarios = {
  existing: {
    taxNumber: '30700010011',
    businessPartner: '0010000001',
    name: 'Ferreteria Los Andes SA',
  },
  blocked: {
    taxNumber: BLOCKED_SUPPLIER_TAX_NUMBER,
    businessPartner: '0010000008',
    name: 'Insumos Cordoba SRL',
  },
  unknownTaxNumber: UNKNOWN_SUPPLIER_TAX_NUMBER,
};

describe('SupplierDirectory implementations', () => {
  runSupplierDirectoryContract(
    'InMemorySupplierDirectory (pure class)',
    () => new InMemorySupplierDirectory(),
    scenarios,
  );

  // The outage is only reachable on the pure class: the CAP wrapper builds its own delegate with no options.
  runSupplierDirectoryUnavailableContract(
    'InMemorySupplierDirectory with the unavailable option',
    () => new InMemorySupplierDirectory(undefined, { unavailable: true }),
    scenarios,
  );

  describe('resolved by CAP', () => {
    cds.test(projectRoot);

    runSupplierDirectoryContract(
      'cds.connect.to("SupplierDirectory") under profile test (shared instance)',
      () => resolvePort<SupplierDirectory>('SupplierDirectory'),
      scenarios,
    );
  });
});

describe('InMemorySupplierDirectory (test double specifics)', () => {
  const CUIT_WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

  /** Check digit of the first ten digits of a CUIT, modulo 11 (AFIP algorithm). */
  function checkDigit(firstTen: string): number {
    const sum = [...firstTen].reduce((acc, d, i) => acc + Number(d) * CUIT_WEIGHTS[i], 0);
    const remainder = 11 - (sum % 11);
    return remainder === 11 ? 0 : remainder === 10 ? 9 : remainder;
  }

  it('holds only fictitious suppliers with a valid CUIT check digit and distinct identifiers', () => {
    expect(defaultSuppliers.length).toBeGreaterThanOrEqual(3);
    for (const supplier of defaultSuppliers) {
      expect(supplier.taxNumber).toMatch(/^\d{11}$/);
      expect(checkDigit(supplier.taxNumber.slice(0, 10))).toBe(Number(supplier.taxNumber[10]));
    }
    expect(new Set(defaultSuppliers.map(s => s.taxNumber)).size).toBe(defaultSuppliers.length);
    expect(new Set(defaultSuppliers.map(s => s.businessPartner)).size).toBe(
      defaultSuppliers.length,
    );
  });

  it('keeps the "unknown" CUIT well-formed (valid check digit) and out of the directory', () => {
    expect(UNKNOWN_SUPPLIER_TAX_NUMBER).toMatch(/^\d{11}$/);
    expect(checkDigit(UNKNOWN_SUPPLIER_TAX_NUMBER.slice(0, 10))).toBe(
      Number(UNKNOWN_SUPPLIER_TAX_NUMBER[10]),
    );
    expect(defaultSuppliers.map(s => s.taxNumber)).not.toContain(UNKNOWN_SUPPLIER_TAX_NUMBER);
  });

  it('has exactly one blocked supplier by default, the one exported for tests', () => {
    expect(defaultSuppliers.filter(s => s.blocked).map(s => s.taxNumber)).toEqual([
      BLOCKED_SUPPLIER_TAX_NUMBER,
    ]);
  });

  it('answers every supplier of the default table', async () => {
    const directory = new InMemorySupplierDirectory();

    for (const supplier of defaultSuppliers) {
      await expect(directory.findByTaxNumber(supplier.taxNumber)).resolves.toStrictEqual({
        exists: true,
        blocked: supplier.blocked,
        businessPartner: supplier.businessPartner,
        name: supplier.name,
      });
    }
  });

  it('serves the records given by constructor instead of the default ones', async () => {
    const directory = new InMemorySupplierDirectory([
      {
        taxNumber: '20000000019',
        businessPartner: 'BP-1',
        name: 'Proveedor Prueba',
        blocked: false,
      },
    ]);

    await expect(directory.findByTaxNumber('20000000019')).resolves.toMatchObject({
      name: 'Proveedor Prueba',
    });
    await expect(directory.findByTaxNumber(scenarios.existing.taxNumber)).resolves.toBeNull();
  });

  it('answers null for every lookup when the directory is empty', async () => {
    const directory = new InMemorySupplierDirectory([]);

    await expect(directory.findByTaxNumber(scenarios.existing.taxNumber)).resolves.toBeNull();
  });

  it('is not affected by changes to the records array after construction', async () => {
    const records = [
      {
        taxNumber: '20000000019',
        businessPartner: 'BP-1',
        name: 'Proveedor Prueba',
        blocked: false,
      },
    ];
    const directory = new InMemorySupplierDirectory(records);
    records.length = 0;

    await expect(directory.findByTaxNumber('20000000019')).resolves.not.toBeNull();
  });

  it('is deterministic: two instances answer the same', async () => {
    const a = await new InMemorySupplierDirectory().findByTaxNumber(scenarios.existing.taxNumber);
    const b = await new InMemorySupplierDirectory().findByTaxNumber(scenarios.existing.taxNumber);

    expect(a).toStrictEqual(b);
  });
});
