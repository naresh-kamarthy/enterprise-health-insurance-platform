import { existsSync } from 'node:fs'
import { afterAll } from 'vitest'

const rootEnvPath = '../../.env'
if (existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath)
}

process.env.JWT_ACCESS_SECRET = 'test-secret-that-is-at-least-32-characters'
process.env.FIELD_ENCRYPTION_KEY ??= '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f'
process.env.MONGODB_DB_NAME = 'ehim_test_quote'
process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS = '30000'

if (!process.env.MONGODB_URI) {
  throw new Error('MONGODB_URI is required for tests — set it in the root .env')
}

const { startStubDownstreams } = await import('./stubDownstreams.ts')
const stubs = await startStubDownstreams()

process.env.MEMBER_SERVICE_URL = stubs.memberUrl
process.env.PRODUCT_SERVICE_URL = stubs.productUrl
process.env.AGENT_SERVICE_URL = stubs.agentUrl

const { initQuotesRepository, initUnderwritingRepository } = await import('../modules/quotes/index.ts')
await initQuotesRepository()
initUnderwritingRepository()

const mongoose = (await import('mongoose')).default
if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
  await mongoose.connection.db.dropDatabase()
  // dropDatabase removes indexes created by autoIndex; rebuild them so unique
  // constraints hold for the whole file run.
  await mongoose.connection.syncIndexes()
}

afterAll(async () => {
  await stubs.close()
  const mongoose = (await import('mongoose')).default
  if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
    await mongoose.connection.db.dropDatabase()
  }
  await mongoose.disconnect()
})
