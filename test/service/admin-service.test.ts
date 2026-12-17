import cds from '@sap/cds';
import path from 'node:path';
import { failure, users } from '../fixtures/service-helpers';

describe('AdminService (/odata/v4/admin)', () => {
  const { GET, POST, PATCH, DELETE, data } = cds.test(path.resolve(__dirname, '../..'));
  const base = '/odata/v4/admin';

  beforeEach(() => data.reset());

  describe('authorization', () => {
    it('serves $metadata with 200 to admin', async () => {
      const res = await GET(`${base}/$metadata`, users.admin);
      expect(res.status).toBe(200);
      expect(res.data).toContain('Name="ApprovalRules"');
      expect(res.data).toContain('Name="Parameters"');
    });

    it('rejects anonymous requests with 401', async () => {
      expect((await failure(GET(`${base}/ApprovalRules`))).status).toBe(401);
    });

    it.each(['clerk', 'approver', 'approver2', 'senior'] as const)(
      'rejects reads from %s with 403',
      async user => {
        expect((await failure(GET(`${base}/ApprovalRules`, users[user]))).status).toBe(403);
      },
    );

    it.each(['clerk', 'approver'] as const)('rejects writes from %s with 403', async user => {
      const err = await failure(
        POST(
          `${base}/ApprovalRules`,
          { priority: 9, condition: 'AmountRange', level: 'AUTO' },
          users[user],
        ),
      );
      expect(err.status).toBe(403);
    });

    it('rejects parameter writes from clerk with 403', async () => {
      const err = await failure(POST(`${base}/Parameters`, { name: 'x', value: '1' }, users.clerk));
      expect(err.status).toBe(403);
    });
  });

  describe('seed data', () => {
    it('contains the 4 decision rules ordered by priority (spec 6.3)', async () => {
      const res = await GET(`${base}/ApprovalRules?$orderby=priority`, users.admin);
      const rules = res.data.value;
      expect(rules.map((r: { priority: number }) => r.priority)).toEqual([1, 2, 3, 4]);
      expect(rules.map((r: { level: string }) => r.level)).toEqual([
        'SENIOR',
        'AUTO',
        'AREA',
        'SENIOR',
      ]);
      expect(rules[0].condition).toBe('NewSupplier');
    });

    it('contains confidenceThreshold = 0.8', async () => {
      const res = await GET(`${base}/Parameters('confidenceThreshold')`, users.admin);
      expect(res.data.value).toBe('0.8');
    });
  });

  describe('ApprovalRules CRUD', () => {
    const rule = {
      priority: 10,
      condition: 'AmountRange',
      amountFrom: 1,
      amountTo: 100,
      level: 'AREA',
      validFrom: '2026-12-01',
    };

    it('creates, updates and deletes a rule', async () => {
      const created = await POST(`${base}/ApprovalRules`, rule, users.admin);
      expect(created.status).toBe(201);
      const id = created.data.ID;

      const updated = await PATCH(`${base}/ApprovalRules(${id})`, { level: 'SENIOR' }, users.admin);
      expect(updated.status).toBe(200);
      expect(updated.data.level).toBe('SENIOR');

      const deleted = await DELETE(`${base}/ApprovalRules(${id})`, users.admin);
      expect(deleted.status).toBe(204);
      expect((await failure(GET(`${base}/ApprovalRules(${id})`, users.admin))).status).toBe(404);
    });

    it('rejects an invalid condition with 400', async () => {
      const err = await failure(
        POST(`${base}/ApprovalRules`, { ...rule, condition: 'X' }, users.admin),
      );
      expect(err.status).toBe(400);
    });

    it('rejects an invalid level with 400', async () => {
      const err = await failure(
        POST(`${base}/ApprovalRules`, { ...rule, level: 'GOD' }, users.admin),
      );
      expect(err.status).toBe(400);
    });
  });

  describe('Parameters CRUD', () => {
    it('creates, updates and deletes a parameter', async () => {
      const created = await POST(
        `${base}/Parameters`,
        { name: 'demoParam', value: '1', description: 'Demo' },
        users.admin,
      );
      expect(created.status).toBe(201);

      const updated = await PATCH(`${base}/Parameters('demoParam')`, { value: '2' }, users.admin);
      expect(updated.data.value).toBe('2');

      const deleted = await DELETE(`${base}/Parameters('demoParam')`, users.admin);
      expect(deleted.status).toBe(204);
    });

    it('updates the confidence threshold', async () => {
      const res = await PATCH(
        `${base}/Parameters('confidenceThreshold')`,
        { value: '0.9' },
        users.admin,
      );
      expect(res.data.value).toBe('0.9');
    });
  });
});
