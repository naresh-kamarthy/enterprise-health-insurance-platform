import { existsSync } from 'node:fs'
import { afterAll } from 'vitest'

const rootEnvPath = '../../.env'
if (existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath)
}

process.env.JWT_ACCESS_SECRET = 'test-secret-that-is-at-least-32-characters'
process.env.FIELD_ENCRYPTION_KEY ??= '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f'
process.env.MONGODB_DB_NAME = 'ehim_test_identity'
process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS = '30000'
// Never attempt real SMTP delivery in tests — the mailer falls back to
// logging reset links, which the password-reset tests capture.
delete process.env.SMTP_URL

if (!process.env.MONGODB_URI) {
  throw new Error('MONGODB_URI is required for tests — set it in the root .env')
}

const { initAuthRepository } = await import('../modules/auth/index.ts')
await initAuthRepository()

const mongoose = (await import('mongoose')).default
if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
  await mongoose.connection.db.dropDatabase()
  // dropDatabase removes indexes created by autoIndex; rebuild them so unique
  // constraints hold for the whole file run.
  await mongoose.connection.syncIndexes()
}

const { createTestUsers } = await import('./fixtures.ts')
await createTestUsers()

afterAll(async () => {
  const mongoose = (await import('mongoose')).default
  if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
    await mongoose.connection.db.dropDatabase()
  }
  await mongoose.disconnect()
})
