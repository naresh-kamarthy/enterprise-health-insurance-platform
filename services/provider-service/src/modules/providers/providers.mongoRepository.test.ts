import { describe, expect, it } from 'vitest'
import type { FieldCipher } from '@ehim/security'
import { fieldCipher } from '../../platform/fieldCipher.ts'
import { MongoProvidersRepository } from './providers.mongoRepository.ts'
import { ProviderModel } from './infrastructure/mongoModels.ts'
import type { CreateProviderInput, MemberAddress } from './providers.types.ts'

const repository = new MongoProvidersRepository(fieldCipher)

const address: MemberAddress = {
  line1: '1 Hospital Road',
  line2: 'Wing B',
  city: 'Mumbai',
  state: 'Maharashtra',
  postalCode: '400001',
  country: 'IN',
}

function providerInput(overrides: Partial<CreateProviderInput> = {}): CreateProviderInput {
  return {
    ownerUserId: `usr_${Math.random().toString(36).slice(2)}`,
    name: 'Encrypted Care Hospital',
    type: 'HOSPITAL',
    status: 'PENDING',
    contactEmail: 'Contact@TestHospital.example.com',
    contactPhone: '+912240001234',
    address,
    ...overrides,
  }
}

async function rawDocument(id: string) {
  return ProviderModel.findById(id).lean()
}

describe('MongoProvidersRepository field encryption', () => {
  it('stores contact fields as ciphertext and round-trips reads', async () => {
    const created = await repository.createProvider(providerInput())

    expect(created.contactEmail).toBe('contact@testhospital.example.com')
    expect(created.contactPhone).toBe('+912240001234')
    expect(created.address).toEqual(address)

    const raw = await rawDocument(created.id)
    expect(raw.contactEmail).toMatch(/^ehim-enc-v1:/)
    expect(raw.contactPhone).toMatch(/^ehim-enc-v1:/)
    expect(raw.address).toMatch(/^ehim-enc-v1:/)
    expect(JSON.stringify(raw)).not.toContain('testhospital.example.com')
    expect(JSON.stringify(raw)).not.toContain('912240001234')
    expect(JSON.stringify(raw)).not.toContain('Hospital Road')
    // Non-sensitive fields stay plaintext for queries/indexes.
    expect(raw.name).toBe('Encrypted Care Hospital')
    expect(raw.ownerUserId).toBe(created.ownerUserId)
    expect(raw.status).toBe('PENDING')

    const fetched = await repository.findProviderById(created.id)
    expect(fetched?.contactEmail).toBe('contact@testhospital.example.com')
    expect(fetched?.contactPhone).toBe('+912240001234')
    expect(fetched?.address).toEqual(address)
  })

  it('encrypts patched contact fields on update', async () => {
    const created = await repository.createProvider(providerInput())

    const updated = await repository.updateProvider(created.id, {
      contactEmail: 'New@Contact.example.com',
      contactPhone: null,
      address: null,
    })

    expect(updated?.contactEmail).toBe('new@contact.example.com')
    expect(updated?.contactPhone).toBeNull()
    expect(updated?.address).toBeNull()

    const raw = await rawDocument(created.id)
    expect(raw.contactEmail).toMatch(/^ehim-enc-v1:/)
    expect(raw.contactPhone).toBeNull()
    expect(raw.address).toBeNull()

    const fetched = await repository.findProviderById(created.id)
    expect(fetched?.contactEmail).toBe('new@contact.example.com')
  })

  it('decrypts fields when listing providers', async () => {
    const created = await repository.createProvider(providerInput({ status: 'ACTIVE' }))

    const listed = await repository.listProviders({ statuses: ['ACTIVE'], limit: 50 })
    const match = listed.find((provider) => provider.id === created.id)

    expect(match?.contactEmail).toBe('contact@testhospital.example.com')
    expect(match?.address).toEqual(address)
  })

  it('produces distinct ciphertexts for identical plaintext (randomized IV)', async () => {
    const cipher: FieldCipher = fieldCipher
    const first = await repository.createProvider(providerInput())
    const second = await repository.createProvider(
      providerInput({ ownerUserId: 'usr_second_owner' }),
    )

    const rawFirst = await rawDocument(first.id)
    const rawSecond = await rawDocument(second.id)
    expect(rawFirst.contactPhone).not.toBe(rawSecond.contactPhone)
    expect(cipher.isEncrypted(rawFirst.contactPhone)).toBe(true)
  })
})
