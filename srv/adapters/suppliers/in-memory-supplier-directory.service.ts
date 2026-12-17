// Thin CAP wrapper of InMemorySupplierDirectory: `cds.requires.SupplierDirectory.impl` (profile `test`) points here
// (ADR-0012). The behaviour stays in the pure class.

import cds from '@sap/cds';
import type { SupplierDirectory, SupplierInfo } from '../../ports';
import { InMemorySupplierDirectory } from './in-memory-supplier-directory';

export default class InMemorySupplierDirectoryService
  extends cds.Service
  implements SupplierDirectory
{
  private readonly delegate = new InMemorySupplierDirectory();

  findByTaxNumber(taxNumber: string): Promise<SupplierInfo | null> {
    return this.delegate.findByTaxNumber(taxNumber);
  }
}
