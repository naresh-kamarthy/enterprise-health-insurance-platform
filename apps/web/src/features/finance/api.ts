import {
  commissionRuleSchema,
  commissionRulesResponseSchema,
  commissionsResponseSchema,
  createCommissionRuleRequestSchema,
  financeReportExportRequestSchema,
  financeReportExportSchema,
  financeReportExportsResponseSchema,
  financeReportResponseSchema,
  type CommissionLedgerEntry,
  type CommissionRule,
  type CommissionsResponse,
  type CommissionRuleStatus,
  type CreateCommissionRuleRequest,
  type FinanceReportExport,
  type FinanceReportGroupBy,
  type FinanceReportResponse,
  type FinanceReportType,
} from '@ehim/contracts'
import { z } from 'zod'
import { fetchAuthorizedJson } from '@/shared/lib/http'

const ruleEnvelopeSchema = z.object({ rule: commissionRuleSchema })
const exportEnvelopeSchema = z.object({
  export: financeReportExportSchema,
  csv: z.string(),
})

function toQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value))
  }
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

export async function listCommissionRules(options?: {
  code?: string | undefined
  status?: CommissionRuleStatus | undefined
  limit?: number | undefined
}): Promise<CommissionRule[]> {
  const body = await fetchAuthorizedJson(
    `/api/v1/finance/commission-rules${toQuery({
      code: options?.code,
      status: options?.status,
      limit: options?.limit,
    })}`,
  )
  return commissionRulesResponseSchema.parse(body).rules
}

export async function createCommissionRule(
  input: CreateCommissionRuleRequest,
): Promise<CommissionRule> {
  const body = await fetchAuthorizedJson('/api/v1/finance/commission-rules', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(createCommissionRuleRequestSchema.parse(input)),
  })
  return ruleEnvelopeSchema.parse(body).rule
}

export async function setCommissionRuleStatus(
  ruleId: string,
  action: 'activate' | 'retire',
): Promise<CommissionRule> {
  const body = await fetchAuthorizedJson(
    `/api/v1/finance/commission-rules/${encodeURIComponent(ruleId)}/${action}`,
    { method: 'POST' },
  )
  return ruleEnvelopeSchema.parse(body).rule
}

export async function listCommissions(options?: {
  ruleId?: string | undefined
  status?: CommissionLedgerEntry['status'] | undefined
  from?: string | undefined
  to?: string | undefined
  limit?: number | undefined
}): Promise<CommissionsResponse> {
  const body = await fetchAuthorizedJson(
    `/api/v1/finance/commissions${toQuery({
      ruleId: options?.ruleId,
      status: options?.status,
      from: options?.from,
      to: options?.to,
      limit: options?.limit,
    })}`,
  )
  return commissionsResponseSchema.parse(body)
}

export async function getFinanceReport(
  report: FinanceReportType,
  query: { from: string; to: string; groupBy?: FinanceReportGroupBy | undefined },
): Promise<FinanceReportResponse> {
  const body = await fetchAuthorizedJson(
    `/api/v1/finance/reports/${report}${toQuery({
      from: query.from,
      to: query.to,
      groupBy: query.groupBy ?? 'month',
    })}`,
  )
  return financeReportResponseSchema.parse(body)
}

export async function exportFinanceReport(
  report: FinanceReportType,
  query: {
    from: string
    to: string
    groupBy?: FinanceReportGroupBy | undefined
    format?: 'csv' | 'pdf' | undefined
  },
): Promise<{ export: FinanceReportExport; csv: string }> {
  const body = await fetchAuthorizedJson(`/api/v1/finance/reports/${report}/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(
      financeReportExportRequestSchema.parse({
        from: query.from,
        to: query.to,
        groupBy: query.groupBy ?? 'month',
        format: query.format ?? 'csv',
      }),
    ),
  })
  const parsed = exportEnvelopeSchema.parse(body)
  return { export: parsed.export, csv: parsed.csv }
}

export async function listFinanceExports(): Promise<FinanceReportExport[]> {
  const body = await fetchAuthorizedJson('/api/v1/finance/reports/exports')
  return financeReportExportsResponseSchema.parse(body).exports
}
