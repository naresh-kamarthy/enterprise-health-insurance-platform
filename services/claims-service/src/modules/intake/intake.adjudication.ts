import type {
  AutoAdjudication,
  AutoAdjudicationOutcome,
  ClaimDecisionSource,
  HealthPlanProduct,
  PlanVersion,
} from '@ehim/contracts'
import { env } from '../../config/env.ts'
import { generateGeminiJson, isGeminiConfigured } from '../../platform/gemini.ts'
import { logger } from '../../platform/logger.ts'
import { coverageGateway, intakeRepository, productCatalog } from './intake.container.ts'
import { DownstreamError } from './intake.downstream.ts'
import type { ClaimRecord, ClaimSettlement } from './intake.types.ts'

const AUTO_ADJUDICATION_ENGINE = 'claims.rules.auto_adjudication'
const AUTO_ADJUDICATION_ENGINE_VERSION = 1
const AUTO_ADJUDICATION_ACTOR = 'system:auto-adjudication'

const MAX_REASONS = 20
const MAX_REASON_LENGTH = 300
const MAX_HISTORY_NOTE_LENGTH = 500

type GeminiAdjudicationAssessment = {
  recommendation?: unknown
  confidence?: unknown
  summary?: unknown
}

type AdjudicationEvaluation = {
  outcome: AutoAdjudicationOutcome
  approvedAmountPaise: number | null
  settlement: ClaimSettlement | null
  reasons: string[]
  aiAssessment: AutoAdjudication['aiAssessment']
}

type RunAdjudicationResult =
  | {
      ok: true
      record: ClaimRecord
      evaluation: AdjudicationEvaluation
      applied: boolean
    }
  | { ok: false; reason: 'NOT_FOUND' | 'INVALID_STATE' | 'DOWNSTREAM_UNAVAILABLE' }

function pushReason(reasons: string[], reason: string) {
  if (reasons.length < MAX_REASONS) {
    reasons.push(reason.slice(0, MAX_REASON_LENGTH))
  }
}

/** * Computes the plan-term payout split for an approved amount: the product
 * deductible is absorbed first, then the plan copay percentage applies to the
 * remainder. Mirrors the settlement math used for human decisions.
 */
function computePayout(
  product: HealthPlanProduct | undefined,
  copayPercent: number,
  approvedAmountPaise: number,
): ClaimSettlement {
  const deductiblePaise = Math.min(
    (product?.deductible ?? 0) * 100,
    approvedAmountPaise,
  )
  const afterDeductible = approvedAmountPaise - deductiblePaise
  const copayPaise = Math.round((afterDeductible * copayPercent) / 100)
  const payableAmountPaise = Math.max(0, afterDeductible - copayPaise)
  return { deductiblePaise, copayPaise, payableAmountPaise }
}

/** * Returns true when any plan exclusion term appears in the claim's
 * diagnosis codes, procedure codes, or free-text description. Exclusion
 * matching is deliberately conservative: a hit escalates to a human rather
 * than producing an automated denial.
 */
function matchesPlanExclusion(
  exclusions: string[],
  record: ClaimRecord,
): string | null {
  const haystack = [
    ...record.diagnosisCodes,
    ...record.procedureCodes,
    record.description ?? '',
  ]
    .join(' ')
    .toLowerCase()
  for (const exclusion of exclusions) {
    const term = exclusion.trim().toLowerCase()
    if (term.length > 0 && haystack.includes(term)) return exclusion
  }
  return null
}

type GeminiAdjudicationInput = {
  record: ClaimRecord
  version: PlanVersion
  product: HealthPlanProduct | undefined
  evaluation: AdjudicationEvaluation
}

/** * Builds the prompt for the Gemini adjudication-assist review. The model
 * sees the same facts a examiner would and returns a recommendation; its
 * output is advisory and can only make the outcome more conservative.
 */
function buildAdjudicationPrompt(input: GeminiAdjudicationInput): string {
  const { record, version, product, evaluation } = input
  const amountInr = (record.claimedAmountPaise / 100).toLocaleString('en-IN')
  const payableInr = evaluation.settlement
    ? (evaluation.settlement.payableAmountPaise / 100).toLocaleString('en-IN')
    : 'n/a'
  return [
    'You are assisting a health-insurance claims adjudication engine.',
    'A deterministic rules engine has evaluated this claim and produced a candidate outcome.',
    'Review the facts and respond with JSON only:',
    '{"recommendation": "APPROVE"|"PARTIAL_APPROVE"|"DENY"|"ESCALATE", "confidence": <0-100>, "summary": <one sentence>}.',
    'DENY or ESCALATE means the claim should go to a human examiner instead of automated approval.',
    '',
    `Claimed amount (INR): ${amountInr}`,
    `Computed insurer payout (INR): ${payableInr}`,
    `Service from: ${record.serviceDateFrom.toISOString().slice(0, 10)}`,
    `Service to: ${record.serviceDateTo ? record.serviceDateTo.toISOString().slice(0, 10) : 'same day'}`,
    `Prior authorization linked: ${record.priorAuthorizationId ? 'yes' : 'no'}`,
    `Diagnosis codes: ${record.diagnosisCodes.join(', ') || 'none'}`,
    `Procedure codes: ${record.procedureCodes.join(', ') || 'none'}`,
    `Description: ${record.description ?? 'none'}`,
    `Plan sum insured (INR): ${(version.benefitRules.sumInsured).toLocaleString('en-IN')}`,
    `Copay percent: ${version.benefitRules.copayPercent}`,
    `Product deductible (INR): ${(product?.deductible ?? 0).toLocaleString('en-IN')}`,
    `Plan exclusions: ${version.benefitRules.exclusions.join('; ') || 'none'}`,
    `Deterministic outcome: ${evaluation.outcome}`,
    `Deterministic reasons: ${evaluation.reasons.join('; ') || 'none'}`,
  ].join('\n')
}

/** * Advisory Gemini adjudication review. Fail-open: configuration or API
 * problems log a warning and return null so adjudication proceeds on the
 * deterministic rules alone.
 */
async function evaluateGeminiAdjudication(
  input: GeminiAdjudicationInput,
): Promise<AutoAdjudication['aiAssessment']> {
  if (!env.CLAIMS_AUTO_ADJUDICATION_GEMINI_ASSIST || !isGeminiConfigured()) {
    return null
  }

  let assessment: GeminiAdjudicationAssessment
  try {
    assessment = (await generateGeminiJson(
      buildAdjudicationPrompt(input),
    )) as GeminiAdjudicationAssessment
  } catch (error) {
    logger.warn({ err: error }, 'Gemini adjudication assist failed; continuing without it')
    return null
  }

  const recommendation =
    typeof assessment.recommendation === 'string'
      ? assessment.recommendation.trim().toUpperCase().slice(0, 50)
      : ''
  if (!recommendation) return null
  const confidence =
    typeof assessment.confidence === 'number' && Number.isFinite(assessment.confidence)
      ? Math.min(Math.max(assessment.confidence, 0), 100)
      : 0
  const summary =
    typeof assessment.summary === 'string'
      ? assessment.summary.slice(0, 500)
      : 'No summary provided'
  return { recommendation, confidence, summary }
}

/** * Applies the Gemini veto: a high-confidence non-approval recommendation
 * downgrades an automated approval outcome to ESCALATED. The model can never
 * upgrade an outcome — deterministic rules remain authoritative.
 */
function applyGeminiVeto(
  evaluation: AdjudicationEvaluation,
  aiAssessment: AutoAdjudication['aiAssessment'],
): AdjudicationEvaluation {
  if (!aiAssessment) return evaluation
  if (aiAssessment.confidence < env.CLAIMS_AUTO_ADJUDICATION_AI_VETO_SCORE) {
    return evaluation
  }
  const vetoed =
    evaluation.outcome === 'APPROVED' && aiAssessment.recommendation !== 'APPROVE'
  const vetoedPartial =
    evaluation.outcome === 'PARTIALLY_APPROVED' &&
    ['DENY', 'ESCALATE', 'NEEDS_REVIEW'].includes(aiAssessment.recommendation)
  if (!vetoed && !vetoedPartial) return evaluation

  const reasons = [...evaluation.reasons]
  pushReason(
    reasons,
    `AI adjudication assist recommends ${aiAssessment.recommendation} (confidence ${Math.round(aiAssessment.confidence)}): ${aiAssessment.summary}`,
  )
  return { ...evaluation, outcome: 'ESCALATED', reasons }
}

/** * Runs the deterministic auto-adjudication rules for a claim. Pure with
 * respect to the claim record — callers persist the result via
 * runAutoAdjudication. Returns ESCALATED for anything ambiguous; automated
 * approvals require a completely clean rule pass.
 */
async function evaluateClaimAdjudication(
  record: ClaimRecord,
  accessToken: string,
): Promise<
  | { ok: true; evaluation: AdjudicationEvaluation }
  | { ok: false; reason: 'DOWNSTREAM_UNAVAILABLE' }
> {
  const reasons: string[] = []
  const escalated = (
    extraReasons: string[],
    aiAssessment: AutoAdjudication['aiAssessment'] = null,
  ): AdjudicationEvaluation => ({
    outcome: 'ESCALATED',
    approvedAmountPaise: null,
    settlement: null,
    reasons: [...reasons, ...extraReasons].slice(0, MAX_REASONS),
    aiAssessment,
  })

  const openSignals = record.signals.filter((signal) => signal.status === 'OPEN')
  if (openSignals.length > 0) {
    return {
      ok: true,
      evaluation: escalated(
        openSignals.map(
          (signal) => `Open signal ${signal.type} (${signal.ruleId})`,
        ),
      ),
    }
  }

  let coverage
  try {
    coverage = await coverageGateway.getCoverage(accessToken, record.coverageId)
  } catch (error) {
    if (error instanceof DownstreamError) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
    throw error
  }
  if (!coverage || coverage.status !== 'ACTIVE') {
    return { ok: true, evaluation: escalated(['Coverage is missing or no longer active']) }
  }
  const lastServiceDate = record.serviceDateTo ?? record.serviceDateFrom
  if (
    toIsoDate(record.serviceDateFrom) < coverage.coverageStart ||
    toIsoDate(lastServiceDate) > coverage.coverageEnd
  ) {
    return {
      ok: true,
      evaluation: escalated(['Service dates now fall outside the coverage period']),
    }
  }

  if (!record.productId || !record.planVersionId) {
    return {
      ok: true,
      evaluation: escalated(['Plan product/version identifiers are missing on the claim']),
    }
  }

  let version: PlanVersion | undefined
  let product: HealthPlanProduct | undefined
  try {
    ;[version, product] = await Promise.all([
      productCatalog.getPlanVersion(accessToken, record.productId, record.planVersionId),
      productCatalog.getProduct(accessToken, record.productId),
    ])
  } catch (error) {
    if (error instanceof DownstreamError) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
    throw error
  }
  if (!version) {
    return { ok: true, evaluation: escalated(['Plan version could not be resolved']) }
  }

  const exclusionMatch = matchesPlanExclusion(version.benefitRules.exclusions, record)
  if (exclusionMatch) {
    return {
      ok: true,
      evaluation: escalated([`Claim content matches plan exclusion: ${exclusionMatch}`]),
    }
  }

  if (record.claimedAmountPaise > env.CLAIMS_AUTO_ADJUDICATION_MAX_AMOUNT_PAISE) {
    return {
      ok: true,
      evaluation: escalated([
        `Claimed amount exceeds the auto-adjudication limit of ${(env.CLAIMS_AUTO_ADJUDICATION_MAX_AMOUNT_PAISE / 100).toLocaleString('en-IN')} INR`,
      ]),
    }
  }

  const copayPercent = version.benefitRules.copayPercent
  const settled = await intakeRepository.sumCoveragePayout(record.coverageId, record.id)
  const remainingSumInsuredPaise = version.benefitRules.sumInsured * 100 - settled
  if (remainingSumInsuredPaise <= 0) {
    return {
      ok: true,
      evaluation: escalated(['Aggregate sum insured for this coverage is exhausted']),
    }
  }

  const fullSettlement = computePayout(product, copayPercent, record.claimedAmountPaise)
  let evaluation: AdjudicationEvaluation
  if (fullSettlement.payableAmountPaise <= remainingSumInsuredPaise) {
    evaluation = {
      outcome: 'APPROVED',
      approvedAmountPaise: record.claimedAmountPaise,
      settlement: fullSettlement,
      reasons: ['All deterministic auto-adjudication rules passed'],
      aiAssessment: null,
    }
  } else {
    const partial = resolvePartialApproval(
      product,
      copayPercent,
      record.claimedAmountPaise,
      remainingSumInsuredPaise,
    )
    if (!partial) {
      return {
        ok: true,
        evaluation: escalated([
          'Claimed amount exceeds the remaining aggregate sum insured and no valid partial approval could be computed',
        ]),
      }
    }
    evaluation = {
      outcome: 'PARTIALLY_APPROVED',
      approvedAmountPaise: partial.approvedAmountPaise,
      settlement: partial.settlement,
      reasons: [
        `Approved amount capped at ${partial.approvedAmountPaise} paise to fit the remaining aggregate sum insured`,
      ],
      aiAssessment: null,
    }
  }

  const aiAssessment = await evaluateGeminiAdjudication({
    record,
    version,
    product,
    evaluation,
  })
  evaluation = applyGeminiVeto({ ...evaluation, aiAssessment }, aiAssessment)

  return { ok: true, evaluation }
}

function toIsoDate(date: Date) {
  return date.toISOString().slice(0, 10)
}

/** * Solves for the largest approved amount whose computed payout does not
 * exceed the remaining aggregate sum insured. Returns null when no positive
 * approved amount fits (e.g. copay consumes the entire remainder or the
 * remainder is below the deductible).
 */
function resolvePartialApproval(
  product: HealthPlanProduct | undefined,
  copayPercent: number,
  claimedAmountPaise: number,
  remainingSumInsuredPaise: number,
): { approvedAmountPaise: number; settlement: ClaimSettlement } | null {
  const copayFactor = 1 - copayPercent / 100
  if (copayFactor <= 0) return null

  const deductiblePaise = Math.min(
    (product?.deductible ?? 0) * 100,
    claimedAmountPaise,
  )
  let approved = Math.floor(deductiblePaise + remainingSumInsuredPaise / copayFactor)
  if (approved <= 0 || approved >= claimedAmountPaise) return null
  if (approved < deductiblePaise) return null

  // Rounding in the copay calculation can push the payout a paise or two
  // over the remainder; walk the approved amount down until it fits.
  for (let attempts = 0; attempts < 100; attempts += 1) {
    const settlement = computePayout(product, copayPercent, approved)
    if (settlement.payableAmountPaise <= remainingSumInsuredPaise) {
      return { approvedAmountPaise: approved, settlement }
    }
    approved -= 1
    if (approved <= 0) return null
  }
  return null
}

function decisionSourceFor(outcome: AutoAdjudicationOutcome): ClaimDecisionSource | null {
  return outcome === 'APPROVED' || outcome === 'PARTIALLY_APPROVED' ? 'AUTOMATION' : null
}

function historyNote(outcome: AutoAdjudicationOutcome, reasons: string[]) {
  const note = `Auto-adjudication ${outcome}: ${reasons.join('; ')}`
  return note.slice(0, MAX_HISTORY_NOTE_LENGTH)
}

/** * Evaluates and persists an auto-adjudication decision for a claim. Only
 * claims in RECEIVED or UNDER_REVIEW are eligible; approvals and partial
 * approvals transition the claim to the decided status, while ESCALATED
 * moves RECEIVED claims into UNDER_REVIEW for a human examiner (claims
 * already under review stay put and only record the adjudication audit).
 */
export async function runAutoAdjudication(
  record: ClaimRecord,
  accessToken: string,
  options: { dryRun?: boolean | undefined } = {},
): Promise<RunAdjudicationResult> {
  if (record.status !== 'RECEIVED' && record.status !== 'UNDER_REVIEW') {
    return { ok: false, reason: 'INVALID_STATE' }
  }

  const evaluated = await evaluateClaimAdjudication(record, accessToken)
  if (!evaluated.ok) return evaluated
  const { evaluation } = evaluated

  const autoAdjudication: AutoAdjudication = {
    engine: AUTO_ADJUDICATION_ENGINE,
    engineVersion: AUTO_ADJUDICATION_ENGINE_VERSION,
    outcome: evaluation.outcome,
    reasons: evaluation.reasons,
    aiAssessment: evaluation.aiAssessment,
    decidedAt: new Date().toISOString(),
  }

  if (options.dryRun) {
    return { ok: true, record, evaluation, applied: false }
  }

  const decided =
    evaluation.outcome === 'APPROVED' || evaluation.outcome === 'PARTIALLY_APPROVED'
  const toStatus: ClaimRecord['status'] =
    evaluation.outcome === 'APPROVED' || evaluation.outcome === 'PARTIALLY_APPROVED'
      ? evaluation.outcome
      : 'UNDER_REVIEW'

  const updated = await intakeRepository.transitionClaim(
    record.id,
    [record.status],
    toStatus,
    {
      status: toStatus,
      approvedAmountPaise: decided ? evaluation.approvedAmountPaise : null,
      settlement: decided ? evaluation.settlement : null,
      decisionSource: decisionSourceFor(evaluation.outcome),
      autoAdjudication,
      historyEntry: {
        status: toStatus,
        changedAt: new Date(),
        changedBy: AUTO_ADJUDICATION_ACTOR,
        note: historyNote(evaluation.outcome, evaluation.reasons),
      },
      ...(decided
        ? {
            event: {
              type: 'claims.claim.decided' as const,
              memberId: record.memberId,
              coverageId: record.coverageId,
              status: toStatus,
              approvedAmountPaise: evaluation.approvedAmountPaise ?? undefined,
              payableAmountPaise: evaluation.settlement?.payableAmountPaise ?? undefined,
            },
          }
        : {}),
    },
  )
  if (!updated) return { ok: false, reason: 'INVALID_STATE' }
  return { ok: true, record: updated, evaluation, applied: true }
}
