// Contract suite of the ApprovalWorkflow port (spec 4.3, 7; ADR-0006). The payload follows the SAP Build Process
// Automation API trigger: a `definitionId` and a JSON `context`; the answer is the instance ID.
//
// Receives the implementation through a factory and no concrete class is referenced. Looking inside the engine
// (to check what it kept) is not part of the port, so those tests only run when the caller provides an
// `inspector` for an implementation that can be inspected.

import type { ApprovalWorkflow, StartApprovalRequest } from '../../srv/ports';

export interface WorkflowInspector {
  /** What the engine holds for an instance; test doubles only. Undefined when the instance does not exist. */
  getInstance(
    workflow: ApprovalWorkflow,
    instanceId: string,
  ): { definitionId: string; context: unknown } | undefined;
}

const DEFINITION_ID = 'invoice-approval-process';

/** Context of an approval as the process definition would receive it (all values fictitious). */
function approvalContext(): Record<string, unknown> {
  return {
    invoiceId: 'b1000000-0000-4000-8000-000000000005',
    invoiceNumber: '0001-00000101',
    supplier: { taxNumber: '30700010011', name: 'Ferreteria Los Andes SA', isNew: false },
    totalAmount: '600000.00',
    currency: 'ARS',
    level: 'AREA',
    attachments: ['invoice-valid.pdf'],
    notes: null,
  };
}

const request = (overrides: Partial<StartApprovalRequest> = {}): StartApprovalRequest => ({
  definitionId: DEFINITION_ID,
  context: approvalContext(),
  ...overrides,
});

/** Deliberately wrong input, typed away: the port is called from JavaScript-shaped places too (queues, JSON). */
const wrong = (value: unknown): never => value as never;

export function runApprovalWorkflowContract(
  name: string,
  factory: () => ApprovalWorkflow | Promise<ApprovalWorkflow>,
  inspector?: WorkflowInspector,
): void {
  describe(`ApprovalWorkflow contract: ${name}`, () => {
    let workflow: ApprovalWorkflow;

    beforeEach(async () => {
      workflow = await factory();
    });

    describe('startApproval: valid request', () => {
      it('returns a non-empty instance ID', async () => {
        const instanceId = await workflow.startApproval(request());

        expect(typeof instanceId).toBe('string');
        expect(instanceId.length).toBeGreaterThan(0);
      });

      it('returns a different instance ID on every call, even for the same request', async () => {
        const same = request();
        const ids = [
          await workflow.startApproval(same),
          await workflow.startApproval(same),
          await workflow.startApproval(request()),
        ];

        expect(new Set(ids).size).toBe(3);
      });

      it('returns distinct instance IDs when many approvals start concurrently', async () => {
        const ids = await Promise.all(
          Array.from({ length: 25 }, (_, i) =>
            workflow.startApproval(request({ context: { invoiceId: `inv-${i}` } })),
          ),
        );

        expect(new Set(ids).size).toBe(25);
      });

      it('accepts an empty context', async () => {
        await expect(workflow.startApproval(request({ context: {} }))).resolves.toEqual(
          expect.any(String),
        );
      });

      it('accepts nested objects, arrays, numbers, booleans and null in the context', async () => {
        const context = {
          level: 'SENIOR',
          amounts: { net: 1000, vat: 210.5, total: '1210.50' },
          approvers: ['senior', 'approver'],
          urgent: false,
          comment: null,
        };

        await expect(workflow.startApproval(request({ context }))).resolves.toEqual(
          expect.any(String),
        );
      });

      it('does not modify the request it receives', async () => {
        const original = request();
        const copy = structuredClone(original);

        await workflow.startApproval(original);

        expect(original).toEqual(copy);
      });

      it('accepts different process definitions', async () => {
        const a = await workflow.startApproval(request({ definitionId: 'process-a' }));
        const b = await workflow.startApproval(request({ definitionId: 'process-b' }));

        expect(a).not.toBe(b);
      });
    });

    describe('startApproval: malformed request (programming error, TypeError)', () => {
      it.each([
        ['empty', ''],
        ['blank', '   '],
        ['a number', 42],
        ['null', null],
        ['undefined', undefined],
        ['an object', { id: DEFINITION_ID }],
      ])('rejects a definitionId that is %s', async (_label, definitionId) => {
        await expect(
          workflow.startApproval(request({ definitionId: wrong(definitionId) })),
        ).rejects.toThrow(TypeError);
      });

      it.each([
        ['null', null],
        ['undefined', undefined],
        ['an array', [1, 2, 3]],
        ['a string', '{"invoiceId":"x"}'],
        ['a number', 7],
      ])('rejects a context that is %s', async (_label, context) => {
        await expect(workflow.startApproval(request({ context: wrong(context) }))).rejects.toThrow(
          TypeError,
        );
      });

      it.each([
        ['null', null],
        ['undefined', undefined],
      ])('rejects a request that is %s', async (_label, value) => {
        await expect(workflow.startApproval(wrong(value))).rejects.toThrow(TypeError);
      });

      it('rejects a context that cannot be serialized to JSON (circular reference)', async () => {
        const circular: Record<string, unknown> = { invoiceId: 'x' };
        circular.self = circular;

        await expect(workflow.startApproval(request({ context: circular }))).rejects.toThrow(
          TypeError,
        );
      });

      it('rejects a context that cannot be serialized to JSON (BigInt)', async () => {
        await expect(
          workflow.startApproval(request({ context: { amountInCents: 10n } })),
        ).rejects.toThrow(TypeError);
      });

      it('reports the problem as a TypeError, not as a domain error', async () => {
        const error = await workflow.startApproval(request({ definitionId: '' })).catch(e => e);

        expect(error).toBeInstanceOf(TypeError);
        expect(error).not.toHaveProperty('code');
      });

      it('does not let a rejected request break the following ones', async () => {
        await workflow.startApproval(request({ definitionId: '' })).catch(() => undefined);

        await expect(workflow.startApproval(request())).resolves.toEqual(expect.any(String));
      });
    });

    if (inspector) {
      describe('startApproval: what the engine keeps (inspectable implementations)', () => {
        it('keeps the definitionId and the context it was given', async () => {
          const req = request({ definitionId: 'process-xyz' });
          const instanceId = await workflow.startApproval(req);

          const instance = inspector.getInstance(workflow, instanceId);
          expect(instance?.definitionId).toBe('process-xyz');
          expect(instance?.context).toEqual(approvalContext());
        });

        it('does not share the context by reference with the caller', async () => {
          const req = request();
          const instanceId = await workflow.startApproval(req);
          const stored = inspector.getInstance(workflow, instanceId);

          expect(stored?.context).not.toBe(req.context);
          expect((stored?.context as Record<string, unknown>).supplier).not.toBe(
            req.context.supplier,
          );
        });

        it('is not affected by changes the caller makes to its context afterwards', async () => {
          const req = request();
          const instanceId = await workflow.startApproval(req);

          req.context.totalAmount = '0.01';
          (req.context.supplier as Record<string, unknown>).name = 'tampered';
          (req.context.attachments as string[]).push('tampered.pdf');

          expect(inspector.getInstance(workflow, instanceId)?.context).toEqual(approvalContext());
        });

        it('keeps each instance apart: one context per instance ID', async () => {
          const first = await workflow.startApproval(request({ context: { invoiceId: 'first' } }));
          const second = await workflow.startApproval(
            request({ context: { invoiceId: 'second' } }),
          );

          expect(inspector.getInstance(workflow, first)?.context).toEqual({ invoiceId: 'first' });
          expect(inspector.getInstance(workflow, second)?.context).toEqual({ invoiceId: 'second' });
        });

        it('knows the instances it issued and nothing else', async () => {
          const before = await workflow.startApproval(request());
          await workflow.startApproval(request({ definitionId: '' })).catch(() => undefined);
          const after = await workflow.startApproval(request());

          expect(inspector.getInstance(workflow, before)).toBeDefined();
          expect(inspector.getInstance(workflow, after)).toBeDefined();
          expect(inspector.getInstance(workflow, 'never-issued')).toBeUndefined();
        });
      });
    }
  });
}
