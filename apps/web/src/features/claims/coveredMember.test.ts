import { describe, expect, it } from 'vitest'
import { resolveCoveredMember } from './coveredMember'
import type { QuoteCoveredMember } from '@ehim/contracts'

const member = (memberRef: string, relationship: string) =>
  ({ memberRef, relationship }) as QuoteCoveredMember

describe('resolveCoveredMember', () => {
  const members = [member('dep_1', 'CHILD'), member('self', 'SELF'), member('dep_2', 'SPOUSE')]

  it('finds by memberRef first', () => {
    expect(resolveCoveredMember(members, 'dep_2')).toBe(members[2])
  })

  it('falls back to the SELF member, then the first member', () => {
    expect(resolveCoveredMember(members, 'missing')).toBe(members[1])
    const noSelf = [member('dep_1', 'CHILD'), member('dep_2', 'SPOUSE')]
    expect(resolveCoveredMember(noSelf, 'missing')).toBe(noSelf[0])
  })
})
