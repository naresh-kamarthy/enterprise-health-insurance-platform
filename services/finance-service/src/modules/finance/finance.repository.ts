import type {
  CommissionLedgerEntry,
  CommissionRule,
  CommissionsSummary,
  FinanceReportQuery,
} from '@ehim/contracts'
import type {
  ClaimFact,
  CommissionLedgerRecord,
  CommissionRuleRecord,
  CoverageFact,
  CreateCommissionLedgerInput,
  CreateCommissionRuleInput,
  FinanceExportRecord,
  GroupedReportRow,
  PaymentFact,
} from './finance.types.ts'

export interface FinanceRepository {
  createCommissionRule(input: CreateCommissionRuleInput): Promise<CommissionRuleRecord>
  activateCommissionRule(ruleId: string, activatedAt: Date): Promise<CommissionRuleRecord | undefined>
  retireCommissionRule(ruleId: string, retiredAt: Date): Promise<CommissionRuleRecord | undefined>
  findCommissionRuleById(ruleId: string): Promise<CommissionRuleRecord | undefined>
  listCommissionRules(filter: {
    code?: string
    status?: CommissionRule['status']
    limit: number
  }): Promise<CommissionRuleRecord[]>
  listActiveCommissionRules(eventType: string, at: Date): Promise<CommissionRuleRecord[]>
  insertCommissionLedgerEntry(input: CreateCommissionLedgerInput): Promise<boolean>
  listCommissionLedger(filter: {
    ruleId?: string
    agentId?: string
    status?: CommissionLedgerEntry['status']
    from?: Date
    to?: Date
    limit: number
  }): Promise<CommissionLedgerRecord[]>
  commissionLedgerTotals(filter: {
    ruleId?: string
    agentId?: string
    status?: CommissionLedgerEntry['status']
    from?: Date
    to?: Date
  }): Promise<CommissionsSummary>

  upsertCoverageFact(fact: CoverageFact): Promise<void>
  upsertClaimFact(fact: ClaimFact): Promise<void>
  upsertPaymentFact(fact: PaymentFact): Promise<void>

  coverageReportRows(filter: FinanceReportQuery): Promise<GroupedReportRow[]>
  claimsReportRows(filter: FinanceReportQuery): Promise<GroupedReportRow[]>
  paymentsReportRows(filter: FinanceReportQuery): Promise<GroupedReportRow[]>
  commissionsReportRows(filter: FinanceReportQuery): Promise<GroupedReportRow[]>

  claimProcessedEvent(eventId: string): Promise<boolean>
  releaseProcessedEvent(eventId: string): Promise<void>

  createExportAudit(record: Omit<FinanceExportRecord, 'id'>): Promise<FinanceExportRecord>
  listExportAudits(limit: number): Promise<FinanceExportRecord[]>
}

