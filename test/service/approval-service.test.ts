import cds from '@sap/cds';
import path from 'node:path';
import { failure, ids, users } from '../fixtures/service-helpers';

describe('ApprovalService (/odata/v4/approval)', () => {
  const { GET, POST, data } = cds.test(path.resolve(__dirname, '../..'));
  const base = '/odata/v4/approval';
  const ID = (r: { data: { value: { ID: string }[] } }) => r.data.value.map(v => v.ID).sort();

  beforeEach(() => data.reset());

  describe('authorization', () => {
    it.each(['approver', 'approver2', 'senior'] as const)(
      'serves $metadata with 200 to %s',
      async user => {
        const res = await GET(`${base}/$metadata`, users[user]);
        expect(res.status).toBe(200);
        expect(res.data).toContain('Name="ApprovalTasks"');
      },
    );

    it('rejects anonymous requests with 401', async () => {
      expect((await failure(GET(`${base}/ApprovalTasks`))).status).toBe(401);
    });

    it.each(['clerk', 'admin'] as const)('rejects %s with 403', async user => {
      expect((await failure(GET(`${base}/ApprovalTasks`, users[user]))).status).toBe(403);
    });
  });

  describe('instance-based restriction on ApprovalTasks', () => {
    it('shows approver only their own task', async () => {
      expect(ID(await GET(`${base}/ApprovalTasks`, users.approver))).toEqual([ids.taskApprover]);
    });

    it('shows approver2 only their own task', async () => {
      expect(ID(await GET(`${base}/ApprovalTasks`, users.approver2))).toEqual([ids.taskApprover2]);
    });

    it('shows senior all three tasks', async () => {
      expect(ID(await GET(`${base}/ApprovalTasks`, users.senior))).toEqual(
        [ids.taskApprover, ids.taskSenior, ids.taskApprover2].sort(),
      );
    });

    it('does not let approver read the task of another approver by key', async () => {
      const err = await failure(GET(`${base}/ApprovalTasks(${ids.taskApprover2})`, users.approver));
      expect(err.status).toBe(404);
    });
  });

  describe('instance-based restriction on related Invoices', () => {
    it('shows approver only invoices with a task of theirs', async () => {
      const res = await GET(`${base}/Invoices`, users.approver);
      expect(ID(res)).toEqual([ids.invoiceInApprovalArea]);
    });

    it('shows approver2 only invoices with a task of theirs', async () => {
      const res = await GET(`${base}/Invoices`, users.approver2);
      expect(ID(res)).toEqual([ids.invoiceRejected]);
    });

    it('shows senior all invoices', async () => {
      const res = await GET(`${base}/Invoices`, users.senior);
      expect(res.data.value).toHaveLength(8);
    });

    it('does not allow creating invoices (405)', async () => {
      const err = await failure(POST(`${base}/Invoices`, { issuerName: 'X' }, users.senior));
      expect(err.status).toBe(405);
    });
  });

  describe('writes and actions', () => {
    it('does not allow creating tasks directly (405)', async () => {
      const err = await failure(
        POST(`${base}/ApprovalTasks`, { invoice_ID: ids.invoiceUploaded }, users.senior),
      );
      expect(err.status).toBe(405);
    });

    it.each(['approve', 'reject'])(
      'answers 501 ACTION_NOT_IMPLEMENTED for %s on own task',
      async a => {
        const err = await failure(
          POST(
            `${base}/ApprovalTasks(${ids.taskApprover})/ApprovalService.${a}`,
            { comment: 'ok' },
            users.approver,
          ),
        );
        expect(err.status).toBe(501);
        expect(err.code ?? err.message).toContain('ACTION_NOT_IMPLEMENTED');
      },
    );

    it.each(['approve', 'reject'])('answers 501 for senior on any task (%s)', async a => {
      const err = await failure(
        POST(
          `${base}/ApprovalTasks(${ids.taskApprover2})/ApprovalService.${a}`,
          { comment: 'ok' },
          users.senior,
        ),
      );
      expect(err.status).toBe(501);
    });

    it.each(['approve', 'reject'])('denies %s on a task of another approver with 403', async a => {
      const err = await failure(
        POST(
          `${base}/ApprovalTasks(${ids.taskApprover2})/ApprovalService.${a}`,
          { comment: 'nope' },
          users.approver,
        ),
      );
      expect(err.status).toBe(403);
    });
  });
  describe('regression: no data leaks through Invoices navigation', () => {
    const ownInvoice = ids.invoiceInApprovalArea;
    const foreignInvoice = ids.invoiceRejected; // task of approver2

    it.each(['approvalTasks', 'history', 'attachments', 'extractionResults', 'duplicateOf'])(
      'rejects $expand=%s on Invoices for an approver (400)',
      async nav => {
        const err = await failure(GET(`${base}/Invoices?$expand=${nav}`, users.approver));
        expect(err.status).toBe(400);
      },
    );

    it.each(['attachments', 'approvalTasks', 'history', 'extractionResults'])(
      'does not allow navigating Invoices(id)/%s as approver',
      async nav => {
        const err = await failure(GET(`${base}/Invoices(${ownInvoice})/${nav}`, users.approver));
        expect([400, 404]).toContain(err.status);
      },
    );

    it.each(['InvoiceAttachments', 'ExtractionResults', 'InvoiceHistory'])(
      'does not expose /%s in the approval service',
      async entity => {
        const err = await failure(GET(`${base}/${entity}`, users.approver));
        expect([404, 405]).toContain(err.status);
      },
    );

    it('does not expose those entities to the senior either', async () => {
      const err = await failure(GET(`${base}/InvoiceHistory`, users.senior));
      expect([404, 405]).toContain(err.status);
    });

    it('does not show other approvers tasks via ApprovalTasks?$expand=invoice', async () => {
      await cds.db.run(
        INSERT.into('kpmg.demo.invoiceintake.ApprovalTasks').entries({
          ID: 'e1000000-0000-4000-8000-0000000000ff',
          invoice_ID: ownInvoice,
          level: 'AREA',
          approver: 'approver2',
          status: 'Open',
        }),
      );
      const res = await GET(`${base}/ApprovalTasks?$expand=invoice`, users.approver);
      expect(ID(res)).toEqual([ids.taskApprover]);
      expect(res.data.value[0].invoice.ID).toBe(ownInvoice);
      expect(JSON.stringify(res.data)).not.toContain('approver2');
    });

    it('does not reveal a foreign task attached to an own invoice via Invoices(id)', async () => {
      await cds.db.run(
        INSERT.into('kpmg.demo.invoiceintake.ApprovalTasks').entries({
          ID: 'e1000000-0000-4000-8000-0000000000fe',
          invoice_ID: ownInvoice,
          level: 'AREA',
          approver: 'approver2',
          status: 'Open',
        }),
      );
      const res = await GET(`${base}/Invoices(${ownInvoice})`, users.approver);
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.data)).not.toContain('approver2');
      const err = await failure(
        GET(`${base}/Invoices(${ownInvoice})?$expand=approvalTasks`, users.approver),
      );
      expect(err.status).toBe(400);
    });

    it('answers 404 when an approver requests by key the invoice of another approver', async () => {
      const err = await failure(GET(`${base}/Invoices(${foreignInvoice})`, users.approver));
      expect(err.status).toBe(404);
    });

    it('lists all 8 invoices to the senior', async () => {
      const res = await GET(`${base}/Invoices`, users.senior);
      expect(res.data.value).toHaveLength(8);
    });
  });
});
