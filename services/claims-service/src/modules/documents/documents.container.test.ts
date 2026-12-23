import { afterEach, describe, expect, it, vi } from 'vitest'

const METHODS = [
  'createDocumentWithOutbox',
  'findDocumentById',
  'findDocumentByIdempotencyKey',
  'findDocumentBySubjectAndHash',
  'listDocumentsForSubject',
  'listDocumentsByUploader',
  'supersedeDocumentsForSubject',
] as const

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('documents container', () => {
  it('fails fast when the repository is not initialized', async () => {
    vi.resetModules()
    const { documentRepository } = await import('./documents.container.ts')
    const repo = documentRepository as unknown as Record<string, () => unknown>
    for (const method of METHODS) {
      expect(() => repo[method]()).toThrow(/not been initialized/)
    }
  })

  it('initDocumentRepository requires MONGODB_URI', async () => {
    const original = process.env.MONGODB_URI
    delete process.env.MONGODB_URI
    vi.resetModules()
    try {
      const { initDocumentRepository } = await import('./documents.container.ts')
      await expect(initDocumentRepository()).rejects.toThrow('MONGODB_URI is required')
    } finally {
      if (original !== undefined) process.env.MONGODB_URI = original
    }
  })
})
