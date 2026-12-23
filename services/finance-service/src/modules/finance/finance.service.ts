import {
  platformEventPayloadSchemas,
  type CommissionLedgerEntry,
  type CommissionRule,
  type CreateCommissionRuleRequest,
  type FinanceReportExport,
  type FinanceReportFormat,
  type FinanceReportGroupBy,
  type FinanceReportQuery,
  type FinanceReportResponse,
  type FinanceReportType,
  type Principal,
} from '@ehim/contracts'
import type { FinanceRepository } from './finance.repository.ts'
import { COMMISSIONABLE_EVENT_TYPES } from './finance.commission.ts'
import { agentDirectory } from './finance.container.ts'
import { DownstreamError } from './finance.downstream.ts'
import type {
  CommissionLedgerRecord,
  CommissionRuleRecord,
  FinanceExportRecord,
  GroupedReportRow,
} from './finance.types.ts'

const REPORT_ROLES = ['PLATFORM_ADMIN'] as const
const RULE_MANAGE_ROLES = ['PLATFORM_ADMIN'] as const

function hasAnyRole(principal: Principal, roles: readonly string[]) {
  return principal.roles.some((role) => roles.includes(role))
}

const GROUP_BY_ALLOWED: Record<FinanceReportType, FinanceReportGroupBy[]> = {
  coverage: ['product', 'member', 'month'],
  claims: ['type', 'status', 'member', 'month'],
  payments: ['status', 'product', 'member', 'agent', 'month'],
  commissions: ['status', 'type', 'member', 'month'],
}

function toIso(value: Date) {
  return value.toISOString()
}

function toRuleResponse(rule: CommissionRuleRecord): CommissionRule {
  return {
    id: rule.id,
    code: rule.code,
    version: rule.version,
    status: rule.status,
    eventType: rule.eventType,
    productId: rule.productId,
    basis: 'EVENT_AMOUNT',
    rateBps: rule.rateBps,
    currency: 'INR',
    effectiveFrom: toIso(rule.effectiveFrom),
    effectiveTo: rule.effectiveTo ? toIso(rule.effectiveTo) : null,
    note: rule.note,
    createdBy: rule.createdBy,
    createdAt: toIso(rule.createdAt),
    activatedAt: rule.activatedAt ? toIso(rule.activatedAt) : null,
    retiredAt: rule.retiredAt ? toIso(rule.retiredAt) : null,
  }
}

function toLedgerResponse(entry: CommissionLedgerRecord): CommissionLedgerEntry {
  return {
    id: entry.id,
    ruleId: entry.ruleId,
    ruleCode: entry.ruleCode,
    ruleVersion: entry.ruleVersion,
    eventType: entry.eventType,
    sourceType: entry.sourceType,
    sourceId: entry.sourceId,
    basisAmountPaise: entry.basisAmountPaise,
    rateBps: entry.rateBps,
    amountPaise: entry.amountPaise,
    currency: 'INR',
    status: entry.status,
    memberId: entry.memberId,
    agentId: entry.agentId,
    occurredAt: toIso(entry.occurredAt),
    createdAt: toIso(entry.createdAt),
  }
}

function toExportResponse(record: FinanceExportRecord): FinanceReportExport {
  return {
    id: record.id,
    report: record.report,
    from: toIso(record.from),
    to: toIso(record.to),
    groupBy: record.groupBy,
    rowCount: record.rowCount,
    exportedBy: record.exportedBy,
    exportedAt: toIso(record.exportedAt),
    format: record.format,
  }
}

function requireReportAccess(principal: Principal) {
  return hasAnyRole(principal, REPORT_ROLES)
}

function requireRuleManage(principal: Principal) {
  return hasAnyRole(principal, RULE_MANAGE_ROLES)
}

function validateGroupBy(report: FinanceReportType, groupBy: FinanceReportGroupBy) {
  return GROUP_BY_ALLOWED[report].includes(groupBy)
}

function reportRows(
  repository: FinanceRepository,
  report: FinanceReportType,
  query: FinanceReportQuery,
): Promise<GroupedReportRow[]> {
  switch (report) {
    case 'coverage':
      return repository.coverageReportRows(query)
    case 'claims':
      return repository.claimsReportRows(query)
    case 'payments':
      return repository.paymentsReportRows(query)
    case 'commissions':
      return repository.commissionsReportRows(query)
  }
}

function toCsv(rows: GroupedReportRow[]) {
  const lines = ['key,count,totalPaise']
  for (const row of rows) {
    lines.push(`${JSON.stringify(row.key)},${row.count},${row.totalPaise ?? ''}`)
  }
  return `${lines.join('\n')}\n`
}

export async function createCommissionRule(
  repository: FinanceRepository,
  principal: Principal,
  input: CreateCommissionRuleRequest,
) {
  if (!requireRuleManage(principal)) return { ok: false as const, reason: 'FORBIDDEN' }
  if (
    !(input.eventType in platformEventPayloadSchemas) ||
    !COMMISSIONABLE_EVENT_TYPES.has(input.eventType)
  ) {
    return { ok: false as const, reason: 'UNKNOWN_EVENT_TYPE' }
  }
  if (input.effectiveTo && new Date(input.effectiveTo) <= new Date(input.effectiveFrom)) {
    return { ok: false as const, reason: 'INVALID_EFFECTIVE_WINDOW' }
  }
  const rule = await repository.createCommissionRule({
    code: input.code,
    eventType: input.eventType,
    productId: input.productId ?? null,
    rateBps: input.rateBps,
    effectiveFrom: new Date(input.effectiveFrom),
    effectiveTo: input.effectiveTo ? new Date(input.effectiveTo) : null,
    note: input.note ?? null,
    createdBy: principal.subject,
  })
  return { ok: true as const, rule: toRuleResponse(rule) }
}

export async function listCommissionRules(
  repository: FinanceRepository,
  principal: Principal,
  query: { code?: string; status?: CommissionRule['status']; limit: number },
) {
  if (!requireReportAccess(principal)) return { ok: false as const, reason: 'FORBIDDEN' }
  const rules = await repository.listCommissionRules(query)
  return { ok: true as const, rules: rules.map(toRuleResponse) }
}

export async function activateCommissionRule(
  repository: FinanceRepository,
  principal: Principal,
  ruleId: string,
) {
  if (!requireRuleManage(principal)) return { ok: false as const, reason: 'FORBIDDEN' }
  const existing = await repository.findCommissionRuleById(ruleId)
  if (!existing) return { ok: false as const, reason: 'NOT_FOUND' }
  if (existing.status === 'ACTIVE') return { ok: false as const, reason: 'INVALID_STATE' }
  const rule = await repository.activateCommissionRule(ruleId, new Date())
  if (!rule) return { ok: false as const, reason: 'INVALID_STATE' }
  return { ok: true as const, rule: toRuleResponse(rule) }
}

export async function retireCommissionRule(
  repository: FinanceRepository,
  principal: Principal,
  ruleId: string,
) {
  if (!requireRuleManage(principal)) return { ok: false as const, reason: 'FORBIDDEN' }
  const rule = await repository.retireCommissionRule(ruleId, new Date())
  if (!rule) {
    const existing = await repository.findCommissionRuleById(ruleId)
    return { ok: false as const, reason: existing ? 'INVALID_STATE' : 'NOT_FOUND' }
  }
  return { ok: true as const, rule: toRuleResponse(rule) }
}

export async function listCommissions(
  repository: FinanceRepository,
  principal: Principal,
  accessToken: string,
  query: {
    ruleId?: string
    status?: CommissionLedgerEntry['status']
    from?: Date
    to?: Date
    limit: number
  },
) {
  const isAdmin = hasAnyRole(principal, REPORT_ROLES)
  const isAgent = principal.roles.includes('AGENT')
  if (!isAdmin && !isAgent) return { ok: false as const, reason: 'FORBIDDEN' }

  // Agents only ever see ledger entries attributed to their own agent record.
  let agentId: string | undefined
  if (!isAdmin) {
    let agent
    try {
      agent = await agentDirectory.getMyAgent(accessToken)
    } catch (error) {
      if (error instanceof DownstreamError) {
        return { ok: false as const, reason: 'DOWNSTREAM_UNAVAILABLE' }
      }
      throw error
    }
    if (!agent) {
      return {
        ok: true as const,
        entries: [],
        summary: { accruedPaise: 0, paidPaise: 0, voidPaise: 0 },
      }
    }
    agentId = agent.id
  }

  const filter = {
    ...(query.ruleId ? { ruleId: query.ruleId } : {}),
    ...(agentId ? { agentId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.from ? { from: query.from } : {}),
    ...(query.to ? { to: query.to } : {}),
  }
  const [entries, summary] = await Promise.all([
    repository.listCommissionLedger({ ...filter, limit: query.limit }),
    repository.commissionLedgerTotals(filter),
  ])
  return { ok: true as const, entries: entries.map(toLedgerResponse), summary }
}

export async function getFinanceReport(
  repository: FinanceRepository,
  principal: Principal,
  report: FinanceReportType,
  query: FinanceReportQuery,
): Promise<
  | { ok: true; report: FinanceReportResponse }
  | { ok: false; reason: 'FORBIDDEN' | 'INVALID_GROUP_BY' }
> {
  if (!requireReportAccess(principal)) return { ok: false, reason: 'FORBIDDEN' }
  if (!validateGroupBy(report, query.groupBy)) return { ok: false, reason: 'INVALID_GROUP_BY' }
  const rows = await reportRows(repository, report, query)
  return {
    ok: true,
    report: {
      report,
      from: query.from,
      to: query.to,
      groupBy: query.groupBy,
      rows: rows.map((row) => ({
        key: row.key,
        count: row.count,
        totalPaise: row.totalPaise,
      })),
    },
  }
}

export async function exportFinanceReport(
  repository: FinanceRepository,
  principal: Principal,
  report: FinanceReportType,
  query: FinanceReportQuery,
  format: FinanceReportFormat = 'csv',
): Promise<
  | { ok: true; export: FinanceReportExport; csv: string }
  | { ok: false; reason: 'FORBIDDEN' | 'INVALID_GROUP_BY' }
> {
  if (!requireReportAccess(principal)) return { ok: false, reason: 'FORBIDDEN' }
  if (!validateGroupBy(report, query.groupBy)) return { ok: false, reason: 'INVALID_GROUP_BY' }
  const rows = await reportRows(repository, report, query)
  const audit = await repository.createExportAudit({
    report,
    from: new Date(query.from),
    to: new Date(query.to),
    groupBy: query.groupBy,
    rowCount: rows.length,
    exportedBy: principal.subject,
    exportedAt: new Date(),
    format,
  })
  return { ok: true, export: toExportResponse(audit), csv: toCsv(rows) }
}

export async function listFinanceExports(
  repository: FinanceRepository,
  principal: Principal,
  limit: number,
) {
  if (!requireReportAccess(principal)) return { ok: false as const, reason: 'FORBIDDEN' }
  const exports = await repository.listExportAudits(limit)
  return { ok: true as const, exports: exports.map(toExportResponse) }
}
