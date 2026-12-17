// Thin CAP wrapper of the domain's RuleTableApprovalPolicy: `cds.requires.ApprovalPolicy.impl` points here
// (ADR-0012). It lives in services/ and not in adapters/ because the policy is domain logic, and adapters must
// not import from domain (services -> domain -> ports <- adapters). It is NOT an OData service: it has no CDS
// definition and is not served over HTTP; the `.service.ts` suffix follows the convention of the port wrappers.
// The rule table is the example one of spec 6.3 until stage 6 loads it from the ApprovalRules entity.

import cds from '@sap/cds';
import type {
  ApprovalInvoice,
  ApprovalLevel,
  ApprovalPolicy,
  ApprovalSupplierInfo,
} from '../ports';
import { exampleApprovalRules } from '../domain/approval/example-rules';
import { RuleTableApprovalPolicy } from '../domain/approval/rule-table-approval-policy';

export default class ApprovalPolicyService extends cds.Service implements ApprovalPolicy {
  private readonly delegate = new RuleTableApprovalPolicy(exampleApprovalRules);

  determineLevel(invoice: ApprovalInvoice, supplier: ApprovalSupplierInfo): Promise<ApprovalLevel> {
    return this.delegate.determineLevel(invoice, supplier);
  }
}
