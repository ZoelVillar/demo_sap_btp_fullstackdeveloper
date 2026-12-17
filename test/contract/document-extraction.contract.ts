// Contract suite of the DocumentExtraction port (spec 4.3, 4.4, 7; DocumentExtraction in .claude/rules/arquitectura.md).
//
// Written once as a function that receives the implementation (through a factory), so that the same assertions run
// against every implementation available locally. It must not reference concrete classes: the documents that make
// an implementation fail or answer with low confidence are passed in by the caller (`scenarios`).
//
// The factory may hand back a shared instance (the one resolved by cds.connect.to is a per-process singleton), so
// no test depends on a clean state: job IDs are always the ones returned by `submit` or clearly foreign ones.

import { ExtractionFailed } from '../../srv/ports';
import type {
  DocumentExtraction,
  ExtractionDocument,
  ExtractionResult,
  ExtractionStatus,
} from '../../srv/ports';

export interface ExtractionContractScenarios {
  /** A document the implementation extracts successfully (all fields at or above the confidence threshold). */
  valid: ExtractionDocument;
  /** A document whose job ends FAILED. Optional: a real service cannot be forced to fail. */
  failing?: ExtractionDocument;
  /** A document whose result carries low-confidence fields: field name -> exact confidence expected. */
  lowConfidence?: { document: ExtractionDocument; confidences: Readonly<Record<string, number>> };
  /**
   * Minimum confidence per field before manual review is required: the `confidenceThreshold` Parameter (ADR-0011).
   * Configurable, so it comes from the caller and is never written in the suite.
   */
  confidenceThreshold: number;
  /** Upper bound of polls before a job must have left PENDING. Default 10. */
  maxPolls?: number;
}

/** Names of the Invoices elements an extraction field may carry (port documentation, spec 5.1). */
const FIELD_NAMES = new Set([
  'issuerTaxId',
  'issuerName',
  'invoiceType',
  'pointOfSale',
  'invoiceNumber',
  'invoiceDate',
  'netAmount',
  'vatAmount',
  'totalAmount',
  'currency',
  'cae',
  'caeExpiryDate',
]);
const STATUSES: readonly ExtractionStatus[] = ['PENDING', 'DONE', 'FAILED'];
const UNKNOWN_JOB_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

export function runDocumentExtractionContract(
  name: string,
  factory: () => DocumentExtraction | Promise<DocumentExtraction>,
  scenarios: ExtractionContractScenarios,
): void {
  const maxPolls = scenarios.maxPolls ?? 10;

  /** Polls until the job leaves PENDING; returns every status seen and the last result. */
  async function pollToTerminal(
    extraction: DocumentExtraction,
    jobId: string,
  ): Promise<{ statuses: ExtractionStatus[]; final: ExtractionResult }> {
    const statuses: ExtractionStatus[] = [];
    for (let i = 0; i < maxPolls; i++) {
      const result = await extraction.getResult(jobId);
      statuses.push(result.status);
      if (result.status !== 'PENDING') return { statuses, final: result };
    }
    throw new Error(
      `Job ${jobId} was still PENDING after ${maxPolls} polls: ${statuses.join(',')}`,
    );
  }

  describe(`DocumentExtraction contract: ${name}`, () => {
    let extraction: DocumentExtraction;

    beforeEach(async () => {
      extraction = await factory();
    });

    describe('submit', () => {
      it('returns a non-empty job ID without waiting for the result', async () => {
        const jobId = await extraction.submit(scenarios.valid);
        expect(typeof jobId).toBe('string');
        expect(jobId.length).toBeGreaterThan(0);
      });

      it('returns a different job ID for every submission, even of the same document', async () => {
        const ids = [
          await extraction.submit(scenarios.valid),
          await extraction.submit(scenarios.valid),
          await extraction.submit(scenarios.valid),
        ];
        expect(new Set(ids).size).toBe(3);
      });

      it.each(['application/pdf', 'image/png', 'image/jpeg'])(
        'accepts a %s document',
        async mimeType => {
          await expect(extraction.submit({ ...scenarios.valid, mimeType })).resolves.toEqual(
            expect.any(String),
          );
        },
      );

      it.each(['text/plain', 'application/zip', 'application/xml', 'image/gif', ''])(
        'rejects the unsupported mime type %p with ExtractionFailed',
        async mimeType => {
          await expect(extraction.submit({ ...scenarios.valid, mimeType })).rejects.toBeInstanceOf(
            ExtractionFailed,
          );
        },
      );

      it('rejects a document without content with ExtractionFailed', async () => {
        await expect(
          extraction.submit({ ...scenarios.valid, content: new Uint8Array(0) }),
        ).rejects.toBeInstanceOf(ExtractionFailed);
      });

      it.each([
        ['null', null],
        ['undefined', undefined],
      ])(
        'rejects a document whose content is %s with ExtractionFailed',
        async (_label, content) => {
          await expect(
            extraction.submit({ ...scenarios.valid, content: content as never }),
          ).rejects.toBeInstanceOf(ExtractionFailed);
        },
      );

      it('accepts a document whose content is a single byte', async () => {
        await expect(
          extraction.submit({ ...scenarios.valid, content: new Uint8Array([0x25]) }),
        ).resolves.toEqual(expect.any(String));
      });

      it('reports the rejection as a domain error with a stable code', async () => {
        const error = await extraction
          .submit({ ...scenarios.valid, mimeType: 'text/plain' })
          .catch(e => e);
        expect(error).toMatchObject({ code: 'EXTRACTION_FAILED', name: 'ExtractionFailed' });
        expect(error.message).toEqual(expect.any(String));
        expect(error.message.length).toBeGreaterThan(0);
      });
    });

    describe('getResult: successful job', () => {
      it('goes through PENDING (zero or more polls) and ends DONE', async () => {
        const jobId = await extraction.submit(scenarios.valid);
        const { statuses, final } = await pollToTerminal(extraction, jobId);

        expect(final.status).toBe('DONE');
        // Every status before the terminal one is PENDING; the terminal one is the last.
        expect(statuses.slice(0, -1).every(s => s === 'PENDING')).toBe(true);
        expect(statuses.at(-1)).toBe('DONE');
      });

      it('answers PENDING with no fields while the job runs', async () => {
        const jobId = await extraction.submit(scenarios.valid);
        const first = await extraction.getResult(jobId);

        expect(STATUSES).toContain(first.status);
        if (first.status === 'PENDING') {
          expect(first.fields).toEqual([]);
          expect(first.errorMessage).toBeUndefined();
        }
      });

      it('returns DONE with fields shaped as name, value and confidence in [0, 1]', async () => {
        const { final } = await pollToTerminal(
          extraction,
          await extraction.submit(scenarios.valid),
        );

        expect(final.status).toBe('DONE');
        expect(final.errorMessage).toBeUndefined();
        expect(final.fields.length).toBeGreaterThan(0);
        for (const field of final.fields) {
          expect(Object.keys(field).sort()).toEqual(['confidence', 'name', 'value']);
          expect(typeof field.name).toBe('string');
          expect(typeof field.value).toBe('string');
          expect(Number.isFinite(field.confidence)).toBe(true);
          expect(field.confidence).toBeGreaterThanOrEqual(0);
          expect(field.confidence).toBeLessThanOrEqual(1);
        }
      });

      it('gives every field of the valid document a confidence at or above the threshold', async () => {
        const { final } = await pollToTerminal(
          extraction,
          await extraction.submit(scenarios.valid),
        );

        expect(final.fields.length).toBeGreaterThan(0);
        for (const field of final.fields) {
          expect(field.confidence).toBeGreaterThanOrEqual(scenarios.confidenceThreshold);
        }
      });

      it('names the fields after the Invoices elements, without duplicates', async () => {
        const { final } = await pollToTerminal(
          extraction,
          await extraction.submit(scenarios.valid),
        );
        const names = final.fields.map(f => f.name);

        expect(new Set(names).size).toBe(names.length);
        for (const fieldName of names) expect(FIELD_NAMES).toContain(fieldName);
        expect(names).toContain('totalAmount');
        expect(names).toContain('issuerTaxId');
      });

      it('keeps the amounts as decimal text, exactly as extracted', async () => {
        const { final } = await pollToTerminal(
          extraction,
          await extraction.submit(scenarios.valid),
        );
        const byName = Object.fromEntries(final.fields.map(f => [f.name, f.value]));

        for (const amount of ['netAmount', 'vatAmount', 'totalAmount']) {
          expect(byName[amount]).toMatch(/^\d+(\.\d{1,2})?$/);
        }
      });

      it('answers the same terminal result on repeated polls of a finished job', async () => {
        const jobId = await extraction.submit(scenarios.valid);
        const { final } = await pollToTerminal(extraction, jobId);

        expect(await extraction.getResult(jobId)).toEqual(final);
        expect(await extraction.getResult(jobId)).toEqual(final);
      });

      it.each(['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'])(
        'treats the file name %p like any other name: DONE with the fields of the document, never with none',
        async fileName => {
          const reference = await pollToTerminal(
            extraction,
            await extraction.submit(scenarios.valid),
          );
          const jobId = await extraction.submit({ ...scenarios.valid, fileName });
          const { final } = await pollToTerminal(extraction, jobId);

          expect(final.status).toBe('DONE');
          expect(final.fields.length).toBeGreaterThan(0);
          expect(final.fields).toEqual(reference.final.fields);
        },
      );

      it('keeps jobs independent: each job has its own result', async () => {
        const jobA = await extraction.submit(scenarios.valid);
        const jobB = await extraction.submit(scenarios.valid);
        const a = await pollToTerminal(extraction, jobA);
        const b = await pollToTerminal(extraction, jobB);

        expect(a.final).toEqual(b.final);
      });

      it('hands out copies: altering a returned result does not change later reads', async () => {
        const jobId = await extraction.submit(scenarios.valid);
        const { final } = await pollToTerminal(extraction, jobId);
        const pristine = structuredClone(final);

        // Vandalize everything reachable from the first result.
        for (const field of final.fields) {
          field.name = 'tampered';
          field.value = 'tampered';
          field.confidence = 0;
        }
        final.fields.push({ name: 'totalAmount', value: '0.00', confidence: 1 });
        final.fields.length = 1;

        expect(await extraction.getResult(jobId)).toEqual(pristine);
        const other = await pollToTerminal(extraction, await extraction.submit(scenarios.valid));
        expect(other.final).toEqual(pristine);
      });
    });

    describe('getResult: failed job', () => {
      const failing = scenarios.failing;
      const itIfFailing = failing ? it : it.skip;

      itIfFailing('ends FAILED with an error message and no fields', async () => {
        const jobId = await extraction.submit(failing as ExtractionDocument);
        const { statuses, final } = await pollToTerminal(extraction, jobId);

        expect(final.status).toBe('FAILED');
        expect(statuses.slice(0, -1).every(s => s === 'PENDING')).toBe(true);
        expect(final.fields).toEqual([]);
        expect(typeof final.errorMessage).toBe('string');
        expect((final.errorMessage ?? '').length).toBeGreaterThan(0);
      });

      itIfFailing('keeps answering FAILED on repeated polls', async () => {
        const jobId = await extraction.submit(failing as ExtractionDocument);
        const { final } = await pollToTerminal(extraction, jobId);

        expect(await extraction.getResult(jobId)).toEqual(final);
      });

      itIfFailing(
        'does not report a failed job as an exception: FAILED is a normal status',
        async () => {
          const jobId = await extraction.submit(failing as ExtractionDocument);
          await expect(pollToTerminal(extraction, jobId)).resolves.toMatchObject({
            final: { status: 'FAILED' },
          });
        },
      );
    });

    describe('getResult: low-confidence document', () => {
      const lowConfidence = scenarios.lowConfidence;
      const itIfLowConfidence = lowConfidence ? it : it.skip;

      itIfLowConfidence(
        'reports the low confidence of the fields the scenario describes',
        async () => {
          const scenario = lowConfidence as NonNullable<typeof lowConfidence>;
          const jobId = await extraction.submit(scenario.document);
          const { final } = await pollToTerminal(extraction, jobId);
          const byName = Object.fromEntries(final.fields.map(f => [f.name, f.confidence]));

          expect(final.status).toBe('DONE');
          for (const [fieldName, confidence] of Object.entries(scenario.confidences)) {
            expect(byName[fieldName]).toBe(confidence);
          }
        },
      );

      itIfLowConfidence(
        'puts those fields below the confidence threshold of the scenario',
        async () => {
          const scenario = lowConfidence as NonNullable<typeof lowConfidence>;
          const { final } = await pollToTerminal(
            extraction,
            await extraction.submit(scenario.document),
          );
          const byName = Object.fromEntries(final.fields.map(f => [f.name, f.confidence]));

          expect(Object.keys(scenario.confidences).length).toBeGreaterThan(0);
          for (const fieldName of Object.keys(scenario.confidences)) {
            expect(byName[fieldName]).toBeLessThan(scenarios.confidenceThreshold);
          }
        },
      );

      itIfLowConfidence(
        'leaves the other fields at or above the confidence threshold of the scenario',
        async () => {
          const scenario = lowConfidence as NonNullable<typeof lowConfidence>;
          const { final } = await pollToTerminal(
            extraction,
            await extraction.submit(scenario.document),
          );
          const others = final.fields.filter(f => !Object.hasOwn(scenario.confidences, f.name));

          expect(others.length).toBeGreaterThan(0);
          for (const field of others) {
            expect(field.confidence).toBeGreaterThanOrEqual(scenarios.confidenceThreshold);
          }
        },
      );

      itIfLowConfidence(
        'is distinguishable from the valid document only by confidence',
        async () => {
          const scenario = lowConfidence as NonNullable<typeof lowConfidence>;
          const valid = await pollToTerminal(extraction, await extraction.submit(scenarios.valid));
          const low = await pollToTerminal(extraction, await extraction.submit(scenario.document));

          const values = (r: ExtractionResult) => r.fields.map(f => [f.name, f.value]);
          expect(values(low.final)).toEqual(values(valid.final));
          const confidences = (r: ExtractionResult) => r.fields.map(f => f.confidence);
          expect(confidences(low.final)).not.toEqual(confidences(valid.final));
        },
      );
    });

    describe('getResult: unknown job', () => {
      it.each([[UNKNOWN_JOB_ID], ['not-a-job'], ['']])(
        'rejects the unknown job ID %p with ExtractionFailed',
        async jobId => {
          await expect(extraction.getResult(jobId)).rejects.toBeInstanceOf(ExtractionFailed);
        },
      );

      it('reports the unknown job as a domain error with a stable code', async () => {
        const error = await extraction.getResult(UNKNOWN_JOB_ID).catch(e => e);
        expect(error).toMatchObject({ code: 'EXTRACTION_FAILED', name: 'ExtractionFailed' });
      });
    });
  });
}
