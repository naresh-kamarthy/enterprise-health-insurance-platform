/**
 * Minimal principal shape the engine needs. The full Principal contract
 * (@ehim/contracts) is structurally compatible — subject + roles.
 */
export interface AbacPrincipal {
  subject: string
  roles: readonly string[]
}

/**
 * Attribute-Based Access Control (ABAC) engine.
 *
 * Authorization is expressed as an ordered list of policy rules evaluated
 * against the subject (who is asking), the action (what they want to do),
 * the resource attributes (the record being accessed), and an environment
 * bag of request-scoped attributes resolved by the caller (e.g. the
 * requester's provider org id).
 *
 * Rules are evaluated in order and the FIRST matching rule decides. When no
 * rule matches, the decision defaults to deny — the engine is default-deny.
 * Ordering rules explicitly (rather than deny-first) lets callers preserve
 * distinct failure reasons, e.g. ROLE_REQUIRED vs SEPARATION_OF_DUTIES.
 */

export type AbacAttributeValue = string | number | boolean | null | undefined

export interface AbacSubject {
  /** Stable user id (JWT `sub`). */
  subject: string
  roles: readonly string[]
}

export type AbacResource = Record<string, AbacAttributeValue>
export type AbacEnvironment = Record<string, AbacAttributeValue>

export interface AbacContext {
  subject: AbacSubject
  action: string
  resource: AbacResource
  environment: AbacEnvironment
}

export interface AbacRule {
  /** Stable identifier used in decisions and audit output. */
  id: string
  effect: 'PERMIT' | 'DENY'
  /** Actions this rule applies to; '*' matches everything. */
  actions: readonly string[] | '*'
  /** Optional attribute predicate — the rule only matches when it returns true. */
  when?: ((context: AbacContext) => boolean) | undefined
  /** Human-readable justification surfaced in decision reasons. */
  description?: string | undefined
}

export interface AbacDecision {
  allowed: boolean
  /** Machine-stable reason code, e.g. 'ROLE_REQUIRED' or 'SEPARATION_OF_DUTIES'. */
  reason: string
  /** Id of the rule that produced the decision, when one matched. */
  ruleId?: string | undefined
  /** Human-readable explanation for logs and audit. */
  detail?: string | undefined
}

export function abacContext(
  principal: AbacPrincipal,
  action: string,
  resource: AbacResource = {},
  environment: AbacEnvironment = {},
): AbacContext {
  return {
    subject: { subject: principal.subject, roles: principal.roles },
    action,
    resource,
    environment,
  }
}

/** * Evaluates an ordered policy rule list. The first rule whose actions and
 * predicate match decides the outcome; unmatched requests are denied.
 */
export function evaluateAbac(
  rules: readonly AbacRule[],
  context: AbacContext,
): AbacDecision {
  for (const rule of rules) {
    const actionMatches =
      rule.actions === '*' || rule.actions.includes(context.action)
    if (!actionMatches) continue
    if (rule.when && !rule.when(context)) continue
    return {
      allowed: rule.effect === 'PERMIT',
      reason: rule.id,
      ruleId: rule.id,
      detail: rule.description,
    }
  }
  return { allowed: false, reason: 'DEFAULT_DENY', detail: 'No policy rule matched' }
}

// Shared attribute predicates ------------------------------------------------

export function hasRole(roles: readonly string[], required: readonly string[]) {
  return roles.some((role) => required.includes(role))
}

export function isOwner(context: AbacContext) {
  return (
    typeof context.resource.ownerUserId === 'string' &&
    context.resource.ownerUserId === context.subject.subject
  )
}

export function inProviderOrg(context: AbacContext) {
  const viewerOrg = context.environment.viewerProviderOrgId
  const recordOrg = context.resource.providerOrgId
  return (
    typeof viewerOrg === 'string' &&
    viewerOrg.length > 0 &&
    typeof recordOrg === 'string' &&
    recordOrg === viewerOrg
  )
}
