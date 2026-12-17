// Review fixes of stage 3 (spec 2.4, security rules): mediaType outside the enum
// (application/pdf, image/png, image/jpeg) never reaches the store, on every write path.
// Local profile `test` only; fictitious files; no network.

import cds from '@sap/cds';
import path from 'node:path';
import { minimalPdf } from '../fixtures/attachment-files';
import { ids, newInvoice, users } from '../fixtures/service-helpers';

/** Awaits a request expected to fail; also returns the codes of `error.details` (MULTIPLE_ERRORS). */
async function failure(
  request: Promise<unknown>,
): Promise<{ status: number; code?: string; message?: string; details?: string[] }> {
  try {
    await request;
  } catch (e) {
    const r = (
      e as {
        response?: {
          status: number;
          data?: { error?: { code?: string; message?: string; details?: { code?: string }[] } };
        };
      }
    ).response;
    return {
      status: r?.status ?? -1,
      code: r?.data?.error?.code,
      message: r?.data?.error?.message,
      details: (r?.data?.error?.details ?? []).map(d => String(d.code)),
    };
  }
  throw new Error('Expected the request to fail but it succeeded');
}

const BAD_TYPES = ['text/html', 'Application/PDF', 'application/pdf; charset=utf-8'];

describe('InvoiceService attachment mediaType enum', () => {
  const { GET, POST, PUT, PATCH, data } = cds.test(path.resolve(__dirname, '../..'));
  const base = '/odata/v4/invoice';
  const invoiceId = ids.invoiceUploaded;

  beforeEach(() => data.reset());

  const countAttachments = async () =>
    (await GET(`${base}/InvoiceAttachments?$count=true&$top=0`, users.clerk)).data[
      '@odata.count'
    ] as number;

  const createValid = async (): Promise<string> => {
    const res = await POST(
      `${base}/Invoices(${invoiceId})/attachments`,
      { fileName: 'factura.pdf', mediaType: 'application/pdf' },
      users.clerk,
    );
    return res.data.ID as string;
  };

  /**
   * 400 with ASSERT_ENUM. A value longer than the String(20) of DocumentMediaType also breaks the length
   * assertion, so the runtime answers MULTIPLE_ERRORS and ASSERT_ENUM travels in `details`.
   */
  const expectEnumError = (err: { status: number; code?: string; details?: string[] }) => {
    expect(err.status).toBe(400);
    expect([err.code, ...(err.details ?? [])]).toContain('ASSERT_ENUM');
  };

  describe('POST', () => {
    it.each(BAD_TYPES)('rejects POST /InvoiceAttachments with %s (400 ASSERT_ENUM)', async type => {
      const err = await failure(
        POST(
          `${base}/InvoiceAttachments`,
          { invoice_ID: invoiceId, fileName: 'f', mediaType: type },
          users.clerk,
        ),
      );

      expectEnumError(err);
      expect(await countAttachments()).toBe(0);
    });

    it.each(BAD_TYPES)(
      'rejects POST Invoices(id)/attachments with %s (400 ASSERT_ENUM)',
      async type => {
        const err = await failure(
          POST(
            `${base}/Invoices(${invoiceId})/attachments`,
            { fileName: 'f', mediaType: type },
            users.clerk,
          ),
        );

        expectEnumError(err);
        expect(await countAttachments()).toBe(0);
      },
    );

    it.each(['application/pdf', 'image/png', 'image/jpeg'])(
      'accepts the allowed type %s (border of the enum)',
      async type => {
        const res = await POST(
          `${base}/Invoices(${invoiceId})/attachments`,
          { fileName: 'f', mediaType: type },
          users.clerk,
        );

        expect(res.status).toBe(201);
      },
    );
  });

  describe('PATCH', () => {
    it.each(BAD_TYPES)(
      'rejects PATCH InvoiceAttachments(id) with %s and keeps the stored type',
      async type => {
        const id = await createValid();

        const err = await failure(
          PATCH(`${base}/InvoiceAttachments(${id})`, { mediaType: type }, users.clerk),
        );

        expectEnumError(err);
        const row = (await GET(`${base}/InvoiceAttachments(${id})`, users.clerk)).data;
        expect(row.mediaType).toBe('application/pdf');
      },
    );

    it('documents the known residual: PATCH mediaType null is accepted', async () => {
      // KNOWN RESIDUAL, not exploitable: the enum does not reject null, so a clerk can clear the
      // declared type of a row that has no content yet. The row ends up with neither type nor
      // content; it can not be downloaded and any later PUT must declare an allowed type again
      // (415 otherwise). No disallowed type or bytes are stored, so no security rule is bypassed.
      // If this is ever hardened (e.g. @mandatory), update this test deliberately.
      const id = await createValid();

      const res = await PATCH(
        `${base}/InvoiceAttachments(${id})`,
        { mediaType: null },
        users.clerk,
      );

      expect(res.status).toBe(200);
      const row = (await GET(`${base}/InvoiceAttachments(${id})`, users.clerk)).data;
      expect(row.mediaType ?? null).toBeNull();
      expect(row.fileSize ?? null).toBeNull();
    });

    it('after a null mediaType a PUT with a disallowed Content-Type is still refused', async () => {
      const id = await createValid();
      await PATCH(`${base}/InvoiceAttachments(${id})`, { mediaType: null }, users.clerk);

      const err = await failure(
        PUT(`${base}/InvoiceAttachments(${id})/content`, minimalPdf(), {
          ...users.clerk,
          headers: { 'Content-Type': 'text/html' },
        }),
      );

      expect(err.status).toBe(415);
    });
  });

  describe('deep insert and deep update through Invoices', () => {
    it.each(BAD_TYPES)(
      'rejects POST Invoices with a nested attachment of type %s and creates nothing',
      async type => {
        const invoices = (await GET(`${base}/Invoices?$count=true&$top=0`, users.clerk)).data[
          '@odata.count'
        ];

        const err = await failure(
          POST(
            `${base}/Invoices`,
            newInvoice({ attachments: [{ fileName: 'f', mediaType: type }] }),
            users.clerk,
          ),
        );

        expectEnumError(err);
        expect(await countAttachments()).toBe(0);
        expect(
          (await GET(`${base}/Invoices?$count=true&$top=0`, users.clerk)).data['@odata.count'],
        ).toBe(invoices);
      },
    );

    it.each(BAD_TYPES)(
      'rejects PATCH Invoices(id) with a nested attachment of type %s and creates nothing',
      async type => {
        const err = await failure(
          PATCH(
            `${base}/Invoices(${invoiceId})`,
            { attachments: [{ fileName: 'f', mediaType: type }] },
            users.clerk,
          ),
        );

        expectEnumError(err);
        expect(await countAttachments()).toBe(0);
      },
    );
  });

  describe('PUT .../content', () => {
    it.each([
      ['with a body', minimalPdf()],
      ['with an empty body', Buffer.alloc(0)],
    ])('rejects Content-Type text/html %s with 415', async (_label, bytes) => {
      const id = await createValid();

      const err = await failure(
        PUT(`${base}/InvoiceAttachments(${id})/content`, bytes, {
          ...users.clerk,
          headers: { 'Content-Type': 'text/html' },
        }),
      );

      expect(err.status).toBe(415);
      expect(err.code ?? err.message).toContain('ATTACHMENT_TYPE_NOT_ALLOWED');
      const row = (await GET(`${base}/InvoiceAttachments(${id})`, users.clerk)).data;
      expect(row.fileSize ?? null).toBeNull();
      expect(row.mediaType).toBe('application/pdf');
    });
  });
});
