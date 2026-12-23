import type {
  CreateDependentInput,
  CreateMemberInput,
  Dependent,
  MemberProfile,
  UpdateDependentInput,
  UpdateMemberInput,
} from './members.types.ts'

export interface MembersRepository {
  findMemberByUserId(userId: string): Promise<MemberProfile | undefined>
  findMemberById(id: string): Promise<MemberProfile | undefined>
  findMembersByIds(ids: string[]): Promise<MemberProfile[]>
  searchMembers(query: string, limit: number): Promise<MemberProfile[]>
  createMember(input: CreateMemberInput): Promise<MemberProfile>
  updateMember(id: string, patch: UpdateMemberInput): Promise<MemberProfile | undefined>
  createDependent(input: CreateDependentInput): Promise<Dependent>
  listActiveDependents(memberId: string): Promise<Dependent[]>
  findDependentById(id: string): Promise<Dependent | undefined>
  updateDependent(
    id: string,
    memberId: string,
    patch: UpdateDependentInput,
  ): Promise<Dependent | undefined>
  removeDependent(id: string, memberId: string): Promise<boolean>
}
