import { randomUUID } from 'node:crypto'
import type { ClaimSignal } from '@ehim/contracts'
import { env } from '../../config/env.ts'
import { generateGeminiJson, isGeminiConfigured } from '../../platform/gemini.ts'
import { logger } from '../../platform/logger.ts'
import { intakeRepository } from './intake.container.ts'

const CLAIM_SIGNAL_RULE_VERSION = 1
const AI_SIGNAL_RULE_ID = 'claims.ai.gemini.risk_assessment'
const AI_SIGNAL_RULE_VERSION = 1
const AI_SIGNAL_MIN_SCORE = 50
const AI_SIGNAL_MAX_FLAGS = 5

export type ClaimSignalInput = {
  memberId: string
  coverageId: string
  priorAuthorizationId: string | null
  serviceDateFrom: Date
  serviceDateTo: Date | null
  claimedAmountPaise: number
  diagnosisCodes?: string[]
  procedureCodes?: string[]
  description?: string | null
}

/**
 * Construct a claim signal object with the given parameters. The `raisedAt`
 * timestamp is converted to an ISO string for consistency.
 */
function signal(
  type: ClaimSignal['type'],
  ruleId: string,
  confidence: number,
  detail: string,
  raisedAt: Date,
): ClaimSignal {
  return {
    id: `sig_${randomUUID()}`,
    type,
    ruleId,
    ruleVersion: CLAIM_SIGNAL_RULE_VERSION,
    confidence,
    detail,
    status: 'OPEN',
    raisedAt: raisedAt.toISOString(),
  }
}

/**
 * Deterministic workflow signals evaluated at claim intake. Signals are
 * advisory only: they are recorded with provenance (rule id + version +
 * confidence) and surface in the review queue for a human examiner — they
 * never trigger an automated adverse decision.
 */
export async function evaluateClaimSignals(
  input: ClaimSignalInput,
): Promise<ClaimSignal[]> {
  const raisedAt = new Date()
  const signals: ClaimSignal[] = []

  if (input.claimedAmountPaise > env.CLAIMS_HIGH_VALUE_SIGNAL_PAISE) {
    signals.push(
      signal(
        'HIGH_VALUE_CLAIM',
        'claims.intake.high_value_amount',
        0.6,
        `Claimed amount ${(input.claimedAmountPaise / 100).toLocaleString('en-IN')} INR exceeds the high-value threshold`,
        raisedAt,
      ),
    )
  }

  if (
    !input.priorAuthorizationId &&
    input.claimedAmountPaise > env.CLAIMS_PA_THRESHOLD_SIGNAL_PAISE
  ) {
    signals.push(
      signal(
        'MISSING_PRIOR_AUTHORIZATION',
        'claims.intake.missing_prior_authorization',
        0.5,
        'Claim above the prior-authorization threshold was submitted without a linked prior authorization',
        raisedAt,
      ),
    )
  }

  const windowMs = env.CLAIMS_DUPLICATE_SIGNAL_WINDOW_DAYS * 24 * 60 * 60 * 1000
  const overlaps = await intakeRepository.findOverlappingClaims({
    memberId: input.memberId,
    coverageId: input.coverageId,
    serviceDateFrom: new Date(input.serviceDateFrom.getTime() - windowMs),
    serviceDateTo: new Date(
      (input.serviceDateTo ?? input.serviceDateFrom).getTime() + windowMs,
    ),
    limit: 5,
  })
  if (overlaps.length > 0) {
    signals.push(
      signal(
        'DUPLICATE_CLAIM_WINDOW',
        'claims.intake.duplicate_claim_window',
        Math.min(0.5 + overlaps.length * 0.1, 0.9),
        `${overlaps.length} other claim(s) overlap the service-date window (e.g. ${overlaps[0]?.reference ?? 'n/a'})`,
        raisedAt,
      ),
    )
  }

  const aiSignal = await evaluateAiClaimSignal(input, raisedAt)
  if (aiSignal) {
    signals.push(aiSignal)
  }

  return signals
}

type GeminiRiskAssessment = {
  riskScore?: unknown
  flags?: unknown
  summary?: unknown
}

/**
 * Build a prompt for the Gemini model to assess the risk of a claim submission.
 * The prompt includes the claimed amount, service dates, prior authorization status, diagnosis and procedure codes, and description. The model is instructed to respond with a JSON object containing a risk score, flags, and a summary.
 */
function buildAiPrompt(input: ClaimSignalInput): string {
  const amountInr = (input.claimedAmountPaise / 100).toLocaleString('en-IN')
  return [
    'You are assisting a health-insurance claims examiner.',
    'Review this claim submission for fraud, inconsistency, or missing-information risk.',
    'Respond with JSON only: {"riskScore": <0-100>, "flags": [<short strings>], "summary": <one sentence>}.',
    'This is advisory only — a human examiner makes the final decision.',
    '',
    `Claimed amount (INR): ${amountInr}`,
    `Service from: ${input.serviceDateFrom.toISOString().slice(0, 10)}`,
    `Service to: ${input.serviceDateTo ? input.serviceDateTo.toISOString().slice(0, 10) : 'same day'}`,
    `Prior authorization linked: ${input.priorAuthorizationId ? 'yes' : 'no'}`,
    `Diagnosis codes: ${(input.diagnosisCodes ?? []).join(', ') || 'none'}`,
    `Procedure codes: ${(input.procedureCodes ?? []).join(', ') || 'none'}`,
    `Description: ${input.description ?? 'none'}`,
  ].join('\n')
}

/**
 * Advisory AI risk signal via Gemini. Fail-open: any configuration or API
 * problem logs a warning and returns null so claim intake is never blocked
 * by the model. Output is treated as untrusted and only ever surfaces as a
 * signal for human review.
 */
async function evaluateAiClaimSignal(
  input: ClaimSignalInput,
  raisedAt: Date,
): Promise<ClaimSignal | null> {
  if (!env.CLAIMS_AI_RISK_SIGNAL_ENABLED || !isGeminiConfigured()) {
    return null
  }

  let assessment: GeminiRiskAssessment
  try {
    assessment = (await generateGeminiJson(buildAiPrompt(input))) as GeminiRiskAssessment
  } catch (error) {
    logger.warn({ err: error }, 'Gemini claim risk assessment failed; skipping AI signal')
    return null
  }

  const riskScore =
    typeof assessment.riskScore === 'number' && Number.isFinite(assessment.riskScore)
      ? Math.min(Math.max(assessment.riskScore, 0), 100)
      : 0
  if (riskScore < AI_SIGNAL_MIN_SCORE) {
    return null
  }

  const flags = Array.isArray(assessment.flags)
    ? assessment.flags.filter((flag): flag is string => typeof flag === 'string').slice(0, AI_SIGNAL_MAX_FLAGS)
    : []
  const summary = typeof assessment.summary === 'string' ? assessment.summary : 'Elevated risk flagged'
  const detail = [`[${env.GEMINI_MODEL}] ${summary}`, ...flags.map((flag) => `- ${flag}`)]
    .join('\n')
    .slice(0, 500)

  return {
    id: `sig_${randomUUID()}`,
    type: 'AI_RISK_ASSESSMENT',
    ruleId: AI_SIGNAL_RULE_ID,
    ruleVersion: AI_SIGNAL_RULE_VERSION,
    confidence: riskScore / 100,
    detail,
    status: 'OPEN',
    raisedAt: raisedAt.toISOString(),
  }
}
