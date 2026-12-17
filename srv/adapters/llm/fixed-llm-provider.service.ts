// Thin CAP wrapper of FixedLlmProvider: `cds.requires.LlmProvider.impl` (profile `test`) points here (ADR-0012).
// The behaviour stays in the pure class. The factory with registry that picks real providers is stage 4.

import cds from '@sap/cds';
import type { LlmExtractionRequest, LlmExtractionResult, LlmProvider } from '../../ports';
import { FixedLlmProvider } from './fixed-llm-provider';

export default class FixedLlmProviderService extends cds.Service implements LlmProvider {
  private readonly delegate = new FixedLlmProvider();

  extractStructured(request: LlmExtractionRequest): Promise<LlmExtractionResult> {
    return this.delegate.extractStructured(request);
  }
}
