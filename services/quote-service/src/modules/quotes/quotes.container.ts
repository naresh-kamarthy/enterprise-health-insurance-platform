import { env } from '../../config/env.ts'
import { connectMongo } from '../../infrastructure/mongo.ts'
import { MongoQuotesRepository } from './quotes.mongoRepository.ts'
import type { QuotesRepository } from './quotes.repository.ts'
import type { CreateQuoteRecordInput, QuoteRecord } from './quotes.types.ts'
import type { NewUnderwritingCaseInput, UnderwritingCaseRecord } from '../underwriting/underwriting.types.ts'
import {
  HttpAgentDirectory,
  HttpMemberDirectory,
  HttpPlanCatalog,
  type AgentDirectory,
  type MemberDirectory,
  type PlanCatalog,
} from './quotes.downstream.ts'

class UninitializedQuotesRepository implements QuotesRepository {
  private fail(): never {
    throw new Error('Quotes repository has not been initialized')
  }

  createQuote(_input: CreateQuoteRecordInput): Promise<QuoteRecord> {
    return this.fail()
  }

  createQuoteWithUnderwritingCase(
    _input: CreateQuoteRecordInput,
    _caseSeed: NewUnderwritingCaseInput,
  ): Promise<{ quote: QuoteRecord; underwritingCase: UnderwritingCaseRecord }> {
    return this.fail()
  }

  findQuoteById(_id: string): Promise<QuoteRecord | undefined> {
    return this.fail()
  }

  acceptQuote(_id: string): Promise<QuoteRecord | undefined> {
    return this.fail()
  }

  listQuotesForUser(_userId: string, _limit: number): Promise<QuoteRecord[]> {
    return this.fail()
  }

  listQuotesForAgent(_agentId: string, _limit: number): Promise<QuoteRecord[]> {
    return this.fail()
  }

  listAllQuotes(_limit: number): Promise<QuoteRecord[]> {
    return this.fail()
  }
}

class DelegatingQuotesRepository implements QuotesRepository {
  private delegate: QuotesRepository = new UninitializedQuotesRepository()

  setDelegate(repository: QuotesRepository) {
    this.delegate = repository
  }

  createQuote(input: CreateQuoteRecordInput) {
    return this.delegate.createQuote(input)
  }

  createQuoteWithUnderwritingCase(input: CreateQuoteRecordInput, caseSeed: NewUnderwritingCaseInput) {
    return this.delegate.createQuoteWithUnderwritingCase(input, caseSeed)
  }

  findQuoteById(id: string) {
    return this.delegate.findQuoteById(id)
  }

  acceptQuote(id: string) {
    return this.delegate.acceptQuote(id)
  }

  listQuotesForUser(userId: string, limit: number) {
    return this.delegate.listQuotesForUser(userId, limit)
  }

  listQuotesForAgent(agentId: string, limit: number) {
    return this.delegate.listQuotesForAgent(agentId, limit)
  }

  listAllQuotes(limit: number) {
    return this.delegate.listAllQuotes(limit)
  }
}

export const quotesRepository = new DelegatingQuotesRepository()

export const memberDirectory: MemberDirectory = new HttpMemberDirectory()
export const planCatalog: PlanCatalog = new HttpPlanCatalog()
export const agentDirectory: AgentDirectory = new HttpAgentDirectory()

export async function initQuotesRepository() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required for the quotes repository')
  }

  await connectMongo()
  quotesRepository.setDelegate(new MongoQuotesRepository())
}
