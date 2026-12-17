import cds from '@sap/cds';
import { Readable } from 'node:stream';
import { Invoices, InvoiceAttachments } from '#cds-models/InvoiceService';
import {
  MAX_ATTACHMENT_SIZE_BYTES,
  SIGNATURE_BYTES_NEEDED,
  normalizeMediaType,
  validateAttachment,
  type AttachmentErrorCode,
} from '../domain/attachments/attachment-rules';
import { readCapped } from './attachment-content';

// Stage 1: actions are declared so the OData contract is fixed, but not implemented yet.
// process / confirmExtraction / retry arrive in stage 4 (extraction) and stage 5 (validation).
const NOT_IMPLEMENTED = 501;

const ATTACHMENT_ERROR_STATUS: Record<AttachmentErrorCode, number> = {
  ATTACHMENT_TYPE_NOT_ALLOWED: 415,
  ATTACHMENT_EMPTY: 400,
  ATTACHMENT_TOO_LARGE: 413,
  ATTACHMENT_SIGNATURE_MISMATCH: 422,
};
// Compositions of Invoices that clients may read but never write (see the deep-write guard in init).
const READ_ONLY_COMPOSITIONS = ['approvalTasks', 'history'] as const;
const MAX_ATTACHMENT_SIZE_MB = String(MAX_ATTACHMENT_SIZE_BYTES / (1024 * 1024));

interface AttachmentData {
  ID?: string;
  mediaType?: string | null;
  fileSize?: number | null;
  content?: unknown;
}

export class InvoiceService extends cds.ApplicationService {
  init() {
    for (const action of ['process', 'confirmExtraction', 'retry']) {
      this.on(action, req =>
        req.reject(NOT_IMPLEMENTED, 'ACTION_NOT_IMPLEMENTED', undefined, [action, '4']),
      );
    }

    // Duplicate key guard (spec 2.4). The DB unique constraint is the backstop; this check
    // turns the violation into a clean 409 instead of a raw database error. The richer
    // duplicate handling (DuplicateInvoice, link to the original) belongs to stage 5.
    this.before(['CREATE', 'UPDATE'], Invoices, async req => {
      const { ID } = req.data;
      const current = ID ? await SELECT.one.from(Invoices).where({ ID }) : undefined;
      const key = {
        issuerTaxId: req.data.issuerTaxId ?? current?.issuerTaxId,
        invoiceType: req.data.invoiceType ?? current?.invoiceType,
        pointOfSale: req.data.pointOfSale ?? current?.pointOfSale,
        invoiceNumber: req.data.invoiceNumber ?? current?.invoiceNumber,
      };
      if (Object.values(key).some(v => v == null)) return;
      const clash = await SELECT.one.from(Invoices).columns('ID').where(key);
      if (clash && clash.ID !== ID) req.reject(409, 'DUPLICATE_INVOICE');
    });

    // Attachment upload (spec 2.4, security rules). On `PUT .../content` the runtime hands `content`
    // over as the raw request stream and copies the request Content-Type into `mediaType`.
    // The stream is read here (bounded) to measure the size and check the file signature, and is
    // replaced by a buffer so that it can be persisted. fileSize is always set by the server.
    this.before(['CREATE', 'UPDATE'], InvoiceAttachments, req =>
      this.checkAttachmentContent(req, req.data as AttachmentData),
    );
    // Deep insert/update (`POST Invoices` with `attachments`) does not trigger the handler above.
    this.before(['CREATE', 'UPDATE'], Invoices, async req => {
      const nested = (req.data as { attachments?: AttachmentData[] }).attachments;
      for (const attachment of nested ?? []) await this.checkAttachmentContent(req, attachment);
    });

    // @readonly on the target entities only blocks direct requests; the runtime does not apply
    // it to deep insert/update through the parent (verified by execution). Tasks and history are
    // written by the workflow only, so a clerk payload carrying them is refused.
    this.before(['CREATE', 'UPDATE'], Invoices, req => {
      const data = req.data as Record<string, unknown>;
      for (const composition of READ_ONLY_COMPOSITIONS) {
        if (data[composition] !== undefined) {
          return req.reject(400, 'NESTED_ENTITY_READ_ONLY', undefined, [composition]);
        }
      }
    });

    return super.init();
  }

  private async checkAttachmentContent(req: cds.Request, data: AttachmentData): Promise<void> {
    const { content } = data;
    const current =
      data.ID && req.event === 'UPDATE'
        ? await SELECT.one
            .from(InvoiceAttachments)
            .columns('mediaType', 'fileSize')
            .where({ ID: data.ID })
        : undefined;

    if (content === undefined) {
      // Metadata-only change: the declared type must keep describing the stored bytes.
      const declared = normalizeMediaType(data.mediaType);
      if (declared && current?.fileSize != null && declared !== current.mediaType) {
        return req.reject(422, 'ATTACHMENT_SIGNATURE_MISMATCH');
      }
      return;
    }
    if (content === null) {
      data.fileSize = null;
      return;
    }

    const bytes = await this.readContent(content);
    const mediaType = normalizeMediaType(data.mediaType ?? current?.mediaType);
    const result = validateAttachment({
      mediaType,
      size: bytes.length,
      header: bytes.subarray(0, SIGNATURE_BYTES_NEEDED),
    });
    if (!result.ok) {
      const args = result.code === 'ATTACHMENT_TOO_LARGE' ? [MAX_ATTACHMENT_SIZE_MB] : undefined;
      return req.reject(ATTACHMENT_ERROR_STATUS[result.code], result.code, undefined, args);
    }

    data.mediaType = mediaType;
    data.fileSize = bytes.length;
    data.content = bytes;
  }

  /** Never loads more than the limit + 1 byte: the extra byte only tells "over the limit" apart. */
  private async readContent(content: unknown): Promise<Buffer> {
    const limit = MAX_ATTACHMENT_SIZE_BYTES + 1;
    if (content instanceof Readable) return (await readCapped(content, limit)).buffer;
    if (Buffer.isBuffer(content)) return content.subarray(0, limit);
    // JSON bodies carry binary data as base64 text; cap before decoding.
    if (typeof content === 'string')
      return Buffer.from(content.slice(0, Math.ceil(limit / 3) * 4), 'base64');
    return Buffer.alloc(0);
  }
}
