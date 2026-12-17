// Pure validation rules for uploaded invoice documents (spec 2.4, security rules: validate uploads).
// No CAP, no I/O: the service layer reads the bytes and passes only what the rule needs.

export type AllowedMediaType = 'application/pdf' | 'image/png' | 'image/jpeg';

/**
 * Maximum size of one attachment in bytes (10 MB).
 * ASSUMPTION (plan etapa-3, S2): the spec does not define a limit; 10 MB covers a scanned invoice
 * and keeps the whole file in memory safely while its signature is checked. Zoel validates the value.
 */
export const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024;

/** Number of leading bytes the rule needs to check the longest signature (PNG: 8 bytes). */
export const SIGNATURE_BYTES_NEEDED = 8;

const SIGNATURES: Record<AllowedMediaType, readonly number[]> = {
  'application/pdf': [0x25, 0x50, 0x44, 0x46], // %PDF
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], // \x89PNG\r\n\x1a\n
  'image/jpeg': [0xff, 0xd8, 0xff],
};

export const ALLOWED_MEDIA_TYPES = Object.keys(SIGNATURES) as AllowedMediaType[];

export type AttachmentErrorCode =
  | 'ATTACHMENT_TYPE_NOT_ALLOWED'
  | 'ATTACHMENT_EMPTY'
  | 'ATTACHMENT_TOO_LARGE'
  | 'ATTACHMENT_SIGNATURE_MISMATCH';

export type AttachmentValidation = { ok: true } | { ok: false; code: AttachmentErrorCode };

export interface AttachmentCandidate {
  /** Media type declared by the client (already stripped of parameters such as charset). */
  mediaType: string | undefined | null;
  /** Real size in bytes, measured by the server. */
  size: number;
  /** First bytes of the file (at least SIGNATURE_BYTES_NEEDED when the file is that long). */
  header: Uint8Array;
}

export function isAllowedMediaType(
  mediaType: string | undefined | null,
): mediaType is AllowedMediaType {
  return mediaType != null && Object.prototype.hasOwnProperty.call(SIGNATURES, mediaType);
}

/** Removes parameters and normalizes case: `Image/PNG; charset=binary` -> `image/png`. */
export function normalizeMediaType(raw: string | undefined | null): string | undefined {
  const base = raw?.split(';')[0]?.trim().toLowerCase();
  return base ? base : undefined;
}

/**
 * Order matters: type first (cheapest, and a disallowed type makes the other checks meaningless),
 * then emptiness, size and finally the byte signature.
 */
export function validateAttachment({
  mediaType,
  size,
  header,
}: AttachmentCandidate): AttachmentValidation {
  if (!isAllowedMediaType(mediaType)) return { ok: false, code: 'ATTACHMENT_TYPE_NOT_ALLOWED' };
  if (size <= 0) return { ok: false, code: 'ATTACHMENT_EMPTY' };
  if (size > MAX_ATTACHMENT_SIZE_BYTES) return { ok: false, code: 'ATTACHMENT_TOO_LARGE' };
  const signature = SIGNATURES[mediaType];
  const matches = header.length >= signature.length && signature.every((b, i) => header[i] === b);
  return matches ? { ok: true } : { ok: false, code: 'ATTACHMENT_SIGNATURE_MISMATCH' };
}
