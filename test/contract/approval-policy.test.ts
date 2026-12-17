// ApprovalPolicy: the contract suites run against every local implementation. Specifics of the pure class
// (malformed rules, the example table) are in test/domain/rule-table-approval-policy.test.ts.

import cds from '@sap/cds';
import { exampleApprovalRules } from '../../srv/domain/approval/example-rules';
import { RuleTableApprovalPolicy } from '../../srv/domain/approval/rule-table-approval-policy';
import type { ApprovalPolicy } from '../../srv/ports';
import { freezeDate, projectRoot, resolvePort } from '../fixtures/cap-port';
import {
  runApprovalPolicyContract,
  runConfigurableApprovalPolicyContract,
} from './approval-policy.contract';

/** Any day inside the validity window of the example table (valid from 2026-01-01, no end). */
const CLOCK = () => new Date('2026-06-15T12:00:00.000Z');

describe('ApprovalPolicy implementations', () => {
  runApprovalPolicyContract(
    'RuleTableApprovalPolicy with the example table (pure class)',
    () => new RuleTableApprovalPolicy(exampleApprovalRules, CLOCK),
  );

  runConfigurableApprovalPolicyContract(
    'RuleTableApprovalPolicy (pure class)',
    // Without a time zone the third argument is undefined and the class falls back to its default (Buenos Aires).
    (rules, now, timeZone) => new RuleTableApprovalPolicy(rules, now, timeZone),
  );

  describe('resolved by CAP', () => {
    cds.test(projectRoot);

    // The wrapper reads the real clock and its rule table is fixed, so only the first suite applies to it,
    // with the date frozen to keep the run deterministic.
    let restoreClock: () => void;
    beforeEach(() => {
      restoreClock = freezeDate('2026-06-15T12:00:00.000Z');
    });
    afterEach(() => restoreClock());

    runApprovalPolicyContract(
      'cds.connect.to("ApprovalPolicy") (shared instance, date frozen)',
      () => resolvePort<ApprovalPolicy>('ApprovalPolicy'),
    );
  });
});
