// LlmProvider: the contract suite run against every local implementation, plus the behaviours that are specific
// to the fixed-response test double.

import cds from '@sap/cds';
import { defaultInvoiceData, FixedLlmProvider } from '../../srv/adapters/llm/fixed-llm-provider';
import type { LlmExtractionRequest, LlmProvider } from '../../srv/ports';
import { ProviderUnavailable } from '../../srv/ports';
import { projectRoot, resolvePort } from '../fixtures/cap-port';
import {
  llmDocument,
  runLlmProviderContract,
  runLlmProviderUnavailableContract,
  twoFieldSchema,
  type LlmContractScenarios,
} from './llm-provider.contract';

const request: LlmExtractionRequest = {
  document: llmDocument,
  mimeType: 'application/pdf',
  instructions: 'Extract the invoice header fields of this fictitious document.',
  jsonSchema: twoFieldSchema,
};

const scenarios: LlmContractScenarios = {
  request,
  expectedData: { issuerTaxId: '30700010011', totalAmount: '121000.00' },
};

describe('LlmProvider implementations', () => {
  runLlmProviderContract(
    'FixedLlmProvider (pure class, fresh instance)',
    () => new FixedLlmProvider(),
    scenarios,
  );

  // The outage is only reachable on the pure class: the CAP wrapper builds its own delegate with no options.
  runLlmProviderUnavailableContract(
    'FixedLlmProvider with the unavailable option',
    () => new FixedLlmProvider({ unavailable: true }),
    scenarios,
  );

  describe('resolved by CAP', () => {
    cds.test(projectRoot);

    runLlmProviderContract(
      'cds.connect.to("LlmProvider") under profile test (shared instance)',
      () => resolvePort<LlmProvider>('LlmProvider'),
      scenarios,
    );
  });
});

describe('FixedLlmProvider (test double specifics)', () => {
  it('answers with the documented defaults', async () => {
    const result = await new FixedLlmProvider().extractStructured(request);

    expect(result).toEqual({
      data: { issuerTaxId: '30700010011', totalAmount: '121000.00' },
      provider: 'fixed',
      model: 'fixed-response-v1',
      usage: { inputTokens: 100, outputTokens: 50 },
      latencyMs: 1,
    });
  });

  it('returns the whole fictitious invoice when the schema lists no properties', async () => {
    const { data } = await new FixedLlmProvider().extractStructured({
      ...request,
      jsonSchema: { type: 'object' },
    });

    expect(data).toEqual(defaultInvoiceData);
    expect(Object.keys(data as object)).toHaveLength(12);
  });

  it('returns an empty object when the schema asks for properties the fixture does not have', async () => {
    const { data } = await new FixedLlmProvider().extractStructured({
      ...request,
      jsonSchema: { type: 'object', properties: { somethingElse: { type: 'string' } } },
    });

    expect(data).toEqual({});
  });

  it('ignores the order of the properties in the schema', async () => {
    const { data } = await new FixedLlmProvider().extractStructured({
      ...request,
      jsonSchema: {
        type: 'object',
        properties: { totalAmount: { type: 'string' }, issuerTaxId: { type: 'string' } },
      },
    });

    expect(data).toEqual({ issuerTaxId: '30700010011', totalAmount: '121000.00' });
  });

  it('serves the data, provider, model, latency and usage given by option', async () => {
    const provider = new FixedLlmProvider({
      data: { totalAmount: '10.00', other: 'x' },
      provider: 'anthropic-fixed',
      model: 'model-1',
      latencyMs: 250,
      usage: { inputTokens: 7, outputTokens: 3 },
    });

    expect(await provider.extractStructured(request)).toEqual({
      data: { totalAmount: '10.00' },
      provider: 'anthropic-fixed',
      model: 'model-1',
      usage: { inputTokens: 7, outputTokens: 3 },
      latencyMs: 250,
    });
  });

  it('accepts a latency of zero', async () => {
    const result = await new FixedLlmProvider({ latencyMs: 0 }).extractStructured(request);

    expect(result.latencyMs).toBe(0);
  });

  it('puts the configured provider name in ProviderUnavailable', async () => {
    const provider = new FixedLlmProvider({ unavailable: true, provider: 'ollama-fixed' });

    const error = await provider.extractStructured(request).catch(e => e);
    expect(error).toBeInstanceOf(ProviderUnavailable);
    expect(error.provider).toBe('ollama-fixed');
  });

  it('checks availability before validating the request', async () => {
    const provider = new FixedLlmProvider({ unavailable: true });

    await expect(
      provider.extractStructured({ ...request, jsonSchema: null as never }),
    ).rejects.toBeInstanceOf(ProviderUnavailable);
  });

  it('is deterministic: two instances answer the same', async () => {
    const a = await new FixedLlmProvider().extractStructured(request);
    const b = await new FixedLlmProvider().extractStructured(request);

    expect(a).toEqual(b);
  });

  it('does not alter the fixture when the caller alters the answer', async () => {
    const provider = new FixedLlmProvider();
    const first = await provider.extractStructured({ ...request, jsonSchema: { type: 'object' } });
    (first.data as Record<string, unknown>).issuerName = 'tampered';
    delete (first.data as Record<string, unknown>).totalAmount;

    const second = await provider.extractStructured({ ...request, jsonSchema: { type: 'object' } });
    expect(second.data).toEqual(defaultInvoiceData);
    expect(defaultInvoiceData.issuerName).toBe('Ferreteria Los Andes SA');
  });
});
