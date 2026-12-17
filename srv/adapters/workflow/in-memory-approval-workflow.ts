// Test implementation of the ApprovalWorkflow port (registered for profile `test` only; the development
// workflow is the entity-backed one of stage 6; spec 4.5, ADR-0006).
//
// Simulates: the SAP Build Process Automation API trigger (create a process instance from a `definitionId`
// and a `context`; the instance ID is a UUID).
// Respects: the input payload (definitionId + JSON context), the asynchronous call and the one-instance-
// per-call behaviour.
// Simplifies: the instance only lives in memory. There are no tasks, inbox or callback: the entity-backed
// workflow with the InvoiceApproved / InvoiceRejected events is stage 6 and will replace this class behind
// the same port. Any non-empty `definitionId` is accepted: the real BPA would answer 404 for a definition
// that is not deployed. Nothing is sent over the network.

import type { ApprovalWorkflow, StartApprovalRequest } from '../../ports';
import { sequentialId } from '../sequential-id';

/** What the engine would hold for a running instance; inspection helper for tests, not part of the port. */
export interface WorkflowInstance {
  instanceId: string;
  definitionId: string;
  context: Record<string, unknown>;
  status: 'RUNNING';
}

export class InMemoryApprovalWorkflow implements ApprovalWorkflow {
  private readonly instances = new Map<string, WorkflowInstance>();
  private sequence = 0;

  async startApproval(request: StartApprovalRequest): Promise<string> {
    const { definitionId, context } = request;
    if (typeof definitionId !== 'string' || definitionId.trim() === '') {
      throw new TypeError('definitionId must be a non-empty string');
    }
    if (typeof context !== 'object' || context === null || Array.isArray(context)) {
      throw new TypeError('context must be an object');
    }

    const instanceId = sequentialId(++this.sequence);
    this.instances.set(instanceId, {
      instanceId,
      definitionId,
      // Round trip through JSON, as the payload would travel over HTTP to BPA.
      context: JSON.parse(JSON.stringify(context)) as Record<string, unknown>,
      status: 'RUNNING',
    });
    return instanceId;
  }

  getInstance(instanceId: string): WorkflowInstance | undefined {
    return this.instances.get(instanceId);
  }
}
