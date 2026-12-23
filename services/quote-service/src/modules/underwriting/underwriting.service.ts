import type {
  UnderwritingCase,
  UnderwritingCasesQuery,
  UnderwritingDecisionRequest,
  Principal,
} from '@ehim/contracts'
import { underwritingRepository } from './underwriting.container.ts'
import type { UnderwritingCaseRecord } from './underwriting.types.ts'

const READ_ROLES = ['UNDERWRITER', 'PLATFORM_ADMIN'] as const
const ACT_ROLES = ['UNDERWRITER', 'PLATFORM_ADMIN'] as const

function hasRole(principal: Principal, roles: readonly string[]) {
  return principal.roles.some((role) => roles.includes(role))
}

function toUnderwritingCaseResponse(record: UnderwritingCaseRecord): UnderwritingCase {
  return {
    id: record.id,
    quoteId: record.quoteId,
    memberId: record.memberId,
    userId: record.userId,
    agentId: record.agentId,
    memberName: record.memberName,
    productName: record.productName,
    agentName: record.agentName,
    productId: record.productId,
    planVersionId: record.planVersionId,
    planVersion: record.planVersion,
    coverageType: record.coverageType,
    members: record.members,
    totalPremiumPaise: record.totalPremiumPaise,
    currency: record.currency,
    status: record.status,
    assignedTo: record.assignedTo,
    assignedToName: record.assignedToName,
    rationale: record.rationale,
    decidedBy: record.decidedBy,
    decidedByName: record.decidedByName,
    decidedAt: record.decidedAt ? record.decidedAt.toISOString() : null,
    statusHistory: record.statusHistory.map((entry) => ({
      status: entry.status,
      changedAt: entry.changedAt.toISOString(),
      changedBy: entry.changedBy,
      changedByName: entry.changedByName ?? null,
      note: entry.note,
    })),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  }
}

type ListCasesResult =
  | { ok: true; cases: UnderwritingCase[] }
  | { ok: false; reason: 'FORBIDDEN' }

export async function listCases(
  principal: Principal,
  query: UnderwritingCasesQuery,
): Promise<ListCasesResult> {
  if (!hasRole(principal, READ_ROLES)) return { ok: false, reason: 'FORBIDDEN' }

  const records = await underwritingRepository.listCases({
    status: query.status,
    assignedTo: query.assignedToMe ? principal.subject : undefined,
    limit: query.limit,
  })
  return { ok: true, cases: records.map(toUnderwritingCaseResponse) }
}

export async function getCase(principal: Principal, caseId: string) {
  if (!hasRole(principal, READ_ROLES)) return { ok: false as const, reason: 'FORBIDDEN' as const }
  const record = await underwritingRepository.findCaseById(caseId)
  if (!record) return undefined
  return toUnderwritingCaseResponse(record)
}

type CaseActionResult =
  | { ok: true; underwritingCase: UnderwritingCase }
  | { ok: false; reason: 'FORBIDDEN' | 'NOT_FOUND' | 'INVALID_STATE' }

export async function startReview(principal: Principal, caseId: string): Promise<CaseActionResult> {
  if (!hasRole(principal, ACT_ROLES)) return { ok: false, reason: 'FORBIDDEN' }

  const existing = await underwritingRepository.findCaseById(caseId)
  if (!existing) return { ok: false, reason: 'NOT_FOUND' }
  if (existing.status !== 'PENDING') return { ok: false, reason: 'INVALID_STATE' }

  const updated = await underwritingRepository.startReview(
    caseId,
    principal.subject,
    principal.displayName,
    new Date(),
  )
  if (!updated) return { ok: false, reason: 'INVALID_STATE' }
  return { ok: true, underwritingCase: toUnderwritingCaseResponse(updated) }
}

export async function decideCase(
  principal: Principal,
  caseId: string,
  input: UnderwritingDecisionRequest,
): Promise<CaseActionResult> {
  if (!hasRole(principal, ACT_ROLES)) return { ok: false, reason: 'FORBIDDEN' }

  const existing = await underwritingRepository.findCaseById(caseId)
  if (!existing) return { ok: false, reason: 'NOT_FOUND' }
  if (existing.status !== 'UNDER_REVIEW') return { ok: false, reason: 'INVALID_STATE' }

  const updated = await underwritingRepository.decide(caseId, {
    decision: input.decision,
    decidedBy: principal.subject,
    decidedByName: principal.displayName,
    rationale: input.rationale,
    at: new Date(),
  })
  if (!updated) return { ok: false, reason: 'INVALID_STATE' }
  return { ok: true, underwritingCase: toUnderwritingCaseResponse(updated) }
}
