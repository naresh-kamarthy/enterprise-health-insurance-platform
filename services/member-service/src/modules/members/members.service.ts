import type { MemberStatus, Principal } from '@ehim/contracts'
import { membersRepository } from './members.container.ts'
import type {
  CreateDependentInput,
  Dependent,
  MemberProfile,
  UpdateDependentInput,
  UpdateMemberInput,
} from './members.types.ts'

type MemberProfileResponse = {
  id: string
  userId: string
  fullName: string
  dateOfBirth: string | null
  gender: MemberProfile['gender']
  phone: string | null
  email: string | null
  address: MemberProfile['address']
  status: MemberProfile['status']
  createdAt: string
  updatedAt: string
}

type DependentResponse = {
  id: string
  memberId: string
  fullName: string
  relationship: Dependent['relationship']
  dateOfBirth: string
  gender: Dependent['gender']
  phone: string | null
  status: Dependent['status']
  createdAt: string
  updatedAt: string
}

export function toMemberProfileResponse(member: MemberProfile): MemberProfileResponse {
  return {
    id: member.id,
    userId: member.userId,
    fullName: member.fullName,
    dateOfBirth: member.dateOfBirth,
    gender: member.gender,
    phone: member.phone,
    email: member.email,
    address: member.address,
    status: member.status,
    createdAt: member.createdAt.toISOString(),
    updatedAt: member.updatedAt.toISOString(),
  }
}

export function toDependentResponse(dependent: Dependent): DependentResponse {
  return {
    id: dependent.id,
    memberId: dependent.memberId,
    fullName: dependent.fullName,
    relationship: dependent.relationship,
    dateOfBirth: dependent.dateOfBirth,
    gender: dependent.gender,
    phone: dependent.phone,
    status: dependent.status,
    createdAt: dependent.createdAt.toISOString(),
    updatedAt: dependent.updatedAt.toISOString(),
  }
}

function memberStatusFor(principal: Principal): MemberStatus {
  // Tokens minted before account gating carry no claim; treat them as active.
  return principal.accountStatus === 'PENDING' || principal.accountStatus === 'REJECTED'
    ? 'PENDING'
    : 'ACTIVE'
}

async function reconcileMemberStatus(member: MemberProfile, principal: Principal) {
  if (member.status === 'PENDING' && principal.accountStatus === 'ACTIVE') {
    const updated = await membersRepository.updateMember(member.id, { status: 'ACTIVE' })
    return updated ?? member
  }
  return member
}

async function getOrCreateMyProfile(principal: Principal) {
  const existing = await membersRepository.findMemberByUserId(principal.subject)
  if (existing) return reconcileMemberStatus(existing, principal)

  const profile = principal.profile
  return membersRepository.createMember({
    userId: principal.subject,
    fullName: principal.displayName,
    dateOfBirth: profile?.dateOfBirth ?? null,
    gender: profile?.gender ?? 'UNDISCLOSED',
    phone: profile?.phone ?? null,
    email: principal.email ?? null,
    address: profile?.address ?? null,
    status: memberStatusFor(principal),
  })
}

export async function getMyProfile(principal: Principal) {
  return getOrCreateMyProfile(principal)
}

/** * Reads another member's profile for staff quoting/eligibility flows.
 * Callers are restricted to directory roles at the route layer.
 */
export async function getMemberProfileById(memberId: string) {
  return membersRepository.findMemberById(memberId)
}

export async function listMemberDependents(memberId: string) {
  return membersRepository.listActiveDependents(memberId)
}

export async function updateMyProfile(principal: Principal, patch: UpdateMemberInput) {
  const member = await getOrCreateMyProfile(principal)
  const updated = await membersRepository.updateMember(member.id, patch)
  return updated ?? member
}

export async function listMyDependents(principal: Principal) {
  const member = await getOrCreateMyProfile(principal)
  return membersRepository.listActiveDependents(member.id)
}

export async function addMyDependent(
  principal: Principal,
  input: Omit<CreateDependentInput, 'memberId'>,
) {
  const member = await getOrCreateMyProfile(principal)
  return membersRepository.createDependent({ ...input, memberId: member.id })
}

export async function updateMyDependent(
  principal: Principal,
  dependentId: string,
  patch: UpdateDependentInput,
) {
  const member = await getOrCreateMyProfile(principal)
  return membersRepository.updateDependent(dependentId, member.id, patch)
}

export async function removeMyDependent(principal: Principal, dependentId: string) {
  const member = await getOrCreateMyProfile(principal)
  return membersRepository.removeDependent(dependentId, member.id)
}

type MemberDirectoryEntry = {
  id: string
  fullName: string
  status: MemberProfile['status']
}

/** * Resolves member IDs to display names for staff work queues. Callers pass
 * only the IDs they already see on claims, coverages, or review items.
 */
export async function lookupMembers(ids: string[]): Promise<MemberDirectoryEntry[]> {
  const members = await membersRepository.findMembersByIds(ids)
  return members.map((member) => ({
    id: member.id,
    fullName: member.fullName,
    status: member.status,
  }))
}

/** * Searches member profiles by name for staff pickers (claims, coverage
 * eligibility). Returns the same directory shape as lookupMembers.
 */
export async function searchMembers(
  query: string,
  limit = 20,
): Promise<MemberDirectoryEntry[]> {
  const members = await membersRepository.searchMembers(query, limit)
  return members.map((member) => ({
    id: member.id,
    fullName: member.fullName,
    status: member.status,
  }))
}
