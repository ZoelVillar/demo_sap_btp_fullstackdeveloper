// Deterministic, UUID-shaped identifiers for the in-memory test doubles: the real services (Document AI jobs,
// BPA process instances) return UUIDs, and tests need them to be predictable and distinct.

export function sequentialId(sequence: number): string {
  return `00000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
}
