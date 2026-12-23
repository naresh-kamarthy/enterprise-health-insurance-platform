import type {
  ListUnderwritingCasesFilter,
  UnderwritingRepository,
} from './underwriting.repository.ts'
import type { UnderwritingCaseRecord } from './underwriting.types.ts'
import { MongoUnderwritingRepository } from './underwriting.mongoRepository.ts'

class UninitializedUnderwritingRepository implements UnderwritingRepository {
  private fail(): never {
    throw new Error('Underwriting repository has not been initialized')
  }

  findCaseById(_id: string): Promise<UnderwritingCaseRecord | undefined> {
    return this.fail()
  }

  listCases(_filter: ListUnderwritingCasesFilter): Promise<UnderwritingCaseRecord[]> {
    return this.fail()
  }

  startReview(
    _id: string,
    _subject: string,
    _actorName: string,
    _at: Date,
  ): Promise<UnderwritingCaseRecord | undefined> {
    return this.fail()
  }

  decide(
    _id: string,
    _input: {
      decision: 'APPROVED' | 'DECLINED'
      decidedBy: string
      decidedByName: string
      rationale: string
      at: Date
    },
  ): Promise<UnderwritingCaseRecord | undefined> {
    return this.fail()
  }
}

class DelegatingUnderwritingRepository implements UnderwritingRepository {
  private delegate: UnderwritingRepository = new UninitializedUnderwritingRepository()

  setDelegate(repository: UnderwritingRepository) {
    this.delegate = repository
  }

  findCaseById(id: string) {
    return this.delegate.findCaseById(id)
  }

  listCases(filter: ListUnderwritingCasesFilter) {
    return this.delegate.listCases(filter)
  }

  startReview(id: string, subject: string, actorName: string, at: Date) {
    return this.delegate.startReview(id, subject, actorName, at)
  }

  decide(
    id: string,
    input: {
      decision: 'APPROVED' | 'DECLINED'
      decidedBy: string
      decidedByName: string
      rationale: string
      at: Date
    },
  ) {
    return this.delegate.decide(id, input)
  }
}

export const underwritingRepository = new DelegatingUnderwritingRepository()

export function initUnderwritingRepository() {
  underwritingRepository.setDelegate(new MongoUnderwritingRepository())
}
