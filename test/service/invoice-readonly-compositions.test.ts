// Review fixes of stage 3 (spec 6.2, 8.1): the clerk cannot write approval tasks or history,
// neither directly (@readonly, 405) nor deep through Invoices (handler, 400 NESTED_ENTITY_READ_ONLY).
// Local profile `test` only; fictitious data; no network.

import cds from '@sap/cds';
import path from 'node:path';
import { failure, ids, newInvoice, users } from '../fixtures/service-helpers';

type Row = Record<string, unknown>;

describe('InvoiceService read-only compositions (approvalTasks, history)', () => {
  const { GET, POST, PATCH, DELETE, data } = cds.test(path.resolve(__dirname, '../..'));
  const base = '/odata/v4/invoice';
  // Invoice 5 has one open task (e1...01) and two history rows; invoice 8 has a decided task.
  const invoiceWithTask = ids.invoiceInApprovalArea;
  const historyInvoice5 = 'c1000000-0000-4000-8000-000000000003'; // InApproval / ApprovalRequested

  beforeEach(() => data.reset());

  const count = async (entity: string) =>
    (await GET(`${base}/${entity}?$count=true&$top=0`, users.clerk)).data['@odata.count'] as number;

  const snapshot = async () => ({
    tasks: (await GET(`${base}/ApprovalTasks?$orderby=ID`, users.clerk)).data.value as Row[],
    history: (await GET(`${base}/InvoiceHistory?$orderby=ID`, users.clerk)).data.value as Row[],
  });

  describe('direct writes on ApprovalTasks are refused (@readonly)', () => {
    it('rejects POST /ApprovalTasks with 405', async () => {
      const err = await failure(
        POST(`${base}/ApprovalTasks`, { invoice_ID: invoiceWithTask, level: 'AREA' }, users.clerk),
      );

      expect(err.status).toBe(405);
      expect(await count('ApprovalTasks')).toBe(3);
    });

    it('rejects POST Invoices(id)/approvalTasks with 405', async () => {
      const err = await failure(
        POST(
          `${base}/Invoices(${invoiceWithTask})/approvalTasks`,
          { level: 'SENIOR' },
          users.clerk,
        ),
      );

      expect(err.status).toBe(405);
      expect(await count('ApprovalTasks')).toBe(3);
    });

    it('rejects PATCH ApprovalTasks(id) with 405 and keeps the comment', async () => {
      const before = (await GET(`${base}/ApprovalTasks(${ids.taskApprover})`, users.clerk)).data;

      const err = await failure(
        PATCH(`${base}/ApprovalTasks(${ids.taskApprover})`, { comment: 'forged' }, users.clerk),
      );

      expect(err.status).toBe(405);
      const after = (await GET(`${base}/ApprovalTasks(${ids.taskApprover})`, users.clerk)).data;
      expect(after.comment).toEqual(before.comment);
    });

    it('rejects DELETE ApprovalTasks(id) with 405 and keeps the task', async () => {
      const err = await failure(DELETE(`${base}/ApprovalTasks(${ids.taskApprover})`, users.clerk));

      expect(err.status).toBe(405);
      expect(await count('ApprovalTasks')).toBe(3);
    });
  });

  describe('deep insert through Invoices is refused', () => {
    it.each([
      ['approvalTasks', [{ level: 'SENIOR', approver: 'senior', status: 'Open' }]],
      ['approvalTasks', []],
      ['history', [{ status: 'Approved', event: 'InvoiceApproved', user: 'clerk' }]],
      ['history', []],
    ])(
      'rejects POST Invoices with %s=%j with 400 NESTED_ENTITY_READ_ONLY and creates nothing',
      async (composition, rows) => {
        const invoices = await count('Invoices');
        const before = await snapshot();

        const err = await failure(
          POST(`${base}/Invoices`, newInvoice({ [composition]: rows }), users.clerk),
        );

        expect(err.status).toBe(400);
        expect(err.code ?? err.message).toContain('NESTED_ENTITY_READ_ONLY');
        expect(await count('Invoices')).toBe(invoices);
        expect(await snapshot()).toEqual(before);
      },
    );

    it('rejects a payload that carries both compositions', async () => {
      const err = await failure(
        POST(
          `${base}/Invoices`,
          newInvoice({ approvalTasks: [{ level: 'AREA' }], history: [{ event: 'X' }] }),
          users.clerk,
        ),
      );

      expect(err.status).toBe(400);
      expect(err.code ?? err.message).toContain('NESTED_ENTITY_READ_ONLY');
    });
  });

  describe('deep update through Invoices is refused', () => {
    it('rejects changing the comment of a task through approvalTasks and keeps it unchanged', async () => {
      const before = await snapshot();

      const err = await failure(
        PATCH(
          `${base}/Invoices(${invoiceWithTask})`,
          { approvalTasks: [{ ID: ids.taskApprover, comment: 'forged comment' }] },
          users.clerk,
        ),
      );

      expect(err.status).toBe(400);
      expect(err.code ?? err.message).toContain('NESTED_ENTITY_READ_ONLY');
      expect(await snapshot()).toEqual(before);
      const task = (await GET(`${base}/ApprovalTasks(${ids.taskApprover})`, users.clerk)).data;
      expect(task.comment ?? null).toBeNull();
    });

    it('rejects changing the status of a history row through history and keeps it unchanged', async () => {
      const before = await snapshot();

      const err = await failure(
        PATCH(
          `${base}/Invoices(${invoiceWithTask})`,
          { history: [{ ID: historyInvoice5, status: 'Approved' }] },
          users.clerk,
        ),
      );

      expect(err.status).toBe(400);
      expect(err.code ?? err.message).toContain('NESTED_ENTITY_READ_ONLY');
      expect(await snapshot()).toEqual(before);
      const rows = (await GET(`${base}/InvoiceHistory(${historyInvoice5})`, users.clerk)).data;
      expect(rows.status).toBe('InApproval');
    });

    it.each(['approvalTasks', 'history'])(
      'rejects an empty %s array (it would wipe the children) and keeps them',
      async composition => {
        const before = await snapshot();

        const err = await failure(
          PATCH(`${base}/Invoices(${invoiceWithTask})`, { [composition]: [] }, users.clerk),
        );

        expect(err.status).toBe(400);
        expect(err.code ?? err.message).toContain('NESTED_ENTITY_READ_ONLY');
        expect(await snapshot()).toEqual(before);
      },
    );

    it('does not apply the other fields of a rejected PATCH', async () => {
      const err = await failure(
        PATCH(
          `${base}/Invoices(${invoiceWithTask})`,
          { issuerName: 'Nombre Cambiado SA', approvalTasks: [] },
          users.clerk,
        ),
      );

      expect(err.status).toBe(400);
      const invoice = (await GET(`${base}/Invoices(${invoiceWithTask})`, users.clerk)).data;
      expect(invoice.issuerName).not.toBe('Nombre Cambiado SA');
    });
  });

  describe('no regression on reads and plain writes', () => {
    it('lists the approval tasks to a clerk', async () => {
      const res = await GET(`${base}/ApprovalTasks`, users.clerk);

      expect(res.status).toBe(200);
      expect(res.data.value.map((t: Row) => t.ID).sort()).toEqual(
        [ids.taskApprover, ids.taskSenior, ids.taskApprover2].sort(),
      );
    });

    it('reads one task by key', async () => {
      const res = await GET(`${base}/ApprovalTasks(${ids.taskApprover})`, users.clerk);

      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ ID: ids.taskApprover, level: 'AREA', status: 'Open' });
    });

    it('navigates Invoices(id)/approvalTasks', async () => {
      const res = await GET(`${base}/Invoices(${invoiceWithTask})/approvalTasks`, users.clerk);

      expect(res.status).toBe(200);
      expect(res.data.value.map((t: Row) => t.ID)).toEqual([ids.taskApprover]);
    });

    it('expands approvalTasks and history on the invoice', async () => {
      const res = await GET(
        `${base}/Invoices(${invoiceWithTask})?$expand=approvalTasks,history`,
        users.clerk,
      );

      expect(res.status).toBe(200);
      expect(res.data.approvalTasks.map((t: Row) => t.ID)).toEqual([ids.taskApprover]);
      expect(res.data.history).toHaveLength(2);
    });

    it('keeps $metadata exposing ApprovalTasks and the navigation property', async () => {
      const res = await GET(`${base}/$metadata`, users.clerk);

      expect(res.data).toContain('Name="ApprovalTasks"');
      expect(res.data).toContain('Name="approvalTasks"');
    });

    it('still lets a clerk PATCH a plain field of an invoice without compositions', async () => {
      const res = await PATCH(
        `${base}/Invoices(${ids.invoiceUploaded})`,
        { issuerName: 'Proveedor Renombrado SA' },
        users.clerk,
      );

      expect(res.status).toBe(200);
      expect(res.data.issuerName).toBe('Proveedor Renombrado SA');
    });

    it('still creates an invoice without compositions with 201', async () => {
      const res = await POST(`${base}/Invoices`, newInvoice(), users.clerk);

      expect(res.status).toBe(201);
      expect(res.data.status).toBe('Uploaded');
    });

    it('still creates an invoice with nested attachments (the allowed composition)', async () => {
      const res = await POST(
        `${base}/Invoices`,
        newInvoice({ attachments: [{ fileName: 'f.pdf', mediaType: 'application/pdf' }] }),
        users.clerk,
      );

      expect(res.status).toBe(201);
    });
  });

  describe('NESTED_ENTITY_READ_ONLY message follows Accept-Language', () => {
    const post = (composition: string, headers: Record<string, string> = {}) =>
      failure(
        POST(`${base}/Invoices`, newInvoice({ [composition]: [] }), { ...users.clerk, headers }),
      );

    it.each(['approvalTasks', 'history'])(
      'answers in English by default and names %s',
      async composition => {
        const err = await post(composition);

        expect(err.message).toContain(`'${composition}' cannot be created or changed`);
        expect(err.message).not.toContain('no se puede');
      },
    );

    it.each(['approvalTasks', 'history'])(
      'answers in Spanish with Accept-Language: es and names %s',
      async composition => {
        const err = await post(composition, { 'Accept-Language': 'es' });

        expect(err.message).toContain(`'${composition}' no se puede crear ni modificar`);
      },
    );

    it('answers in English with Accept-Language: en', async () => {
      const err = await post('history', { 'Accept-Language': 'en' });

      expect(err.message).toContain("'history' cannot be created or changed");
    });
  });
});
