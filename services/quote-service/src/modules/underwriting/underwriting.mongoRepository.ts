import mongoose from 'mongoose'
import type {
  ListUnderwritingCasesFilter,
  UnderwritingRepository,
} from './underwriting.repository.ts'
import type { UnderwritingCaseRecord } from './underwriting.types.ts'
import { UnderwritingCaseModel } from './infrastructure/mongoModels.ts'
import { QuoteModel } from '../quotes/infrastructure/mongoModels.ts'
import { toUnderwritingCase } from '../quotes/quotes.mongoRepository.ts'
import { encryptOptionalField } from '../../platform/fieldEncryption.ts'

type CaseDocument = Parameters<typeof toUnderwritingCase>[0]

export class MongoUnderwritingRepository implements UnderwritingRepository {
  async findCaseById(id: string) {
    const document: CaseDocument | null = await UnderwritingCaseModel.findById(id).lean()
    return document ? toUnderwritingCase(document) : undefined
  }

  async listCases(filter: ListUnderwritingCasesFilter) {
    const query: Record<string, unknown> = {}
    if (filter.status) query.status = filter.status
    if (filter.assignedTo) query.assignedTo = filter.assignedTo

    const documents = await UnderwritingCaseModel.find(query)
      .sort({ createdAt: -1 })
      .limit(filter.limit)
      .lean()
    return documents.map((document: CaseDocument) => toUnderwritingCase(document))
  }

  async startReview(id: string, subject: string, actorName: string, at: Date) {
    const updated = await UnderwritingCaseModel.findOneAndUpdate(
      { _id: id, status: 'PENDING' },
      {
        $set: {
          status: 'UNDER_REVIEW',
          assignedTo: subject,
          assignedToName: encryptOptionalField(actorName),
          updatedAt: at,
        },
        $push: {
          statusHistory: {
            status: 'UNDER_REVIEW',
            changedAt: at,
            changedBy: subject,
            changedByName: encryptOptionalField(actorName),
            note: null,
          },
        },
      },
      { returnDocument: 'after' },
    ).lean()
    return updated ? toUnderwritingCase(updated) : undefined
  }

  async decide(
    id: string,
    input: {
      decision: 'APPROVED' | 'DECLINED'
      decidedBy: string
      decidedByName: string
      rationale: string
      at: Date
    },
  ) {
    const session = await mongoose.startSession()
    try {
      let result: UnderwritingCaseRecord | undefined
      await session.withTransaction(async () => {
        const updated = await UnderwritingCaseModel.findOneAndUpdate(
          { _id: id, status: 'UNDER_REVIEW' },
          {
            $set: {
              status: input.decision,
              decidedBy: input.decidedBy,
              decidedByName: encryptOptionalField(input.decidedByName),
              decidedAt: input.at,
              rationale: encryptOptionalField(input.rationale),
              updatedAt: input.at,
            },
            $push: {
              statusHistory: {
                status: input.decision,
                changedAt: input.at,
                changedBy: input.decidedBy,
                changedByName: encryptOptionalField(input.decidedByName),
                note: encryptOptionalField(input.rationale),
              },
            },
          },
          { session, returnDocument: 'after' },
        ).lean()

        if (!updated) return

        await QuoteModel.updateOne(
          { _id: updated.quoteId },
          { $set: { underwritingStatus: input.decision } },
          { session },
        )

        result = toUnderwritingCase(updated)
      })
      return result
    } finally {
      await session.endSession()
    }
  }
}
