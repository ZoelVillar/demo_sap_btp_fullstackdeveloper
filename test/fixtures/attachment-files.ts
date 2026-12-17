// Minimal, fictitious invoice documents for the attachment tests. Built in code: no binary files are versioned.
// They are only as valid as the checks under test need (leading signature bytes); none of them is a real invoice.

export type DocumentKind = { mediaType: string; fileName: string; bytes: Buffer };

/** Smallest PDF skeleton: header, one empty page tree, trailer. */
export function minimalPdf(): Buffer {
  return Buffer.from(
    [
      '%PDF-1.4',
      '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
      '2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj',
      'trailer << /Root 1 0 R >>',
      '%%EOF',
      '',
    ].join('\n'),
    'latin1',
  );
}

/** A real 1x1 PNG (67 bytes). */
export function minimalPng(): Buffer {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
}

/** JPEG skeleton: SOI + JFIF APP0 segment + EOI. Enough for the signature check. */
export function minimalJpeg(): Buffer {
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
    0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
  ]);
}

export const documents = {
  pdf: { mediaType: 'application/pdf', fileName: 'factura.pdf', bytes: minimalPdf() },
  png: { mediaType: 'image/png', fileName: 'factura.png', bytes: minimalPng() },
  jpeg: { mediaType: 'image/jpeg', fileName: 'factura.jpg', bytes: minimalJpeg() },
} satisfies Record<string, DocumentKind>;

/** A buffer of exactly `size` bytes that starts with `header` (zero padded). Deterministic. */
export function bufferOfSize(size: number, header: Uint8Array = minimalPdf()): Buffer {
  const out = Buffer.alloc(size);
  Buffer.from(header).copy(out, 0, 0, Math.min(header.length, size));
  return out;
}
