import { connectMongo } from '../../infrastructure/mongo.ts'
import { HttpAgentDirectory } from './finance.downstream.ts'
import { MongoFinanceRepository } from './finance.mongoRepository.ts'
import type { FinanceRepository } from './finance.repository.ts'

class UninitializedFinanceRepository implements FinanceRepository {
  private fail(): never {
    throw new Error('Finance repository has not been initialized')
  }

  createCommissionRule(_input: never) {
    return this.fail()
  }

  activateCommissionRule(_ruleId: string, _activatedAt: Date) {
    return this.fail()
  }

  retireCommissionRule(_ruleId: string, _retiredAt: Date) {
    return this.fail()
  }

  findCommissionRuleById(_ruleId: string) {
    return this.fail()
  }

  listCommissionRules(_filter: never) {
    return this.fail()
  }

  listActiveCommissionRules(_eventType: string, _at: Date) {
    return this.fail()
  }

  insertCommissionLedgerEntry(_input: never) {
    return this.fail()
  }

  listCommissionLedger(_filter: never) {
    return this.fail()
  }

  commissionLedgerTotals(_filter: never) {
    return this.fail()
  }

  upsertCoverageFact(_fact: never) {
    return this.fail()
  }

  upsertClaimFact(_fact: never) {
    return this.fail()
  }

  upsertPaymentFact(_fact: never) {
    return this.fail()
  }

  coverageReportRows(_filter: never) {
    return this.fail()
  }

  claimsReportRows(_filter: never) {
    return this.fail()
  }

  paymentsReportRows(_filter: never) {
    return this.fail()
  }

  commissionsReportRows(_filter: never) {
    return this.fail()
  }

  claimProcessedEvent(_eventId: string) {
    return this.fail()
  }

  releaseProcessedEvent(_eventId: string) {
    return this.fail()
  }

  createExportAudit(_record: never) {
    return this.fail()
  }

  listExportAudits(_limit: number) {
    return this.fail()
  }
}

class DelegatingFinanceRepository implements FinanceRepository {
  private delegate: FinanceRepository = new UninitializedFinanceRepository()

  setDelegate(repository: FinanceRepository) {
    this.delegate = repository
  }

  createCommissionRule(input: Parameters<FinanceRepository['createCommissionRule']>[0]) {
    return this.delegate.createCommissionRule(input)
  }

  activateCommissionRule(ruleId: string, activatedAt: Date) {
    return this.delegate.activateCommissionRule(ruleId, activatedAt)
  }

  retireCommissionRule(ruleId: string, retiredAt: Date) {
    return this.delegate.retireCommissionRule(ruleId, retiredAt)
  }

  findCommissionRuleById(ruleId: string) {
    return this.delegate.findCommissionRuleById(ruleId)
  }

  listCommissionRules(filter: Parameters<FinanceRepository['listCommissionRules']>[0]) {
    return this.delegate.listCommissionRules(filter)
  }

  listActiveCommissionRules(eventType: string, at: Date) {
    return this.delegate.listActiveCommissionRules(eventType, at)
  }

  insertCommissionLedgerEntry(input: Parameters<FinanceRepository['insertCommissionLedgerEntry']>[0]) {
    return this.delegate.insertCommissionLedgerEntry(input)
  }

  listCommissionLedger(filter: Parameters<FinanceRepository['listCommissionLedger']>[0]) {
    return this.delegate.listCommissionLedger(filter)
  }

  commissionLedgerTotals(filter: Parameters<FinanceRepository['commissionLedgerTotals']>[0]) {
    return this.delegate.commissionLedgerTotals(filter)
  }

  upsertCoverageFact(fact: Parameters<FinanceRepository['upsertCoverageFact']>[0]) {
    return this.delegate.upsertCoverageFact(fact)
  }

  upsertClaimFact(fact: Parameters<FinanceRepository['upsertClaimFact']>[0]) {
    return this.delegate.upsertClaimFact(fact)
  }

  upsertPaymentFact(fact: Parameters<FinanceRepository['upsertPaymentFact']>[0]) {
    return this.delegate.upsertPaymentFact(fact)
  }

  coverageReportRows(filter: Parameters<FinanceRepository['coverageReportRows']>[0]) {
    return this.delegate.coverageReportRows(filter)
  }

  claimsReportRows(filter: Parameters<FinanceRepository['claimsReportRows']>[0]) {
    return this.delegate.claimsReportRows(filter)
  }

  paymentsReportRows(filter: Parameters<FinanceRepository['paymentsReportRows']>[0]) {
    return this.delegate.paymentsReportRows(filter)
  }

  commissionsReportRows(filter: Parameters<FinanceRepository['commissionsReportRows']>[0]) {
    return this.delegate.commissionsReportRows(filter)
  }

  claimProcessedEvent(eventId: string) {
    return this.delegate.claimProcessedEvent(eventId)
  }

  releaseProcessedEvent(eventId: string) {
    return this.delegate.releaseProcessedEvent(eventId)
  }

  createExportAudit(record: Parameters<FinanceRepository['createExportAudit']>[0]) {
    return this.delegate.createExportAudit(record)
  }

  listExportAudits(limit: number) {
    return this.delegate.listExportAudits(limit)
  }
}

export const financeRepository = new DelegatingFinanceRepository()

export const agentDirectory = new HttpAgentDirectory()

export async function initFinanceRepository() {
  await connectMongo()
  financeRepository.setDelegate(new MongoFinanceRepository())
}
