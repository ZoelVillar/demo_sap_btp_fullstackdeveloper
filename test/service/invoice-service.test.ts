import cds from '@sap/cds';
import path from 'node:path';
import { failure, ids, newInvoice, users } from '../fixtures/service-helpers';

describe('InvoiceService (/odata/v4/invoice)', () => {
  const { GET, POST, PATCH, data } = cds.test(path.resolve(__dirname, '../..'));
  const base = '/odata/v4/invoice';

  beforeEach(() => data.reset());

  describe('authorization', () => {
    it('serves $metadata with status 200 to a clerk', async () => {
      const res = await GET(`${base}/$metadata`, users.clerk);
      expect(res.status).toBe(200);
      expect(res.data).toContain('Name="Invoices"');
    });

    it('rejects anonymous requests with 401', async () => {
      expect((await failure(GET(`${base}/Invoices`))).status).toBe(401);
    });

    it.each(['approver', 'approver2', 'senior', 'admin'] as const)(
      'rejects %s with 403',
      async user => {
        expect((await failure(GET(`${base}/Invoices`, users[user]))).status).toBe(403);
      },
    );

    it('exposes the 8 seed invoices to a clerk', async () => {
      const res = await GET(`${base}/Invoices`, users.clerk);
      expect(res.data.value).toHaveLength(8);
    });
  });

  describe('invoice creation', () => {
    it('creates an invoice with status Uploaded and currency ARS by default', async () => {
      const res = await POST(`${base}/Invoices`, newInvoice(), users.clerk);
      expect(res.status).toBe(201);
      expect(res.data.status).toBe('Uploaded');
      expect(res.data.currency).toBe('ARS');
    });

    it('ignores a status forced in the body (read-only field)', async () => {
      const res = await POST(`${base}/Invoices`, newInvoice({ status: 'Approved' }), users.clerk);
      expect(res.status).toBe(201);
      expect(res.data.status).toBe('Uploaded');
    });

    it('ignores a forced approvalLevel (read-only field)', async () => {
      const res = await POST(
        `${base}/Invoices`,
        newInvoice({ approvalLevel: 'AUTO' }),
        users.clerk,
      );
      expect(res.data.approvalLevel ?? null).toBeNull();
    });

    it('rejects a creation that repeats the duplicate key with 409 DUPLICATE_INVOICE', async () => {
      await POST(`${base}/Invoices`, newInvoice(), users.clerk);
      const err = await failure(POST(`${base}/Invoices`, newInvoice(), users.clerk));
      expect(err.status).toBe(409);
      expect(err.code ?? err.message).toContain('DUPLICATE_INVOICE');
    });

    it('rejects a duplicate of a seed invoice', async () => {
      const err = await failure(
        POST(
          `${base}/Invoices`,
          newInvoice({
            issuerTaxId: '30700010011',
            invoiceType: 'A',
            pointOfSale: '00001',
            invoiceNumber: '00000101',
          }),
          users.clerk,
        ),
      );
      expect(err.status).toBe(409);
    });

    it('accepts the same number when the voucher type differs (border)', async () => {
      await POST(`${base}/Invoices`, newInvoice(), users.clerk);
      const res = await POST(`${base}/Invoices`, newInvoice({ invoiceType: 'B' }), users.clerk);
      expect(res.status).toBe(201);
    });

    it('allows PATCHing an invoice keeping its own duplicate key', async () => {
      const created = await POST(`${base}/Invoices`, newInvoice(), users.clerk);
      const res = await PATCH(
        `${base}/Invoices(${created.data.ID})`,
        { issuerTaxId: '30799990001', invoiceNumber: '00009901', issuerName: 'Renombrada SA' },
        users.clerk,
      );
      expect(res.status).toBe(200);
      expect(res.data.issuerName).toBe('Renombrada SA');
    });

    it('rejects PATCHing an invoice onto the key of another one with 409', async () => {
      await POST(`${base}/Invoices`, newInvoice(), users.clerk);
      const other = await POST(
        `${base}/Invoices`,
        newInvoice({ invoiceNumber: '00009902' }),
        users.clerk,
      );
      const err = await failure(
        PATCH(`${base}/Invoices(${other.data.ID})`, { invoiceNumber: '00009901' }, users.clerk),
      );
      expect(err.status).toBe(409);
    });
  });

  describe('enum validation', () => {
    it('rejects an invalid invoiceType with 400', async () => {
      const err = await failure(
        POST(`${base}/Invoices`, newInvoice({ invoiceType: 'Z' }), users.clerk),
      );
      expect(err.status).toBe(400);
    });
  });

  describe('attachments', () => {
    it('creates an attachment with application/pdf', async () => {
      const res = await POST(
        `${base}/InvoiceAttachments`,
        {
          invoice_ID: ids.invoiceUploaded,
          fileName: 'factura.pdf',
          mediaType: 'application/pdf',
          fileSize: 1234,
        },
        users.clerk,
      );
      expect(res.status).toBe(201);
      expect(res.data.mediaType).toBe('application/pdf');
    });

    it.each(['image/png', 'image/jpeg'])('accepts %s', async mediaType => {
      const res = await POST(
        `${base}/InvoiceAttachments`,
        { invoice_ID: ids.invoiceUploaded, fileName: 'f.bin', mediaType, fileSize: 1 },
        users.clerk,
      );
      expect(res.status).toBe(201);
    });

    it.each(['text/plain', 'application/zip'])('rejects %s with 400', async mediaType => {
      const err = await failure(
        POST(
          `${base}/InvoiceAttachments`,
          { invoice_ID: ids.invoiceUploaded, fileName: 'f.bin', mediaType, fileSize: 1 },
          users.clerk,
        ),
      );
      expect(err.status).toBe(400);
    });
  });

  describe('read-only and related entities', () => {
    it('lists extraction results to a clerk', async () => {
      const res = await GET(`${base}/ExtractionResults`, users.clerk);
      expect(res.data.value).toHaveLength(4);
    });

    it('lists the invoice history to a clerk', async () => {
      const res = await GET(`${base}/InvoiceHistory`, users.clerk);
      expect(res.data.value).toHaveLength(4);
    });

    it('does not allow creating history entries (405)', async () => {
      const err = await failure(
        POST(
          `${base}/InvoiceHistory`,
          { invoice_ID: ids.invoiceUploaded, event: 'X' },
          users.clerk,
        ),
      );
      expect(err.status).toBe(405);
    });
  });

  describe('stub actions', () => {
    it.each(['process', 'confirmExtraction', 'retry'])(
      'answers 501 ACTION_NOT_IMPLEMENTED for %s',
      async action => {
        const err = await failure(
          POST(
            `${base}/Invoices(${ids.invoiceUploaded})/InvoiceService.${action}`,
            {},
            users.clerk,
          ),
        );
        expect(err.status).toBe(501);
        expect(err.code ?? err.message).toContain('ACTION_NOT_IMPLEMENTED');
      },
    );

    it('denies the actions to a non-clerk (403)', async () => {
      const err = await failure(
        POST(`${base}/Invoices(${ids.invoiceUploaded})/InvoiceService.process`, {}, users.approver),
      );
      expect(err.status).toBe(403);
    });
  });
});
