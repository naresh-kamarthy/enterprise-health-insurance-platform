import { randomUUID } from 'node:crypto'
import type { FieldCipher } from '@ehim/security'
import type { ProvidersRepository } from './providers.repository.ts'
import type {
  CreateProviderInput,
  MemberAddress,
  ProviderListFilter,
  ProviderOrganization,
  UpdateProviderInput,
} from './providers.types.ts'
import { ProviderModel } from './infrastructure/mongoModels.ts'

type ProviderDocument = {
  _id: string
  ownerUserId: string
  name: string
  type: ProviderOrganization['type']
  status: ProviderOrganization['status']
  contactEmail: string | null
  contactPhone: string | null
  address: string | null
  createdAt: Date
  updatedAt: Date
}

function normalizeEmail(value: string | null): string | null {
  return value === null ? null : value.trim().toLowerCase()
}

function decryptNullableString(
  cipher: FieldCipher,
  value: string | null | undefined,
): string | null {
  if (value === null || value === undefined) return null
  return cipher.decrypt(value) as string
}

function decryptAddress(
  cipher: FieldCipher,
  value: string | null | undefined,
): MemberAddress | null {
  if (value === null || value === undefined) return null
  return cipher.decrypt(value) as MemberAddress
}

export class MongoProvidersRepository implements ProvidersRepository {
  private readonly cipher: FieldCipher

  constructor(cipher: FieldCipher) {
    this.cipher = cipher
  }

  private toProvider(document: ProviderDocument): ProviderOrganization {
    return {
      id: document._id,
      ownerUserId: document.ownerUserId,
      name: document.name,
      type: document.type,
      status: document.status,
      contactEmail: decryptNullableString(this.cipher, document.contactEmail),
      contactPhone: decryptNullableString(this.cipher, document.contactPhone),
      address: decryptAddress(this.cipher, document.address),
      createdAt: document.createdAt,
      updatedAt: document.updatedAt,
    }
  }

  private encryptNullableString(value: string | null): string | null {
    return value === null ? null : this.cipher.encrypt(value)
  }

  private encryptAddress(address: MemberAddress | null): string | null {
    return address === null ? null : this.cipher.encrypt(address)
  }

  async findProviderById(id: string) {
    const document: ProviderDocument | null = await ProviderModel.findById(id).lean()
    return document ? this.toProvider(document) : undefined
  }

  async findProviderByOwnerUserId(userId: string) {
    const document: ProviderDocument | null = await ProviderModel.findOne({ ownerUserId: userId }).lean()
    return document ? this.toProvider(document) : undefined
  }

  async createProvider(input: CreateProviderInput) {
    const now = new Date()
    const document: ProviderDocument = {
      _id: `prv_${randomUUID()}`,
      ownerUserId: input.ownerUserId,
      name: input.name,
      type: input.type,
      status: input.status,
      contactEmail: this.encryptNullableString(normalizeEmail(input.contactEmail)),
      contactPhone: this.encryptNullableString(input.contactPhone),
      address: this.encryptAddress(input.address),
      createdAt: now,
      updatedAt: now,
    }

    await ProviderModel.create(document)
    return this.toProvider(document)
  }

  async updateProvider(id: string, patch: UpdateProviderInput) {
    const $set: Record<string, unknown> = { ...patch, updatedAt: new Date() }
    if (patch.contactEmail !== undefined) {
      $set.contactEmail = this.encryptNullableString(normalizeEmail(patch.contactEmail ?? null))
    }
    if (patch.contactPhone !== undefined) {
      $set.contactPhone = this.encryptNullableString(patch.contactPhone ?? null)
    }
    if (patch.address !== undefined) {
      $set.address = this.encryptAddress(patch.address ?? null)
    }

    const document = await ProviderModel.findByIdAndUpdate(
      id,
      { $set },
      { new: true },
    ).lean()

    return document ? this.toProvider(document as ProviderDocument) : undefined
  }

  async listProviders(filter: ProviderListFilter) {
    const query: Record<string, unknown> = {}
    if (filter.statuses && filter.statuses.length > 0) {
      query.status = filter.statuses.length === 1 ? filter.statuses[0] : { $in: filter.statuses }
    }
    if (filter.query) {
      query.name = { $regex: filter.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
    }

    const documents = await ProviderModel.find(query)
      .sort({ name: 1 })
      .limit(filter.limit)
      .lean()

    return documents.map((document: any) => this.toProvider(document))
  }
}
