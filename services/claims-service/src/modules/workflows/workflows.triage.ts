import type { ClaimSignal } from '@ehim/contracts'
import { env } from '../../config/env.ts'
import { generateGeminiJson, isGeminiConfigured } from '../../platform/gemini.ts'
import { logger } from '../../platform/logger.ts'
import type { ClaimRecord } from '../intake/intake.types.ts'

const TRIAGE_ACTIONS = [
  'NONE',
  'OPEN_INVESTIGATION',
  'PRIORITY_REVIEW',
] as const

export type TriageAction = (typeof TRIAGE_ACTIONS)[number]

export type ClaimTriageAssessment = {
  action: TriageAction
  confidence: number
  summary: string
  flags: string[]
  engine: 'gemini' | 'deterministic'
}

const MAX_FLAGS = 5
const MAX_FLAG_LENGTH = 200
const MAX_SUMMARY_LENGTH = 500

/** * Deterministic fallback triage: multiple open fraud signals justify
 * opening an investigation even when the AI assessor is unavailable.
 */
function deterministicTriage(openSignals: ClaimSignal[]): ClaimTriageAssessment {
  const count = openSignals.length
  if (count >= 2) {
    return {
      action: 'OPEN_INVESTIGATION',
      confidence: Math.min(60 + count * 10, 95),
      summary: `${count} open fraud/risk signals raised at intake`,
      flags: openSignals.map((signal) => signal.type),
      engine: 'deterministic',
    }
  }
  return {
    action: 'NONE',
    confidence: 40,
    summary:
      count === 1
        ? 'One open signal — within normal review tolerance'
        : 'No open signals',
    flags: openSignals.map((signal) => signal.type),
    engine: 'deterministic',
  }
}

type GeminiTriageResponse = {
  action?: unknown
  confidence?: unknown
  summary?: unknown
  flags?: unknown
}

function buildTriagePrompt(
  claim: ClaimRecord,
  openSignals: ClaimSignal[],
): string {
  const amountInr = (claim.claimedAmountPaise / 100).toLocaleString('en-IN')
  return [
    'You are triaging a health-insurance claim inside an automated workflow.',
    'Decide the appropriate next workflow action based on the claim facts and raised risk signals.',
    'Respond with JSON only:',
    '{"action": "NONE"|"OPEN_INVESTIGATION"|"PRIORITY_REVIEW", "confidence": <0-100>, "summary": <one sentence>, "flags": [<short strings>]}',
    'OPEN_INVESTIGATION: clear fraud, inconsistency, or abuse indicators needing a formal investigation.',
    'PRIORITY_REVIEW: elevated concern that a human examiner should see first, but no formal investigation yet.',
    'NONE: routine claim, no special handling needed.',
    'This is advisory only — it routes work to humans, it never decides the claim.',
    '',
    `Claim reference: ${claim.reference}`,
    `Claimed amount (INR): ${amountInr}`,
    `Claim status: ${claim.status}`,
    `Service from: ${claim.serviceDateFrom.toISOString().slice(0, 10)}`,
    `Service to: ${claim.serviceDateTo ? claim.serviceDateTo.toISOString().slice(0, 10) : 'same day'}`,
    `Prior authorization linked: ${claim.priorAuthorizationId ? 'yes' : 'no'}`,
    `Diagnosis codes: ${claim.diagnosisCodes.join(', ') || 'none'}`,
    `Procedure codes: ${claim.procedureCodes.join(', ') || 'none'}`,
    `Description: ${claim.description ?? 'none'}`,
    `Open signals: ${openSignals.map((signal) => `${signal.type} (${signal.ruleId})`).join('; ') || 'none'}`,
  ].join('\n')
}

/** * AI-assisted claim triage via Gemini. Fail-open: configuration or API
 * problems fall back to the deterministic signal-count heuristic so the
 * workflow always produces an assessment. Output is untrusted — the action
 * is whitelisted and confidence clamped before use.
 */
export async function evaluateClaimTriage(input: {
  claim: ClaimRecord
  openSignals: ClaimSignal[]
}): Promise<ClaimTriageAssessment> {
  const fallback = deterministicTriage(input.openSignals)
  if (!env.CLAIMS_WORKFLOW_GEMINI_TRIAGE || !isGeminiConfigured()) {
    return fallback
  }

  let assessment: GeminiTriageResponse
  try {
    assessment = (await generateGeminiJson(
      buildTriagePrompt(input.claim, input.openSignals),
    )) as GeminiTriageResponse
  } catch (error) {
    logger.warn({ err: error }, 'Gemini workflow triage failed; using deterministic fallback')
    return fallback
  }

  const action =
    typeof assessment.action === 'string'
      ? (assessment.action.trim().toUpperCase() as TriageAction)
      : 'NONE'
  if (!TRIAGE_ACTIONS.includes(action)) {
    logger.warn({ action: assessment.action }, 'Gemini triage returned an unknown action')
    return fallback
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

  return { action, confidence, summary, flags, engine: 'gemini' }
}
