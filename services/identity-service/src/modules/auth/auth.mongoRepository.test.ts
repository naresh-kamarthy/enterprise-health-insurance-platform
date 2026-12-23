import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { connectMongo, disconnectMongo } from '../../infrastructure/mongo.ts'
import { AuditEventModel, RefreshSessionModel, UserModel } from './infrastructure/mongoModels.ts'
import { MongoAuthRepository } from './auth.mongoRepository.ts'

const testUserId = 'usr_mongo_repository_test'
const testEmail = 'mongo-repository-test@example.com'

describe('MongoAuthRepository', () => {
  const repository = new MongoAuthRepository()

  beforeAll(async () => {
    await connectMongo()
    await UserModel.deleteOne({ _id: testUserId })
    await UserModel.create({
      _id: testUserId,
      email: testEmail,
      passwordHash: 'scrypt$test$hash',
      displayName: 'Mongo Repository Test',
      roles: ['POLICYHOLDER'],
      mfaEnabled: false,
      mfaSecret: null,
    })
  })

  afterAll(async () => {
    await UserModel.deleteOne({ _id: testUserId })
    await RefreshSessionModel.deleteMany({ userId: testUserId })
    await AuditEventModel.deleteMany({ subject: testUserId })
    await disconnectMongo()
  })

  it('finds users by email and id', async () => {
    const byEmail = await repository.findUserByEmail(testEmail)
    const byId = await repository.findUserById(testUserId)

    expect(byEmail?.id).toBe(testUserId)
    expect(byId?.email).toBe(testEmail)
  })

  it('persists refresh sessions and audit events', async () => {
    const expiresAt = new Date(Date.now() + 60_000)
    const session = await repository.createSession({
      userId: testUserId,
      tokenHash: 'test-token-hash',
      expiresAt,
    })

    const found = await repository.findSessionByTokenHash('test-token-hash')
    expect(found?.id).toBe(session.id)

    await repository.recordAuditEvent({
      type: 'LOGIN_SUCCESS',
      subject: testUserId,
      metadata: { source: 'mongo-test' },
    })

    const events = await repository.listAuditEvents()
    expect(events.some((event) => event.type === 'LOGIN_SUCCESS' && event.subject === testUserId)).toBe(true)

    await repository.revokeSession(session.id)
    const revoked = await repository.findSessionByTokenHash('test-token-hash')
    expect(revoked?.revokedAt).toBeTruthy()
  })
})
