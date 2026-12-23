import type {
  Agent,
  AgentDirectorySummary,
  PlanVersion,
  PremiumRating,
  Principal,
  Quote,
  QuoteEligibilityIssue,
  RateQuoteRequest,
} from '@ehim/contracts'
import { env } from '../../config/env.ts'
import {
  agentDirectory,
  memberDirectory,
  planCatalog,
  quotesRepository,
} from './quotes.container.ts'
import { DownstreamError } from './quotes.downstream.ts'
import { computeAge, evaluateEligibility } from './quotes.eligibility.ts'
import { computePremium, personPremiumPaise } from './quotes.pricing.ts'
import type { QuoteRecord } from './quotes.types.ts'

const QUOTE_ROLES = ['POLICYHOLDER', 'AGENT', 'PLATFORM_ADMIN'] as const
const RATE_ROLES = ['POLICYHOLDER', 'AGENT', 'PROVIDER_STAFF', 'PLATFORM_ADMIN'] as const

function toQuoteResponse(quote: QuoteRecord): Quote {
  return {
    id: quote.id,
    memberId: quote.memberId,
    agentId: quote.agentId,
    agentName: quote.agentName,
    productId: quote.productId,
    productName: quote.productName,
    planVersionId: quote.planVersionId,
    planVersion: quote.planVersion,
    coverageType: quote.coverageType,
    members: quote.members,
    premium: quote.premium,
    status: quote.status,
    underwritingStatus: quote.underwritingStatus,
    underwritingCaseId: quote.underwritingCaseId,
    expiresAt: quote.expiresAt.toISOString(),
    createdAt: quote.createdAt.toISOString(),
  }
}

function canQuote(principal: Principal) {
  return principal.roles.some((role) => (QUOTE_ROLES as readonly string[]).includes(role))
}

type CreateQuoteResult =
  | { ok: true; quote: Quote }
  | {
      ok: false
      reason:
        | 'FORBIDDEN'
        | 'PROFILE_NOT_FOUND'
        | 'PRODUCT_NOT_FOUND'
        | 'PRODUCT_NOT_ACTIVE'
        | 'NO_ACTIVE_VERSION'
        | 'VERSION_NOT_FOUND'
        | 'VERSION_NOT_ACTIVE'
        | 'UNKNOWN_MEMBER_REF'
        | 'INELIGIBLE'
        | 'AGENT_NOT_FOUND'
        | 'AGENT_LICENSE_EXPIRED'
        | 'AGENT_REQUIRED'
        | 'MEMBER_ID_REQUIRED'
        | 'DOWNSTREAM_UNAVAILABLE'
      issues?: QuoteEligibilityIssue[]
    }

function isSelfRef(ref: string) {
  return ref === 'self' || ref === 'SELF'
}

type VersionResolution =
  | { ok: true; version: PlanVersion }
  | { ok: false; reason: 'VERSION_NOT_FOUND' | 'VERSION_NOT_ACTIVE' | 'NO_ACTIVE_VERSION' }

async function resolvePlanVersion(
  accessToken: string,
  productId: string,
  planVersionId: string | undefined,
): Promise<VersionResolution> {
  if (planVersionId) {
    const version = await planCatalog.getPlanVersion(accessToken, productId, planVersionId)
    if (!version) return { ok: false, reason: 'VERSION_NOT_FOUND' }
    if (version.status !== 'ACTIVE') return { ok: false, reason: 'VERSION_NOT_ACTIVE' }
    return { ok: true, version }
  }

  const versions = await planCatalog.listPlanVersions(accessToken, productId, 'ACTIVE')
  const version = versions.sort((a, b) => b.version - a.version)[0]
  if (!version) return { ok: false, reason: 'NO_ACTIVE_VERSION' }
  return { ok: true, version }
}

export async function createQuote(
  principal: Principal,
  accessToken: string,
  input: {
    productId: string
    planVersionId?: string | undefined
    memberRefs?: string[] | undefined
    memberId?: string | undefined
    agentId?: string | undefined
    referForUnderwriting?: boolean | undefined
  },
): Promise<CreateQuoteResult> {
  if (!canQuote(principal)) return { ok: false, reason: 'FORBIDDEN' }

  const isAdmin = principal.roles.includes('PLATFORM_ADMIN')
  const isAgent = principal.roles.includes('AGENT')

  if (input.memberId && !isAdmin && !isAgent) {
    return { ok: false, reason: 'FORBIDDEN' }
  }

  let agent: Agent | undefined
  let agentId: string | null = null
  let agentName: string | null = null

  const loadOwnAgent = async (): Promise<
    | { ok: true; agent: Agent | undefined }
    | { ok: false; reason: 'DOWNSTREAM_UNAVAILABLE' }
  > => {
    try {
      return { ok: true, agent: await agentDirectory.getMyAgent(accessToken) }
    } catch (error) {
      if (error instanceof DownstreamError) {
        return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
      }
      throw error
    }
  }

  const validateAgent = (candidate: AgentDirectorySummary) => {
    if (candidate.status !== 'ACTIVE') return 'AGENT_NOT_FOUND' as const
    if (candidate.licenseExpired) return 'AGENT_LICENSE_EXPIRED' as const
    if (isAgent && !isAdmin && candidate.userId !== principal.subject) {
      return 'FORBIDDEN' as const
    }
    return null
  }

  if (input.agentId) {
    if (!isAdmin && !isAgent) return { ok: false, reason: 'FORBIDDEN' }

    try {
      agent = await agentDirectory.getAgent(accessToken, input.agentId)
    } catch (error) {
      if (error instanceof DownstreamError) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
      throw error
    }
    if (!agent) return { ok: false, reason: 'AGENT_NOT_FOUND' }
    const agentError = validateAgent(agent)
    if (agentError) return { ok: false, reason: agentError }
    agentId = agent.id
    agentName = agent.fullName
  } else if (isAgent && !isAdmin && input.memberId) {
    const own = await loadOwnAgent()
    if (!own.ok) return { ok: false, reason: own.reason }
    agent = own.agent
    if (!agent) return { ok: false, reason: 'AGENT_NOT_FOUND' }
    const agentError = validateAgent(agent)
    if (agentError) return { ok: false, reason: agentError }
    agentId = agent.id
    agentName = agent.fullName
  }

  let profile
  let dependents
  let product
  try {
    if (input.memberId) {
      profile = await memberDirectory.getProfile(accessToken, input.memberId)
      dependents = await memberDirectory.listDependents(accessToken, input.memberId)
    } else {
      if (isAgent && !isAdmin) return { ok: false, reason: 'MEMBER_ID_REQUIRED' }
      profile = await memberDirectory.getMyProfile(accessToken)
      dependents = await memberDirectory.listMyDependents(accessToken)
    }
    product = await planCatalog.getProduct(accessToken, input.productId)
  } catch (error) {
    if (error instanceof DownstreamError) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
    throw error
  }

  if (!profile) return { ok: false, reason: 'PROFILE_NOT_FOUND' }

  // Self-service quotes (no memberId) must be attributed to the member's
  // assigned agent — policyholders cannot quote without one.
  if (!input.memberId) {
    let assignment: AgentDirectorySummary | null
    try {
      assignment = await agentDirectory.getMyAssignment(accessToken)
    } catch (error) {
      if (error instanceof DownstreamError) {
        return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
      }
      throw error
    }
    if (!assignment) return { ok: false, reason: 'AGENT_REQUIRED' }
    const assignmentError = validateAgent(assignment)
    if (assignmentError) return { ok: false, reason: assignmentError }
    agentId = assignment.id
    agentName = assignment.fullName
  }

  if (input.memberId && isAgent && !isAdmin) {
    if (!agent) {
      const own = await loadOwnAgent()
      if (!own.ok) return { ok: false, reason: own.reason }
      agent = own.agent
    }
    if (!agent || !agent.assignedMemberIds.includes(input.memberId)) {
      return { ok: false, reason: 'FORBIDDEN' }
    }
    agentId = agent.id
    agentName = agent.fullName
  }
  if (!product) return { ok: false, reason: 'PRODUCT_NOT_FOUND' }
  if (product.status !== 'ACTIVE') return { ok: false, reason: 'PRODUCT_NOT_ACTIVE' }

  const activeDependents = dependents.filter((dependent) => dependent.status === 'ACTIVE')

  const resolution = await resolvePlanVersion(accessToken, input.productId, input.planVersionId)
  if (!resolution.ok) return { ok: false, reason: resolution.reason }
  const version = resolution.version

  const requestedRefs = input.memberRefs ?? ['self', ...activeDependents.map((d) => d.id)]
  const uniqueRefs = [...new Set(requestedRefs)]

  const selfRequested = uniqueRefs.some(isSelfRef)
  const selectedDependents = activeDependents.filter((dependent) => uniqueRefs.includes(dependent.id))

  const unknownRefs = uniqueRefs.filter(
    (ref) => !isSelfRef(ref) && !activeDependents.some((dependent) => dependent.id === ref),
  )
  if (unknownRefs.length > 0 || (!selfRequested && selectedDependents.length === 0)) {
    return { ok: false, reason: 'UNKNOWN_MEMBER_REF' }
  }

  const asOf = new Date()
  const people = [
    ...(selfRequested
      ? [
          {
            memberRef: 'self',
            relationship: 'SELF' as const,
            fullName: profile.fullName,
            dateOfBirth: profile.dateOfBirth,
            age: profile.dateOfBirth ? computeAge(profile.dateOfBirth, asOf) : null,
          },
        ]
      : []),
    ...selectedDependents.map((dependent) => ({
      memberRef: dependent.id,
      relationship: dependent.relationship,
      fullName: dependent.fullName,
      dateOfBirth: dependent.dateOfBirth,
      age: computeAge(dependent.dateOfBirth, asOf),
    })),
  ]

  const issues = evaluateEligibility(
    people.map((person) => ({
      memberRef: person.memberRef,
      relationship: person.relationship,
      dateOfBirth: person.dateOfBirth,
      age: person.age,
    })),
    version.eligibilityRules,
    product.coverageType,
  )

  if (issues.length > 0) {
    return { ok: false, reason: 'INELIGIBLE', issues }
  }

  const priced = people.map((person) => ({
    memberRef: person.memberRef,
    fullName: person.fullName,
    relationship: person.relationship,
    dateOfBirth: person.dateOfBirth!,
    age: person.age!,
  }))

  const premium = computePremium(
    priced.map((person) => ({ age: person.age, relationship: person.relationship })),
    version.premiumRules,
    product.coverageType,
  )

  const members = priced.map((person) => ({
    memberRef: person.memberRef,
    fullName: person.fullName,
    relationship: person.relationship,
    dateOfBirth: person.dateOfBirth,
    age: person.age,
    premiumPaise: personPremiumPaise(
      { age: person.age, relationship: person.relationship },
      version.premiumRules,
    ),
  }))

  const expiresAt = new Date(Date.now() + env.QUOTE_TTL_DAYS * 24 * 60 * 60 * 1000)
  const ownerUserId = input.memberId ? profile.userId : principal.subject

  const quoteInput = {
    memberId: profile.id,
    userId: ownerUserId,
    agentId,
    agentName,
    productId: product.id,
    productName: product.name,
    planVersionId: version.id,
    planVersion: version.version,
    coverageType: product.coverageType,
    members,
    premium,
    expiresAt,
  }

  const requiresReview =
    input.referForUnderwriting === true ||
    premium.totalPremiumPaise >= env.UNDERWRITING_REFERRAL_THRESHOLD_PAISE

  const quote = requiresReview
    ? (
        await quotesRepository.createQuoteWithUnderwritingCase(quoteInput, {
          memberId: profile.id,
          userId: ownerUserId,
          agentId,
          memberName: profile.fullName,
          productName: product.name,
          agentName: agentName ?? undefined,
          createdByName: principal.displayName,
          productId: product.id,
          planVersionId: version.id,
          planVersion: version.version,
          coverageType: product.coverageType,
          members,
          totalPremiumPaise: premium.totalPremiumPaise,
        })
      ).quote
    : await quotesRepository.createQuote(quoteInput)

  return { ok: true, quote: toQuoteResponse(quote) }
}

export async function getQuote(principal: Principal, quoteId: string, accessToken: string) {
  const quote = await quotesRepository.findQuoteById(quoteId)
  if (!quote) return undefined
  if (quote.userId === principal.subject) return toQuoteResponse(quote)
  if (principal.roles.includes('PLATFORM_ADMIN')) return toQuoteResponse(quote)
  if (principal.roles.includes('AGENT') && quote.agentId) {
    try {
      const agent = await agentDirectory.getMyAgent(accessToken)
      if (agent && agent.id === quote.agentId) return toQuoteResponse(quote)
    } catch (error) {
      if (!(error instanceof DownstreamError)) throw error
    }
  }
  return undefined
}

type AcceptQuoteResult =
  | { ok: true; quote: Quote }
  | { ok: false; reason: 'NOT_FOUND' | 'NOT_ACCEPTABLE' }

type RateResult =
  | { ok: true; rating: PremiumRating }
  | {
      ok: false
      reason:
        | 'FORBIDDEN'
        | 'PRODUCT_NOT_FOUND'
        | 'PRODUCT_NOT_ACTIVE'
        | 'NO_ACTIVE_VERSION'
        | 'VERSION_NOT_FOUND'
        | 'VERSION_NOT_ACTIVE'
        | 'DOWNSTREAM_UNAVAILABLE'
    }

export async function rateMembers(
  principal: Principal,
  accessToken: string,
  input: RateQuoteRequest,
): Promise<RateResult> {
  if (!principal.roles.some((role) => (RATE_ROLES as readonly string[]).includes(role))) {
    return { ok: false, reason: 'FORBIDDEN' }
  }

  let product
  try {
    product = await planCatalog.getProduct(accessToken, input.productId)
  } catch (error) {
    if (error instanceof DownstreamError) return { ok: false, reason: 'DOWNSTREAM_UNAVAILABLE' }
    throw error
  }
  if (!product) return { ok: false, reason: 'PRODUCT_NOT_FOUND' }
  if (product.status !== 'ACTIVE') return { ok: false, reason: 'PRODUCT_NOT_ACTIVE' }

  const resolution = await resolvePlanVersion(accessToken, input.productId, input.planVersionId)
  if (!resolution.ok) return { ok: false, reason: resolution.reason }
  const version = resolution.version

  const asOf = new Date()
  const people = input.members.map((member, index) => ({
    memberRef: member.memberRef ?? `m${index + 1}`,
    relationship: member.relationship,
    dateOfBirth: member.dateOfBirth,
    age: computeAge(member.dateOfBirth, asOf),
  }))

  const issues = evaluateEligibility(
    people.map((person) => ({
      memberRef: person.memberRef,
      relationship: person.relationship,
      dateOfBirth: person.dateOfBirth,
      age: person.age,
    })),
    version.eligibilityRules,
    product.coverageType,
  )

  const ratedMembers = people.map((person) => ({
    memberRef: person.memberRef,
    relationship: person.relationship,
    dateOfBirth: person.dateOfBirth,
    age: person.age,
    premiumPaise: personPremiumPaise(
      { age: person.age, relationship: person.relationship },
      version.premiumRules,
    ),
  }))

  const ratingBase = {
    planVersionId: version.id,
    planVersion: version.version,
    members: ratedMembers,
  }

  if (issues.length > 0) {
    return { ok: true, rating: { eligible: false, issues, ...ratingBase, premium: null } }
  }

  const premium = computePremium(
    people.map((person) => ({ age: person.age, relationship: person.relationship })),
    version.premiumRules,
    product.coverageType,
  )

  return { ok: true, rating: { eligible: true, issues: [], ...ratingBase, premium } }
}

export async function acceptQuote(principal: Principal, quoteId: string): Promise<AcceptQuoteResult> {
  const quote = await quotesRepository.acceptQuote(quoteId)
  if (!quote || quote.userId !== principal.subject) return { ok: false, reason: 'NOT_FOUND' }
  if (quote.status === 'ACCEPTED') return { ok: true, quote: toQuoteResponse(quote) }
  return { ok: false, reason: 'NOT_ACCEPTABLE' }
}

export async function listQuotes(principal: Principal, accessToken: string) {
  if (principal.roles.includes('PLATFORM_ADMIN') && !principal.roles.includes('AGENT')) {
    const quotes = await quotesRepository.listAllQuotes(50)
    return quotes.map(toQuoteResponse)
  }
  if (principal.roles.includes('AGENT') && !principal.roles.includes('POLICYHOLDER')) {
    try {
      const agent = await agentDirectory.getMyAgent(accessToken)
      if (!agent) return []
      const quotes = await quotesRepository.listQuotesForAgent(agent.id, 50)
      return quotes.map(toQuoteResponse)
    } catch (error) {
      if (error instanceof DownstreamError) return []
      throw error
    }
  }
  const quotes = await quotesRepository.listQuotesForUser(principal.subject, 50)
  return quotes.map(toQuoteResponse)
}
