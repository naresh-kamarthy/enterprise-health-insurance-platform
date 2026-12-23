import { env } from '../../config/env.ts'
import { connectMongo } from '../../infrastructure/mongo.ts'
import { MongoMembersRepository } from './members.mongoRepository.ts'
import type { MembersRepository } from './members.repository.ts'
import type {
  CreateDependentInput,
  CreateMemberInput,
  Dependent,
  MemberProfile,
  UpdateDependentInput,
  UpdateMemberInput,
} from './members.types.ts'

class UninitializedMembersRepository implements MembersRepository {
  private fail(): never {
    throw new Error('Members repository has not been initialized')
  }

  findMemberByUserId(_userId: string): Promise<MemberProfile | undefined> {
    return this.fail()
  }

  findMemberById(_id: string): Promise<MemberProfile | undefined> {
    return this.fail()
  }

  findMembersByIds(_ids: string[]): Promise<MemberProfile[]> {
    return this.fail()
  }

  searchMembers(_query: string, _limit: number): Promise<MemberProfile[]> {
    return this.fail()
  }

  createMember(_input: CreateMemberInput): Promise<MemberProfile> {
    return this.fail()
  }

  updateMember(_id: string, _patch: UpdateMemberInput): Promise<MemberProfile | undefined> {
    return this.fail()
  }

  createDependent(_input: CreateDependentInput): Promise<Dependent> {
    return this.fail()
  }

  listActiveDependents(_memberId: string): Promise<Dependent[]> {
    return this.fail()
  }

  findDependentById(_id: string): Promise<Dependent | undefined> {
    return this.fail()
  }

  updateDependent(
    _id: string,
    _memberId: string,
    _patch: UpdateDependentInput,
  ): Promise<Dependent | undefined> {
    return this.fail()
  }

  removeDependent(_id: string, _memberId: string): Promise<boolean> {
    return this.fail()
  }
}

class DelegatingMembersRepository implements MembersRepository {
  private delegate: MembersRepository = new UninitializedMembersRepository()

  setDelegate(repository: MembersRepository) {
    this.delegate = repository
  }

  findMemberByUserId(userId: string) {
    return this.delegate.findMemberByUserId(userId)
  }

  findMemberById(id: string) {
    return this.delegate.findMemberById(id)
  }

  findMembersByIds(ids: string[]) {
    return this.delegate.findMembersByIds(ids)
  }

  searchMembers(query: string, limit: number) {
    return this.delegate.searchMembers(query, limit)
  }

  createMember(input: CreateMemberInput) {
    return this.delegate.createMember(input)
  }

  updateMember(id: string, patch: UpdateMemberInput) {
    return this.delegate.updateMember(id, patch)
  }

  createDependent(input: CreateDependentInput) {
    return this.delegate.createDependent(input)
  }

  listActiveDependents(memberId: string) {
    return this.delegate.listActiveDependents(memberId)
  }

  findDependentById(id: string) {
    return this.delegate.findDependentById(id)
  }

  updateDependent(id: string, memberId: string, patch: UpdateDependentInput) {
    return this.delegate.updateDependent(id, memberId, patch)
  }

  removeDependent(id: string, memberId: string) {
    return this.delegate.removeDependent(id, memberId)
  }
}

export const membersRepository = new DelegatingMembersRepository()

export async function initMembersRepository() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required for the members repository')
  }

  await connectMongo()
  membersRepository.setDelegate(new MongoMembersRepository())
}
