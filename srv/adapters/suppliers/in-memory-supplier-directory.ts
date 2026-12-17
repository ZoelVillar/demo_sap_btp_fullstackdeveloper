// Test implementation of the SupplierDirectory port (spec 4.5: "mock de CAP" in profile `test`).
//
// Simulates: the S/4HANA Business Partner API (A2X) as consumed through the SAP Business Accelerator Hub
// sandbox (development) or a destination (production). Read-only, like the real thing.
// Respects: the contract of the port (a record with exists / blocked / businessPartner / name, or null
// when the supplier does not exist; ProviderUnavailable when the directory cannot be reached).
// Simplifies: a fixed in-memory table instead of an OData call; no latency, paging or authentication.
// The stage 5 mock over the imported CAP model will replace it behind the same contract. All data is
// fictitious; the CUITs have a valid check digit (modulo 11) and match the seed invoices in test/data.

import type { SupplierDirectory, SupplierInfo } from '../../ports';
import { ProviderUnavailable } from '../../ports';

export interface SupplierRecord {
  /** CUIT, 11 digits without separators. */
  taxNumber: string;
  businessPartner: string;
  name: string;
  blocked: boolean;
}

export interface InMemorySupplierDirectoryOptions {
  /** When true every lookup fails with ProviderUnavailable (simulates S/4HANA being down, spec 5.2). */
  unavailable?: boolean;
}

/** CUIT of a well-formed supplier that is NOT in the default directory (for "not found" cases). */
export const UNKNOWN_SUPPLIER_TAX_NUMBER = '30712345671';
/** CUIT of the blocked supplier in the default directory. */
export const BLOCKED_SUPPLIER_TAX_NUMBER = '30770080084';

export const defaultSuppliers: readonly SupplierRecord[] = [
  {
    taxNumber: '30700010011',
    businessPartner: '0010000001',
    name: 'Ferreteria Los Andes SA',
    blocked: false,
  },
  {
    taxNumber: '30710020023',
    businessPartner: '0010000002',
    name: 'Distribuidora Pampa SRL',
    blocked: false,
  },
  {
    taxNumber: '30720030035',
    businessPartner: '0010000003',
    name: 'Papelera del Sur SA',
    blocked: false,
  },
  {
    taxNumber: '30730040047',
    businessPartner: '0010000004',
    name: 'Servicios Patagonia SA',
    blocked: false,
  },
  {
    taxNumber: '30740050059',
    businessPartner: '0010000005',
    name: 'Logistica Cuyo SRL',
    blocked: false,
  },
  {
    taxNumber: '30750060060',
    businessPartner: '0010000006',
    name: 'Textil Litoral SA',
    blocked: false,
  },
  {
    taxNumber: '30760070072',
    businessPartner: '0010000007',
    name: 'Maderas del Norte SA',
    blocked: false,
  },
  {
    taxNumber: BLOCKED_SUPPLIER_TAX_NUMBER,
    businessPartner: '0010000008',
    name: 'Insumos Cordoba SRL',
    blocked: true,
  },
];

export class InMemorySupplierDirectory implements SupplierDirectory {
  private readonly byTaxNumber: ReadonlyMap<string, SupplierRecord>;

  constructor(
    records: readonly SupplierRecord[] = defaultSuppliers,
    private readonly options: InMemorySupplierDirectoryOptions = {},
  ) {
    this.byTaxNumber = new Map(records.map(r => [r.taxNumber, r]));
  }

  async findByTaxNumber(taxNumber: string): Promise<SupplierInfo | null> {
    if (this.options.unavailable) throw new ProviderUnavailable('supplier-directory');

    const record = this.byTaxNumber.get(taxNumber);
    if (!record) return null;
    return {
      exists: true,
      blocked: record.blocked,
      businessPartner: record.businessPartner,
      name: record.name,
    };
  }
}
