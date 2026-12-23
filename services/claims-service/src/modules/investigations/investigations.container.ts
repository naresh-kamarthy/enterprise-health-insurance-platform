import { env } from '../../config/env.ts'
import { connectMongo } from '../../infrastructure/mongo.ts'
import { MongoInvestigationRepository } from './investigations.mongoRepository.ts'
import type { InvestigationRepository } from './investigations.repository.ts'
import type {
  CreateInvestigationInput,
  InvestigationEventRecord,
  InvestigationListFilter,
  InvestigationRecord,
  InvestigationUpdate,
} from './investigations.types.ts'

class UninitializedInvestigationRepository implements InvestigationRepository {
  private fail(): never {
    throw new Error('Investigation repository has not been initialized')
  }

  createInvestigationWithOutbox(
    _investigation: CreateInvestigationInput,
    _event: Omit<InvestigationEventRecord, 'id' | 'occurredAt'>,
  ): Promise<InvestigationRecord> {
    return this.fail()
  }

  findInvestigationById(_id: string): Promise<InvestigationRecord | undefined> {
    return this.fail()
  }

  findInvestigationByIdempotencyKey(
    _userId: string,
    _key: string,
  ): Promise<InvestigationRecord | undefined> {
    return this.fail()
  }

  findOpenInvestigationForSubject(
    _subjectType: InvestigationRecord['subjectType'],
    _subjectId: string,
  ): Promise<InvestigationRecord | undefined> {
    return this.fail()
  }

  applyInvestigationUpdate(
    _id: string,
    _fromStatuses: InvestigationRecord['status'][],
    _update: InvestigationUpdate,
  ): Promise<InvestigationRecord | undefined> {
    return this.fail()
  }

  listInvestigations(_filter: InvestigationListFilter): Promise<InvestigationRecord[]> {
    return this.fail()
  }
}

class DelegatingInvestigationRepository implements InvestigationRepository {
  private delegate: InvestigationRepository = new UninitializedInvestigationRepository()

  setDelegate(repository: InvestigationRepository) {
    this.delegate = repository
  }

  createInvestigationWithOutbox(
    investigation: CreateInvestigationInput,
    event: Omit<InvestigationEventRecord, 'id' | 'occurredAt'>,
  ) {
    return this.delegate.createInvestigationWithOutbox(investigation, event)
  }

  findInvestigationById(id: string) {
    return this.delegate.findInvestigationById(id)
  }

  findInvestigationByIdempotencyKey(userId: string, key: string) {
    return this.delegate.findInvestigationByIdempotencyKey(userId, key)
  }

  findOpenInvestigationForSubject(
    subjectType: InvestigationRecord['subjectType'],
    subjectId: string,
  ) {
    return this.delegate.findOpenInvestigationForSubject(subjectType, subjectId)
  }

  applyInvestigationUpdate(
    id: string,
    fromStatuses: InvestigationRecord['status'][],
    update: InvestigationUpdate,
  ) {
    return this.delegate.applyInvestigationUpdate(id, fromStatuses, update)
  }

  listInvestigations(filter: InvestigationListFilter) {
    return this.delegate.listInvestigations(filter)
  }
}

export const investigationRepository = new DelegatingInvestigationRepository()

export async function initInvestigationRepository() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required for the investigation repository')
  }

  await connectMongo()
  investigationRepository.setDelegate(new MongoInvestigationRepository())
}
