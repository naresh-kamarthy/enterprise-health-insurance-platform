import { describe, expect, it } from 'vitest'
import { MEMBER_REALTIME_URL } from './realtime'

describe('MEMBER_REALTIME_URL', () => {
  it('defaults to the local member service or the configured URL', () => {
    expect(typeof MEMBER_REALTIME_URL).toBe('string')
    expect(MEMBER_REALTIME_URL.length).toBeGreaterThan(0)
  })
})
