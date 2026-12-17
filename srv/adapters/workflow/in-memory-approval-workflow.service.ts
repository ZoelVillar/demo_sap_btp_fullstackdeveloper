// Thin CAP wrapper of InMemoryApprovalWorkflow: `cds.requires.ApprovalWorkflow.impl` (profile `test`) points here
// (ADR-0012). The behaviour stays in the pure class.

import cds from '@sap/cds';
import type { ApprovalWorkflow, StartApprovalRequest } from '../../ports';
import { InMemoryApprovalWorkflow } from './in-memory-approval-workflow';

export default class InMemoryApprovalWorkflowService
  extends cds.Service
  implements ApprovalWorkflow
{
  private readonly delegate = new InMemoryApprovalWorkflow();

  startApproval(request: StartApprovalRequest): Promise<string> {
    return this.delegate.startApproval(request);
  }
}
