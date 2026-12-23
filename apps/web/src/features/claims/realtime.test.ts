import { describe, expect, it } from 'vitest'
import { CLAIMS_REALTIME_URL } from './realtime'

describe('CLAIMS_REALTIME_URL', () => {
  it('defaults to the local claims service or the configured URL', () => {
    expect(typeof CLAIMS_REALTIME_URL).toBe('string')
    expect(CLAIMS_REALTIME_URL.length).toBeGreaterThan(0)
  })
})
