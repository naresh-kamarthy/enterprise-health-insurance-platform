import { describe, expect, it } from 'vitest'
import { fieldCipher } from '../../platform/fieldCipher.ts'
import { MongoAgentRepository } from './agents.mongoRepository.ts'
import { AgentModel } from './infrastructure/mongoModels.ts'
import type { AgentEventRecord, CreateAgentInput } from './agents.types.ts'

const repository = new MongoAgentRepository(fieldCipher)

function agentInput(overrides: Partial<CreateAgentInput> = {}): CreateAgentInput {
  return {
    userId: null,
    fullName: 'Ravi Kumar',
    email: 'ravi.agent@example.com',
    phone: '+919876543210',
    agencyId: null,
    parentAgentId: null,
    licenseNumber: 'IRDAI-AG-12345',
    licenseExpiry: null,
    territory: null,
    productIds: [],
    createdBy: 'usr_admin_test',
    idempotencyKey: `idem_${Math.random().toString(36).slice(2)}`,
    ...overrides,
  }
}

function agentEvent(): Omit<AgentEventRecord, 'id' | 'occurredAt'> {
  return {
    type: 'agents.agent.updated',
    agentId: '',
    reference: '',
    status: 'PENDING',
    agencyId: null,
    parentAgentId: null,
  }
}

async function rawDocument(id: string) {
  return AgentModel.findById(id).lean()
}

describe('MongoAgentRepository field encryption', () => {
  it('stores PII and license number as ciphertext and round-trips reads', async () => {
    const created = await repository.createAgentWithOutbox(agentInput(), agentEvent())

    expect(created.fullName).toBe('Ravi Kumar')
    expect(created.email).toBe('ravi.agent@example.com')
    expect(created.phone).toBe('+919876543210')
    expect(created.licenseNumber).toBe('IRDAI-AG-12345')
    expect(created.statusHistory[0]?.note).toBe('Agent registered')

    const raw = await rawDocument(created.id)
    for (const field of ['fullName', 'email', 'phone', 'licenseNumber'] as const) {
      expect(raw[field]).toMatch(/^ehim-enc-v1:/)
    }
    expect(raw.statusHistory[0].note).toMatch(/^ehim-enc-v1:/)
    const serialized = JSON.stringify(raw)
    expect(serialized).not.toContain('Ravi Kumar')
    expect(serialized).not.toContain('ravi.agent@example.com')
    expect(serialized).not.toContain('9876543210')
    expect(serialized).not.toContain('IRDAI-AG-12345')
    expect(serialized).not.toContain('Agent registered')
    // Non-sensitive fields stay plaintext for queries/indexes.
    expect(raw.reference).toBe(created.reference)
    expect(raw.status).toBe('PENDING')
    expect(raw.createdBy).toBe('usr_admin_test')
    expect(raw.statusHistory[0].status).toBe('PENDING')
    expect(raw.statusHistory[0].changedBy).toBe('usr_admin_test')

    const fetched = await repository.findAgentById(created.id)
    expect(fetched?.fullName).toBe('Ravi Kumar')
    expect(fetched?.licenseNumber).toBe('IRDAI-AG-12345')
    expect(fetched?.statusHistory[0]?.note).toBe('Agent registered')
  })

  it('encrypts patched PII fields on update', async () => {
    const created = await repository.createAgentWithOutbox(agentInput(), agentEvent())

    const updated = await repository.updateAgent(created.id, {
      fullName: 'Priya Sharma',
      email: null,
      licenseNumber: 'IRDAI-AG-99999',
    })

    expect(updated?.fullName).toBe('Priya Sharma')
    expect(updated?.email).toBeNull()
    expect(updated?.licenseNumber).toBe('IRDAI-AG-99999')

    const raw = await rawDocument(created.id)
    expect(raw.fullName).toMatch(/^ehim-enc-v1:/)
    expect(raw.email).toBeNull()
    expect(raw.licenseNumber).toMatch(/^ehim-enc-v1:/)
    expect(JSON.stringify(raw)).not.toContain('Priya Sharma')
    expect(JSON.stringify(raw)).not.toContain('IRDAI-AG-99999')

    const fetched = await repository.findAgentById(created.id)
    expect(fetched?.fullName).toBe('Priya Sharma')
    expect(fetched?.email).toBeNull()
  })

  it('encrypts status-history notes on transition and round-trips them', async () => {
    const created = await repository.createAgentWithOutbox(agentInput(), agentEvent())

    const updated = await repository.transitionAgentStatus(
      created.id,
      ['PENDING'],
      'ACTIVE',
      {
        status: 'ACTIVE',
        changedAt: new Date(),
        changedBy: 'usr_admin_test',
        note: 'Documents verified by compliance',
      },
      agentEvent(),
    )

    expect(updated?.status).toBe('ACTIVE')
    expect(updated?.statusHistory.at(-1)?.note).toBe('Documents verified by compliance')

    const raw = await rawDocument(created.id)
    const lastEntry = raw.statusHistory.at(-1)
    expect(lastEntry.note).toMatch(/^ehim-enc-v1:/)
    expect(JSON.stringify(raw)).not.toContain('Documents verified by compliance')

    const fetched = await repository.findAgentById(created.id)
    expect(fetched?.statusHistory.at(-1)?.note).toBe('Documents verified by compliance')
  })

  it('keeps queryable fields plaintext so list filters still work', async () => {
    const created = await repository.createAgentWithOutbox(
      agentInput({ agencyId: 'agy_test_1' }),
      agentEvent(),
    )

    const listed = await repository.listAgents({ agencyId: 'agy_test_1', limit: 50 })
    const match = listed.find((agent) => agent.id === created.id)

    expect(match?.fullName).toBe('Ravi Kumar')
    expect(match?.licenseNumber).toBe('IRDAI-AG-12345')
  })
})
