import {
  abacContext,
  evaluateAbac,
  hasRole,
  inProviderOrg,
  isOwner,
  type AbacContext,
  type AbacDecision,
  type AbacEnvironment,
  type AbacResource,
  type AbacRule,
} from './abac.ts'
import type { Principal } from '@ehim/contracts'

/**
 * Claims-domain ABAC policy registry.
 *
 * These rules formalize the authorization semantics that previously lived as
 * ad-hoc checks inside the intake/documents/investigations/workflows
 * services. Every rule carries a stable id that is returned in the decision
 * so denials can be audited and mapped to API error codes.
 *
 * Resource attribute vocabulary:
 *   ownerUserId    — user id of the record submitter (claims.userId)
 *   providerOrgId  — provider organisation the record belongs to
 *   status         — record status (e.g. document scan status)
 * Environment attributes:
 *   viewerProviderOrgId — provider org resolved for the requesting principal
 */

const SUBMIT_ROLES = ['POLICYHOLDER', 'PROVIDER_STAFF', 'AGENT', 'PLATFORM_ADMIN'] as const
const BROAD_STAFF_ROLES = [
  'AGENT',
  'UNDERWRITER',
  'CLAIMS_ANALYST',
  'PLATFORM_ADMIN',
] as const
// Union of SUBMIT_ROLES and BROAD_STAFF_ROLES — every staff/self role may read
// coverage-level claim summaries; finer scoping is applied per record.
const COVERAGE_READ_ROLES = [
  'POLICYHOLDER',
  'PROVIDER_STAFF',
  'AGENT',
  'UNDERWRITER',
  'CLAIMS_ANALYST',
  'PLATFORM_ADMIN',
] as const
const ADMIN_ROLES = ['PLATFORM_ADMIN'] as const
const REVIEW_ROLES = ['CLAIMS_ANALYST', 'PLATFORM_ADMIN'] as const
const INVESTIGATION_VIEW_ROLES = [
  'UNDERWRITER',
  'CLAIMS_ANALYST',
  'PLATFORM_ADMIN',
] as const
const INVESTIGATION_ACT_ROLES = ['CLAIMS_ANALYST', 'PLATFORM_ADMIN'] as const
const WORKFLOW_VIEW_ROLES = INVESTIGATION_VIEW_ROLES
const WORKFLOW_TRIGGER_ROLES = INVESTIGATION_ACT_ROLES
const DOCUMENT_UPLOAD_ROLES = SUBMIT_ROLES

// intake:view — read a claim or prior authorization record.
// Mirrors the previous canViewIntakeRecord semantics exactly.
const INTAKE_VIEW_RULES: readonly AbacRule[] = [
  {
    id: 'claims.intake.owner',
    effect: 'PERMIT',
    actions: ['intake:view'],
    when: isOwner,
    description: 'Record submitter may view their own intake record',
  },
  {
    id: 'claims.intake.staff',
    effect: 'PERMIT',
    actions: ['intake:view'],
    when: (context) => hasRole(context.subject.roles, BROAD_STAFF_ROLES),
    description: 'Broad staff roles may view any intake record',
  },
  {
    id: 'claims.intake.provider-org',
    effect: 'PERMIT',
    actions: ['intake:view'],
    when: inProviderOrg,
    description: 'Provider staff may view records belonging to their provider organisation',
  },
]

// intake reviewer actions (review/start, decide, adjudicate) on claims and
// prior authorizations. Ordered so failure reasons stay distinct:
// role gate first (FORBIDDEN), then separation of duties.
function reviewerRules(actions: readonly string[]): readonly AbacRule[] {
  return [
    {
      id: 'claims.review.role-required',
      effect: 'DENY',
      actions,
      when: (context) => !hasRole(context.subject.roles, REVIEW_ROLES),
      description: 'Only claims analysts and platform admins may perform reviewer actions',
    },
    {
      id: 'claims.review.separation-of-duties',
      effect: 'DENY',
      actions,
      when: isOwner,
      description: 'The submitter cannot review their own request',
    },
    {
      id: 'claims.review.permit',
      effect: 'PERMIT',
      actions,
      description: 'Reviewer role on a record submitted by someone else',
    },
  ]
}

const INTAKE_REVIEW_ACTIONS = [
  'intake:review-start',
  'intake:review-queue',
  'intake:decide',
  'intake:adjudicate',
] as const

// intake:submit — register claims and prior authorizations.
const INTAKE_SUBMIT_RULES: readonly AbacRule[] = [
  {
    id: 'claims.intake.submit.role-required',
    effect: 'DENY',
    actions: ['intake:submit'],
    when: (context) => !hasRole(context.subject.roles, SUBMIT_ROLES),
    description: 'Only members, provider staff, agents and admins may submit intake records',
  },
  {
    id: 'claims.intake.submit.permit',
    effect: 'PERMIT',
    actions: ['intake:submit'],
    description: 'Submitter role present',
  },
]

/** * Self-only viewers (policyholders without any staff/provider role) may only
 * read coverage summaries for coverages they own. The rule only fires when the
 * caller supplies an ownerUserId attribute, so a bare role check still passes.
 */
function selfOnlyNonOwner(context: AbacContext) {
  const selfOnly =
    context.subject.roles.includes('POLICYHOLDER') &&
    !hasRole(context.subject.roles, BROAD_STAFF_ROLES) &&
    !context.subject.roles.includes('PROVIDER_STAFF')
  return (
    selfOnly &&
    typeof context.resource.ownerUserId === 'string' &&
    context.resource.ownerUserId !== context.subject.subject
  )
}

// intake:coverage-read — plan terms and open-intake counts for a coverage.
const COVERAGE_READ_RULES: readonly AbacRule[] = [
  {
    id: 'claims.coverage-read.role-required',
    effect: 'DENY',
    actions: ['intake:coverage-read'],
    when: (context) => !hasRole(context.subject.roles, COVERAGE_READ_ROLES),
    description: 'Only recognized member or staff roles may read coverage claim summaries',
  },
  {
    id: 'claims.coverage-read.self-only-not-owner',
    effect: 'DENY',
    actions: ['intake:coverage-read'],
    when: selfOnlyNonOwner,
    description: 'Self-service viewers may only read their own coverage',
  },
  {
    id: 'claims.coverage-read.permit',
    effect: 'PERMIT',
    actions: ['intake:coverage-read'],
    description: 'Coverage read permitted for the principal',
  },
]

// document actions
const DOCUMENT_RULES: readonly AbacRule[] = [
  {
    id: 'claims.document.upload.role-required',
    effect: 'DENY',
    actions: ['document:upload'],
    when: (context) => !hasRole(context.subject.roles, DOCUMENT_UPLOAD_ROLES),
    description: 'Only members, provider staff, agents and admins may upload documents',
  },
  {
    id: 'claims.document.upload.permit',
    effect: 'PERMIT',
    actions: ['document:upload'],
  },
  {
    id: 'claims.document.content.quarantined',
    effect: 'DENY',
    actions: ['document:content'],
    when: (context) => context.resource.status === 'QUARANTINED',
    description: 'Quarantined documents are never served',
  },
  {
    id: 'claims.document.content.permit',
    effect: 'PERMIT',
    actions: ['document:content'],
    description: 'Non-quarantined document content is served to authorized viewers',
  },
  {
    id: 'claims.document.admin-override.role-required',
    effect: 'DENY',
    actions: ['document:admin-override'],
    when: (context) => !hasRole(context.subject.roles, ADMIN_ROLES),
    description: 'Only platform admins bypass subject-level document scoping',
  },
  {
    id: 'claims.document.admin-override.permit',
    effect: 'PERMIT',
    actions: ['document:admin-override'],
    description: 'Platform admin may read any stored document',
  },
  {
    id: 'claims.document.kyc-review.role-required',
    effect: 'DENY',
    actions: ['document:kyc-review'],
    when: (context) => !hasRole(context.subject.roles, ADMIN_ROLES),
    description: 'Only platform admins may review KYC uploads during approval',
  },
  {
    id: 'claims.document.kyc-review.permit',
    effect: 'PERMIT',
    actions: ['document:kyc-review'],
    description: 'Platform admin may list KYC documents for a registering user',
  },
]

const INVESTIGATION_RULES: readonly AbacRule[] = [
  {
    id: 'claims.investigation.view.role-required',
    effect: 'DENY',
    actions: ['investigation:view'],
    when: (context) => !hasRole(context.subject.roles, INVESTIGATION_VIEW_ROLES),
    description: 'Underwriters, claims analysts and admins may view investigations',
  },
  {
    id: 'claims.investigation.view.permit',
    effect: 'PERMIT',
    actions: ['investigation:view'],
  },
  {
    id: 'claims.investigation.act.role-required',
    effect: 'DENY',
    actions: ['investigation:act'],
    when: (context) => !hasRole(context.subject.roles, INVESTIGATION_ACT_ROLES),
    description: 'Only claims analysts and platform admins may act on investigations',
  },
  {
    id: 'claims.investigation.act.permit',
    effect: 'PERMIT',
    actions: ['investigation:act'],
  },
]

const WORKFLOW_RULES: readonly AbacRule[] = [
  {
    id: 'claims.workflow.view.role-required',
    effect: 'DENY',
    actions: ['workflow:view'],
    when: (context) => !hasRole(context.subject.roles, WORKFLOW_VIEW_ROLES),
    description: 'Underwriters, claims analysts and admins may view workflow runs',
  },
  {
    id: 'claims.workflow.view.permit',
    effect: 'PERMIT',
    actions: ['workflow:view'],
  },
  {
    id: 'claims.workflow.trigger.role-required',
    effect: 'DENY',
    actions: ['workflow:trigger'],
    when: (context) => !hasRole(context.subject.roles, WORKFLOW_TRIGGER_ROLES),
    description: 'Only claims analysts and platform admins may trigger workflows',
  },
  {
    id: 'claims.workflow.trigger.permit',
    effect: 'PERMIT',
    actions: ['workflow:trigger'],
  },
]

const CLAIMS_POLICIES: readonly AbacRule[] = [
  ...INTAKE_VIEW_RULES,
  ...INTAKE_SUBMIT_RULES,
  ...COVERAGE_READ_RULES,
  ...reviewerRules(INTAKE_REVIEW_ACTIONS),
  ...DOCUMENT_RULES,
  ...INVESTIGATION_RULES,
  ...WORKFLOW_RULES,
]

/** * Evaluates the claims-domain policy set for a principal/action/resource.
 * Convenience wrapper around evaluateAbac with the shared registry.
 */
export function authorizeClaims(
  principal: Principal,
  action: string,
  resource: AbacResource = {},
  environment: AbacEnvironment = {},
): AbacDecision {
  return evaluateAbac(
    CLAIMS_POLICIES,
    abacContext(principal, action, resource, environment),
  )
}
