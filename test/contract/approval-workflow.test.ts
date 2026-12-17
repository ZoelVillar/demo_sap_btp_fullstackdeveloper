// ApprovalWorkflow: the contract suite run against every local implementation, plus the behaviours that are
// specific to the in-memory test double.

import cds from '@sap/cds';
import { InMemoryApprovalWorkflow } from '../../srv/adapters/workflow/in-memory-approval-workflow';
import type { ApprovalWorkflow } from '../../srv/ports';
import { projectRoot, resolvePort } from '../fixtures/cap-port';
import { runApprovalWorkflowContract } from './approval-workflow.contract';

describe('ApprovalWorkflow implementations', () => {
  runApprovalWorkflowContract(
    'InMemoryApprovalWorkflow (pure class, fresh instance)',
    () => new InMemoryApprovalWorkflow(),
    {
      // The engine of the pure class can be inspected; the CAP wrapper hides its delegate on purpose.
      getInstance: (workflow, instanceId) =>
        (workflow as InMemoryApprovalWorkflow).getInstance(instanceId),
    },
  );

  describe('resolved by CAP', () => {
    cds.test(projectRoot);

    runApprovalWorkflowContract(
      'cds.connect.to("ApprovalWorkflow") under profile test (shared instance)',
      () => resolvePort<ApprovalWorkflow>('ApprovalWorkflow'),
    );
  });
});

describe('InMemoryApprovalWorkflow (test double specifics)', () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  it('issues UUID-shaped instance IDs, like BPA', async () => {
    const workflow = new InMemoryApprovalWorkflow();

    expect(await workflow.startApproval({ definitionId: 'p', context: {} })).toMatch(UUID);
  });

  it('is deterministic: fresh instances issue the same sequence of IDs', async () => {
    const a = new InMemoryApprovalWorkflow();
    const b = new InMemoryApprovalWorkflow();
    const request = { definitionId: 'p', context: {} };

    expect([await a.startApproval(request), await a.startApproval(request)]).toEqual([
      await b.startApproval(request),
      await b.startApproval(request),
    ]);
  });

  it('starts every instance RUNNING', async () => {
    const workflow = new InMemoryApprovalWorkflow();
    const instanceId = await workflow.startApproval({ definitionId: 'p', context: { a: 1 } });

    expect(workflow.getInstance(instanceId)).toEqual({
      instanceId,
      definitionId: 'p',
      context: { a: 1 },
      status: 'RUNNING',
    });
  });

  it('stores the context as it would arrive over HTTP (JSON round trip)', async () => {
    const workflow = new InMemoryApprovalWorkflow();
    const instanceId = await workflow.startApproval({
      definitionId: 'p',
      context: { kept: 'yes', dropped: undefined, when: new Date('2026-11-03T10:00:00.000Z') },
    });

    expect(workflow.getInstance(instanceId)?.context).toStrictEqual({
      kept: 'yes',
      when: '2026-11-03T10:00:00.000Z',
    });
  });

  it('does not keep the instance of a call that failed validation, and does not consume an ID', async () => {
    const workflow = new InMemoryApprovalWorkflow();
    await workflow.startApproval({ definitionId: '', context: {} }).catch(() => undefined);
    const firstIssued = await workflow.startApproval({ definitionId: 'p', context: {} });

    const fresh = await new InMemoryApprovalWorkflow().startApproval({
      definitionId: 'p',
      context: {},
    });
    expect(firstIssued).toBe(fresh);
  });

  it('keeps the instances of one engine invisible to another', async () => {
    const owner = new InMemoryApprovalWorkflow();
    const other = new InMemoryApprovalWorkflow();
    const instanceId = await owner.startApproval({ definitionId: 'p', context: {} });

    expect(owner.getInstance(instanceId)).toBeDefined();
    expect(other.getInstance(instanceId)).toBeUndefined();
  });
});
