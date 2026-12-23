import { randomUUID } from 'node:crypto'
import { fieldCipher } from '../../platform/fieldCipher.ts'
import type { MembersRepository } from './members.repository.ts'
import type {
  CreateDependentInput,
  CreateMemberInput,
  Dependent,
  MemberProfile,
  UpdateDependentInput,
  UpdateMemberInput,
} from './members.types.ts'
import { DependentModel, MemberModel } from './infrastructure/mongoModels.ts'

// Member PII (fullName, dateOfBirth, phone, email, address) and dependent PII
// (fullName, dateOfBirth, phone) are stored as AES-256-GCM ciphertext
// (`ehim-enc-v1:...`). Documents written before field encryption hold
// plaintext and pass through the decrypt helpers unchanged.

function encryptNullable(value: unknown): string | null {
  if (value === null || value === undefined) return null
  return fieldCipher.encrypt(value)
}

function decryptNullable<T>(value: unknown): T | null {
  if (value === null || value === undefined) return null
  return (typeof value === 'string' ? fieldCipher.decrypt(value) : value) as T
}

function decryptString(value: unknown): string {
  return typeof value === 'string' ? (fieldCipher.decrypt(value) as string) : String(value)
}

function encryptMemberEmail(email: string | null): string | null {
  return email === null ? null : fieldCipher.encrypt(email.toLowerCase())
}

const ENCRYPTED_MEMBER_FIELDS = new Set(['fullName', 'dateOfBirth', 'phone', 'email', 'address'])
const ENCRYPTED_DEPENDENT_FIELDS = new Set(['fullName', 'dateOfBirth', 'phone'])

function encryptPatch<T extends Record<string, unknown>>(patch: T, encryptedFields: Set<string>) {
  const $set: Record<string, unknown> = { updatedAt: new Date() }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue
    if (!encryptedFields.has(key)) {
      $set[key] = value
    } else if (key === 'email' && typeof value === 'string') {
      $set[key] = encryptMemberEmail(value)
    } else {
      $set[key] = encryptNullable(value)
    }
  }
  return $set
}

type MemberDocument = {
  _id: string
  userId: string
  fullName: string
  dateOfBirth: string | null
  gender: MemberProfile['gender']
  phone: string | null
  email: string | null
  address: unknown
  status: MemberProfile['status']
  createdAt: Date
  updatedAt: Date
}

function toMember(document: MemberDocument): MemberProfile {
  return {
    id: document._id,
    userId: document.userId,
    fullName: decryptString(document.fullName),
    dateOfBirth: decryptNullable<string>(document.dateOfBirth),
    gender: document.gender,
    phone: decryptNullable<string>(document.phone),
    email: decryptNullable<string>(document.email),
    address: decryptNullable<MemberProfile['address']>(document.address),
    status: document.status,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  }
}

function toDependent(document: {
  _id: string
  memberId: string
  fullName: string
  relationship: Dependent['relationship']
  dateOfBirth: string
  gender: Dependent['gender']
  phone: string | null
  status: Dependent['status']
  createdAt: Date
  updatedAt: Date
}): Dependent {
  return {
    id: document._id,
    memberId: document.memberId,
    fullName: decryptString(document.fullName),
    relationship: document.relationship,
    dateOfBirth: decryptString(document.dateOfBirth),
    gender: document.gender,
    phone: decryptNullable<string>(document.phone),
    status: document.status,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  }
}

export class MongoMembersRepository implements MembersRepository {
  async findMemberByUserId(userId: string) {
    const document: MemberDocument | null = await MemberModel.findOne({ userId }).lean()
    return document ? toMember(document) : undefined
  }

  async findMemberById(id: string) {
    const document: MemberDocument | null = await MemberModel.findById(id).lean()
    return document ? toMember(document) : undefined
  }

  async findMembersByIds(ids: string[]) {
    const documents: MemberDocument[] = await MemberModel.find({ _id: { $in: ids } }).lean()
    return documents.map((document) => toMember(document))
  }

  async searchMembers(query: string, limit: number) {
    // fullName is encrypted at rest, so substring matching cannot run in
    // Mongo. Decrypt candidates in memory and apply the same literal,
    // case-insensitive substring semantics the previous escaped regex used.
    const documents: MemberDocument[] = await MemberModel.find().lean()
    const needle = query.toLowerCase()
    return documents
      .map((document) => toMember(document))
      .filter((member) => member.fullName.toLowerCase().includes(needle))
      .sort((left, right) => (left.fullName < right.fullName ? -1 : left.fullName > right.fullName ? 1 : 0))
      .slice(0, limit)
  }

  async createMember(input: CreateMemberInput) {
    const now = new Date()
    const document = {
      _id: `mbr_${randomUUID()}`,
      userId: input.userId,
      fullName: fieldCipher.encrypt(input.fullName),
      dateOfBirth: encryptNullable(input.dateOfBirth),
      gender: input.gender,
      phone: encryptNullable(input.phone),
      email: encryptMemberEmail(input.email),
      address: input.address ? fieldCipher.encrypt(input.address) : null,
      status: input.status,
      createdAt: now,
      updatedAt: now,
    }

    await MemberModel.create(document)
    return toMember(document)
  }

  async updateMember(id: string, patch: UpdateMemberInput) {
    const document = await MemberModel.findByIdAndUpdate(
      id,
      { $set: encryptPatch(patch, ENCRYPTED_MEMBER_FIELDS) },
      { new: true },
    ).lean()

    return document ? toMember(document as MemberDocument) : undefined
  }

  async createDependent(input: CreateDependentInput) {
    const now = new Date()
    const document = {
      _id: `dep_${randomUUID()}`,
      memberId: input.memberId,
      fullName: fieldCipher.encrypt(input.fullName),
      relationship: input.relationship,
      dateOfBirth: fieldCipher.encrypt(input.dateOfBirth),
      gender: input.gender,
      phone: encryptNullable(input.phone),
      status: 'ACTIVE' as const,
      createdAt: now,
      updatedAt: now,
    }

    await DependentModel.create(document)
    return toDependent(document)
  }

  async listActiveDependents(memberId: string) {
    const documents = await DependentModel.find({ memberId, status: 'ACTIVE' })
      .sort({ createdAt: 1 })
      .lean()

    return documents.map((document: any) => toDependent(document))
  }

  async findDependentById(id: string) {
    const document = await DependentModel.findById(id).lean()
    return document ? toDependent(document as any) : undefined
  }

  async updateDependent(id: string, memberId: string, patch: UpdateDependentInput) {
    const document = await DependentModel.findOneAndUpdate(
      { _id: id, memberId, status: 'ACTIVE' },
      { $set: encryptPatch(patch, ENCRYPTED_DEPENDENT_FIELDS) },
      { new: true },
    ).lean()

    return document ? toDependent(document as any) : undefined
  }

  async removeDependent(id: string, memberId: string) {
    const result = await DependentModel.updateOne(
      { _id: id, memberId, status: 'ACTIVE' },
      { $set: { status: 'REMOVED', updatedAt: new Date() } },
    )
    return result.modifiedCount > 0
  }
}
