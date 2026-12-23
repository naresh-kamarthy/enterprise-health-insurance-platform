import type { QuoteCoveredMember } from '@ehim/contracts'

export function resolveCoveredMember(members: QuoteCoveredMember[], memberRef: string) {
  return (
    members.find((member) => member.memberRef === memberRef) ??
    members.find((member) => member.relationship === 'SELF') ??
    members[0]
  )
}
