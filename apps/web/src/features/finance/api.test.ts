import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastCall, stubJsonFetch } from '@/test/fetchStub'
import {
  createCommissionRule,
  exportFinanceReport,
  getFinanceReport,
  listCommissionRules,
  listCommissions,
  listFinanceExports,
  setCommissionRuleStatus,
} from './api'

vi.mock('@ehim/contracts', () => import('@/test/contractsMock'))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('finance api', () => {
  it('listCommissionRules builds query params', async () => {
    const fetchMock = stubJsonFetch({ rules: [{ id: 'rule_1' }] })
    const rules = await listCommissionRules({ code: 'AGENT', status: 'ACTIVE', limit: 5 })
    expect(rules).toEqual([{ id: 'rule_1' }])
    expect(lastCall(fetchMock).url).toBe(
      '/api/v1/finance/commission-rules?code=AGENT&status=ACTIVE&limit=5',
    )

    stubJsonFetch({ rules: [] })
    await listCommissionRules()
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/finance/commission-rules')
  })

  it('createCommissionRule posts and unwraps the rule envelope', async () => {
    const fetchMock = stubJsonFetch({ rule: { id: 'rule_new' } })
    const rule = await createCommissionRule({ code: 'X' } as never)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/finance/commission-rules')
    expect(init.method).toBe('POST')
    expect(rule).toEqual({ id: 'rule_new' })
  })

  it('setCommissionRuleStatus posts to activate/retire subroutes', async () => {
    const fetchMock = stubJsonFetch({ rule: { id: 'rule_1' } })
    await setCommissionRuleStatus('rule/1', 'activate')
    expect(lastCall(fetchMock).url).toBe(
      '/api/v1/finance/commission-rules/rule%2F1/activate',
    )
    await setCommissionRuleStatus('rule_1', 'retire')
    expect(lastCall(fetchMock).url).toBe('/api/v1/finance/commission-rules/rule_1/retire')
  })

  it('listCommissions builds all query params', async () => {
    const fetchMock = stubJsonFetch({ entries: [] })
    await listCommissions({ ruleId: 'r1', status: 'PAID', from: '2026-01-01', to: '2026-02-01', limit: 20 })
    expect(lastCall(fetchMock).url).toBe(
      '/api/v1/finance/commissions?ruleId=r1&status=PAID&from=2026-01-01&to=2026-02-01&limit=20',
    )
  })

  it('getFinanceReport defaults groupBy to month', async () => {
    const fetchMock = stubJsonFetch({ report: 'x' })
    await getFinanceReport('payments', { from: '2026-01-01', to: '2026-02-01' })
    expect(lastCall(fetchMock).url).toBe(
      '/api/v1/finance/reports/payments?from=2026-01-01&to=2026-02-01&groupBy=month',
    )

    await getFinanceReport('claims', { from: '2026-01-01', to: '2026-02-01', groupBy: 'agent' })
    expect(lastCall(fetchMock).url).toContain('groupBy=agent')
  })

  it('exportFinanceReport posts and returns export + csv', async () => {
    const fetchMock = stubJsonFetch({ export: { id: 'exp_1' }, csv: 'a,b\n1,2' })
    const result = await exportFinanceReport('payments', {
      from: '2026-01-01',
      to: '2026-02-01',
      format: 'pdf',
    })
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe('/api/v1/finance/reports/payments/export')
    expect(JSON.parse(init.body as string)).toEqual({
      from: '2026-01-01',
      to: '2026-02-01',
      groupBy: 'month',
      format: 'pdf',
    })
    expect(result).toEqual({ export: { id: 'exp_1' }, csv: 'a,b\n1,2' })
  })

  it('listFinanceExports returns the export list', async () => {
    stubJsonFetch({ exports: [{ id: 'exp_1' }] })
    expect(await listFinanceExports()).toEqual([{ id: 'exp_1' }])
    expect(lastCall(vi.mocked(fetch)).url).toBe('/api/v1/finance/reports/exports')
  })
})
