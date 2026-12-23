import { describe, expect, it } from 'vitest'
import { actorLabel, OUTCOMES, RECOMMENDATIONS, shortId } from './investigationUi'

describe('investigationUi helpers', () => {
  it('shortId truncates long ids', () => {
    expect(shortId('short')).toBe('short')
    expect(shortId('a'.repeat(20))).toBe(`${'a'.repeat(10)}…`)
  })

  it('actorLabel prefers directory names, then You, then short id', () => {
    const names = new Map([['usr_1', 'Alice']])
    expect(actorLabel('usr_1', 'usr_2', names)).toBe('Alice')
    expect(actorLabel('usr_2', 'usr_2')).toBe('You')
    expect(actorLabel('usr_3', 'usr_2')).toBe(shortId('usr_3'))
    expect(actorLabel('usr_4', undefined)).toBe('usr_4')
  })

  it('exposes the option constants', () => {
    expect(RECOMMENDATIONS).toContain('ESCALATE')
    expect(OUTCOMES).toEqual(['CLEARED', 'ESCALATED', 'INCONCLUSIVE'])
  })
})
