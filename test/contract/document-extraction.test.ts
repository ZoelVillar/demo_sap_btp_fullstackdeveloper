// DocumentExtraction: the contract suite run against every local implementation, plus the behaviours that are
// specific to the fixed-response test double (they are not part of the contract).

import cds from '@sap/cds';
import {
  FIXED_EXTRACTION_FILES,
  FixedResponseExtraction,
} from '../../srv/adapters/extraction/fixed-response-extraction';
import { ExtractionFailed } from '../../srv/ports';
import type { DocumentExtraction, ExtractionResult } from '../../srv/ports';
import { projectRoot, resolvePort } from '../fixtures/cap-port';
import { confidenceThreshold } from '../fixtures/parameters';
import {
  extractionDocuments,
  pdfNamed,
  validInvoiceFieldValues,
} from '../fixtures/extraction-documents';
import {
  runDocumentExtractionContract,
  type ExtractionContractScenarios,
} from './document-extraction.contract';

const scenarios: ExtractionContractScenarios = {
  valid: extractionDocuments.valid,
  failing: extractionDocuments.failing,
  lowConfidence: {
    document: extractionDocuments.lowConfidence,
    confidences: { totalAmount: 0.62, issuerName: 0.7 },
  },
  confidenceThreshold: confidenceThreshold(),
};

describe('DocumentExtraction implementations', () => {
  runDocumentExtractionContract(
    'FixedResponseExtraction (pure class, fresh instance)',
    () => new FixedResponseExtraction(),
    scenarios,
  );

  describe('resolved by CAP', () => {
    cds.test(projectRoot);

    runDocumentExtractionContract(
      'cds.connect.to("DocumentExtraction") under profile test (shared instance)',
      () => resolvePort<DocumentExtraction>('DocumentExtraction'),
      scenarios,
    );
  });
});

describe('FixedResponseExtraction (test double specifics)', () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  async function pollAll(
    extraction: DocumentExtraction,
    jobId: string,
    polls: number,
  ): Promise<ExtractionResult[]> {
    const results: ExtractionResult[] = [];
    for (let i = 0; i < polls; i++) results.push(await extraction.getResult(jobId));
    return results;
  }

  it('answers PENDING on the first poll and DONE on the second by default', async () => {
    const extraction = new FixedResponseExtraction();
    const jobId = await extraction.submit(extractionDocuments.valid);

    const [first, second, third] = await pollAll(extraction, jobId, 3);
    expect(first).toEqual({ status: 'PENDING', fields: [] });
    expect(second.status).toBe('DONE');
    expect(third).toEqual(second);
  });

  it('answers the final outcome on the first poll when pollsBeforeResult is 0', async () => {
    const extraction = new FixedResponseExtraction({ pollsBeforeResult: 0 });
    const jobId = await extraction.submit(extractionDocuments.valid);

    expect((await extraction.getResult(jobId)).status).toBe('DONE');
  });

  it('answers PENDING exactly pollsBeforeResult times before the outcome', async () => {
    const extraction = new FixedResponseExtraction({ pollsBeforeResult: 3 });
    const jobId = await extraction.submit(extractionDocuments.failing);

    const statuses = (await pollAll(extraction, jobId, 5)).map(r => r.status);
    expect(statuses).toEqual(['PENDING', 'PENDING', 'PENDING', 'FAILED', 'FAILED']);
  });

  it('counts the polls of each job separately', async () => {
    const extraction = new FixedResponseExtraction();
    const jobA = await extraction.submit(extractionDocuments.valid);
    const jobB = await extraction.submit(extractionDocuments.valid);

    expect((await extraction.getResult(jobA)).status).toBe('PENDING');
    expect((await extraction.getResult(jobA)).status).toBe('DONE');
    expect((await extraction.getResult(jobB)).status).toBe('PENDING');
  });

  it('returns the documented values for the valid invoice', async () => {
    const extraction = new FixedResponseExtraction({ pollsBeforeResult: 0 });
    const result = await extraction.getResult(await extraction.submit(extractionDocuments.valid));

    expect(Object.fromEntries(result.fields.map(f => [f.name, f.value]))).toEqual(
      validInvoiceFieldValues,
    );
    expect(result.fields.every(f => f.confidence >= scenarios.confidenceThreshold)).toBe(true);
  });

  it('lowers only totalAmount (0.62) and issuerName (0.70) below the threshold in the low-confidence fixture', async () => {
    const extraction = new FixedResponseExtraction({ pollsBeforeResult: 0 });
    const result = await extraction.getResult(
      await extraction.submit(extractionDocuments.lowConfidence),
    );

    const below = result.fields
      .filter(f => f.confidence < scenarios.confidenceThreshold)
      .map(f => [f.name, f.confidence]);
    expect(below.sort()).toEqual([
      ['issuerName', 0.7],
      ['totalAmount', 0.62],
    ]);
  });

  it('falls back to the valid response for a file name without fixture', async () => {
    const extraction = new FixedResponseExtraction({ pollsBeforeResult: 0 });
    const unlisted = await extraction.getResult(
      await extraction.submit(extractionDocuments.unlisted),
    );
    const valid = await extraction.getResult(await extraction.submit(extractionDocuments.valid));

    expect(unlisted).toEqual(valid);
  });

  it('uses the failing message of the built-in fixture', async () => {
    const extraction = new FixedResponseExtraction({ pollsBeforeResult: 0 });
    const result = await extraction.getResult(await extraction.submit(extractionDocuments.failing));

    expect(result).toEqual({
      status: 'FAILED',
      fields: [],
      errorMessage: 'The document could not be parsed',
    });
  });

  it('extends and overrides the built-in fixtures with the ones given by option', async () => {
    const extraction = new FixedResponseExtraction({
      pollsBeforeResult: 0,
      fixtures: {
        'custom-fail.pdf': { outcome: 'FAILED', errorMessage: 'Scanner offline' },
        'custom-done.pdf': {
          outcome: 'DONE',
          fields: [{ name: 'totalAmount', value: '10.00', confidence: 0.5 }],
        },
        [FIXED_EXTRACTION_FILES.failing]: { outcome: 'DONE', fields: [] },
      },
    });

    const custom = await extraction.getResult(await extraction.submit(pdfNamed('custom-fail.pdf')));
    const done = await extraction.getResult(await extraction.submit(pdfNamed('custom-done.pdf')));
    const overridden = await extraction.getResult(
      await extraction.submit(extractionDocuments.failing),
    );
    const untouched = await extraction.getResult(
      await extraction.submit(extractionDocuments.valid),
    );

    expect(custom).toMatchObject({ status: 'FAILED', errorMessage: 'Scanner offline' });
    expect(done.fields).toEqual([{ name: 'totalAmount', value: '10.00', confidence: 0.5 }]);
    expect(overridden).toEqual({ status: 'DONE', fields: [] });
    expect(untouched.fields).toHaveLength(12);
  });

  it('answers a generic message when a failing fixture has none', async () => {
    const extraction = new FixedResponseExtraction({
      pollsBeforeResult: 0,
      fixtures: { 'silent-fail.pdf': { outcome: 'FAILED' } },
    });
    const result = await extraction.getResult(await extraction.submit(pdfNamed('silent-fail.pdf')));

    expect(result.errorMessage).toBe('Extraction failed');
  });

  it('uses the default fixture given by option for file names without fixture', async () => {
    const extraction = new FixedResponseExtraction({
      pollsBeforeResult: 0,
      defaultFixture: { outcome: 'FAILED', errorMessage: 'No fixture' },
    });
    const result = await extraction.getResult(await extraction.submit(pdfNamed('whatever.pdf')));

    expect(result).toMatchObject({ status: 'FAILED', errorMessage: 'No fixture' });
  });

  it('issues UUID-shaped job IDs that are deterministic across fresh instances', async () => {
    const first = new FixedResponseExtraction();
    const second = new FixedResponseExtraction();

    const idsFirst = [
      await first.submit(extractionDocuments.valid),
      await first.submit(extractionDocuments.valid),
    ];
    const idsSecond = [
      await second.submit(extractionDocuments.valid),
      await second.submit(extractionDocuments.valid),
    ];

    expect(idsFirst).toEqual(idsSecond);
    for (const id of idsFirst) expect(id).toMatch(UUID);
  });

  it('does not know the jobs of another instance (state is per instance)', async () => {
    const owner = new FixedResponseExtraction();
    const stranger = new FixedResponseExtraction();
    const jobId = await owner.submit(extractionDocuments.valid);

    await expect(stranger.getResult(jobId)).rejects.toBeInstanceOf(ExtractionFailed);
  });

  it('puts the job ID in the error of an unknown job and none in a submission error', async () => {
    const extraction = new FixedResponseExtraction();

    const unknown = await extraction.getResult('missing-job').catch(e => e);
    expect(unknown).toBeInstanceOf(ExtractionFailed);
    expect(unknown.jobId).toBe('missing-job');
    expect(unknown.message).toContain('missing-job');

    const rejected = await extraction
      .submit({ ...extractionDocuments.valid, mimeType: 'text/plain' })
      .catch(e => e);
    expect(rejected.jobId).toBeUndefined();
    expect(rejected.message).toContain('text/plain');
  });

  it('does not let a failed submission consume a job ID', async () => {
    const extraction = new FixedResponseExtraction();
    await extraction
      .submit({ ...extractionDocuments.valid, mimeType: 'text/plain' })
      .catch(() => {});
    const afterFailure = await extraction.submit(extractionDocuments.valid);

    const fresh = await new FixedResponseExtraction().submit(extractionDocuments.valid);
    expect(afterFailure).toBe(fresh);
  });

  it('does not modify the fixtures handed in through options', async () => {
    const fields = [{ name: 'totalAmount', value: '10.00', confidence: 0.5 }];
    const extraction = new FixedResponseExtraction({
      pollsBeforeResult: 0,
      fixtures: { 'mine.pdf': { outcome: 'DONE', fields } },
    });

    const result = await extraction.getResult(await extraction.submit(pdfNamed('mine.pdf')));
    result.fields[0].value = 'tampered';

    expect(fields).toEqual([{ name: 'totalAmount', value: '10.00', confidence: 0.5 }]);
  });
});
