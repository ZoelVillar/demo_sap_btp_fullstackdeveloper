// Port ApprovalWorkflow (spec 4.3, 7; ADR-0006): starts an approval process instance.
// Types only. The payload follows the SAP Build Process Automation API trigger
// (POST /workflow/rest/v1/workflow-instances with `definitionId` and `context`).
// The decision does not come back through this port: it returns as an InvoiceApproved / InvoiceRejected event.
// Implementations: local workflow in CAP (development, test), SAP Build Process Automation (production).

export interface StartApprovalRequest {
  /** Identifier of the process definition to instantiate, as deployed in BPA. */
  definitionId: string;
  /** Free-form, JSON-serializable data for the process. */
  context: Record<string, unknown>;
}

export interface ApprovalWorkflow {
  /**
   * Creates a process instance and returns its ID.
   * @throws TypeError when the request is malformed (a programming error, not a business condition).
   * @throws ProviderUnavailable when the workflow engine cannot be reached.
   */
  startApproval(request: StartApprovalRequest): Promise<string>;
}
