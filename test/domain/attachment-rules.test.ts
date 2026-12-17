// Attachment validation rule (stage 3; spec 2.4, security rules: validate uploaded files).
// Pure unit tests: the rule has no CAP and no I/O. Order of checks: type, empty, size, signature.

import path from 'node:path';
import {
  ALLOWED_MEDIA_TYPES,
  MAX_ATTACHMENT_SIZE_BYTES,
  SIGNATURE_BYTES_NEEDED,
  isAllowedMediaType,
  normalizeMediaType,
  validateAttachment,
  type AttachmentValidation,
} from '../../srv/domain/attachments/attachment-rules';
import { documents, minimalJpeg, minimalPdf, minimalPng } from '../fixtures/attachment-files';
import { checkLayerRules, parseImports, readSource, repoRoot } from '../fixtures/source-files';

const header = (bytes: Buffer) => bytes.subarray(0, SIGNATURE_BYTES_NEEDED);
const ok: AttachmentValidation = { ok: true };
const fail = (code: string) => ({ ok: false, code });

describe('validateAttachment', () => {
  describe('valid files (happy path)', () => {
    it.each(Object.entries(documents))('accepts a valid %s', (_name, doc) => {
      expect(
        validateAttachment({
          mediaType: doc.mediaType,
          size: doc.bytes.length,
          header: header(doc.bytes),
        }),
      ).toEqual(ok);
    });

    it('accepts a PDF whose header is the whole file (shorter than the signature window)', () => {
      expect(
        validateAttachment({
          mediaType: 'application/pdf',
          size: 4,
          header: Buffer.from('%PDF'),
        }),
      ).toEqual(ok);
    });

    it('accepts a JPEG that has exactly the 3 signature bytes', () => {
      expect(
        validateAttachment({
          mediaType: 'image/jpeg',
          size: 3,
          header: Uint8Array.from([0xff, 0xd8, 0xff]),
        }),
      ).toEqual(ok);
    });

    it('accepts any JPEG variant after the common 3 bytes (JFIF, Exif, raw SOI)', () => {
      for (const fourth of [0xe0, 0xe1, 0xdb]) {
        expect(
          validateAttachment({
            mediaType: 'image/jpeg',
            size: 100,
            header: Uint8Array.from([0xff, 0xd8, 0xff, fourth, 0, 0, 0, 0]),
          }),
        ).toEqual(ok);
      }
    });
  });

  describe('signature that does not match the declared type', () => {
    it.each([
      ['a PNG declared as PDF', 'application/pdf', minimalPng()],
      ['a PDF declared as PNG', 'image/png', minimalPdf()],
      ['a JPEG declared as PNG', 'image/png', minimalJpeg()],
      ['a PNG declared as JPEG', 'image/jpeg', minimalPng()],
      ['a PDF declared as JPEG', 'image/jpeg', minimalPdf()],
      ['a JPEG declared as PDF', 'application/pdf', minimalJpeg()],
    ])('rejects %s', (_label, mediaType, bytes) => {
      expect(validateAttachment({ mediaType, size: bytes.length, header: header(bytes) })).toEqual(
        fail('ATTACHMENT_SIGNATURE_MISMATCH'),
      );
    });

    it('rejects plain text declared as PDF', () => {
      const bytes = Buffer.from('hola, esto no es un PDF');
      expect(
        validateAttachment({
          mediaType: 'application/pdf',
          size: bytes.length,
          header: header(bytes),
        }),
      ).toEqual(fail('ATTACHMENT_SIGNATURE_MISMATCH'));
    });

    it('rejects an executable declared as PNG (MZ header)', () => {
      const bytes = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
      expect(validateAttachment({ mediaType: 'image/png', size: 4096, header: bytes })).toEqual(
        fail('ATTACHMENT_SIGNATURE_MISMATCH'),
      );
    });

    it('rejects a PNG whose first bytes are right but whose full 8-byte signature is not', () => {
      // \x89PNG followed by the wrong line-ending bytes.
      const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00, 0x00, 0x00]);
      expect(validateAttachment({ mediaType: 'image/png', size: 100, header: bytes })).toEqual(
        fail('ATTACHMENT_SIGNATURE_MISMATCH'),
      );
    });

    it('rejects a header shorter than the signature (2 bytes of a PNG)', () => {
      expect(
        validateAttachment({
          mediaType: 'image/png',
          size: 2,
          header: Uint8Array.from([0x89, 0x50]),
        }),
      ).toEqual(fail('ATTACHMENT_SIGNATURE_MISMATCH'));
    });

    it('rejects a PNG header that is truncated before the 8th byte', () => {
      expect(
        validateAttachment({
          mediaType: 'image/png',
          size: 7,
          header: minimalPng().subarray(0, 7),
        }),
      ).toEqual(fail('ATTACHMENT_SIGNATURE_MISMATCH'));
    });

    it('rejects an empty header when the size is not zero (header not provided)', () => {
      expect(
        validateAttachment({ mediaType: 'application/pdf', size: 10, header: new Uint8Array() }),
      ).toEqual(fail('ATTACHMENT_SIGNATURE_MISMATCH'));
    });
  });

  describe('media type that is not allowed', () => {
    it.each([
      'text/plain',
      'application/zip',
      'application/octet-stream',
      'image/gif',
      'image/webp',
      'image/svg+xml',
      'text/html',
      'application/x-msdownload',
      '',
    ])('rejects %p', mediaType => {
      expect(validateAttachment({ mediaType, size: 10, header: header(minimalPdf()) })).toEqual(
        fail('ATTACHMENT_TYPE_NOT_ALLOWED'),
      );
    });

    it.each([null, undefined])('rejects a missing media type (%p)', mediaType => {
      expect(validateAttachment({ mediaType, size: 10, header: header(minimalPdf()) })).toEqual(
        fail('ATTACHMENT_TYPE_NOT_ALLOWED'),
      );
    });

    it('does not accept inherited object keys as media types', () => {
      for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
        expect(isAllowedMediaType(key)).toBe(false);
        expect(
          validateAttachment({ mediaType: key, size: 10, header: header(minimalPdf()) }),
        ).toEqual(fail('ATTACHMENT_TYPE_NOT_ALLOWED'));
      }
    });

    it('is strict about case and parameters: callers must normalize first', () => {
      expect(isAllowedMediaType('Application/PDF')).toBe(false);
      expect(isAllowedMediaType('application/pdf; charset=binary')).toBe(false);
    });
  });

  describe('empty file', () => {
    it('rejects a file of 0 bytes', () => {
      expect(
        validateAttachment({
          mediaType: 'application/pdf',
          size: 0,
          header: new Uint8Array(),
        }),
      ).toEqual(fail('ATTACHMENT_EMPTY'));
    });

    it('rejects a negative size as empty (defensive)', () => {
      expect(
        validateAttachment({ mediaType: 'image/png', size: -1, header: new Uint8Array() }),
      ).toEqual(fail('ATTACHMENT_EMPTY'));
    });

    it('accepts a 1-byte size only if the signature matches (a 1-byte file never does)', () => {
      expect(
        validateAttachment({
          mediaType: 'application/pdf',
          size: 1,
          header: Uint8Array.from([0x25]),
        }),
      ).toEqual(fail('ATTACHMENT_SIGNATURE_MISMATCH'));
    });
  });

  describe('size limit', () => {
    const pdfHeader = header(minimalPdf());

    it('limits attachments to 10 MB (assumption S2 of the stage 3 plan)', () => {
      expect(MAX_ATTACHMENT_SIZE_BYTES).toBe(10 * 1024 * 1024);
    });

    it('accepts a file of exactly the limit (border)', () => {
      expect(
        validateAttachment({
          mediaType: 'application/pdf',
          size: MAX_ATTACHMENT_SIZE_BYTES,
          header: pdfHeader,
        }),
      ).toEqual(ok);
    });

    it('rejects a file of the limit + 1 byte (border)', () => {
      expect(
        validateAttachment({
          mediaType: 'application/pdf',
          size: MAX_ATTACHMENT_SIZE_BYTES + 1,
          header: pdfHeader,
        }),
      ).toEqual(fail('ATTACHMENT_TOO_LARGE'));
    });

    it('accepts a file of the limit - 1 byte', () => {
      expect(
        validateAttachment({
          mediaType: 'application/pdf',
          size: MAX_ATTACHMENT_SIZE_BYTES - 1,
          header: pdfHeader,
        }),
      ).toEqual(ok);
    });
  });

  describe('order of the checks: type, empty, size, signature', () => {
    const png = header(minimalPng());

    it('reports the type before everything else', () => {
      expect(
        validateAttachment({
          mediaType: 'text/plain',
          size: 0,
          header: new Uint8Array(),
        }),
      ).toEqual(fail('ATTACHMENT_TYPE_NOT_ALLOWED'));
      expect(
        validateAttachment({
          mediaType: 'text/plain',
          size: MAX_ATTACHMENT_SIZE_BYTES + 1,
          header: png,
        }),
      ).toEqual(fail('ATTACHMENT_TYPE_NOT_ALLOWED'));
    });

    it('reports an empty file before the signature (an empty file has no signature)', () => {
      expect(
        validateAttachment({ mediaType: 'image/png', size: 0, header: new Uint8Array() }),
      ).toEqual(fail('ATTACHMENT_EMPTY'));
    });

    it('reports the size before the signature (an oversized file with a wrong signature is "too large")', () => {
      expect(
        validateAttachment({
          mediaType: 'application/pdf',
          size: MAX_ATTACHMENT_SIZE_BYTES + 1,
          header: png,
        }),
      ).toEqual(fail('ATTACHMENT_TOO_LARGE'));
    });

    it('reports the signature last', () => {
      expect(
        validateAttachment({ mediaType: 'application/pdf', size: png.length, header: png }),
      ).toEqual(fail('ATTACHMENT_SIGNATURE_MISMATCH'));
    });
  });

  describe('allowed types', () => {
    it('lists PDF, PNG and JPEG, and only those', () => {
      expect([...ALLOWED_MEDIA_TYPES].sort()).toEqual([
        'application/pdf',
        'image/jpeg',
        'image/png',
      ]);
    });

    it('needs 8 bytes of header (the PNG signature is the longest)', () => {
      expect(SIGNATURE_BYTES_NEEDED).toBe(8);
    });

    it.each(ALLOWED_MEDIA_TYPES)('isAllowedMediaType accepts %s', type => {
      expect(isAllowedMediaType(type)).toBe(true);
    });

    it.each([null, undefined, '', 'image/jpg'])('isAllowedMediaType rejects %p', type => {
      expect(isAllowedMediaType(type)).toBe(false);
    });
  });
});

describe('normalizeMediaType', () => {
  it.each([
    ['application/pdf', 'application/pdf'],
    ['Application/PDF; charset=binary', 'application/pdf'],
    ['IMAGE/PNG', 'image/png'],
    ['  image/jpeg  ', 'image/jpeg'],
    ['image/jpeg ; q=0.8', 'image/jpeg'],
    ['application/pdf;', 'application/pdf'],
  ])('turns %p into %p', (raw, expected) => {
    expect(normalizeMediaType(raw)).toBe(expected);
  });

  it.each([undefined, null, '', '   ', ';charset=utf-8'])('returns undefined for %p', raw => {
    expect(normalizeMediaType(raw)).toBeUndefined();
  });

  it('feeds validateAttachment: a header with parameters and capitals ends up valid', () => {
    const mediaType = normalizeMediaType('Application/PDF; charset=binary');
    expect(validateAttachment({ mediaType, size: 100, header: header(minimalPdf()) })).toEqual(ok);
  });
});

describe('attachment-rules module boundaries', () => {
  const file = path.join(repoRoot, 'srv/domain/attachments/attachment-rules.ts');
  const repoPath = 'srv/domain/attachments/attachment-rules.ts';

  it('imports nothing at all (no CAP, no Node built-ins, no adapters, no services)', () => {
    const imports = parseImports(readSource(file));

    expect(imports.map(i => i.specifier)).toEqual([]);
  });

  it('passes the domain layer rules of the architecture test', () => {
    expect(checkLayerRules(repoPath, readSource(file))).toEqual([]);
  });

  it('would be flagged by the layer checker if it imported CAP (the check is not blind)', () => {
    expect(checkLayerRules(repoPath, "import cds from '@sap/cds';")).toHaveLength(1);
  });
});
