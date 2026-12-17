import cds from '@sap/cds';

// No custom logic in stage 1: plain CRUD over ApprovalRules and Parameters.
// Rule overlap validation, if needed, belongs to a later stage.
export class AdminService extends cds.ApplicationService {}
