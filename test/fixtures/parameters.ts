// The Parameters seed (ADR-0011) as the tests see it: configurable values are read from test/data, not repeated
// in the suites, so changing the seed changes what the tests expect.

import fs from 'node:fs';
import path from 'node:path';

const PARAMETERS_CSV = path.resolve(__dirname, '../data/kpmg.demo.invoiceintake-Parameters.csv');

/** Value of a parameter in the seed, as text. Throws when the seed does not define it. */
export function seededParameter(name: string): string {
  const [header, ...rows] = fs.readFileSync(PARAMETERS_CSV, 'utf8').trim().split(/\r?\n/);
  const columns = header.split(',');
  const nameIndex = columns.indexOf('name');
  const valueIndex = columns.indexOf('value');

  for (const row of rows) {
    const cells = row.split(',');
    if (cells[nameIndex] === name) return cells[valueIndex];
  }
  throw new Error(`Parameter '${name}' is not in ${path.basename(PARAMETERS_CSV)}`);
}

/** `confidenceThreshold`: minimum extraction confidence per field before manual review (0.8 in the seed). */
export function confidenceThreshold(): number {
  return Number(seededParameter('confidenceThreshold'));
}
