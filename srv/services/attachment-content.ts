import type { Readable } from 'node:stream';

export interface CappedRead {
  buffer: Buffer;
  /** True when the stream had more than `maxBytes` bytes; `buffer` then holds the first `maxBytes`. */
  truncated: boolean;
}

/**
 * Reads a stream into memory without ever holding more than `maxBytes`.
 * The caller passes `limit + 1` so that "exactly the limit" is distinguishable from "over the limit"
 * and an oversized upload is never loaded in full.
 *
 * After the cap is hit the rest of the body is discarded (not stored) up to `maxDiscardBytes`, then the
 * stream is destroyed. Draining lets the HTTP server answer 413 cleanly: destroying the request
 * mid-upload would reset the connection and the browser would only see a network error.
 */
export async function readCapped(
  stream: Readable,
  maxBytes: number,
  maxDiscardBytes = maxBytes * 4,
): Promise<CappedRead> {
  const chunks: Buffer[] = [];
  let kept = 0;
  let discarded = 0;
  let truncated = false;
  for await (const chunk of stream) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    if (!truncated && kept + part.length <= maxBytes) {
      chunks.push(part);
      kept += part.length;
      continue;
    }
    if (!truncated) {
      const room = maxBytes - kept;
      chunks.push(part.subarray(0, room));
      kept = maxBytes;
      truncated = true;
      discarded += part.length - room;
    } else {
      discarded += part.length;
    }
    if (discarded > maxDiscardBytes) break; // leaving the loop destroys the stream
  }
  return { buffer: Buffer.concat(chunks), truncated };
}
