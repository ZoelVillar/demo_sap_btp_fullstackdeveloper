// Port SupplierDirectory (spec 4.3, 5.2, 7): supplier lookup by tax number.
// Types only. Implementations: CAP mock (test), SAP Business Accelerator Hub sandbox (development),
// S/4HANA through a destination (production). All of them are read-only.

export interface SupplierInfo {
  /** Always true when a record is returned; kept to align with the contract of the spec. */
  exists: boolean;
  /** Blocked for posting or purchasing in the ERP. */
  blocked: boolean;
  /** Business Partner number in S/4HANA. */
  businessPartner: string;
  name: string;
}

export interface SupplierDirectory {
  /**
   * Looks a supplier up by CUIT (11 digits, no separators).
   * Returns null when there is no such supplier. A malformed value is also null: CUIT validation
   * (check digit) is a domain rule and is not repeated by the adapters.
   * @throws ProviderUnavailable when the directory cannot be reached.
   */
  findByTaxNumber(taxNumber: string): Promise<SupplierInfo | null>;
}
