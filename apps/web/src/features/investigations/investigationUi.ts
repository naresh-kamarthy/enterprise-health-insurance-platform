import type {
  InvestigationOutcome,
  InvestigationRecommendation,
  InvestigationSignalDisposition,
  InvestigationStatus,
  InvestigationSubjectType,
} from '@ehim/contracts'

export const INVESTIGATION_VIEW_ROLES = [
  'UNDERWRITER',
  'CLAIMS_ANALYST',
  'PLATFORM_ADMIN',
] as const
export const INVESTIGATION_ACT_ROLES = [
  'CLAIMS_ANALYST',
  'PLATFORM_ADMIN',
] as const

export const STATUS_OPTIONS: readonly (InvestigationStatus | '')[] = [
  '',
  'OPEN',
  'IN_PROGRESS',
  'FINDINGS_RECORDED',
  'CLOSED',
]
export const SUBJECT_OPTIONS: readonly (InvestigationSubjectType | '')[] = [
  '',
  'CLAIM',
  'PRIOR_AUTHORIZATION',
]
export const RECOMMENDATIONS: readonly InvestigationRecommendation[] = [
  'NONE',
  'REQUEST_MORE_EVIDENCE',
  'SUSPICIOUS_ACTIVITY',
  'ESCALATE',
  'CLEARED',
]
export const OUTCOMES: readonly InvestigationOutcome[] = ['CLEARED', 'ESCALATED', 'INCONCLUSIVE']
export const DISPOSITIONS: readonly InvestigationSignalDisposition[] = ['ACKNOWLEDGED', 'DISMISSED']

export function shortId(id: string) {
  return id.length > 14 ? `${id.slice(0, 10)}…` : id
}

export function actorLabel(
  id: string,
  viewerSubject: string | undefined,
  names?: Map<string, string>,
) {
  return names?.get(id) ?? (viewerSubject && id === viewerSubject ? 'You' : shortId(id))
}
