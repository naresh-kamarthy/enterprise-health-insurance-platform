import type {
  DependentRelationship,
  DependentStatus,
  MemberAddress,
  MemberGender,
  MemberStatus,
} from '@ehim/contracts'

export type { MemberAddress, MemberGender }

export type MemberProfile = {
  id: string
  userId: string
  fullName: string
  dateOfBirth: string | null
  gender: MemberGender
  phone: string | null
  email: string | null
  address: MemberAddress | null
  status: MemberStatus
  createdAt: Date
  updatedAt: Date
}

export type Dependent = {
  id: string
  memberId: string
  fullName: string
  relationship: DependentRelationship
  dateOfBirth: string
  gender: MemberGender
  phone: string | null
  status: DependentStatus
  createdAt: Date
  updatedAt: Date
}

export type CreateMemberInput = {
  userId: string
  fullName: string
  dateOfBirth: string | null
  gender: MemberGender
  phone: string | null
  email: string | null
  address: MemberAddress | null
  status: MemberStatus
}

export type UpdateMemberInput = {
  fullName?: string | undefined
  dateOfBirth?: string | null | undefined
  gender?: MemberGender | undefined
  phone?: string | null | undefined
  email?: string | null | undefined
  address?: MemberAddress | null | undefined
  status?: MemberStatus | undefined
}

export type CreateDependentInput = {
  memberId: string
  fullName: string
  relationship: DependentRelationship
  dateOfBirth: string
  gender: MemberGender
  phone: string | null
}

export type UpdateDependentInput = {
  fullName?: string | undefined
  relationship?: DependentRelationship | undefined
  dateOfBirth?: string | undefined
  gender?: MemberGender | undefined
  phone?: string | null | undefined
}
