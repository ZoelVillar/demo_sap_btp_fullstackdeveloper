// Helpers to reach a port the way production code does: through cds.connect.to under cds.test (profile `test`).

import cds from '@sap/cds';
import path from 'node:path';

/** Root of the CAP project, for cds.test(). */
export const projectRoot = path.resolve(__dirname, '../..');

/**
 * Resolves a port by its `cds.requires` name. CAP hands out a cds.Service; the wrappers of ADR-0012 implement
 * the port interface on it, so the conversion lives here and nowhere else.
 */
export function resolvePort<Port>(name: string): Promise<Port> {
  return cds.connect.to(name) as unknown as Promise<Port>;
}

/**
 * Freezes only `Date` (the other timers stay real, so CAP and Jest keep working). Returns the restore function.
 * Used to make clock-dependent ports deterministic when the clock cannot be injected (the CAP wrapper of the policy).
 */
export function freezeDate(isoInstant: string): () => void {
  jest.useFakeTimers({
    now: new Date(isoInstant),
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
  });
  return () => jest.useRealTimers();
}
