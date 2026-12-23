import { describe, expect, it } from 'vitest'
import { encryptField } from '../../platform/fieldEncryption.ts'
import { decryptingCoverageOutboxModel } from './coverage.outbox.ts'

const baseRecord = {
  _id: 'out_1',
  id: 'out_1',
  aggregateId: 'cov_1',
  type: 'coverage.enrolled',
  payload: {},
  occurredAt: new Date('2026-01-01T00:00:00.000Z'),
  publishedAt: null,
  attempts: 0,
}

function fakeModel(records: Record<string, unknown>[]) {
  return {
    find: () => ({
      sort: () => ({
        limit: () => ({
          lean: () => Promise.resolve(records),
        }),
      }),
    }),
    findByIdAndUpdate: (id: string, update: unknown) => ({ id, update }),
  }
}

describe('decryptingCoverageOutboxModel', () => {
  it('decrypts encrypted premium totals and passes plaintext through', async () => {
    const encrypted = encryptField<number>(4200)
    const model = decryptingCoverageOutboxModel(
      fakeModel([
        { ...baseRecord, totalPremiumPaise: encrypted },
        { ...baseRecord, id: 'out_2', totalPremiumPaise: 4200 },
        { ...baseRecord, id: 'out_3', totalPremiumPaise: null },
      ]) as never,
    )

    const docs = (await model
      .find({})
      .sort({})
      .limit(10)
      .lean()) as { id: string; totalPremiumPaise: unknown }[]

    expect(docs[0]?.totalPremiumPaise).toBe(4200)
    expect(docs[1]?.totalPremiumPaise).toBe(4200)
    expect(docs[2]?.totalPremiumPaise).toBeNull()
  })

  it('delegates findByIdAndUpdate to the underlying model', () => {
    const inner = fakeModel([])
    const model = decryptingCoverageOutboxModel(inner as never)
    expect(model.findByIdAndUpdate('out_1', { publishedAt: new Date() })).toEqual({
      id: 'out_1',
      update: { publishedAt: expect.any(Date) },
    })
  })
})
