// Test implementation of the LlmProvider port (spec 4.4: "la respuesta fija se mantiene para los tests").
//
// Simulates: a language model (Anthropic, OpenAI, SAP Generative AI Hub, Ollama) asked for structured output
// that follows a JSON Schema.
// Respects: the request/response shape of the port (data, provider, model, usage, latencyMs) and the idea
// that the output follows the requested schema: only the properties listed in `jsonSchema.properties` are
// returned (when the schema lists none, the whole fixed object is returned).
// Simplifies: the document and the instructions are not read, the data is a fixed fictitious invoice and
// the latency is a constant. No network, no API key, no retries. The registry and the real providers are stage 4.

import type {
  LlmExtractionRequest,
  LlmExtractionResult,
  LlmProvider,
  LlmTokenUsage,
} from '../../ports';
import { ProviderUnavailable } from '../../ports';

export interface FixedLlmProviderOptions {
  /** Structured output to return. Defaults to a fictitious invoice (see `defaultInvoiceData`). */
  data?: Readonly<Record<string, unknown>>;
  provider?: string;
  model?: string;
  latencyMs?: number;
  usage?: LlmTokenUsage;
  /** When true every call fails with ProviderUnavailable. */
  unavailable?: boolean;
}

/** Property names match the Invoices elements (and the extraction field names of the DocumentExtraction port). */
export const defaultInvoiceData: Readonly<Record<string, unknown>> = {
  issuerTaxId: '30700010011',
  issuerName: 'Ferreteria Los Andes SA',
  invoiceType: 'A',
  pointOfSale: '00001',
  invoiceNumber: '00000101',
  invoiceDate: '2026-11-03',
  netAmount: '100000.00',
  vatAmount: '21000.00',
  totalAmount: '121000.00',
  currency: 'ARS',
  cae: '70123456789012',
  caeExpiryDate: '2026-11-13',
};

export class FixedLlmProvider implements LlmProvider {
  private readonly data: Readonly<Record<string, unknown>>;
  private readonly provider: string;
  private readonly model: string;
  private readonly latencyMs: number;
  private readonly usage: LlmTokenUsage;
  private readonly unavailable: boolean;

  constructor(options: FixedLlmProviderOptions = {}) {
    this.data = options.data ?? defaultInvoiceData;
    this.provider = options.provider ?? 'fixed';
    this.model = options.model ?? 'fixed-response-v1';
    this.latencyMs = options.latencyMs ?? 1;
    this.usage = options.usage ?? { inputTokens: 100, outputTokens: 50 };
    this.unavailable = options.unavailable ?? false;
  }

  async extractStructured(request: LlmExtractionRequest): Promise<LlmExtractionResult> {
    if (this.unavailable) throw new ProviderUnavailable(this.provider);
    if (typeof request.jsonSchema !== 'object' || request.jsonSchema === null) {
      throw new TypeError('jsonSchema must be an object');
    }

    return {
      data: this.project(request.jsonSchema),
      provider: this.provider,
      model: this.model,
      usage: { ...this.usage },
      latencyMs: this.latencyMs,
    };
  }

  /** Keeps only the properties the schema asks for; returns a copy so callers cannot alter the fixture. */
  private project(jsonSchema: Record<string, unknown>): Record<string, unknown> {
    const properties = jsonSchema.properties;
    if (typeof properties !== 'object' || properties === null) return { ...this.data };

    const wanted = Object.keys(properties);
    return Object.fromEntries(Object.entries(this.data).filter(([key]) => wanted.includes(key)));
  }
}
