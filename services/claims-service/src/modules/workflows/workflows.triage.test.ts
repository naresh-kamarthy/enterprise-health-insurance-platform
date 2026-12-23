import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClaimSignal } from '@ehim/contracts'

const generateGeminiJsonMock = vi.fn()
const isGeminiConfiguredMock = vi.fn()

vi.mock('../../platform/gemini.ts', () => ({
  generateGeminiJson: (...args: unknown[]) => generateGeminiJsonMock(...args),
  isGeminiConfigured: () => isGeminiConfiguredMock(),
}))

import { env } from '../../config/env.ts'
import { evaluateClaimTriage } from './workflows.triage.ts'
import type { ClaimRecord } from '../intake/intake.types.ts'

const claim = {
  id: 'clm_triage_test',
  reference: 'CLM-TEST-1',
  memberId: 'mbr_1',
  coverageId: 'cov_1',
  productId: null,
  productName: null,
  planVersionId: null,
  userId: 'usr_1',
  providerId: null,
  providerName: null,
  priorAuthorizationId: null,
  serviceDateFrom: new Date('2027-03-01T00:00:00.000Z'),
  serviceDateTo: null,
  diagnosisCodes: ['J06.9'],
  procedureCodes: ['PROC-001'],
  description: 'Routine consultation',
  claimedAmountPaise: 100_000,
  approvedAmountPaise: null,
  deductiblePaise: null,
  copayPaise: null,
  payableAmountPaise: null,
  coveredMember: null,
  status: 'RECEIVED',
  statusHistory: [],
  signals: [],
  decisionSource: null,
  autoAdjudication: null,
  idempotencyKey: 'idem_1',
  createdAt: new Date('2027-01-01T00:00:00.000Z'),
  updatedAt: new Date('2027-01-01T00:00:00.000Z'),
} as ClaimRecord

function openSignal(type: ClaimSignal['type']): ClaimSignal {
  return {
    id: `sig_${type}`,
    type,
    ruleId: `claims.test.${type.toLowerCase()}`,
    ruleVersion: 1,
    confidence: 0.7,
    detail: 'test signal',
    status: 'OPEN',
    raisedAt: new Date().toISOString(),
  }
}

const originalFlag = env.CLAIMS_WORKFLOW_GEMINI_TRIAGE

afterEach(() => {
  env.CLAIMS_WORKFLOW_GEMINI_TRIAGE = originalFlag
  generateGeminiJsonMock.mockReset()
  isGeminiConfiguredMock.mockReset()
})

describe('deterministic triage fallback', () => {
  it('opens an investigation recommendation at two or more open signals', async () => {
    env.CLAIMS_WORKFLOW_GEMINI_TRIAGE = false
    const result = await evaluateClaimTriage({
      claim,
      openSignals: [openSignal('HIGH_VALUE_CLAIM'), openSignal('DUPLICATE_CLAIM_WINDOW')],
    })
    expect(result.engine).toBe('deterministic')
    expect(result.action).toBe('OPEN_INVESTIGATION')
    expect(result.confidence).toBe(80)
    expect(result.flags).toEqual(['HIGH_VALUE_CLAIM', 'DUPLICATE_CLAIM_WINDOW'])
  })

  it('returns NONE for zero or one open signal', async () => {
    env.CLAIMS_WORKFLOW_GEMINI_TRIAGE = false
    const none = await evaluateClaimTriage({ claim, openSignals: [] })
    expect(none.action).toBe('NONE')
    const one = await evaluateClaimTriage({ claim, openSignals: [openSignal('HIGH_VALUE_CLAIM')] })
    expect(one.action).toBe('NONE')
    expect(one.summary).toContain('One open signal')
  })

  it('falls back when the flag is disabled or Gemini is unconfigured', async () => {
    isGeminiConfiguredMock.mockReturnValue(true)
    env.CLAIMS_WORKFLOW_GEMINI_TRIAGE = false
    const disabled = await evaluateClaimTriage({ claim, openSignals: [openSignal('HIGH_VALUE_CLAIM'), openSignal('DUPLICATE_CLAIM_WINDOW')] })
    expect(disabled.engine).toBe('deterministic')

    env.CLAIMS_WORKFLOW_GEMINI_TRIAGE = true
    isGeminiConfiguredMock.mockReturnValue(false)
    const unconfigured = await evaluateClaimTriage({ claim, openSignals: [] })
    expect(unconfigured.engine).toBe('deterministic')
    expect(generateGeminiJsonMock).not.toHaveBeenCalled()
  })
})

describe('Gemini triage', () => {
  it('uses the model assessment when configured', async () => {
    env.CLAIMS_WORKFLOW_GEMINI_TRIAGE = true
    isGeminiConfiguredMock.mockReturnValue(true)
    generateGeminiJsonMock.mockResolvedValue({
      action: 'priority_review', // lowercase — normalized
      confidence: 73,
      summary: 'Unusual provider pattern worth examiner attention',
      flags: ['provider history'],
    })

    const result = await evaluateClaimTriage({ claim, openSignals: [openSignal('HIGH_VALUE_CLAIM')] })
    expect(result.engine).toBe('gemini')
    expect(result.action).toBe('PRIORITY_REVIEW')
    expect(result.confidence).toBe(73)
    expect(result.flags).toEqual(['provider history'])
    expect(generateGeminiJsonMock).toHaveBeenCalledWith(expect.stringContaining('CLM-TEST-1'))
  })

  it('falls back when the model call throws', async () => {
    env.CLAIMS_WORKFLOW_GEMINI_TRIAGE = true
    isGeminiConfiguredMock.mockReturnValue(true)
    generateGeminiJsonMock.mockRejectedValue(new Error('Gemini unavailable'))

    const result = await evaluateClaimTriage({
      claim,
      openSignals: [openSignal('HIGH_VALUE_CLAIM'), openSignal('DUPLICATE_CLAIM_WINDOW')],
    })
    expect(result.engine).toBe('deterministic')
    expect(result.action).toBe('OPEN_INVESTIGATION')
  })

  it('falls back on an unknown action', async () => {
    env.CLAIMS_WORKFLOW_GEMINI_TRIAGE = true
    isGeminiConfiguredMock.mockReturnValue(true)
    generateGeminiJsonMock.mockResolvedValue({ action: 'AUTO_DENY', confidence: 99, summary: 'x', flags: [] })

    const result = await evaluateClaimTriage({ claim, openSignals: [] })
    expect(result.engine).toBe('deterministic')
    expect(result.action).toBe('NONE')
  })

  it('sanitizes untrusted model output', async () => {
    env.CLAIMS_WORKFLOW_GEMINI_TRIAGE = true
    isGeminiConfiguredMock.mockReturnValue(true)
    generateGeminiJsonMock.mockResolvedValue({
      action: 'OPEN_INVESTIGATION',
      confidence: 500, // clamped
      summary: 's'.repeat(900), // truncated
      flags: ['ok', 42, null, '   ', ...Array.from({ length: 10 }, (_, i) => `flag-${i}`)],
    })

    const result = await evaluateClaimTriage({ claim, openSignals: [] })
    expect(result.action).toBe('OPEN_INVESTIGATION')
    expect(result.confidence).toBe(100)
    expect(result.summary).toHaveLength(500)
    expect(result.flags).toHaveLength(5)
    expect(result.flags.every((f) => typeof f === 'string' && f.length <= 200)).toBe(true)
  })
})
