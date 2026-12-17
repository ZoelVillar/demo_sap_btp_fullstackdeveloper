// Test implementation of the DocumentExtraction port (profile `test`, spec 4.5).
//
// Simulates: SAP Document AI, whose contract is an asynchronous job (submit, poll the status PENDING /
// DONE / FAILED, read the extracted fields with a confidence each).
// Respects: the job lifecycle, the field shape (name, value, confidence in [0, 1]) and the error behaviour
// (unknown job, unsupported document).
// Simplifies: no real document is read. The response is fixed per file name (see FIXED_EXTRACTION_FILES) and
// the job leaves PENDING after a fixed number of polls instead of after real processing time. Fully
// deterministic, in memory, no network. All data is fictitious.

import type {
  DocumentExtraction,
  ExtractionDocument,
  ExtractionField,
  ExtractionResult,
} from '../../ports';
import { ExtractionFailed } from '../../ports';
import { sequentialId } from '../sequential-id';

/** Fixed outcome of a job. */
export interface ExtractionFixture {
  outcome: 'DONE' | 'FAILED';
  /** Fields returned when the outcome is DONE. */
  fields?: readonly ExtractionField[];
  /** Reason returned when the outcome is FAILED. */
  errorMessage?: string;
}

export interface FixedResponseExtractionOptions {
  /** Fixtures by document file name; they extend (and override) the built-in ones. */
  fixtures?: Readonly<Record<string, ExtractionFixture>>;
  /** Used for file names without a fixture. Defaults to the valid invoice. */
  defaultFixture?: ExtractionFixture;
  /** Number of `getResult` calls that answer PENDING before the final outcome (default 1; 0 = immediate). */
  pollsBeforeResult?: number;
}

/** File names that select a built-in fixture. */
export const FIXED_EXTRACTION_FILES = {
  valid: 'invoice-valid.pdf',
  lowConfidence: 'invoice-low-confidence.pdf',
  failing: 'invoice-extraction-fails.pdf',
} as const;

const SUPPORTED_MIME_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg']);

function field(name: string, value: string, confidence: number): ExtractionField {
  return { name, value, confidence };
}

const validFields: readonly ExtractionField[] = [
  field('issuerTaxId', '30700010011', 0.99),
  field('issuerName', 'Ferreteria Los Andes SA', 0.97),
  field('invoiceType', 'A', 0.99),
  field('pointOfSale', '00001', 0.98),
  field('invoiceNumber', '00000101', 0.98),
  field('invoiceDate', '2026-11-03', 0.96),
  field('netAmount', '100000.00', 0.95),
  field('vatAmount', '21000.00', 0.95),
  field('totalAmount', '121000.00', 0.97),
  field('currency', 'ARS', 0.99),
  field('cae', '70123456789012', 0.93),
  field('caeExpiryDate', '2026-11-13', 0.92),
];

const builtInFixtures: Readonly<Record<string, ExtractionFixture>> = {
  [FIXED_EXTRACTION_FILES.valid]: { outcome: 'DONE', fields: validFields },
  [FIXED_EXTRACTION_FILES.lowConfidence]: {
    outcome: 'DONE',
    fields: validFields.map(f =>
      f.name === 'totalAmount'
        ? { ...f, confidence: 0.62 }
        : f.name === 'issuerName'
          ? { ...f, confidence: 0.7 }
          : f,
    ),
  },
  [FIXED_EXTRACTION_FILES.failing]: {
    outcome: 'FAILED',
    errorMessage: 'The document could not be parsed',
  },
};

interface Job {
  fixture: ExtractionFixture;
  pollsLeft: number;
}

export class FixedResponseExtraction implements DocumentExtraction {
  private readonly jobs = new Map<string, Job>();
  // A Map and not a plain object: the key is the file name, which is external input, and names such as
  // 'constructor', 'toString' or '__proto__' must not resolve to anything inherited from Object.prototype.
  private readonly fixtures: ReadonlyMap<string, ExtractionFixture>;
  private readonly defaultFixture: ExtractionFixture;
  private readonly pollsBeforeResult: number;
  private sequence = 0;

  constructor(options: FixedResponseExtractionOptions = {}) {
    this.fixtures = new Map(Object.entries({ ...builtInFixtures, ...options.fixtures }));
    this.defaultFixture = options.defaultFixture ?? builtInFixtures[FIXED_EXTRACTION_FILES.valid];
    this.pollsBeforeResult = options.pollsBeforeResult ?? 1;
  }

  async submit(document: ExtractionDocument): Promise<string> {
    if (!SUPPORTED_MIME_TYPES.has(document.mimeType)) {
      throw new ExtractionFailed(`Unsupported document type '${document.mimeType}'`);
    }
    if (document.content == null || document.content.byteLength === 0) {
      throw new ExtractionFailed(`Document '${document.fileName}' is empty`);
    }

    const jobId = sequentialId(++this.sequence);
    this.jobs.set(jobId, {
      fixture: this.fixtures.get(document.fileName) ?? this.defaultFixture,
      pollsLeft: this.pollsBeforeResult,
    });
    return jobId;
  }

  async getResult(jobId: string): Promise<ExtractionResult> {
    const job = this.jobs.get(jobId);
    if (!job) throw new ExtractionFailed(`Unknown extraction job '${jobId}'`, jobId);

    if (job.pollsLeft > 0) {
      job.pollsLeft--;
      return { status: 'PENDING', fields: [] };
    }
    if (job.fixture.outcome === 'FAILED') {
      return {
        status: 'FAILED',
        fields: [],
        errorMessage: job.fixture.errorMessage ?? 'Extraction failed',
      };
    }
    // Fresh copies: callers must not be able to alter the fixture.
    return { status: 'DONE', fields: (job.fixture.fields ?? []).map(f => ({ ...f })) };
  }
}
