import { afterEach, describe, expect, it, vi } from 'vitest'

const METHODS = [
  'createCommissionRule',
  'activateCommissionRule',
  'retireCommissionRule',
  'findCommissionRuleById',
  'listCommissionRules',
  'listActiveCommissionRules',
  'insertCommissionLedgerEntry',
  'listCommissionLedger',
  'commissionLedgerTotals',
  'upsertCoverageFact',
  'upsertClaimFact',
  'upsertPaymentFact',
  'coverageReportRows',
  'claimsReportRows',
  'paymentsReportRows',
  'commissionsReportRows',
  'claimProcessedEvent',
  'releaseProcessedEvent',
  'createExportAudit',
  'listExportAudits',
] as const

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('finance container', () => {
  it('fails fast when the repository is not initialized', async () => {
    vi.resetModules()
    const { financeRepository } = await import('./finance.container.ts')
    const repo = financeRepository as unknown as Record<string, () => unknown>
    for (const method of METHODS) {
      expect(() => repo[method]()).toThrow(/not been initialized/)
    }
  })

  it('initFinanceRepository requires MONGODB_URI', async () => {
    const original = process.env.MONGODB_URI
    delete process.env.MONGODB_URI
    vi.resetModules()
    try {
      const { initFinanceRepository } = await import('./finance.container.ts')
      await expect(initFinanceRepository()).rejects.toThrow('MONGODB_URI is required')
    } finally {
      if (original !== undefined) process.env.MONGODB_URI = original
    }
  })
})
