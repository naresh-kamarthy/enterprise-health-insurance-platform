import type { UnderwritingCaseStatus } from '@ehim/contracts'
import type { UnderwritingCase } from '@ehim/contracts'

export const UNDERWRITING_VIEW_ROLES = [
  'UNDERWRITER',
  'PLATFORM_ADMIN',
] as const
export const UNDERWRITING_ACT_ROLES = ['UNDERWRITER', 'PLATFORM_ADMIN'] as const

export const STATUS_OPTIONS: readonly (UnderwritingCaseStatus | '')[] = [
  '',
  'PENDING',
  'UNDER_REVIEW',
  'APPROVED',
  'DECLINED',
]

export function shortId(id: string) {
  return id.length > 14 ? `${id.slice(0, 10)}…` : id
}

export function coveredMembersLabel(item: UnderwritingCase) {
  const names = item.members.map((member) => member.fullName)
  if (names.length <= 2) return names.join(', ')
  return `${names[0]} +${names.length - 1} more`
}

export function userLabel(
  id: string | null,
  subject: string | undefined,
  names?: Map<string, string>,
) {
  if (!id) return '—'
  return names?.get(id) ?? (subject && id === subject ? 'You' : shortId(id))
}
