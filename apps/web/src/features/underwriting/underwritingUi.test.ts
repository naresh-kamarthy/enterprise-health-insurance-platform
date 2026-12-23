import { describe, expect, it } from 'vitest'
import type { UnderwritingCase } from '@ehim/contracts'
import { coveredMembersLabel, shortId, userLabel } from './underwritingUi'

describe('underwritingUi helpers', () => {
  it('shortId truncates long ids', () => {
    expect(shortId('abc')).toBe('abc')
    expect(shortId('x'.repeat(30))).toBe(`${'x'.repeat(10)}…`)
  })

  it('coveredMembersLabel joins up to two names then summarizes', () => {
    const item = (names: string[]) =>
      ({ members: names.map((fullName) => ({ fullName })) }) as unknown as UnderwritingCase
    expect(coveredMembersLabel(item(['A', 'B']))).toBe('A, B')
    expect(coveredMembersLabel(item(['A', 'B', 'C']))).toBe('A +2 more')
    expect(coveredMembersLabel(item(['A']))).toBe('A')
  })

  it('userLabel handles null, directory names, self and fallback', () => {
    const names = new Map([['usr_1', 'Alice']])
    expect(userLabel(null, 's')).toBe('—')
    expect(userLabel('usr_1', 's', names)).toBe('Alice')
    expect(userLabel('usr_2', 'usr_2')).toBe('You')
    expect(userLabel('usr_3', 'usr_2')).toBe('usr_3')
  })
})
