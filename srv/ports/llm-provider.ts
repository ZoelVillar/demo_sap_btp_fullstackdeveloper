// Port LlmProvider (spec 4.4; ADR-0005): structured extraction from a document with a language model.
// Types only. Implementations are registered in a factory with registry (stage 4): anthropic, openai,
// sap-genai-hub, ollama; a fixed-response provider is used in tests.

export interface LlmExtractionRequest {
  /** Raw bytes of the document (a Node.js Buffer is a Uint8Array). */
  document: Uint8Array;
  mimeType: string;
  instructions: string;
  /** JSON Schema describing the structured output expected from the model. */
  jsonSchema: Record<string, unknown>;
}

export interface LlmTokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface LlmExtractionResult {
  /**
   * Structured output as returned by the model. Typed `unknown` on purpose: the caller must validate it
   * against `jsonSchema` before it reaches the domain (anti-corruption layer).
   */
  data: unknown;
  provider: string;
  model: string;
  usage?: LlmTokenUsage;
  /** Wall-clock duration of the call, in milliseconds. */
  latencyMs: number;
}

export interface LlmProvider {
  /**
   * @throws TypeError when `jsonSchema` is not an object (a programming error, not a business condition).
   * @throws ProviderUnavailable when the provider cannot be reached or keeps failing after bounded retries.
   */
  extractStructured(request: LlmExtractionRequest): Promise<LlmExtractionResult>;
}
