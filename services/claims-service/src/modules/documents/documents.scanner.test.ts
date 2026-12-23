import { afterEach, describe, expect, it, vi } from 'vitest'

const generateGeminiJsonMock = vi.fn()
const isGeminiConfiguredMock = vi.fn()

vi.mock('../../platform/gemini.ts', () => ({
  generateGeminiJson: (...args: unknown[]) => generateGeminiJsonMock(...args),
  isGeminiConfigured: () => isGeminiConfiguredMock(),
}))

import { env } from '../../config/env.ts'
import {
  createDocumentScanner,
  GeminiDocumentScanner,
  StubDocumentScanner,
} from './documents.scanner.ts'

const scanInput = {
  fileName: 'invoice.pdf',
  contentType: 'application/pdf',
  bytes: Buffer.from('%PDF-1.4 fake'),
  context: 'Claim clm_123 for INR 18,000',
}

afterEach(() => {
  generateGeminiJsonMock.mockReset()
  isGeminiConfiguredMock.mockReset()
})

describe('GeminiDocumentScanner', () => {
  it('maps VALID to CLEAN with a verification record', async () => {
    isGeminiConfiguredMock.mockReturnValue(true)
    generateGeminiJsonMock.mockResolvedValue({
      verdict: 'valid', // lowercase — normalized
      confidence: 87.4,
      summary: 'Legible hospital invoice matching the claim',
      flags: [],
    })

    const result = await new GeminiDocumentScanner().scan(scanInput)

    expect(result.outcome).toBe('CLEAN')
    expect(result.verification?.verdict).toBe('VALID')
    expect(result.verification?.confidence).toBe(87.4)
    expect(result.verification?.engine).toContain('documents.gemini.content_verification')
    expect(result.verification?.verifiedAt).toBeInstanceOf(Date)
    // Inline media is passed through for vision/document understanding.
    expect(generateGeminiJsonMock).toHaveBeenCalledWith(
      expect.stringContaining('invoice.pdf'),
      { mimeType: 'application/pdf', base64Data: scanInput.bytes.toString('base64') },
    )
  })

  it('maps SUSPICIOUS to FLAGGED and UNREADABLE to QUARANTINED', async () => {
    isGeminiConfiguredMock.mockReturnValue(true)
    const scanner = new GeminiDocumentScanner()

    generateGeminiJsonMock.mockResolvedValue({ verdict: 'SUSPICIOUS', confidence: 91, summary: 'Edited metadata', flags: ['exif mismatch'] })
    const flagged = await scanner.scan(scanInput)
    expect(flagged.outcome).toBe('FLAGGED')
    expect(flagged.verification?.flags).toEqual(['exif mismatch'])

    generateGeminiJsonMock.mockResolvedValue({ verdict: 'UNREADABLE', confidence: 99, summary: 'Corrupt file', flags: [] })
    const quarantined = await scanner.scan(scanInput)
    expect(quarantined.outcome).toBe('QUARANTINED')
  })

  it('fails open to CLEAN with no verification when unconfigured', async () => {
    isGeminiConfiguredMock.mockReturnValue(false)
    const result = await new GeminiDocumentScanner().scan(scanInput)
    expect(result).toEqual({ outcome: 'CLEAN', verification: null })
    expect(generateGeminiJsonMock).not.toHaveBeenCalled()
  })

  it('fails open to CLEAN when the model call throws', async () => {
    isGeminiConfiguredMock.mockReturnValue(true)
    generateGeminiJsonMock.mockRejectedValue(new Error('Gemini unavailable'))
    const result = await new GeminiDocumentScanner().scan(scanInput)
    expect(result).toEqual({ outcome: 'CLEAN', verification: null })
  })

  it('fails open on an unknown verdict', async () => {
    isGeminiConfiguredMock.mockReturnValue(true)
    generateGeminiJsonMock.mockResolvedValue({ verdict: 'PROBABLY_FINE', confidence: 50, summary: 'x', flags: [] })
    const result = await new GeminiDocumentScanner().scan(scanInput)
    expect(result).toEqual({ outcome: 'CLEAN', verification: null })
  })

  it('sanitizes untrusted model output', async () => {
    isGeminiConfiguredMock.mockReturnValue(true)
    generateGeminiJsonMock.mockResolvedValue({
      verdict: 'SUSPICIOUS',
      confidence: 999, // clamped to 100
      summary: 's'.repeat(900), // truncated to 500
      flags: ['ok', 42, null, '   ', ...Array.from({ length: 15 }, (_, i) => `flag-${i}`)],
    })

    const result = await new GeminiDocumentScanner().scan(scanInput)
    const v = result.verification
    expect(result.outcome).toBe('FLAGGED')
    expect(v?.confidence).toBe(100)
    expect(v?.summary).toHaveLength(500)
    expect(v?.flags).toHaveLength(10) // MAX_FLAGS cap after filtering non-strings/blank
    expect(v?.flags.every((f) => typeof f === 'string' && f.length <= 200)).toBe(true)
    expect(v?.flags).not.toContain('   ')
  })
})

describe('createDocumentScanner / StubDocumentScanner', () => {
  const originalDriver = env.DOCUMENT_SCANNER_DRIVER
  afterEach(() => {
    env.DOCUMENT_SCANNER_DRIVER = originalDriver
  })

  it('selects the gemini driver only when configured', () => {
    env.DOCUMENT_SCANNER_DRIVER = 'gemini'
    expect(createDocumentScanner()).toBeInstanceOf(GeminiDocumentScanner)
    env.DOCUMENT_SCANNER_DRIVER = 'stub'
    expect(createDocumentScanner()).toBeInstanceOf(StubDocumentScanner)
    env.DOCUMENT_SCANNER_DRIVER = 'none'
    expect(createDocumentScanner()).toBeInstanceOf(StubDocumentScanner)
  })

  it('stub marks CLEAN unless driver is none', async () => {
    env.DOCUMENT_SCANNER_DRIVER = 'stub'
    expect((await new StubDocumentScanner().scan()).outcome).toBe('CLEAN')
    env.DOCUMENT_SCANNER_DRIVER = 'none'
    expect((await new StubDocumentScanner().scan()).outcome).toBe('QUARANTINED')
  })
})
