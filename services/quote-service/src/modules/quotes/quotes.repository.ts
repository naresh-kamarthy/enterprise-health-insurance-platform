import type { CreateQuoteRecordInput, QuoteRecord } from './quotes.types.ts'
import type { NewUnderwritingCaseInput, UnderwritingCaseRecord } from '../underwriting/underwriting.types.ts'

export interface QuotesRepository {
  createQuote(input: CreateQuoteRecordInput): Promise<QuoteRecord>
  createQuoteWithUnderwritingCase(
    input: CreateQuoteRecordInput,
    caseSeed: NewUnderwritingCaseInput,
  ): Promise<{ quote: QuoteRecord; underwritingCase: UnderwritingCaseRecord }>
  findQuoteById(id: string): Promise<QuoteRecord | undefined>
  acceptQuote(id: string): Promise<QuoteRecord | undefined>
  listQuotesForUser(userId: string, limit: number): Promise<QuoteRecord[]>
  listQuotesForAgent(agentId: string, limit: number): Promise<QuoteRecord[]>
  listAllQuotes(limit: number): Promise<QuoteRecord[]>
}
