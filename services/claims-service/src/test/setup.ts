import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll } from 'vitest'

const rootEnvPath = '../../.env'
if (existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath)
}

process.env.JWT_ACCESS_SECRET = 'test-secret-that-is-at-least-32-characters'
process.env.FIELD_ENCRYPTION_KEY ??= '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f'
process.env.MONGODB_DB_NAME = 'ehim_test_claims'
process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS = '30000'

if (!process.env.MONGODB_URI) {
  throw new Error('MONGODB_URI is required for tests — set it in the root .env')
}

const { startStubDownstreams } = await import('./stubDownstreams.ts')
const stubs = await startStubDownstreams()

process.env.COVERAGE_SERVICE_URL = stubs.coverageUrl
process.env.MEMBER_SERVICE_URL = stubs.memberUrl
process.env.PROVIDER_SERVICE_URL = stubs.providerUrl
process.env.PRODUCT_SERVICE_URL = stubs.productUrl
process.env.CLAIMS_APPROVAL_LIMIT_PAISE = '5000000'
// Keep auto-adjudication deterministic: no live Gemini calls in tests, and no
// fire-and-forget adjudication at claim registration racing reviewer actions
// (the root .env enables it for local dev).
process.env.CLAIMS_AUTO_ADJUDICATION_ENABLED = 'false'
process.env.CLAIMS_AUTO_ADJUDICATION_GEMINI_ASSIST = 'false'
process.env.CLAIMS_WORKFLOW_GEMINI_TRIAGE = 'false'
process.env.CLAIMS_AI_RISK_SIGNAL_ENABLED = 'false'
// Keep workflow triggers deterministic: tests trigger runs explicitly via
// POST /api/v1/workflows/runs rather than at claim registration.
process.env.CLAIMS_WORKFLOW_ENGINE_ENABLED = 'false'
process.env.DOCUMENT_STORAGE_DIR = mkdtempSync(path.join(tmpdir(), 'ehim-docs-'))
process.env.DOCUMENT_MAX_UPLOAD_BYTES = '4096'
// Keep document scanning deterministic: the root .env may select the live
// Gemini driver for local dev; tests must not make real API calls.
process.env.DOCUMENT_SCANNER_DRIVER = 'stub'

// Import repositories via their container modules (not the module barrels) so
// service/route/scanner modules are not evaluated here — that would cache them
// with real platform bindings before a test file's vi.mock can intercept.
const { initIntakeRepository } = await import('../modules/intake/intake.container.ts')
await initIntakeRepository()
const { initDocumentRepository } = await import('../modules/documents/documents.container.ts')
await initDocumentRepository()
const { initInvestigationRepository } = await import('../modules/investigations/investigations.container.ts')
await initInvestigationRepository()
const { initWorkflowRepository } = await import('../modules/workflows/workflows.container.ts')
await initWorkflowRepository()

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
