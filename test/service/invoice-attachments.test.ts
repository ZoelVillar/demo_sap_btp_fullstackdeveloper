// Attachment upload/download and status criticality of InvoiceService (stage 3; spec 2.4, 2.5, 6.2, 8.1, 9).
// Fictitious files only (see test/fixtures/attachment-files.ts); no network.

import cds from '@sap/cds';
import path from 'node:path';
import { MAX_ATTACHMENT_SIZE_BYTES } from '../../srv/domain/attachments/attachment-rules';
import {
  bufferOfSize,
  documents,
  minimalJpeg,
  minimalPdf,
  minimalPng,
} from '../fixtures/attachment-files';
import { failure, ids, newInvoice, users } from '../fixtures/service-helpers';

const MESSAGE_EN = {
  ATTACHMENT_TYPE_NOT_ALLOWED: 'File type not allowed',
  ATTACHMENT_EMPTY: 'The file is empty',
  ATTACHMENT_TOO_LARGE: 'maximum allowed size of 10 MB',
  ATTACHMENT_SIGNATURE_MISMATCH: 'does not match its declared type',
};

describe('InvoiceService attachments and statusCriticality', () => {
  const { GET, POST, PUT, PATCH, DELETE, data } = cds.test(path.resolve(__dirname, '../..'));
  const base = '/odata/v4/invoice';
  const invoiceId = ids.invoiceUploaded;

  beforeEach(() => data.reset());

  /** Row of an attachment as the browser creates it before sending the bytes. */
  async function createAttachment(
    body: Record<string, unknown> = {},
    parent: string = invoiceId,
  ): Promise<string> {
    const res = await POST(
      `${base}/Invoices(${parent})/attachments`,
      { fileName: 'factura.pdf', mediaType: 'application/pdf', ...body },
      users.clerk,
    );
    expect(res.status).toBe(201);
    return res.data.ID as string;
  }

  /** `PUT .../content` the way the Fiori app does it: raw bytes with the real Content-Type. */
  const putContent = (
    id: string,
    bytes: Buffer,
    contentType: string,
    headers: Record<string, string> = {},
  ) =>
    PUT(`${base}/InvoiceAttachments(${id})/content`, bytes, {
      ...users.clerk,
      headers: { 'Content-Type': contentType, ...headers },
    });

  const getAttachment = async (id: string) =>
    (await GET(`${base}/InvoiceAttachments(${id})`, users.clerk)).data;

  const downloadBytes = async (id: string) => {
    const res = await GET(`${base}/InvoiceAttachments(${id})/content`, {
      ...users.clerk,
      responseType: 'arraybuffer',
    });
    return { res, bytes: Buffer.from(res.data) };
  };

  describe('round trip: upload then download', () => {
    it.each(Object.entries(documents))(
      'stores a %s and returns identical bytes with its Content-Type',
      async (_name, doc) => {
        const id = await createAttachment({ fileName: doc.fileName, mediaType: doc.mediaType });

        const put = await putContent(id, doc.bytes, doc.mediaType);
        expect(put.status).toBe(204);

        const { res, bytes } = await downloadBytes(id);
        expect(res.status).toBe(200);
        expect(String(res.headers['content-type'])).toContain(doc.mediaType);
        expect(Buffer.compare(bytes, doc.bytes)).toBe(0);
      },
    );

    it('records the real size and media type of the stored file', async () => {
      const id = await createAttachment({ mediaType: 'image/png', fileName: 'f.png' });

      await putContent(id, minimalPng(), 'image/png');

      const row = await getAttachment(id);
      expect(row.fileSize).toBe(minimalPng().length);
      expect(row.mediaType).toBe('image/png');
      expect(row.fileName).toBe('f.png');
    });

    it('accepts a Content-Type with parameters and capitals (normalized before validating)', async () => {
      const id = await createAttachment();

      const put = await putContent(id, minimalPdf(), 'Application/PDF; charset=binary');

      expect(put.status).toBe(204);
      expect((await getAttachment(id)).mediaType).toBe('application/pdf');
    });

    it('accepts a file of exactly 10 MB (border)', async () => {
      const id = await createAttachment();

      const put = await putContent(id, bufferOfSize(MAX_ATTACHMENT_SIZE_BYTES), 'application/pdf');

      expect(put.status).toBe(204);
      expect((await getAttachment(id)).fileSize).toBe(MAX_ATTACHMENT_SIZE_BYTES);
    });

    it('replaces the content of an attachment with a new valid file', async () => {
      const id = await createAttachment();
      await putContent(id, minimalPdf(), 'application/pdf');

      await putContent(id, minimalPng(), 'image/png');

      const row = await getAttachment(id);
      expect(row.mediaType).toBe('image/png');
      expect(row.fileSize).toBe(minimalPng().length);
      expect(Buffer.compare((await downloadBytes(id)).bytes, minimalPng())).toBe(0);
    });

    it('deletes an attachment', async () => {
      const id = await createAttachment();
      await putContent(id, minimalPdf(), 'application/pdf');

      expect((await DELETE(`${base}/InvoiceAttachments(${id})`, users.clerk)).status).toBe(204);

      expect((await failure(GET(`${base}/InvoiceAttachments(${id})`, users.clerk))).status).toBe(
        404,
      );
    });
  });

  describe('fileSize is set by the server, never by the client', () => {
    it('ignores a fileSize sent when the row is created', async () => {
      const id = await createAttachment({ fileSize: 999999 });

      expect((await getAttachment(id)).fileSize ?? null).toBeNull();
    });

    it('overwrites a fileSize sent in the creation payload once the content arrives', async () => {
      const id = await createAttachment({ fileSize: 999999 });

      await putContent(id, minimalJpeg(), 'image/jpeg');

      expect((await getAttachment(id)).fileSize).toBe(minimalJpeg().length);
    });

    it('ignores a fileSize sent in a PATCH and keeps the measured one', async () => {
      const id = await createAttachment();
      await putContent(id, minimalPdf(), 'application/pdf');

      await PATCH(`${base}/InvoiceAttachments(${id})`, { fileSize: 5 }, users.clerk);

      expect((await getAttachment(id)).fileSize).toBe(minimalPdf().length);
    });

    it('ignores a fileSize sent together with the content in a PATCH', async () => {
      const id = await createAttachment();

      await PATCH(
        `${base}/InvoiceAttachments(${id})`,
        { fileSize: 5, content: minimalPdf().toString('base64') },
        users.clerk,
      );

      expect((await getAttachment(id)).fileSize).toBe(minimalPdf().length);
    });
  });

  describe('rejections', () => {
    it('rejects a type that is not allowed with 415 ATTACHMENT_TYPE_NOT_ALLOWED', async () => {
      const id = await createAttachment({ mediaType: 'image/png', fileName: 'f.png' });

      const err = await failure(putContent(id, Buffer.from('plain text'), 'text/plain'));

      expect(err.status).toBe(415);
      expect(err.code ?? err.message).toContain('ATTACHMENT_TYPE_NOT_ALLOWED');
      expect(err.message).toContain(MESSAGE_EN.ATTACHMENT_TYPE_NOT_ALLOWED);
    });

    it.each(['application/zip', 'image/gif', 'text/html', 'application/octet-stream'])(
      'rejects %s with 415',
      async type => {
        const id = await createAttachment();

        expect((await failure(putContent(id, minimalPdf(), type))).status).toBe(415);
      },
    );

    it.each([
      ['a PNG sent as application/pdf', minimalPng(), 'application/pdf'],
      ['a PDF sent as image/png', minimalPdf(), 'image/png'],
      ['a PDF sent as image/jpeg', minimalPdf(), 'image/jpeg'],
      ['a JPEG sent as application/pdf', minimalJpeg(), 'application/pdf'],
      ['text sent as image/png', Buffer.from('this is not a PNG at all'), 'image/png'],
    ])('rejects %s with 422 ATTACHMENT_SIGNATURE_MISMATCH', async (_label, bytes, type) => {
      const id = await createAttachment({ mediaType: type });

      const err = await failure(putContent(id, bytes, type));

      expect(err.status).toBe(422);
      expect(err.code ?? err.message).toContain('ATTACHMENT_SIGNATURE_MISMATCH');
      expect(err.message).toContain(MESSAGE_EN.ATTACHMENT_SIGNATURE_MISMATCH);
    });

    it('rejects a file shorter than its signature (2 bytes of a PNG) with 422', async () => {
      const id = await createAttachment({ mediaType: 'image/png' });

      const err = await failure(putContent(id, minimalPng().subarray(0, 2), 'image/png'));

      expect(err.status).toBe(422);
    });

    it('rejects an empty file with 400 ATTACHMENT_EMPTY', async () => {
      const id = await createAttachment();

      const err = await failure(putContent(id, Buffer.alloc(0), 'application/pdf'));

      expect(err.status).toBe(400);
      expect(err.code ?? err.message).toContain('ATTACHMENT_EMPTY');
      expect(err.message).toContain(MESSAGE_EN.ATTACHMENT_EMPTY);
    });

    it('keeps the stored file when a later PUT is rejected', async () => {
      const id = await createAttachment();
      await putContent(id, minimalPdf(), 'application/pdf');

      await failure(putContent(id, minimalPng(), 'application/pdf')); // signature mismatch
      await failure(putContent(id, minimalPdf(), 'text/plain')); // type not allowed
      await failure(putContent(id, Buffer.alloc(0), 'application/pdf')); // empty

      const row = await getAttachment(id);
      expect(row.mediaType).toBe('application/pdf');
      expect(row.fileSize).toBe(minimalPdf().length);
      expect(Buffer.compare((await downloadBytes(id)).bytes, minimalPdf())).toBe(0);
    });

    it('does not store anything when the first PUT is rejected', async () => {
      const id = await createAttachment();

      await failure(putContent(id, minimalPng(), 'application/pdf'));

      expect((await getAttachment(id)).fileSize ?? null).toBeNull();
    });
  });

  describe('messages follow Accept-Language', () => {
    it('answers in Spanish with Accept-Language: es', async () => {
      const id = await createAttachment();

      const err = await failure(
        putContent(id, Buffer.from('x'), 'text/plain', { 'Accept-Language': 'es' }),
      );

      expect(err.status).toBe(415);
      expect(err.message).toContain('Tipo de archivo no permitido');
    });

    it('answers in Spanish for the signature error', async () => {
      const id = await createAttachment();

      const err = await failure(
        putContent(id, minimalPng(), 'application/pdf', { 'Accept-Language': 'es' }),
      );

      expect(err.message).toContain('no coincide con su tipo declarado');
    });

    it('answers in English by default', async () => {
      const id = await createAttachment();

      const err = await failure(putContent(id, Buffer.from('x'), 'text/plain'));

      expect(err.message).toContain('File type not allowed');
      expect(err.message).not.toContain('Tipo de archivo');
    });

    it('answers in English with Accept-Language: en', async () => {
      const id = await createAttachment();

      const err = await failure(
        putContent(id, Buffer.alloc(0), 'application/pdf', { 'Accept-Language': 'en' }),
      );

      expect(err.message).toContain('The file is empty');
    });
  });

  describe('metadata changes without new content', () => {
    it('rejects changing mediaType over stored content with 422', async () => {
      const id = await createAttachment();
      await putContent(id, minimalPdf(), 'application/pdf');

      const err = await failure(
        PATCH(`${base}/InvoiceAttachments(${id})`, { mediaType: 'image/png' }, users.clerk),
      );

      expect(err.status).toBe(422);
      expect(err.code ?? err.message).toContain('ATTACHMENT_SIGNATURE_MISMATCH');
      expect((await getAttachment(id)).mediaType).toBe('application/pdf');
    });

    it('accepts repeating the same mediaType (no change)', async () => {
      const id = await createAttachment();
      await putContent(id, minimalPdf(), 'application/pdf');

      const res = await PATCH(
        `${base}/InvoiceAttachments(${id})`,
        { mediaType: 'application/pdf' },
        users.clerk,
      );

      expect(res.status).toBe(200);
    });

    it('accepts renaming the file (fileName only)', async () => {
      const id = await createAttachment();
      await putContent(id, minimalPdf(), 'application/pdf');

      await PATCH(`${base}/InvoiceAttachments(${id})`, { fileName: 'renombrada.pdf' }, users.clerk);

      const row = await getAttachment(id);
      expect(row.fileName).toBe('renombrada.pdf');
      expect(row.fileSize).toBe(minimalPdf().length);
    });

    it('accepts changing mediaType on a row that has no content yet', async () => {
      const id = await createAttachment({ mediaType: 'application/pdf' });

      const res = await PATCH(
        `${base}/InvoiceAttachments(${id})`,
        { mediaType: 'image/png' },
        users.clerk,
      );

      expect(res.status).toBe(200);
      expect(res.data.mediaType).toBe('image/png');
    });
  });

  describe('content sent as base64 in a JSON body', () => {
    it('stores a valid base64 PDF and measures its decoded size', async () => {
      const id = await createAttachment();

      const res = await PATCH(
        `${base}/InvoiceAttachments(${id})`,
        { content: minimalPdf().toString('base64') },
        users.clerk,
      );

      expect(res.status).toBe(200);
      expect((await getAttachment(id)).fileSize).toBe(minimalPdf().length);
      expect(Buffer.compare((await downloadBytes(id)).bytes, minimalPdf())).toBe(0);
    });

    it('rejects base64 that decodes to another type with 422', async () => {
      const id = await createAttachment({ mediaType: 'application/pdf' });

      const err = await failure(
        PATCH(
          `${base}/InvoiceAttachments(${id})`,
          { content: minimalPng().toString('base64') },
          users.clerk,
        ),
      );

      expect(err.status).toBe(422);
    });

    it('rejects text that is not base64 (it never decodes to a valid file)', async () => {
      const id = await createAttachment({ mediaType: 'application/pdf' });

      const err = await failure(
        PATCH(`${base}/InvoiceAttachments(${id})`, { content: '%%% not base64 %%%' }, users.clerk),
      );

      expect([400, 422]).toContain(err.status);
      expect((await getAttachment(id)).fileSize ?? null).toBeNull();
    });

    it('rejects an empty base64 string with 400', async () => {
      const id = await createAttachment();

      const err = await failure(
        PATCH(`${base}/InvoiceAttachments(${id})`, { content: '' }, users.clerk),
      );

      expect(err.status).toBe(400);
    });

    it('does not let a JSON body past the 100 kb parser limit reach the store', async () => {
      const id = await createAttachment();
      const big = bufferOfSize(200 * 1024).toString('base64');

      const err = await failure(
        PATCH(`${base}/InvoiceAttachments(${id})`, { content: big }, users.clerk),
      );

      expect(err.status).toBeGreaterThanOrEqual(400);
      expect((await getAttachment(id)).fileSize ?? null).toBeNull();
    });
  });

  describe('deep insert', () => {
    it('creates an invoice with a valid attachment and measures its size', async () => {
      const res = await POST(
        `${base}/Invoices`,
        newInvoice({
          attachments: [
            {
              fileName: 'factura.pdf',
              mediaType: 'application/pdf',
              fileSize: 777,
              content: minimalPdf().toString('base64'),
            },
          ],
        }),
        users.clerk,
      );

      expect(res.status).toBe(201);
      const expanded = await GET(
        `${base}/Invoices(${res.data.ID})?$expand=attachments`,
        users.clerk,
      );
      expect(expanded.data.attachments).toHaveLength(1);
      expect(expanded.data.attachments[0].fileSize).toBe(minimalPdf().length);
    });

    it('rejects an invoice whose nested attachment has a wrong signature, and creates nothing', async () => {
      const before = (await GET(`${base}/Invoices?$count=true`, users.clerk)).data['@odata.count'];

      const err = await failure(
        POST(
          `${base}/Invoices`,
          newInvoice({
            attachments: [
              {
                fileName: 'fake.pdf',
                mediaType: 'application/pdf',
                content: minimalPng().toString('base64'),
              },
            ],
          }),
          users.clerk,
        ),
      );

      expect(err.status).toBe(422);
      const after = (await GET(`${base}/Invoices?$count=true`, users.clerk)).data['@odata.count'];
      expect(after).toBe(before);
    });

    it('rejects a nested attachment with a type that is not allowed (415)', async () => {
      const err = await failure(
        POST(
          `${base}/Invoices`,
          newInvoice({
            attachments: [
              {
                fileName: 'a.txt',
                mediaType: 'text/plain',
                content: Buffer.from('hola').toString('base64'),
              },
            ],
          }),
          users.clerk,
        ),
      );

      expect(err.status).toBe(415);
    });

    it('rejects a deep update that adds an invalid nested attachment', async () => {
      const err = await failure(
        PATCH(
          `${base}/Invoices(${invoiceId})`,
          {
            attachments: [
              {
                fileName: 'fake.png',
                mediaType: 'image/png',
                content: minimalPdf().toString('base64'),
              },
            ],
          },
          users.clerk,
        ),
      );

      expect(err.status).toBe(422);
    });
  });

  describe('authorization', () => {
    it('rejects anonymous uploads with 401', async () => {
      const id = await createAttachment();

      const err = await failure(
        PUT(`${base}/InvoiceAttachments(${id})/content`, minimalPdf(), {
          headers: { 'Content-Type': 'application/pdf' },
        }),
      );

      expect(err.status).toBe(401);
    });

    it('rejects anonymous downloads with 401', async () => {
      const id = await createAttachment();
      await putContent(id, minimalPdf(), 'application/pdf');

      expect((await failure(GET(`${base}/InvoiceAttachments(${id})/content`))).status).toBe(401);
    });

    it.each(['approver', 'approver2', 'senior', 'admin'] as const)(
      'rejects an upload by %s (no InvoiceClerk) with 403 and stores nothing',
      async user => {
        const id = await createAttachment();

        const err = await failure(
          PUT(`${base}/InvoiceAttachments(${id})/content`, minimalPdf(), {
            ...users[user],
            headers: { 'Content-Type': 'application/pdf' },
          }),
        );

        expect(err.status).toBe(403);
        expect((await getAttachment(id)).fileSize ?? null).toBeNull();
      },
    );

    it('rejects a download by a user without InvoiceClerk with 403', async () => {
      const id = await createAttachment();
      await putContent(id, minimalPdf(), 'application/pdf');

      expect(
        (await failure(GET(`${base}/InvoiceAttachments(${id})/content`, users.approver))).status,
      ).toBe(403);
    });

    it('rejects creating an attachment by a user without InvoiceClerk with 403', async () => {
      const err = await failure(
        POST(
          `${base}/Invoices(${invoiceId})/attachments`,
          { fileName: 'f.pdf', mediaType: 'application/pdf' },
          users.approver,
        ),
      );

      expect(err.status).toBe(403);
    });
  });

  describe('$expand=attachments', () => {
    it('returns the attachments of an invoice with their metadata and without the binary', async () => {
      const id = await createAttachment();
      await putContent(id, minimalPdf(), 'application/pdf');

      const res = await GET(`${base}/Invoices(${invoiceId})?$expand=attachments`, users.clerk);

      expect(res.data.attachments).toHaveLength(1);
      const [attachment] = res.data.attachments;
      expect(attachment).toMatchObject({
        ID: id,
        fileName: 'factura.pdf',
        mediaType: 'application/pdf',
        fileSize: minimalPdf().length,
      });
      expect(attachment.content).toBeUndefined();
    });

    it('returns an empty list for an invoice without attachments', async () => {
      const res = await GET(
        `${base}/Invoices(${ids.invoiceRejected})?$expand=attachments`,
        users.clerk,
      );

      expect(res.data.attachments).toEqual([]);
    });

    it('keeps the attachments of each invoice apart', async () => {
      const first = await createAttachment({ fileName: 'a.pdf' });
      const second = await createAttachment({ fileName: 'b.pdf' }, ids.invoiceRejected);

      const a = await GET(`${base}/Invoices(${invoiceId})?$expand=attachments`, users.clerk);
      const b = await GET(
        `${base}/Invoices(${ids.invoiceRejected})?$expand=attachments`,
        users.clerk,
      );

      expect(a.data.attachments.map((x: { ID: string }) => x.ID)).toEqual([first]);
      expect(b.data.attachments.map((x: { ID: string }) => x.ID)).toEqual([second]);
    });
  });

  describe('creating an invoice without header fields (the extraction fills them in stage 4)', () => {
    it('creates an invoice from an empty body: 201, Uploaded, statusCriticality 0', async () => {
      const res = await POST(`${base}/Invoices`, {}, users.clerk);

      expect(res.status).toBe(201);
      expect(res.data.status).toBe('Uploaded');
      expect(res.data.statusCriticality).toBe(0);
    });

    it('does not flag two empty invoices as duplicates of each other', async () => {
      const first = await POST(`${base}/Invoices`, {}, users.clerk);
      const second = await POST(`${base}/Invoices`, {}, users.clerk);

      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
      expect(second.data.ID).not.toBe(first.data.ID);
    });

    it('does not flag invoices that share only some of the key fields', async () => {
      const body = { issuerTaxId: '30799990001', invoiceType: 'A' };
      await POST(`${base}/Invoices`, body, users.clerk);

      const res = await POST(`${base}/Invoices`, body, users.clerk);

      expect(res.status).toBe(201);
    });

    it('still rejects a real duplicate with 409 DUPLICATE_INVOICE', async () => {
      await POST(`${base}/Invoices`, newInvoice(), users.clerk);

      const err = await failure(POST(`${base}/Invoices`, newInvoice(), users.clerk));

      expect(err.status).toBe(409);
      expect(err.code ?? err.message).toContain('DUPLICATE_INVOICE');
    });

    it('accepts an upload to an invoice created empty (the UI flow: create, then attach)', async () => {
      const created = await POST(`${base}/Invoices`, {}, users.clerk);
      const id = await createAttachment({}, created.data.ID);

      expect((await putContent(id, minimalPdf(), 'application/pdf')).status).toBe(204);
      const expanded = await GET(
        `${base}/Invoices(${created.data.ID})?$expand=attachments`,
        users.clerk,
      );
      expect(expanded.data.attachments).toHaveLength(1);
    });
  });

  describe('statusCriticality', () => {
    const expected: Record<string, number> = {
      Uploaded: 0,
      Extracting: 5,
      NeedsReview: 2,
      ExtractionFailed: 1,
      Extracted: 5,
      Observed: 1,
      Validated: 5,
      InApproval: 5,
      Approved: 3,
      Rejected: 1,
    };
    const setStatus = (status: string) => {
      const { Invoices } = cds.entities('kpmg.demo.invoiceintake');
      return cds.run(UPDATE(Invoices).set({ status }).where({ ID: invoiceId }));
    };

    it('covers the 10 states of the lifecycle (spec 2.5)', () => {
      expect(Object.keys(expected)).toHaveLength(10);
    });

    it.each(Object.entries(expected))(
      'maps %s to criticality %i (state set through the persistence layer)',
      async (status, criticality) => {
        await setStatus(status);

        const res = await GET(`${base}/Invoices(${invoiceId})`, users.clerk);

        expect(res.data.status).toBe(status);
        expect(res.data.statusCriticality).toBe(criticality);
      },
    );

    it('is computed for every row of a list read', async () => {
      const res = await GET(`${base}/Invoices?$select=status,statusCriticality`, users.clerk);

      expect(res.data.value).toHaveLength(8);
      for (const row of res.data.value as { status: string; statusCriticality: number }[]) {
        expect(row.statusCriticality).toBe(expected[row.status]);
      }
    });

    it('can be used in $filter (it is a normal read element)', async () => {
      const res = await GET(
        `${base}/Invoices?$filter=statusCriticality eq 1&$select=status`,
        users.clerk,
      );

      expect(res.data.value.map((r: { status: string }) => r.status).sort()).toEqual([
        'Observed',
        'Rejected',
      ]);
    });

    it('is part of $metadata as Edm.Int32', async () => {
      const res = await GET(`${base}/$metadata`, users.clerk);

      expect(res.data).toMatch(/<Property Name="statusCriticality" Type="Edm\.Int32"/);
    });

    it('cannot be written by the client on creation', async () => {
      const res = await POST(`${base}/Invoices`, { statusCriticality: 3 }, users.clerk);

      expect(res.status).toBe(201);
      expect(res.data.statusCriticality).toBe(0);
    });

    it('cannot be written by the client on update', async () => {
      await PATCH(`${base}/Invoices(${invoiceId})`, { statusCriticality: 3 }, users.clerk);

      const res = await GET(`${base}/Invoices(${invoiceId})`, users.clerk);
      expect(res.data.statusCriticality).toBe(0);
    });

    it('follows the status when it changes', async () => {
      expect(
        (await GET(`${base}/Invoices(${invoiceId})`, users.clerk)).data.statusCriticality,
      ).toBe(0);

      await setStatus('Approved');

      expect(
        (await GET(`${base}/Invoices(${invoiceId})`, users.clerk)).data.statusCriticality,
      ).toBe(3);
    });
  });

  // Oversize tests go last and each one starts from its own attachment: after a 413 the server may close
  // the connection, so nothing here depends on the socket of a previous request.
  describe('size limit (10 MB)', () => {
    it('rejects a file of 10 MB + 1 byte with 413 ATTACHMENT_TOO_LARGE and a message with the limit', async () => {
      const id = await createAttachment();

      const err = await failure(
        putContent(id, bufferOfSize(MAX_ATTACHMENT_SIZE_BYTES + 1), 'application/pdf'),
      );

      expect(err.status).toBe(413);
      expect(err.code ?? err.message).toContain('ATTACHMENT_TOO_LARGE');
      expect(err.message).toContain(MESSAGE_EN.ATTACHMENT_TOO_LARGE);
    });

    it('answers the 413 message in Spanish with Accept-Language: es', async () => {
      const id = await createAttachment();

      const err = await failure(
        putContent(id, bufferOfSize(MAX_ATTACHMENT_SIZE_BYTES + 1), 'application/pdf', {
          'Accept-Language': 'es',
        }),
      );

      expect(err.status).toBe(413);
      expect(err.message).toContain('tamaño máximo permitido de 10 MB');
    });

    it('keeps the previously stored file and serves the next request after a 413', async () => {
      const id = await createAttachment();
      await putContent(id, minimalPdf(), 'application/pdf');

      await failure(putContent(id, bufferOfSize(MAX_ATTACHMENT_SIZE_BYTES + 1), 'application/pdf'));

      const row = await getAttachment(id);
      expect(row.fileSize).toBe(minimalPdf().length);
    });
  });
});
