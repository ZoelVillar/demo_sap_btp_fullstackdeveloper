// Thin CAP wrapper of FixedResponseExtraction: `cds.requires.DocumentExtraction.impl` (profile `test`) points here
// (ADR-0012). CAP needs a cds.Service to hand out through cds.connect.to; the behaviour stays in the pure class.
// The instance is created once per process because cds.connect.to caches the service.

import cds from '@sap/cds';
import type { DocumentExtraction, ExtractionDocument, ExtractionResult } from '../../ports';
import { FixedResponseExtraction } from './fixed-response-extraction';

export default class FixedResponseExtractionService
  extends cds.Service
  implements DocumentExtraction
{
  private readonly delegate = new FixedResponseExtraction();

  submit(document: ExtractionDocument): Promise<string> {
    return this.delegate.submit(document);
  }

  getResult(jobId: string): Promise<ExtractionResult> {
    return this.delegate.getResult(jobId);
  }
}
