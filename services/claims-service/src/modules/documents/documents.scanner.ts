import type { DocumentVerificationVerdict } from '@ehim/contracts'
import { env } from '../../config/env.ts'
import type { DocumentVerificationRecord } from './documents.types.ts'
import { logger } from '../../platform/logger.ts'

type ScanOutcome = 'CLEAN' | 'QUARANTINED' | 'FLAGGED'

export type ScanResult = {
  outcome: ScanOutcome
  verification: DocumentVerificationRecord | null
}

export type ScanInput = {
  fileName: string
  contentType: string
  bytes: Buffer
  context?: string | undefined
}

export interface DocumentScanner {
  scan(input: ScanInput): Promise<ScanResult>
}

const MAX_SUMMARY_LENGTH = 500
const MAX_FLAGS = 10
const MAX_FLAG_LENGTH = 200

// Integration seam for a future malware scanner (e.g. ClamAV sidecar).
// 'stub' marks validated uploads CLEAN; 'none' quarantines everything.
// Neither performs content verification — use the 'gemini' driver for that.
export class StubDocumentScanner implements DocumentScanner {
  async scan(): Promise<ScanResult> {
    return {
      outcome: env.DOCUMENT_SCANNER_DRIVER === 'none' ? 'QUARANTINED' : 'CLEAN',
      verification: null,
    }
  }
}

const GEMINI_VERIFICATION_ENGINE = 'documents.gemini.content_verification'
const GEMINI_VERIFICATION_ENGINE_VERSION = 1

const VERDICTS: readonly DocumentVerificationVerdict[] = [
  'VALID',
  'SUSPICIOUS',
  'UNREADABLE',
]

// Content verification is advisory: SUSPICIOUS and UNREADABLE documents are
// FLAGGED/QUARANTINED for human review, VALID documents stay CLEAN. The model
// can never mark a document "approved" beyond what the upload validation
// already checked — it only adds scrutiny.
const OUTCOME_FOR_VERDICT: Record<DocumentVerificationVerdict, ScanOutcome> = {
  VALID: 'CLEAN',
  SUSPICIOUS: 'FLAGGED',
  UNREADABLE: 'QUARANTINED',
}

type GeminiDocumentAssessment = {
  verdict?: unknown
  confidence?: unknown
  summary?: unknown
  flags?: unknown
}

function buildVerificationPrompt(input: ScanInput): string {
  return [
    'You are verifying a document uploaded to a health-insurance platform.',
    'Inspect the attached file and decide whether it is a legitimate, readable supporting document.',
    'Respond with JSON only:',
    '{"verdict": "VALID"|"SUSPICIOUS"|"UNREADABLE", "confidence": <0-100>, "summary": <one sentence>, "flags": [<short strings>]}',
    'Use VALID for a readable document that plausibly supports the stated purpose.',
    'Use SUSPICIOUS for signs of tampering, fabrication, mismatched content, or policy abuse.',
    'Use UNREADABLE only when the file is corrupt, blank, or not actually a document/image.',
    'This is advisory only — a human reviewer makes the final decision.',
    '',
    `File name: ${input.fileName}`,
    `Declared content type: ${input.contentType}`,
    input.context ? `Context: ${input.context}` : '',
  ]
    .filter((line) => line.length > 0)
    .join('\n')
}

/** * Content verification via Gemini vision/document understanding. Fail-open:
 * missing configuration or API problems log a warning and return CLEAN with
 * no verification record so uploads are never blocked by the model. Output is
 * treated as untrusted and only influences the advisory document status.
 */
export class GeminiDocumentScanner implements DocumentScanner {
  async scan(input: ScanInput): Promise<ScanResult> {
    // Dynamic import keeps platform/gemini.ts out of the module graph until a
    // scan actually runs — test setup evaluates this module via the container
    // before per-file vi.mock registrations, so a static import would bind the
    // real client permanently.
    const { generateGeminiJson, isGeminiConfigured } = await import('../../platform/gemini.ts')
    if (!isGeminiConfigured()) {
      logger.warn('Gemini document verification driver selected but GEMINI_API_KEY is not set')
      return { outcome: 'CLEAN', verification: null }
    }

    let assessment: GeminiDocumentAssessment
    try {
      assessment = (await generateGeminiJson(buildVerificationPrompt(input), {
        mimeType: input.contentType,
        base64Data: input.bytes.toString('base64'),
      })) as GeminiDocumentAssessment
    } catch (error) {
      logger.warn({ err: error }, 'Gemini document verification failed; marking CLEAN')
      return { outcome: 'CLEAN', verification: null }
    }

    const rawVerdict =
      typeof assessment.verdict === 'string' ? assessment.verdict.trim().toUpperCase() : ''
    const verdict = VERDICTS.find((candidate) => candidate === rawVerdict)
    if (!verdict) {
      logger.warn({ verdict: assessment.verdict }, 'Gemini document verification returned an unknown verdict')
      return { outcome: 'CLEAN', verification: null }
    }

    const confidence =
      typeof assessment.confidence === 'number' && Number.isFinite(assessment.confidence)
        ? Math.min(Math.max(assessment.confidence, 0), 100)
        : 0
    const summary =
      typeof assessment.summary === 'string' && assessment.summary.trim().length > 0
        ? assessment.summary.trim().slice(0, MAX_SUMMARY_LENGTH)
        : 'No summary provided'
    const flags = Array.isArray(assessment.flags)
      ? assessment.flags
          .filter((flag): flag is string => typeof flag === 'string' && flag.trim().length > 0)
          .slice(0, MAX_FLAGS)
          .map((flag) => flag.trim().slice(0, MAX_FLAG_LENGTH))
      : []

    return {
      outcome: OUTCOME_FOR_VERDICT[verdict],
      verification: {
        engine: `${GEMINI_VERIFICATION_ENGINE}.v${GEMINI_VERIFICATION_ENGINE_VERSION}`,
        verdict,
        confidence,
        summary,
        flags,
        verifiedAt: new Date(),
      },
    }
  }
}

export function createDocumentScanner(): DocumentScanner {
  if (env.DOCUMENT_SCANNER_DRIVER === 'gemini') {
    return new GeminiDocumentScanner()
  }
  return new StubDocumentScanner()
}
