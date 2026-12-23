import { afterEach, describe, expect, it, vi } from 'vitest'

const generateGeminiJsonMock = vi.fn()

vi.mock('../../platform/gemini.ts', () => ({
  generateGeminiJson: (...args: unknown[]) => generateGeminiJsonMock(...args),
  isGeminiConfigured: () => true,
}))

import { env } from '../../config/env.ts'
import { evaluateClaimSignals } from './intake.signals.ts'
import type { ClaimSignalInput } from './intake.signals.ts'

const baseInput: ClaimSignalInput = {
  memberId: 'mbr_sig_test',
  coverageId: 'cov_sig_test',
  priorAuthorizationId: null,
  serviceDateFrom: new Date('2027-03-01T00:00:00.000Z'),
  serviceDateTo: null,
  claimedAmountPaise: 100_000, // below all deterministic thresholds
  diagnosisCodes: ['J06.9'],
  procedureCodes: ['PROC-001'],
  description: 'Routine consultation',
}

const originalFlag = env.CLAIMS_AI_RISK_SIGNAL_ENABLED

afterEach(() => {
  env.CLAIMS_AI_RISK_SIGNAL_ENABLED = originalFlag
  generateGeminiJsonMock.mockReset()
})

describe('AI risk signal (Gemini)', () => {
  it('records an AI_RISK_ASSESSMENT signal with provenance when the score is high', async () => {
    env.CLAIMS_AI_RISK_SIGNAL_ENABLED = true
    generateGeminiJsonMock.mockResolvedValue({
      riskScore: 82,
      flags: ['amount inconsistent with diagnosis', 'duplicate provider pattern'],
      summary: 'Claim shows unusual billing patterns for the stated treatment',
    })

    const signals = await evaluateClaimSignals(baseInput)
    const ai = signals.find((s) => s.type === 'AI_RISK_ASSESSMENT')

    expect(ai).toBeDefined()
    expect(ai?.ruleId).toBe('claims.ai.gemini.risk_assessment')
    expect(ai?.status).toBe('OPEN')
    expect(ai?.confidence).toBeCloseTo(0.82)
    expect(ai?.detail).toContain(env.GEMINI_MODEL)
    expect(ai?.detail).toContain('unusual billing patterns')
    expect(ai?.detail).toContain('- amount inconsistent with diagnosis')
    expect(generateGeminiJsonMock).toHaveBeenCalledTimes(1)
  })

  it('raises no AI signal when the score is below the threshold', async () => {
    env.CLAIMS_AI_RISK_SIGNAL_ENABLED = true
    generateGeminiJsonMock.mockResolvedValue({
      riskScore: 20,
      flags: [],
      summary: 'Appears routine',
    })

    const signals = await evaluateClaimSignals(baseInput)
    expect(signals.find((s) => s.type === 'AI_RISK_ASSESSMENT')).toBeUndefined()
  })

  it('fails open when the model call throws', async () => {
    env.CLAIMS_AI_RISK_SIGNAL_ENABLED = true
    generateGeminiJsonMock.mockRejectedValue(new Error('Gemini unavailable'))

    const signals = await evaluateClaimSignals(baseInput)
    expect(signals.find((s) => s.type === 'AI_RISK_ASSESSMENT')).toBeUndefined()
    // Deterministic signals still evaluate normally.
    expect(Array.isArray(signals)).toBe(true)
  })

  it('sanitizes untrusted model output', async () => {
    env.CLAIMS_AI_RISK_SIGNAL_ENABLED = true
    generateGeminiJsonMock.mockResolvedValue({
      riskScore: 250, // out of range — must clamp to 100
      flags: ['ok', 42, null, 'x'.repeat(400)],
      summary: 12345, // non-string — falls back
    })

    const signals = await evaluateClaimSignals(baseInput)
    const ai = signals.find((s) => s.type === 'AI_RISK_ASSESSMENT')
    expect(ai?.confidence).toBe(1)
    expect(ai?.detail).toContain('Elevated risk flagged')
    expect(ai?.detail.length).toBeLessThanOrEqual(500)
  })

  it('does not call the model when the flag is disabled', async () => {
    env.CLAIMS_AI_RISK_SIGNAL_ENABLED = false
    const signals = await evaluateClaimSignals(baseInput)
    expect(generateGeminiJsonMock).not.toHaveBeenCalled()
    expect(signals.find((s) => s.type === 'AI_RISK_ASSESSMENT')).toBeUndefined()
  })
})
