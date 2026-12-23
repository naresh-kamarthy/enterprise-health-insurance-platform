import { describe, expect, it } from 'vitest'
import { MongoQuotesRepository } from './quotes.mongoRepository.ts'
import { MongoUnderwritingRepository } from '../underwriting/underwriting.mongoRepository.ts'
import { QuoteModel } from './infrastructure/mongoModels.ts'
import { UnderwritingCaseModel } from '../underwriting/infrastructure/mongoModels.ts'
import { fieldCipher } from '../../platform/fieldEncryption.ts'
import type { CreateQuoteRecordInput } from './quotes.types.ts'
import type { NewUnderwritingCaseInput } from '../underwriting/underwriting.types.ts'

const quotes = new MongoQuotesRepository()
const underwriting = new MongoUnderwritingRepository()

const members = [
  {
    memberRef: 'self',
    fullName: 'Asha Sensitive',
    relationship: 'SELF' as const,
    dateOfBirth: '1990-01-15',
    age: 36,
    premiumPaise: 100000,
  },
  {
    memberRef: 'dep_spouse',
    fullName: 'Ravi Sensitive',
    relationship: 'SPOUSE' as const,
    dateOfBirth: '1992-03-20',
    age: 34,
    premiumPaise: 90000,
  },
]

const quoteInput: CreateQuoteRecordInput = {
  memberId: 'mbr_enc_1',
  userId: 'usr_enc_1',
  agentId: 'agt_enc_1',
  agentName: 'Agent Sensitive Name',
  productId: 'prd_fam_10l',
  productName: 'Family Plan',
  planVersionId: 'plv_fam_1',
  planVersion: 1,
  coverageType: 'FAMILY_FLOATER',
  members,
  premium: {
    basePremiumPaise: 190000,
    ageLoadingPaise: 0,
    dependentLoadingPaise: 0,
    subtotalPaise: 190000,
    floaterDiscountPaise: 0,
    taxablePaise: 190000,
    gstBps: 1800,
    gstPaise: 34200,
    totalPremiumPaise: 224200,
  },
  expiresAt: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000),
}

const caseSeed: NewUnderwritingCaseInput = {
  memberId: quoteInput.memberId,
  userId: quoteInput.userId,
  agentId: quoteInput.agentId ?? null,
  memberName: 'Asha Sensitive',
  productName: quoteInput.productName,
  agentName: quoteInput.agentName ?? null,
  createdByName: 'Creator Sensitive Name',
  productId: quoteInput.productId,
  planVersionId: quoteInput.planVersionId,
  planVersion: quoteInput.planVersion,
  coverageType: quoteInput.coverageType,
  members,
  totalPremiumPaise: quoteInput.premium.totalPremiumPaise,
}

describe('field-level encryption at rest', () => {
  it('stores quote PII as ciphertext and decrypts on repository reads', async () => {
    const record = await quotes.createQuote(quoteInput)

    const raw = await QuoteModel.findById(record.id).lean()
    expect(raw).not.toBeNull()

    // Sensitive fields are encrypted; identifiers and status stay queryable.
    expect(fieldCipher.isEncrypted(raw.agentName)).toBe(true)
    expect(raw.agentName).not.toContain('Agent Sensitive')
    for (const member of raw.members) {
      expect(fieldCipher.isEncrypted(member.fullName)).toBe(true)
      expect(fieldCipher.isEncrypted(member.dateOfBirth)).toBe(true)
      expect(member.fullName).not.toContain('Sensitive')
      expect(member.dateOfBirth).not.toContain('199')
    }
    expect(raw.memberId).toBe(quoteInput.memberId)
    expect(raw.userId).toBe(quoteInput.userId)
    expect(raw.status).toBe('QUOTED')
    expect(raw.members[0].memberRef).toBe('self')
    expect(raw.members[0].relationship).toBe('SELF')

    // Repository round-trip returns plaintext.
    const fetched = await quotes.findQuoteById(record.id)
    expect(fetched?.agentName).toBe(quoteInput.agentName)
    expect(fetched?.members).toEqual(quoteInput.members)

    const listed = await quotes.listQuotesForUser(quoteInput.userId, 10)
    const listedRecord = listed.find((quote) => quote.id === record.id)
    expect(listedRecord?.members[1].fullName).toBe('Ravi Sensitive')
  })

  it('encrypts underwriting case PII including rationale, names, and history notes', async () => {
    const { quote, underwritingCase } = await quotes.createQuoteWithUnderwritingCase(
      quoteInput,
      caseSeed,
    )

    const rawCase = await UnderwritingCaseModel.findById(underwritingCase.id).lean()
    expect(rawCase).not.toBeNull()

    for (const field of [
      rawCase.memberName,
      rawCase.agentName,
      rawCase.statusHistory[0].changedByName,
    ]) {
      expect(fieldCipher.isEncrypted(field)).toBe(true)
      expect(field).not.toContain('Sensitive')
    }
    for (const member of rawCase.members) {
      expect(fieldCipher.isEncrypted(member.fullName)).toBe(true)
      expect(fieldCipher.isEncrypted(member.dateOfBirth)).toBe(true)
    }
    // Queryable fields stay plaintext.
    expect(rawCase.quoteId).toBe(quote.id)
    expect(rawCase.status).toBe('PENDING')
    expect(rawCase.statusHistory[0].status).toBe('PENDING')
    expect(rawCase.statusHistory[0].changedBy).toBe(quoteInput.userId)

    // Update path: startReview writes encrypted actor name into $set and $push.
    const reviewed = await underwriting.startReview(
      underwritingCase.id,
      'usr_uw_1',
      'Underwriter Sensitive Name',
      new Date(),
    )
    expect(reviewed?.assignedToName).toBe('Underwriter Sensitive Name')
    expect(reviewed?.statusHistory).toHaveLength(2)

    const rawAfterReview = await UnderwritingCaseModel.findById(underwritingCase.id).lean()
    expect(fieldCipher.isEncrypted(rawAfterReview.assignedToName)).toBe(true)
    expect(fieldCipher.isEncrypted(rawAfterReview.statusHistory[1].changedByName)).toBe(true)
    expect(rawAfterReview.assignedTo).toBe('usr_uw_1')
    expect(rawAfterReview.status).toBe('UNDER_REVIEW')

    // Decision path: rationale and decider name are encrypted in both the
    // case fields and the appended status-history note.
    const rationale = 'Sensitive clinical rationale with private notes'
    const decided = await underwriting.decide(underwritingCase.id, {
      decision: 'APPROVED',
      decidedBy: 'usr_uw_1',
      decidedByName: 'Underwriter Sensitive Name',
      rationale,
      at: new Date(),
    })
    expect(decided?.status).toBe('APPROVED')
    expect(decided?.rationale).toBe(rationale)
    expect(decided?.decidedByName).toBe('Underwriter Sensitive Name')

    const rawAfterDecision = await UnderwritingCaseModel.findById(underwritingCase.id).lean()
    expect(fieldCipher.isEncrypted(rawAfterDecision.rationale)).toBe(true)
    expect(rawAfterDecision.rationale).not.toContain('clinical')
    expect(fieldCipher.isEncrypted(rawAfterDecision.decidedByName)).toBe(true)
    const decisionEntry = rawAfterDecision.statusHistory.at(-1)
    expect(fieldCipher.isEncrypted(decisionEntry.changedByName)).toBe(true)
    expect(fieldCipher.isEncrypted(decisionEntry.note)).toBe(true)
    expect(decisionEntry.note).not.toContain('clinical')

    // Quote-side underwriting status still updated inside the transaction.
    const rawQuote = await QuoteModel.findById(quote.id).lean()
    expect(rawQuote.underwritingStatus).toBe('APPROVED')

    // Repository round-trip decrypts every sensitive field.
    const fetched = await underwriting.findCaseById(underwritingCase.id)
    expect(fetched?.memberName).toBe('Asha Sensitive')
    expect(fetched?.agentName).toBe(quoteInput.agentName)
    expect(fetched?.rationale).toBe(rationale)
    expect(fetched?.decidedByName).toBe('Underwriter Sensitive Name')
    expect(fetched?.members).toEqual(quoteInput.members)
    expect(fetched?.statusHistory.map((entry) => entry.note)).toContain(rationale)
    expect(fetched?.statusHistory[1].changedByName).toBe('Underwriter Sensitive Name')
  })
})
