import { z } from 'zod'

export const platformRoles = [
  'POLICYHOLDER',
  'PROVIDER_STAFF',
  'AGENT',
  'UNDERWRITER',
  'CLAIMS_ANALYST',
  'PLATFORM_ADMIN',
] as const

export const platformRoleSchema = z.enum(platformRoles)

export type PlatformRole = z.infer<typeof platformRoleSchema>

// Staff roles are provisioned by PLATFORM_ADMIN; POLICYHOLDER accounts must
// self-register so they go through email verification, document upload, and
// admin approval.
export const staffRoles = platformRoles.filter((role) => role !== 'POLICYHOLDER')
export const staffRoleSchema = z.enum(staffRoles)
export type StaffRole = z.infer<typeof staffRoleSchema>

export const accountStatusSchema = z.enum(['INVITED', 'PENDING', 'ACTIVE', 'REJECTED'])
export type AccountStatus = z.infer<typeof accountStatusSchema>

export const memberGenderSchema = z.enum(['MALE', 'FEMALE', 'OTHER', 'UNDISCLOSED'])
export type MemberGender = z.infer<typeof memberGenderSchema>

export const memberAddressSchema = z.object({
  line1: z.string().min(1).max(200),
  line2: z.string().max(200).nullable(),
  city: z.string().min(1).max(100),
  state: z.string().min(1).max(100),
  postalCode: z.string().min(3).max(10),
  country: z.literal('IN'),
})
export type MemberAddress = z.infer<typeof memberAddressSchema>

// Profile fields captured at self-registration. identity-service persists them
// on the user record and carries them in the JWT so member-service can
// pre-fill the member profile on first access.
export const principalProfileSchema = z.object({
  dateOfBirth: z.iso.date().nullable(),
  gender: memberGenderSchema,
  phone: z.string().max(20).nullable(),
  address: memberAddressSchema.nullable(),
})
export type PrincipalProfile = z.infer<typeof principalProfileSchema>

export const principalSchema = z.object({
  subject: z.string().min(1),
  roles: z.array(platformRoleSchema).min(1),
  displayName: z.string().min(1),
  email: z.email().optional(),
  accountStatus: accountStatusSchema.optional(),
  profile: principalProfileSchema.optional(),
})

export type Principal = z.infer<typeof principalSchema>

export const loginRequestSchema = z.object({
  email: z.email(),
  password: z.string().min(8).max(128),
})

export type LoginRequest = z.infer<typeof loginRequestSchema>

export const tokenResponseSchema = z.object({
  accessToken: z.string().min(1),
  tokenType: z.literal('Bearer'),
  expiresIn: z.number().int().positive(),
  principal: principalSchema,
})

export type TokenResponse = z.infer<typeof tokenResponseSchema>

export const mfaRequiredResponseSchema = z.object({
  mfaRequired: z.literal(true),
  mfaToken: z.string().min(1),
  expiresIn: z.number().int().positive(),
})

export type MfaRequiredResponse = z.infer<typeof mfaRequiredResponseSchema>

export const loginResponseSchema = z.union([tokenResponseSchema, mfaRequiredResponseSchema])

export type LoginResponse = z.infer<typeof loginResponseSchema>

export const memberStatusSchema = z.enum(['PENDING', 'ACTIVE', 'SUSPENDED', 'CLOSED'])
export type MemberStatus = z.infer<typeof memberStatusSchema>

export const selfRegisterRolesSchema = z.array(z.literal('POLICYHOLDER')).min(1).max(1)
export type SelfRegisterRoles = z.infer<typeof selfRegisterRolesSchema>

export const selfRegisterRequestSchema = z.object({
  email: z.email(),
  password: z.string().min(8).max(128),
  displayName: z.string().min(1).max(100),
  dateOfBirth: z.iso.date(),
  gender: memberGenderSchema,
  phone: z
    .string()
    .trim()
    .min(1, 'Phone number is required')
    .max(20, 'Phone number must be 20 characters or fewer')
    .regex(/^\+?[0-9]+$/, 'Phone number may only contain digits (optional leading +)'),
  address: memberAddressSchema,
  roles: selfRegisterRolesSchema.optional(),
})
export type SelfRegisterRequest = z.infer<typeof selfRegisterRequestSchema>

export const adminCreateUserRequestSchema = z.object({
  email: z.email(),
  displayName: z.string().min(1).max(100),
  role: staffRoleSchema,
})
export type AdminCreateUserRequest = z.infer<typeof adminCreateUserRequestSchema>

export const adminUserSchema = z.object({
  id: z.string().min(1),
  email: z.string().min(1),
  displayName: z.string().min(1),
  roles: z.array(platformRoleSchema),
  mfaEnabled: z.boolean(),
  status: accountStatusSchema,
  emailVerified: z.boolean(),
})
export type AdminUser = z.infer<typeof adminUserSchema>

export const adminUsersResponseSchema = z.object({
  users: z.array(adminUserSchema),
})
export type AdminUsersResponse = z.infer<typeof adminUsersResponseSchema>

export const userDirectoryEntrySchema = z.object({
  id: z.string().min(1),
  displayName: z.string().min(1),
})
export type UserDirectoryEntry = z.infer<typeof userDirectoryEntrySchema>

export const userDirectoryResponseSchema = z.object({
  users: z.array(userDirectoryEntrySchema),
})
export type UserDirectoryResponse = z.infer<typeof userDirectoryResponseSchema>

export const forgotPasswordRequestSchema = z.object({
  email: z.email(),
})
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>

export const resetPasswordRequestSchema = z.object({
  token: z.string().min(1).max(512),
  password: z.string().min(8).max(128),
})
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>

export const passwordResetResponseSchema = z.object({
  message: z.string().min(1),
})
export type PasswordResetResponse = z.infer<typeof passwordResetResponseSchema>

export const mfaVerifyRequestSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
})

export type MfaVerifyRequest = z.infer<typeof mfaVerifyRequestSchema>

export const mfaLoginVerifyRequestSchema = z.object({
  mfaToken: z.string().min(1),
  code: z.string().regex(/^\d{6}$/),
})

export type MfaLoginVerifyRequest = z.infer<typeof mfaLoginVerifyRequestSchema>

export const mfaEnrollmentResponseSchema = z.object({
  secret: z.string().min(16),
  otpauthUrl: z.string().min(1),
})

export type MfaEnrollmentResponse = z.infer<typeof mfaEnrollmentResponseSchema>

export const mfaStatusResponseSchema = z.object({
  mfaEnabled: z.boolean(),
})

export type MfaStatusResponse = z.infer<typeof mfaStatusResponseSchema>

export const verifyEmailRequestSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
})
export type VerifyEmailRequest = z.infer<typeof verifyEmailRequestSchema>

export const adminRejectUserRequestSchema = z.object({
  reason: z.string().trim().max(500).optional(),
})
export type AdminRejectUserRequest = z.infer<typeof adminRejectUserRequestSchema>

export const meResponseSchema = principalSchema.extend({
  jurisdiction: z.literal('IN'),
  mfaEnabled: z.boolean(),
  accountStatus: accountStatusSchema,
  emailVerified: z.boolean(),
})

export type MeResponse = z.infer<typeof meResponseSchema>

export const authSessionSchema = z.object({
  id: z.string().min(1),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  userAgent: z.string().nullable(),
  ipAddress: z.string().nullable(),
  isCurrent: z.boolean(),
})

export type AuthSession = z.infer<typeof authSessionSchema>

export const authSessionsResponseSchema = z.object({
  sessions: z.array(authSessionSchema),
})

export type AuthSessionsResponse = z.infer<typeof authSessionsResponseSchema>

export const memberProfileSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  fullName: z.string().min(1).max(200),
  dateOfBirth: z.iso.date().nullable(),
  gender: memberGenderSchema,
  phone: z.string().max(20).nullable(),
  email: z.email().nullable(),
  address: memberAddressSchema.nullable(),
  status: memberStatusSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type MemberProfile = z.infer<typeof memberProfileSchema>

export const memberDirectoryEntrySchema = z.object({
  id: z.string().min(1),
  fullName: z.string().min(1).max(200),
  status: memberStatusSchema,
})
export type MemberDirectoryEntry = z.infer<typeof memberDirectoryEntrySchema>

export const memberDirectoryResponseSchema = z.object({
  members: z.array(memberDirectoryEntrySchema),
})
export type MemberDirectoryResponse = z.infer<typeof memberDirectoryResponseSchema>

export const updateMemberProfileRequestSchema = z.object({
  fullName: z.string().min(1).max(200).optional(),
  dateOfBirth: z.iso.date().nullable().optional(),
  gender: memberGenderSchema.optional(),
  phone: z.string().max(20).nullable().optional(),
  email: z.email().nullable().optional(),
  address: memberAddressSchema.nullable().optional(),
})
export type UpdateMemberProfileRequest = z.infer<typeof updateMemberProfileRequestSchema>

export const dependentRelationshipSchema = z.enum(['SPOUSE', 'CHILD', 'PARENT', 'OTHER'])
export type DependentRelationship = z.infer<typeof dependentRelationshipSchema>

// Plan eligibility covers the primary member too, so SELF is a valid entry
// in allowedRelationships even though dependents can never be SELF.
export const coveredRelationshipSchema = z.enum([
  'SELF',
  'SPOUSE',
  'CHILD',
  'PARENT',
  'OTHER',
])
export type CoveredRelationship = z.infer<typeof coveredRelationshipSchema>

export const dependentStatusSchema = z.enum(['ACTIVE', 'REMOVED'])
export type DependentStatus = z.infer<typeof dependentStatusSchema>

export const dependentSchema = z.object({
  id: z.string().min(1),
  memberId: z.string().min(1),
  fullName: z.string().min(1).max(200),
  relationship: dependentRelationshipSchema,
  dateOfBirth: z.iso.date(),
  gender: memberGenderSchema,
  phone: z.string().max(20).nullable(),
  status: dependentStatusSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type Dependent = z.infer<typeof dependentSchema>

export const createDependentRequestSchema = z.object({
  fullName: z.string().min(1).max(200),
  relationship: dependentRelationshipSchema,
  dateOfBirth: z.iso.date(),
  gender: memberGenderSchema,
  phone: z.string().max(20).nullable().optional(),
})
export type CreateDependentRequest = z.infer<typeof createDependentRequestSchema>

export const updateDependentRequestSchema = createDependentRequestSchema.partial()
export type UpdateDependentRequest = z.infer<typeof updateDependentRequestSchema>

export const dependentsResponseSchema = z.object({
  dependents: z.array(dependentSchema),
})
export type DependentsResponse = z.infer<typeof dependentsResponseSchema>

export const providerTypeSchema = z.enum([
  'HOSPITAL',
  'CLINIC',
  'DIAGNOSTIC_CENTER',
  'PHARMACY',
  'OTHER',
])
export type ProviderType = z.infer<typeof providerTypeSchema>

export const providerStatusSchema = z.enum(['PENDING', 'ACTIVE', 'SUSPENDED'])
export type ProviderStatus = z.infer<typeof providerStatusSchema>

export const providerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  type: providerTypeSchema,
  status: providerStatusSchema,
  contactEmail: z.email().nullable(),
  contactPhone: z.string().max(20).nullable(),
  address: memberAddressSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type Provider = z.infer<typeof providerSchema>

export const createProviderRequestSchema = z.object({
  name: z.string().min(1).max(200),
  type: providerTypeSchema,
  contactEmail: z.email().nullable().optional(),
  contactPhone: z.string().max(20).nullable().optional(),
  address: memberAddressSchema.nullable().optional(),
})
export type CreateProviderRequest = z.infer<typeof createProviderRequestSchema>

export const updateProviderRequestSchema = createProviderRequestSchema.partial().extend({
  status: providerStatusSchema.optional(),
})
export type UpdateProviderRequest = z.infer<typeof updateProviderRequestSchema>

export const providersResponseSchema = z.object({
  providers: z.array(providerSchema),
})
export type ProvidersResponse = z.infer<typeof providersResponseSchema>

export const providerQuerySchema = z.object({
  q: z.string().max(100).optional(),
  status: z.enum(['PENDING', 'ACTIVE', 'SUSPENDED', 'ALL']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})
export type ProviderQuery = z.infer<typeof providerQuerySchema>

export const productCoverageTypeSchema = z.enum(['INDIVIDUAL', 'FAMILY_FLOATER'])
export type ProductCoverageType = z.infer<typeof productCoverageTypeSchema>

export const productStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'RETIRED'])
export type ProductStatus = z.infer<typeof productStatusSchema>

export const productCodeSchema = z
  .string()
  .regex(/^[A-Z0-9][A-Z0-9_-]{2,31}$/, 'Code must be 3-32 chars: uppercase letters, digits, - or _')

export const healthPlanProductSchema = z.object({
  id: z.string().min(1),
  code: productCodeSchema,
  name: z.string().min(1).max(200),
  description: z.string().max(2000).nullable(),
  coverageType: productCoverageTypeSchema,
  sumInsured: z.number().positive(),
  deductible: z.number().min(0),
  status: productStatusSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type HealthPlanProduct = z.infer<typeof healthPlanProductSchema>

export const createProductRequestSchema = z.object({
  code: productCodeSchema,
  name: z.string().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  coverageType: productCoverageTypeSchema,
  sumInsured: z.number().positive(),
  deductible: z.number().min(0).optional(),
  status: productStatusSchema.optional(),
})
export type CreateProductRequest = z.infer<typeof createProductRequestSchema>

export const updateProductRequestSchema = createProductRequestSchema.partial()
export type UpdateProductRequest = z.infer<typeof updateProductRequestSchema>

export const productsResponseSchema = z.object({
  products: z.array(healthPlanProductSchema),
})
export type ProductsResponse = z.infer<typeof productsResponseSchema>

export const productQuerySchema = z.object({
  status: z.enum(['DRAFT', 'ACTIVE', 'RETIRED', 'ALL']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})
export type ProductQuery = z.infer<typeof productQuerySchema>

export const planVersionStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'RETIRED'])
export type PlanVersionStatus = z.infer<typeof planVersionStatusSchema>

export const benefitRulesSchema = z.object({
  sumInsured: z.number().positive(),
  roomRentCapPerDay: z.number().positive().nullable(),
  copayPercent: z.number().min(0).max(100),
  exclusions: z.array(z.string().min(1).max(300)).max(50),
})
export type BenefitRules = z.infer<typeof benefitRulesSchema>

export const ageBandLoadingSchema = z.object({
  minAge: z.number().int().min(0).max(120),
  maxAge: z.number().int().min(0).max(120),
  loadingBps: z.number().int().min(0).max(100000),
})
export type AgeBandLoading = z.infer<typeof ageBandLoadingSchema>

export const dependentLoadingSchema = z.object({
  relationship: dependentRelationshipSchema,
  loadingBps: z.number().int().min(0).max(100000),
})
export type DependentLoading = z.infer<typeof dependentLoadingSchema>

export const eligibilityRulesSchema = z.object({
  minEntryAge: z.number().int().min(0).max(120),
  maxEntryAge: z.number().int().min(0).max(120),
  maxChildAge: z.number().int().min(0).max(120).nullable(),
  allowedRelationships: z.array(coveredRelationshipSchema).min(1),
  waitingPeriodDays: z.number().int().min(0).max(3650),
})
export type EligibilityRules = z.infer<typeof eligibilityRulesSchema>

export const premiumRulesSchema = z.object({
  basePremiumPaise: z.number().int().positive(),
  ageBandLoadings: z.array(ageBandLoadingSchema).max(20),
  dependentLoadings: z.array(dependentLoadingSchema).max(10),
  familyFloaterDiscountBps: z.number().int().min(0).max(100000),
  gstBps: z.number().int().min(0).max(100000),
})
export type PremiumRules = z.infer<typeof premiumRulesSchema>

export const planVersionSchema = z.object({
  id: z.string().min(1),
  productId: z.string().min(1),
  version: z.number().int().positive(),
  status: planVersionStatusSchema,
  effectiveFrom: z.iso.date(),
  effectiveTo: z.iso.date().nullable(),
  benefitRules: benefitRulesSchema,
  eligibilityRules: eligibilityRulesSchema,
  premiumRules: premiumRulesSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type PlanVersion = z.infer<typeof planVersionSchema>

export const createPlanVersionRequestSchema = z.object({
  effectiveFrom: z.iso.date(),
  effectiveTo: z.iso.date().nullable().optional(),
  benefitRules: benefitRulesSchema,
  eligibilityRules: eligibilityRulesSchema,
  premiumRules: premiumRulesSchema,
})
export type CreatePlanVersionRequest = z.infer<typeof createPlanVersionRequestSchema>

export const updatePlanVersionRequestSchema = createPlanVersionRequestSchema.partial()
export type UpdatePlanVersionRequest = z.infer<typeof updatePlanVersionRequestSchema>

export const planVersionStatusRequestSchema = z.object({
  status: z.enum(['ACTIVE', 'RETIRED']),
})
export type PlanVersionStatusRequest = z.infer<typeof planVersionStatusRequestSchema>

export const planVersionsResponseSchema = z.object({
  versions: z.array(planVersionSchema),
})
export type PlanVersionsResponse = z.infer<typeof planVersionsResponseSchema>

export const planVersionQuerySchema = z.object({
  status: z.enum(['DRAFT', 'ACTIVE', 'RETIRED', 'ALL']).optional(),
})
export type PlanVersionQuery = z.infer<typeof planVersionQuerySchema>

export const quoteCoveredMemberSchema = z.object({
  memberRef: z.string().min(1),
  fullName: z.string().min(1),
  relationship: z.enum(['SELF', 'SPOUSE', 'CHILD', 'PARENT', 'OTHER']),
  dateOfBirth: z.iso.date(),
  age: z.number().int().min(0).max(120),
  premiumPaise: z.number().int().min(0),
})
export type QuoteCoveredMember = z.infer<typeof quoteCoveredMemberSchema>

export const quotePremiumBreakdownSchema = z.object({
  basePremiumPaise: z.number().int().min(0),
  ageLoadingPaise: z.number().int().min(0),
  dependentLoadingPaise: z.number().int().min(0),
  subtotalPaise: z.number().int().min(0),
  floaterDiscountPaise: z.number().int().min(0),
  taxablePaise: z.number().int().min(0),
  gstBps: z.number().int().min(0),
  gstPaise: z.number().int().min(0),
  totalPremiumPaise: z.number().int().min(0),
})
export type QuotePremiumBreakdown = z.infer<typeof quotePremiumBreakdownSchema>

export const quoteStatusSchema = z.enum(['QUOTED', 'ACCEPTED', 'EXPIRED', 'WITHDRAWN'])
export type QuoteStatus = z.infer<typeof quoteStatusSchema>

export const underwritingStatusSchema = z.enum(['NOT_REQUIRED', 'PENDING', 'UNDER_REVIEW', 'APPROVED', 'DECLINED'])
export type UnderwritingStatus = z.infer<typeof underwritingStatusSchema>

export const underwritingCaseStatusSchema = z.enum(['PENDING', 'UNDER_REVIEW', 'APPROVED', 'DECLINED'])
export type UnderwritingCaseStatus = z.infer<typeof underwritingCaseStatusSchema>

export const quoteSchema = z.object({
  id: z.string().min(1),
  memberId: z.string().min(1),
  agentId: z.string().min(1).nullable(),
  agentName: z.string().min(1).max(200).nullable(),
  productId: z.string().min(1),
  productName: z.string().min(1).max(200).nullable(),
  planVersionId: z.string().min(1),
  planVersion: z.number().int().positive(),
  coverageType: productCoverageTypeSchema,
  members: z.array(quoteCoveredMemberSchema).min(1),
  premium: quotePremiumBreakdownSchema,
  status: quoteStatusSchema,
  underwritingStatus: underwritingStatusSchema.default('NOT_REQUIRED'),
  underwritingCaseId: z.string().min(1).nullable().default(null),
  expiresAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
})
export type Quote = z.infer<typeof quoteSchema>

export const createQuoteRequestSchema = z.object({
  productId: z.string().min(1),
  planVersionId: z.string().min(1).optional(),
  memberRefs: z.array(z.string().min(1)).min(1).max(10).optional(),
  memberId: z.string().min(1).max(100).optional(),
  agentId: z.string().min(1).max(100).optional(),
  referForUnderwriting: z.boolean().optional(),
})
export type CreateQuoteRequest = z.infer<typeof createQuoteRequestSchema>

export const quotesResponseSchema = z.object({
  quotes: z.array(quoteSchema),
})
export type QuotesResponse = z.infer<typeof quotesResponseSchema>

export const quoteEligibilityIssueSchema = z.object({
  memberRef: z.string().min(1),
  code: z.enum(['MISSING_DOB', 'AGE_OUT_OF_RANGE', 'RELATIONSHIP_NOT_ALLOWED', 'EXCEEDS_MAX_CHILD_AGE', 'DUPLICATE_MEMBER']),
  message: z.string().min(1),
})
export type QuoteEligibilityIssue = z.infer<typeof quoteEligibilityIssueSchema>

export const consentKindSchema = z.enum(['TERMS_OF_SERVICE', 'PRIVACY_NOTICE', 'HEALTH_DATA_PROCESSING'])
export type ConsentKind = z.infer<typeof consentKindSchema>

export const enrollmentConsentSchema = z.object({
  kind: consentKindSchema,
  version: z.string().min(1).max(50),
  accepted: z.literal(true),
})
export type EnrollmentConsent = z.infer<typeof enrollmentConsentSchema>

export const createEnrollmentRequestSchema = z.object({
  quoteId: z.string().min(1),
  consents: z.array(enrollmentConsentSchema).min(1).max(10),
})
export type CreateEnrollmentRequest = z.infer<typeof createEnrollmentRequestSchema>

export const recordedConsentSchema = z.object({
  kind: consentKindSchema,
  version: z.string().min(1).max(50),
  acceptedAt: z.iso.datetime(),
})
export type RecordedConsent = z.infer<typeof recordedConsentSchema>

export const coverageStatusSchema = z.enum(['PENDING', 'ACTIVE', 'LAPSED', 'CANCELLED', 'RENEWED'])
export type CoverageStatus = z.infer<typeof coverageStatusSchema>

export const coverageSchema = z.object({
  id: z.string().min(1),
  memberId: z.string().min(1),
  userId: z.string().min(1),
  agentId: z.string().min(1).nullable(),
  quoteId: z.string().min(1),
  productId: z.string().min(1),
  productName: z.string().min(1).max(200).nullable(),
  planVersionId: z.string().min(1),
  planVersion: z.number().int().positive(),
  coverageType: productCoverageTypeSchema,
  members: z.array(quoteCoveredMemberSchema).min(1),
  premium: quotePremiumBreakdownSchema,
  status: coverageStatusSchema,
  consents: z.array(recordedConsentSchema).min(1),
  coverageStart: z.iso.date(),
  coverageEnd: z.iso.date(),
  previousCoverageId: z.string().min(1).nullable(),
  activatedAt: z.iso.datetime().nullable(),
  renewalAcceptedAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
  cancellationReason: z.string().max(500).nullable(),
  createdAt: z.iso.datetime(),
})
export type Coverage = z.infer<typeof coverageSchema>

export const coveragesResponseSchema = z.object({
  coverages: z.array(coverageSchema),
})
export type CoveragesResponse = z.infer<typeof coveragesResponseSchema>

export const coverageClaimSummarySchema = z.object({
  coverageId: z.string().min(1),
  productId: z.string().min(1),
  planVersionId: z.string().min(1),
  planVersion: z.number().int().positive(),
  coverageType: productCoverageTypeSchema,
  status: coverageStatusSchema,
  coverageStart: z.iso.date(),
  coverageEnd: z.iso.date(),
  sumInsuredPaise: z.number().int().min(0).nullable(),
  settledPaise: z.number().int().min(0),
  remainingSumInsuredPaise: z.number().int().min(0).nullable(),
  deductiblePaise: z.number().int().min(0),
  copayPercent: z.number().min(0).max(100),
  waitingPeriodDays: z.number().int().min(0),
  claimsEligibleFrom: z.iso.date().nullable(),
  members: z.array(quoteCoveredMemberSchema),
})
export type CoverageClaimSummary = z.infer<typeof coverageClaimSummarySchema>

export const coverageOpenIntakeSchema = z.object({
  coverageId: z.string().min(1),
  openClaims: z.number().int().min(0),
  openPriorAuthorizations: z.number().int().min(0),
})
export type CoverageOpenIntake = z.infer<typeof coverageOpenIntakeSchema>

export const coverageEligibilityQuerySchema = z.object({
  productId: z.string().min(1).optional(),
  memberId: z.string().min(1).optional(),
})
export type CoverageEligibilityQuery = z.infer<typeof coverageEligibilityQuerySchema>

export const coverageEligibilityResponseSchema = z.object({
  eligible: z.boolean(),
  memberId: z.string().min(1),
  productId: z.string().min(1).nullable(),
  coverages: z.array(coverageSchema),
})
export type CoverageEligibilityResponse = z.infer<typeof coverageEligibilityResponseSchema>

export const rateMemberSchema = z.object({
  memberRef: z.string().min(1).max(100).optional(),
  relationship: z.enum(['SELF', 'SPOUSE', 'CHILD', 'PARENT', 'OTHER']),
  dateOfBirth: z.iso.date(),
})
export type RateMember = z.infer<typeof rateMemberSchema>

export const rateQuoteRequestSchema = z.object({
  productId: z.string().min(1),
  planVersionId: z.string().min(1).optional(),
  members: z.array(rateMemberSchema).min(1).max(10),
})
export type RateQuoteRequest = z.infer<typeof rateQuoteRequestSchema>

export const ratedMemberSchema = z.object({
  memberRef: z.string().min(1),
  relationship: z.enum(['SELF', 'SPOUSE', 'CHILD', 'PARENT', 'OTHER']),
  dateOfBirth: z.iso.date(),
  age: z.number().int().min(0).max(150),
  premiumPaise: z.number().int().min(0),
})
export type RatedMember = z.infer<typeof ratedMemberSchema>

export const premiumRatingSchema = z.object({
  eligible: z.boolean(),
  issues: z.array(quoteEligibilityIssueSchema),
  planVersionId: z.string().min(1),
  planVersion: z.number().int().positive(),
  members: z.array(ratedMemberSchema),
  premium: quotePremiumBreakdownSchema.nullable(),
})
export type PremiumRating = z.infer<typeof premiumRatingSchema>

export const renewalPreviewResponseSchema = z.object({
  coverageId: z.string().min(1),
  productId: z.string().min(1),
  currentCoverageStart: z.iso.date(),
  currentCoverageEnd: z.iso.date(),
  renewalCoverageStart: z.iso.date(),
  renewalCoverageEnd: z.iso.date(),
  currentTotalPremiumPaise: z.number().int().min(0),
  rating: premiumRatingSchema.nullable(),
  renewable: z.boolean(),
  reason: z.string().min(1).nullable(),
})
export type RenewalPreviewResponse = z.infer<typeof renewalPreviewResponseSchema>

export const renewCoverageRequestSchema = z.object({
  accepted: z.literal(true),
  consents: z.array(enrollmentConsentSchema).max(10).optional(),
})
export type RenewCoverageRequest = z.infer<typeof renewCoverageRequestSchema>

export const cancelCoverageRequestSchema = z
  .object({
    reason: z.string().max(500).optional(),
  })
  .strict()
export type CancelCoverageRequest = z.infer<typeof cancelCoverageRequestSchema>

export const reinstateCoverageRequestSchema = z
  .object({
    reason: z.string().max(500).optional(),
  })
  .strict()
export type ReinstateCoverageRequest = z.infer<typeof reinstateCoverageRequestSchema>

export const renewalNoticeSchema = z.object({
  id: z.string().min(1),
  coverageId: z.string().min(1),
  message: z.string().min(1),
  renewalDate: z.iso.date(),
  daysBeforeRenewal: z.union([z.literal(30), z.literal(7), z.literal(1)]),
  createdAt: z.iso.datetime(),
  readAt: z.iso.datetime().nullable(),
})
export type RenewalNotice = z.infer<typeof renewalNoticeSchema>

export const renewalNoticesQuerySchema = z.object({
  unreadOnly: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
})

export const renewalNoticesResponseSchema = z.object({
  notices: z.array(renewalNoticeSchema),
})
export type RenewalNoticesResponse = z.infer<typeof renewalNoticesResponseSchema>

export const markRenewalNoticeReadResponseSchema = z.object({
  notice: renewalNoticeSchema,
})

export const coverageRenewalDueQuerySchema = z.object({
  withinDays: z.coerce.number().int().min(1).max(365).default(60),
})
export type CoverageRenewalDueQuery = z.infer<typeof coverageRenewalDueQuerySchema>

export const priorAuthorizationStatusSchema = z.enum([
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'DENIED',
  'WITHDRAWN',
])
export type PriorAuthorizationStatus = z.infer<typeof priorAuthorizationStatusSchema>

export const OPEN_PRIOR_AUTHORIZATION_STATUSES = [
  'SUBMITTED',
  'UNDER_REVIEW',
] as const satisfies readonly PriorAuthorizationStatus[]

export const claimStatusSchema = z.enum([
  'RECEIVED',
  'UNDER_REVIEW',
  'APPROVED',
  'PARTIALLY_APPROVED',
  'DENIED',
  'WITHDRAWN',
])
export type ClaimStatus = z.infer<typeof claimStatusSchema>

export const claimSignalTypeSchema = z.enum([
  'DUPLICATE_CLAIM_WINDOW',
  'HIGH_VALUE_CLAIM',
  'MISSING_PRIOR_AUTHORIZATION',
  'AI_RISK_ASSESSMENT',
])
export type ClaimSignalType = z.infer<typeof claimSignalTypeSchema>

export const claimSignalSchema = z.object({
  id: z.string().min(1),
  type: claimSignalTypeSchema,
  ruleId: z.string().min(1),
  ruleVersion: z.number().int().positive(),
  confidence: z.number().min(0).max(1),
  detail: z.string().max(500),
  status: z.enum(['OPEN', 'ACKNOWLEDGED', 'DISMISSED']),
  raisedAt: z.iso.datetime(),
})
export type ClaimSignal = z.infer<typeof claimSignalSchema>

export const OPEN_CLAIM_STATUSES = [
  'RECEIVED',
  'UNDER_REVIEW',
] as const satisfies readonly ClaimStatus[]

export const claimDecisionSourceSchema = z.enum(['HUMAN', 'AUTOMATION'])
export type ClaimDecisionSource = z.infer<typeof claimDecisionSourceSchema>

export const autoAdjudicationOutcomeSchema = z.enum([
  'APPROVED',
  'PARTIALLY_APPROVED',
  'DENIED',
  'ESCALATED',
])
export type AutoAdjudicationOutcome = z.infer<typeof autoAdjudicationOutcomeSchema>

export const autoAdjudicationAssessmentSchema = z.object({
  recommendation: z.string().min(1).max(50),
  confidence: z.number().min(0).max(100),
  summary: z.string().max(500),
})
export type AutoAdjudicationAssessment = z.infer<typeof autoAdjudicationAssessmentSchema>

export const autoAdjudicationSchema = z.object({
  engine: z.string().min(1).max(100),
  engineVersion: z.number().int().positive(),
  outcome: autoAdjudicationOutcomeSchema,
  reasons: z.array(z.string().min(1).max(300)).max(20),
  aiAssessment: autoAdjudicationAssessmentSchema.nullable(),
  decidedAt: z.iso.datetime(),
})
export type AutoAdjudication = z.infer<typeof autoAdjudicationSchema>

export const intakeStatusHistoryEntrySchema = z.object({
  status: z.string().min(1).max(50),
  changedAt: z.iso.datetime(),
  changedBy: z.string().min(1),
  changedByName: z.string().max(200).nullable().optional(),
  note: z.string().max(500).nullable(),
})
export type IntakeStatusHistoryEntry = z.infer<typeof intakeStatusHistoryEntrySchema>

export const underwritingCaseSchema = z.object({
  id: z.string().min(1),
  quoteId: z.string().min(1),
  memberId: z.string().min(1),
  userId: z.string().min(1),
  agentId: z.string().min(1).nullable(),
  memberName: z.string().min(1).max(200).nullable(),
  productName: z.string().min(1).max(200).nullable(),
  agentName: z.string().min(1).max(200).nullable(),
  productId: z.string().min(1),
  planVersionId: z.string().min(1),
  planVersion: z.number().int().positive(),
  coverageType: productCoverageTypeSchema,
  members: z.array(quoteCoveredMemberSchema).min(1),
  totalPremiumPaise: z.number().int().min(0),
  currency: z.literal('INR'),
  status: underwritingCaseStatusSchema,
  assignedTo: z.string().min(1).nullable(),
  assignedToName: z.string().min(1).max(200).nullable(),
  rationale: z.string().max(500).nullable(),
  decidedBy: z.string().min(1).nullable(),
  decidedByName: z.string().min(1).max(200).nullable(),
  decidedAt: z.iso.datetime().nullable(),
  statusHistory: z.array(intakeStatusHistoryEntrySchema).min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type UnderwritingCase = z.infer<typeof underwritingCaseSchema>

export const underwritingCasesQuerySchema = z.object({
  status: underwritingCaseStatusSchema.optional(),
  assignedToMe: z.enum(['true', 'false']).optional().transform((value) => value === 'true'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})
export type UnderwritingCasesQuery = z.infer<typeof underwritingCasesQuerySchema>

export const underwritingCasesResponseSchema = z.object({
  cases: z.array(underwritingCaseSchema),
})
export type UnderwritingCasesResponse = z.infer<typeof underwritingCasesResponseSchema>

export const underwritingDecisionRequestSchema = z.object({
  decision: z.enum(['APPROVED', 'DECLINED']),
  rationale: z.string().min(3).max(500),
})
export type UnderwritingDecisionRequest = z.infer<typeof underwritingDecisionRequestSchema>

export const claimCoveredMemberSchema = z.object({
  memberRef: z.string().min(1),
  fullName: z.string().min(1),
  relationship: z.enum(['SELF', 'SPOUSE', 'CHILD', 'PARENT', 'OTHER']),
})
export type ClaimCoveredMember = z.infer<typeof claimCoveredMemberSchema>

export const createPriorAuthorizationRequestSchema = z.object({
  coverageId: z.string().min(1),
  providerId: z.string().min(1).max(100).optional(),
  procedureCode: z.string().min(1).max(50),
  procedureDescription: z.string().max(500).nullable().optional(),
  serviceDate: z.iso.date(),
  requestedAmountPaise: z.number().int().positive().optional(),
  coveredMember: claimCoveredMemberSchema.optional(),
})
export type CreatePriorAuthorizationRequest = z.infer<typeof createPriorAuthorizationRequestSchema>

export const priorAuthorizationSchema = z.object({
  id: z.string().min(1),
  reference: z.string().min(1),
  memberId: z.string().min(1),
  coverageId: z.string().min(1),
  productId: z.string().min(1).nullable(),
  productName: z.string().min(1).max(200).nullable(),
  planVersionId: z.string().min(1).nullable(),
  providerId: z.string().min(1).nullable(),
  providerName: z.string().min(1).max(200).nullable(),
  procedureCode: z.string().min(1).max(50),
  procedureDescription: z.string().max(500).nullable(),
  serviceDate: z.iso.date(),
  requestedAmountPaise: z.number().int().positive().nullable(),
  approvedAmountPaise: z.number().int().positive().nullable(),
  coveredMember: claimCoveredMemberSchema.nullable().default(null),
  status: priorAuthorizationStatusSchema,
  statusHistory: z.array(intakeStatusHistoryEntrySchema).min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type PriorAuthorization = z.infer<typeof priorAuthorizationSchema>

export const priorAuthorizationsResponseSchema = z.object({
  priorAuthorizations: z.array(priorAuthorizationSchema),
})
export type PriorAuthorizationsResponse = z.infer<typeof priorAuthorizationsResponseSchema>

export const priorAuthorizationQuerySchema = z.object({
  memberId: z.string().min(1).optional(),
  providerId: z.string().min(1).optional(),
  status: priorAuthorizationStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})
export type PriorAuthorizationQuery = z.infer<typeof priorAuthorizationQuerySchema>

export const createClaimRequestSchema = z.object({
  coverageId: z.string().min(1),
  providerId: z.string().min(1).max(100).optional(),
  priorAuthorizationId: z.string().min(1).optional(),
  serviceDateFrom: z.iso.date(),
  serviceDateTo: z.iso.date().nullable().optional(),
  diagnosisCodes: z.array(z.string().min(1).max(20)).max(20).optional(),
  procedureCodes: z.array(z.string().min(1).max(20)).max(20).optional(),
  description: z.string().max(2000).nullable().optional(),
  claimedAmountPaise: z.number().int().positive(),
  coveredMember: claimCoveredMemberSchema.optional(),
})
export type CreateClaimRequest = z.infer<typeof createClaimRequestSchema>

export const claimSchema = z.object({
  id: z.string().min(1),
  reference: z.string().min(1),
  memberId: z.string().min(1),
  coverageId: z.string().min(1),
  productId: z.string().min(1).nullable(),
  productName: z.string().min(1).max(200).nullable(),
  planVersionId: z.string().min(1).nullable(),
  providerId: z.string().min(1).nullable(),
  providerName: z.string().min(1).max(200).nullable(),
  priorAuthorizationId: z.string().min(1).nullable(),
  serviceDateFrom: z.iso.date(),
  serviceDateTo: z.iso.date().nullable(),
  diagnosisCodes: z.array(z.string().min(1).max(20)),
  procedureCodes: z.array(z.string().min(1).max(20)),
  description: z.string().max(2000).nullable(),
  claimedAmountPaise: z.number().int().positive(),
  approvedAmountPaise: z.number().int().positive().nullable(),
  deductiblePaise: z.number().int().min(0).nullable(),
  copayPaise: z.number().int().min(0).nullable(),
  payableAmountPaise: z.number().int().min(0).nullable(),
  coveredMember: claimCoveredMemberSchema.nullable().default(null),
  status: claimStatusSchema,
  statusHistory: z.array(intakeStatusHistoryEntrySchema).min(1),
  signals: z.array(claimSignalSchema),
  decisionSource: claimDecisionSourceSchema.nullable(),
  autoAdjudication: autoAdjudicationSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type Claim = z.infer<typeof claimSchema>

export const claimsResponseSchema = z.object({
  claims: z.array(claimSchema),
})
export type ClaimsResponse = z.infer<typeof claimsResponseSchema>

export const claimQuerySchema = z.object({
  memberId: z.string().min(1).optional(),
  providerId: z.string().min(1).optional(),
  status: claimStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})
export type ClaimQuery = z.infer<typeof claimQuerySchema>

export const documentSubjectTypeSchema = z.enum([
  'CLAIM',
  'PRIOR_AUTHORIZATION',
  'MEMBER_PROFILE',
  'DEPENDENT',
])
export type DocumentSubjectType = z.infer<typeof documentSubjectTypeSchema>

export const documentStatusSchema = z.enum(['CLEAN', 'QUARANTINED', 'FLAGGED'])
export type DocumentStatus = z.infer<typeof documentStatusSchema>

export const documentVerificationVerdictSchema = z.enum([
  'VALID',
  'SUSPICIOUS',
  'UNREADABLE',
])
export type DocumentVerificationVerdict = z.infer<typeof documentVerificationVerdictSchema>

export const documentVerificationSchema = z.object({
  engine: z.string().min(1).max(100),
  verdict: documentVerificationVerdictSchema,
  confidence: z.number().min(0).max(100),
  summary: z.string().max(500),
  flags: z.array(z.string().min(1).max(200)).max(10),
  verifiedAt: z.iso.datetime(),
})
export type DocumentVerification = z.infer<typeof documentVerificationSchema>

export const DOCUMENT_CONTENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
] as const

export const uploadDocumentRequestSchema = z.object({
  subjectType: documentSubjectTypeSchema,
  subjectId: z.string().min(1),
  fileName: z.string().min(1).max(255),
  contentType: z.string().min(3).max(100),
  contentBase64: z.string().min(1),
})
export type UploadDocumentRequest = z.infer<typeof uploadDocumentRequestSchema>

export const documentSchema = z.object({
  id: z.string().min(1),
  reference: z.string().min(1),
  subjectType: documentSubjectTypeSchema,
  subjectId: z.string().min(1),
  memberId: z.string().min(1).nullable(),
  fileName: z.string().min(1).max(255),
  contentType: z.string().min(3).max(100),
  sizeBytes: z.number().int().positive(),
  status: documentStatusSchema,
  verification: documentVerificationSchema.nullable(),
  uploadedBy: z.string().min(1),
  createdAt: z.iso.datetime(),
  scannedAt: z.iso.datetime().nullable(),
})
export type PlatformDocument = z.infer<typeof documentSchema>

export const documentsResponseSchema = z.object({
  documents: z.array(documentSchema),
})
export type DocumentsResponse = z.infer<typeof documentsResponseSchema>

export const documentQuerySchema = z.object({
  subjectType: documentSubjectTypeSchema,
  subjectId: z.string().min(1),
})
export type DocumentQuery = z.infer<typeof documentQuerySchema>

export const priorAuthorizationDecisionRequestSchema = z.object({
  decision: z.enum(['APPROVED', 'DENIED']),
  rationale: z.string().min(3).max(2000),
  approvedAmountPaise: z.number().int().positive().optional(),
})
export type PriorAuthorizationDecisionRequest = z.infer<typeof priorAuthorizationDecisionRequestSchema>

export const claimDecisionRequestSchema = z.object({
  decision: z.enum(['APPROVED', 'PARTIALLY_APPROVED', 'DENIED']),
  rationale: z.string().min(3).max(2000),
  approvedAmountPaise: z.number().int().positive().optional(),
})
export type ClaimDecisionRequest = z.infer<typeof claimDecisionRequestSchema>

export const claimAdjudicationRequestSchema = z.object({
  dryRun: z.boolean().optional(),
})
export type ClaimAdjudicationRequest = z.infer<typeof claimAdjudicationRequestSchema>

export const claimAdjudicationResultSchema = z.object({
  claim: claimSchema,
  outcome: autoAdjudicationOutcomeSchema,
  reasons: z.array(z.string().min(1).max(300)).max(20),
  applied: z.boolean(),
})
export type ClaimAdjudicationResult = z.infer<typeof claimAdjudicationResultSchema>

export const adjudicateQueueRequestSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
})
export type AdjudicateQueueRequest = z.infer<typeof adjudicateQueueRequestSchema>

export const reviewQueueQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
})
export type ReviewQueueQuery = z.infer<typeof reviewQueueQuerySchema>

export const reviewQueueResponseSchema = z.object({
  priorAuthorizations: z.array(priorAuthorizationSchema),
  claims: z.array(claimSchema),
})
export type ReviewQueueResponse = z.infer<typeof reviewQueueResponseSchema>

export const workflowSubjectTypeSchema = z.enum(['CLAIM', 'PRIOR_AUTHORIZATION'])
export type WorkflowSubjectType = z.infer<typeof workflowSubjectTypeSchema>

export const workflowRunStatusSchema = z.enum(['RUNNING', 'COMPLETED', 'FAILED'])
export type WorkflowRunStatus = z.infer<typeof workflowRunStatusSchema>

export const workflowStepStatusSchema = z.enum([
  'PENDING',
  'SUCCEEDED',
  'FAILED',
  'SKIPPED',
])
export type WorkflowStepStatus = z.infer<typeof workflowStepStatusSchema>

export const workflowStepResultSchema = z.object({
  stepId: z.string().min(1).max(100),
  type: z.string().min(1).max(100),
  status: workflowStepStatusSchema,
  summary: z.string().max(1000).nullable(),
  detail: z.record(z.string(), z.unknown()).nullable(),
})
export type WorkflowStepResult = z.infer<typeof workflowStepResultSchema>

export const workflowRunSchema = z.object({
  id: z.string().min(1),
  workflowId: z.string().min(1),
  workflowVersion: z.number().int().positive(),
  subjectType: workflowSubjectTypeSchema,
  subjectId: z.string().min(1),
  memberId: z.string().min(1).nullable(),
  claimId: z.string().min(1).nullable(),
  status: workflowRunStatusSchema,
  trigger: z.enum(['EVENT', 'MANUAL']),
  steps: z.array(workflowStepResultSchema),
  startedAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
})
export type WorkflowRun = z.infer<typeof workflowRunSchema>

export const workflowRunQuerySchema = z.object({
  claimId: z.string().min(1).optional(),
  subjectType: workflowSubjectTypeSchema.optional(),
  status: workflowRunStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})
export type WorkflowRunQuery = z.infer<typeof workflowRunQuerySchema>

export const workflowRunsResponseSchema = z.object({
  runs: z.array(workflowRunSchema),
})
export type WorkflowRunsResponse = z.infer<typeof workflowRunsResponseSchema>

export const triggerWorkflowRequestSchema = z.object({
  claimId: z.string().min(1),
  workflowId: z.string().min(1).optional(),
})
export type TriggerWorkflowRequest = z.infer<typeof triggerWorkflowRequestSchema>

export const triggerWorkflowResponseSchema = z.object({
  run: workflowRunSchema,
})
export type TriggerWorkflowResponse = z.infer<typeof triggerWorkflowResponseSchema>



// --- claims investigations and fraud review ---

export const investigationSubjectTypeSchema = z.enum(['CLAIM', 'PRIOR_AUTHORIZATION'])
export type InvestigationSubjectType = z.infer<typeof investigationSubjectTypeSchema>

export const investigationStatusSchema = z.enum([
  'OPEN',
  'IN_PROGRESS',
  'FINDINGS_RECORDED',
  'CLOSED',
])
export type InvestigationStatus = z.infer<typeof investigationStatusSchema>

export const OPEN_INVESTIGATION_STATUSES = [
  'OPEN',
  'IN_PROGRESS',
  'FINDINGS_RECORDED',
] as const satisfies readonly InvestigationStatus[]

export const investigationRecommendationSchema = z.enum([
  'NONE',
  'REQUEST_MORE_EVIDENCE',
  'SUSPICIOUS_ACTIVITY',
  'ESCALATE',
  'CLEARED',
])
export type InvestigationRecommendation = z.infer<typeof investigationRecommendationSchema>

export const investigationOutcomeSchema = z.enum(['CLEARED', 'ESCALATED', 'INCONCLUSIVE'])
export type InvestigationOutcome = z.infer<typeof investigationOutcomeSchema>

export const investigationSignalDispositionSchema = z.enum(['ACKNOWLEDGED', 'DISMISSED'])
export type InvestigationSignalDisposition = z.infer<typeof investigationSignalDispositionSchema>

export const investigationFindingSchema = z.object({
  id: z.string().min(1),
  note: z.string().min(1).max(2000),
  signalId: z.string().min(1).nullable(),
  signalDisposition: investigationSignalDispositionSchema.nullable(),
  authorId: z.string().min(1),
  createdAt: z.iso.datetime(),
})
export type InvestigationFinding = z.infer<typeof investigationFindingSchema>

export const investigationSchema = z.object({
  id: z.string().min(1),
  reference: z.string().min(1),
  subjectType: investigationSubjectTypeSchema,
  subjectId: z.string().min(1),
  memberId: z.string().min(1),
  providerId: z.string().min(1).nullable(),
  status: investigationStatusSchema,
  assignedTo: z.string().min(1).nullable(),
  findings: z.array(investigationFindingSchema),
  recommendation: investigationRecommendationSchema,
  recommendationNote: z.string().max(1000).nullable(),
  outcome: investigationOutcomeSchema.nullable(),
  statusHistory: z.array(intakeStatusHistoryEntrySchema).min(1),
  createdBy: z.string().min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type Investigation = z.infer<typeof investigationSchema>

export const createInvestigationRequestSchema = z
  .object({
    subjectType: investigationSubjectTypeSchema,
    subjectId: z.string().min(1).max(100),
  })
  .strict()
export type CreateInvestigationRequest = z.infer<typeof createInvestigationRequestSchema>

export const addInvestigationFindingRequestSchema = z
  .object({
    note: z.string().min(3).max(2000),
    signalId: z.string().min(1).max(100).optional(),
    signalDisposition: investigationSignalDispositionSchema.optional(),
  })
  .strict()
  .refine((value) => !value.signalDisposition || Boolean(value.signalId), {
    message: 'signalId is required when signalDisposition is set',
    path: ['signalId'],
  })
export type AddInvestigationFindingRequest = z.infer<typeof addInvestigationFindingRequestSchema>

export const setInvestigationRecommendationRequestSchema = z
  .object({
    recommendation: investigationRecommendationSchema,
    note: z.string().max(1000).optional(),
  })
  .strict()
export type SetInvestigationRecommendationRequest = z.infer<
  typeof setInvestigationRecommendationRequestSchema
>

export const closeInvestigationRequestSchema = z
  .object({
    outcome: investigationOutcomeSchema,
    note: z.string().max(1000).optional(),
  })
  .strict()
export type CloseInvestigationRequest = z.infer<typeof closeInvestigationRequestSchema>

export const investigationQuerySchema = z.object({
  subjectType: investigationSubjectTypeSchema.optional(),
  subjectId: z.string().min(1).max(100).optional(),
  status: investigationStatusSchema.optional(),
  assignedToMe: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})
export type InvestigationQuery = z.infer<typeof investigationQuerySchema>

export const investigationsResponseSchema = z.object({
  investigations: z.array(investigationSchema),
})
export type InvestigationsResponse = z.infer<typeof investigationsResponseSchema>

// --- agent management ---

export const agentStatusSchema = z.enum([
  'PENDING',
  'ACTIVE',
  'SUSPENDED',
  'TERMINATED',
])
export type AgentStatus = z.infer<typeof agentStatusSchema>

export const AGENT_STATUS_TRANSITIONS: Record<AgentStatus, readonly AgentStatus[]> = {
  PENDING: ['ACTIVE', 'TERMINATED'],
  ACTIVE: ['SUSPENDED', 'TERMINATED'],
  SUSPENDED: ['ACTIVE', 'TERMINATED'],
  TERMINATED: [],
}

export const agentSchema = z.object({
  id: z.string().min(1),
  reference: z.string().min(1),
  userId: z.string().min(1).nullable(),
  fullName: z.string().min(1).max(200),
  email: z.string().email().max(320).nullable(),
  phone: z.string().min(5).max(20).nullable(),
  agencyId: z.string().min(1).nullable(),
  parentAgentId: z.string().min(1).nullable(),
  licenseNumber: z.string().min(1).max(100),
  licenseExpiry: z.iso.date().nullable(),
  licenseExpired: z.boolean(),
  status: agentStatusSchema,
  territory: z.string().max(120).nullable(),
  productIds: z.array(z.string().min(1)).max(100),
  assignedMemberIds: z.array(z.string().min(1)).max(10000),
  statusHistory: z.array(intakeStatusHistoryEntrySchema).min(1),
  createdBy: z.string().min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type Agent = z.infer<typeof agentSchema>

/**
 * Returns true when the agent's license expiry date is before today.
 * A null expiry is treated as non-expiring.
 */
export function isAgentLicenseExpired(
  licenseExpiry: string | null,
  today: Date = new Date(),
): boolean {
  if (!licenseExpiry) return false
  return licenseExpiry < today.toISOString().slice(0, 10)
}

export const createAgentRequestSchema = z
  .object({
    userId: z.string().min(1).max(100).optional(),
    fullName: z.string().min(2).max(200),
    email: z.string().email().max(320).optional(),
    phone: z.string().min(5).max(20).optional(),
    agencyId: z.string().min(1).max(100).optional(),
    parentAgentId: z.string().min(1).max(100).optional(),
    licenseNumber: z.string().min(3).max(100),
    licenseExpiry: z.iso.date().optional(),
    territory: z.string().max(120).optional(),
    productIds: z.array(z.string().min(1)).max(100).optional(),
  })
  .strict()
export type CreateAgentRequest = z.infer<typeof createAgentRequestSchema>

export const updateAgentRequestSchema = z
  .object({
    userId: z.string().min(1).max(100).nullable().optional(),
    fullName: z.string().min(2).max(200).optional(),
    email: z.string().email().max(320).nullable().optional(),
    phone: z.string().min(5).max(20).nullable().optional(),
    agencyId: z.string().min(1).max(100).nullable().optional(),
    parentAgentId: z.string().min(1).max(100).nullable().optional(),
    licenseNumber: z.string().min(3).max(100).optional(),
    licenseExpiry: z.iso.date().nullable().optional(),
    territory: z.string().max(120).nullable().optional(),
    productIds: z.array(z.string().min(1)).max(100).optional(),
  })
  .strict()
export type UpdateAgentRequest = z.infer<typeof updateAgentRequestSchema>

export const updateAgentStatusRequestSchema = z
  .object({
    status: agentStatusSchema,
    note: z.string().max(500).optional(),
  })
  .strict()
export type UpdateAgentStatusRequest = z.infer<typeof updateAgentStatusRequestSchema>

export const assignAgentMemberRequestSchema = z
  .object({
    memberId: z.string().min(1).max(100),
  })
  .strict()
export type AssignAgentMemberRequest = z.infer<typeof assignAgentMemberRequestSchema>

export const agentQuerySchema = z.object({
  status: agentStatusSchema.optional(),
  agencyId: z.string().min(1).max(100).optional(),
  parentAgentId: z.string().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
})
export type AgentQuery = z.infer<typeof agentQuerySchema>

export const agentsResponseSchema = z.object({
  agents: z.array(agentSchema),
})
export type AgentsResponse = z.infer<typeof agentsResponseSchema>

export const agentEventPayloadSchema = z
  .object({
    agentId: z.string().min(1),
    reference: z.string().min(1),
    status: agentStatusSchema,
    agencyId: z.string().min(1).nullable(),
    parentAgentId: z.string().min(1).nullable(),
  })
  .strict()
export type AgentEventPayload = z.infer<typeof agentEventPayloadSchema>

// Slim agent projection returned to a member looking up their own assignment.
// Avoids exposing the full roster (assignedMemberIds) to policyholders.
export const agentDirectorySummarySchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1).nullable(),
  fullName: z.string().min(1).max(200),
  email: z.string().email().max(320).nullable(),
  phone: z.string().min(5).max(20).nullable(),
  agencyId: z.string().min(1).nullable(),
  status: agentStatusSchema,
  licenseExpired: z.boolean(),
})
export type AgentDirectorySummary = z.infer<typeof agentDirectorySummarySchema>

export const myAgentAssignmentResponseSchema = z.object({
  memberId: z.string().min(1).nullable(),
  agent: agentDirectorySummarySchema.nullable(),
})
export type MyAgentAssignmentResponse = z.infer<typeof myAgentAssignmentResponseSchema>

// --- payments ---

export const paymentKindSchema = z.enum(['PREMIUM'])
export type PaymentKind = z.infer<typeof paymentKindSchema>

export const paymentStatusSchema = z.enum([
  'PENDING',
  'SUCCEEDED',
  'FAILED',
  'CANCELLED',
  'REFUNDED',
])
export type PaymentStatus = z.infer<typeof paymentStatusSchema>

export const PAYMENT_STATUS_TRANSITIONS: Record<
  PaymentStatus,
  readonly PaymentStatus[]
> = {
  PENDING: ['SUCCEEDED', 'FAILED', 'CANCELLED'],
  SUCCEEDED: ['REFUNDED'],
  FAILED: [],
  CANCELLED: [],
  REFUNDED: [],
}

export const paymentProviderSchema = z.enum(['mock', 'razorpay'])
export type PaymentProviderName = z.infer<typeof paymentProviderSchema>

export const paymentSchema = z.object({
  id: z.string().min(1),
  reference: z.string().min(1),
  memberId: z.string().min(1),
  userId: z.string().min(1),
  coverageId: z.string().min(1),
  productId: z.string().min(1).nullable(),
  agentId: z.string().min(1).nullable(),
  kind: paymentKindSchema,
  amountPaise: z.number().int().positive(),
  currency: z.literal('INR'),
  status: paymentStatusSchema,
  provider: paymentProviderSchema,
  providerOrderId: z.string().min(1).nullable(),
  providerPaymentId: z.string().min(1).nullable(),
  checkoutUrl: z.string().url().nullable(),
  clientSecret: z.string().min(1).nullable(),
  failureReason: z.string().max(500).nullable(),
  statusHistory: z.array(intakeStatusHistoryEntrySchema).min(1),
  createdBy: z.string().min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type Payment = z.infer<typeof paymentSchema>

export const createPaymentRequestSchema = z
  .object({
    coverageId: z.string().min(1).max(100),
    kind: paymentKindSchema.optional(),
  })
  .strict()
export type CreatePaymentRequest = z.infer<typeof createPaymentRequestSchema>

export const paymentsQuerySchema = z.object({
  status: paymentStatusSchema.optional(),
  coverageId: z.string().min(1).max(100).optional(),
  memberId: z.string().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
})
export type PaymentsQuery = z.infer<typeof paymentsQuerySchema>

export const paymentsResponseSchema = z.object({
  payments: z.array(paymentSchema),
})
export type PaymentsResponse = z.infer<typeof paymentsResponseSchema>

export const paymentRefundRequestSchema = z
  .object({
    amountPaise: z.number().int().positive().optional(),
    reason: z.string().max(500).optional(),
  })
  .strict()
export type PaymentRefundRequest = z.infer<typeof paymentRefundRequestSchema>

// Dev-only resolution for the mock provider; ignored by real providers.
export const paymentMockResolutionRequestSchema = z
  .object({
    outcome: z.enum(['SUCCEEDED', 'FAILED']),
    failureReason: z.string().max(500).optional(),
  })
  .strict()
export type PaymentMockResolutionRequest = z.infer<
  typeof paymentMockResolutionRequestSchema
>

// Checkout-callback verification payload (e.g. Razorpay handler response).
// The service re-verifies the provider signature and confirms with the
// provider API — the browser callback alone never mutates payment state.
export const paymentCheckoutVerificationSchema = z
  .object({
    orderId: z.string().min(1).max(200),
    paymentId: z.string().min(1).max(200),
    signature: z.string().min(1).max(500),
  })
  .strict()
export type PaymentCheckoutVerification = z.infer<
  typeof paymentCheckoutVerificationSchema
>

// Public (non-secret) provider configuration the web checkout needs:
// the active provider name plus any publishable key / environment mode.
export const paymentProviderConfigSchema = z.object({
  provider: paymentProviderSchema,
  publicKey: z.string().min(1).nullable(),
  mode: z.enum(['sandbox', 'production']).nullable(),
})
export type PaymentProviderConfig = z.infer<typeof paymentProviderConfigSchema>

// --- versioned platform events (outbox -> Kafka) ---

export const EVENT_SCHEMA_VERSION = 1 as const

export const platformEventTopics = {
  coverage: 'ehim.coverage.events.v1',
  eligibility: 'ehim.eligibility.events.v1',
  authorization: 'ehim.authorization.events.v1',
  claim: 'ehim.claim.events.v1',
  agent: 'ehim.agent.events.v1',
  payment: 'ehim.payment.events.v1',
} as const
export type PlatformEventTopic =
  (typeof platformEventTopics)[keyof typeof platformEventTopics]

export function eventTopicForType(type: string): PlatformEventTopic {
  if (type.startsWith('coverage.')) return platformEventTopics.coverage
  if (type.startsWith('eligibility.')) return platformEventTopics.eligibility
  if (type.startsWith('claims.prior_authorization.')) {
    return platformEventTopics.authorization
  }
  if (type.startsWith('claims.')) return platformEventTopics.claim
  if (type.startsWith('agents.')) return platformEventTopics.agent
  if (type.startsWith('payments.')) return platformEventTopics.payment
  throw new Error(`No platform event topic mapped for event type "${type}"`)
}

export const platformEventEnvelopeSchema = z.object({
  eventId: z.string().min(1),
  type: z.string().min(1).max(100),
  version: z.literal(EVENT_SCHEMA_VERSION),
  occurredAt: z.iso.datetime(),
  aggregateId: z.string().min(1).nullable(),
  memberId: z.string().min(1).nullable(),
  coverageId: z.string().min(1).nullable(),
  payload: z.record(z.string(), z.unknown()),
})
export type PlatformEventEnvelope = z.infer<typeof platformEventEnvelopeSchema>

const coverageEventPayloadSchema = z
  .object({
    coverageId: z.string().min(1),
    memberId: z.string().min(1),
    productId: z.string().min(1),
    agentId: z.string().min(1).nullable().optional(),
    daysBeforeRenewal: z.number().int().positive().optional(),
    totalPremiumPaise: z.number().int().positive().optional(),
  })
  .strict()

const intakeEventPayloadSchema = z
  .object({
    memberId: z.string().min(1),
    coverageId: z.string().min(1),
    priorAuthorizationId: z.string().min(1).optional(),
    claimId: z.string().min(1).optional(),
    status: z.string().min(1).max(50).optional(),
    reference: z.string().min(1).optional(),
    requestedAmountPaise: z.number().int().positive().optional(),
    claimedAmountPaise: z.number().int().positive().optional(),
    approvedAmountPaise: z.number().int().positive().optional(),
  })
  .strict()

const documentEventPayloadSchema = z
  .object({
    documentId: z.string().min(1),
    subjectType: documentSubjectTypeSchema,
    subjectId: z.string().min(1),
    memberId: z.string().min(1).nullable(),
    status: documentStatusSchema.optional(),
  })
  .strict()

const investigationEventPayloadSchema = z
  .object({
    investigationId: z.string().min(1),
    subjectType: investigationSubjectTypeSchema,
    subjectId: z.string().min(1),
    memberId: z.string().min(1).nullable(),
    status: investigationStatusSchema,
    reference: z.string().min(1),
    recommendation: investigationRecommendationSchema.optional(),
    outcome: investigationOutcomeSchema.nullable().optional(),
  })
  .strict()

const paymentEventPayloadSchema = z
  .object({
    paymentId: z.string().min(1),
    reference: z.string().min(1),
    memberId: z.string().min(1),
    coverageId: z.string().min(1),
    productId: z.string().min(1).nullable(),
    agentId: z.string().min(1).nullable(),
    kind: paymentKindSchema,
    amountPaise: z.number().int().positive(),
    currency: z.literal('INR'),
    status: paymentStatusSchema,
    provider: paymentProviderSchema,
    providerPaymentId: z.string().min(1).nullable().optional(),
    failureReason: z.string().max(500).nullable().optional(),
  })
  .strict()

export const platformEventPayloadSchemas: Record<string, z.ZodType> = {
  'coverage.enrollment.activated': coverageEventPayloadSchema,
  'coverage.renewal.completed': coverageEventPayloadSchema,
  'coverage.renewal.notice.created': coverageEventPayloadSchema,
  'coverage.policy.cancelled': coverageEventPayloadSchema,
  'coverage.policy.reinstated': coverageEventPayloadSchema,
  'claims.prior_authorization.submitted': intakeEventPayloadSchema,
  'claims.prior_authorization.decided': intakeEventPayloadSchema,
  'claims.claim.received': intakeEventPayloadSchema,
  'claims.claim.decided': intakeEventPayloadSchema,
  'claims.document.uploaded': documentEventPayloadSchema,
  'claims.investigation.updated': investigationEventPayloadSchema,
  'agents.agent.updated': agentEventPayloadSchema,
  'payments.payment.initiated': paymentEventPayloadSchema,
  'payments.payment.state_changed': paymentEventPayloadSchema,
}

export const memberEventSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1).max(100),
  aggregateId: z.string().min(1).nullable(),
  memberId: z.string().min(1),
  coverageId: z.string().min(1).nullable(),
  occurredAt: z.iso.datetime(),
  receivedAt: z.iso.datetime(),
})
export type MemberEvent = z.infer<typeof memberEventSchema>

export const memberEventsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
})
export type MemberEventsQuery = z.infer<typeof memberEventsQuerySchema>

export const memberEventsResponseSchema = z.object({
  events: z.array(memberEventSchema),
})
export type MemberEventsResponse = z.infer<typeof memberEventsResponseSchema>

// --- finance: commissions and reporting ---

export const commissionRuleStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'RETIRED'])
export type CommissionRuleStatus = z.infer<typeof commissionRuleStatusSchema>

export const commissionRuleSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1).max(100),
  version: z.number().int().positive(),
  status: commissionRuleStatusSchema,
  eventType: z.string().min(1).max(100),
  productId: z.string().min(1).max(100).nullable(),
  basis: z.enum(['EVENT_AMOUNT']),
  rateBps: z.number().int().min(1).max(100_000),
  currency: z.literal('INR'),
  effectiveFrom: z.iso.datetime(),
  effectiveTo: z.iso.datetime().nullable(),
  note: z.string().max(500).nullable(),
  createdBy: z.string().min(1),
  createdAt: z.iso.datetime(),
  activatedAt: z.iso.datetime().nullable(),
  retiredAt: z.iso.datetime().nullable(),
})
export type CommissionRule = z.infer<typeof commissionRuleSchema>

export const createCommissionRuleRequestSchema = z
  .object({
    code: z.string().min(1).max(50),
    eventType: z.string().min(1).max(100),
    productId: z.string().min(1).max(100).optional(),
    rateBps: z.number().int().min(1).max(100_000),
    effectiveFrom: z.iso.datetime(),
    effectiveTo: z.iso.datetime().nullable().optional(),
    note: z.string().max(200).optional(),
  })
  .strict()
export type CreateCommissionRuleRequest = z.infer<typeof createCommissionRuleRequestSchema>

export const commissionRulesQuerySchema = z.object({
  code: z.string().min(1).max(100).optional(),
  status: commissionRuleStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})
export type CommissionRulesQuery = z.infer<typeof commissionRulesQuerySchema>

export const commissionRulesResponseSchema = z.object({
  rules: z.array(commissionRuleSchema),
})
export type CommissionRulesResponse = z.infer<typeof commissionRulesResponseSchema>

export const commissionLedgerEntrySchema = z.object({
  id: z.string().min(1),
  ruleId: z.string().min(1),
  ruleCode: z.string().min(1),
  ruleVersion: z.number().int().positive(),
  eventType: z.string().min(1).max(100),
  sourceType: z.enum(['COVERAGE_ENROLLMENT', 'CLAIM', 'PRIOR_AUTHORIZATION', 'PAYMENT']),
  sourceId: z.string().min(1),
  basisAmountPaise: z.number().int().positive(),
  rateBps: z.number().int().positive(),
  amountPaise: z.number().int().positive(),
  currency: z.literal('INR'),
  status: z.enum(['ACCRUED', 'PAID', 'VOID']),
  memberId: z.string().min(1).nullable(),
  agentId: z.string().min(1).nullable(),
  occurredAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
})
export type CommissionLedgerEntry = z.infer<typeof commissionLedgerEntrySchema>

export const commissionsQuerySchema = z.object({
  ruleId: z.string().min(1).max(100).optional(),
  status: z.enum(['ACCRUED', 'PAID', 'VOID']).optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
})
export type CommissionsQuery = z.infer<typeof commissionsQuerySchema>

export const commissionsSummarySchema = z.object({
  accruedPaise: z.number().int().min(0),
  paidPaise: z.number().int().min(0),
  voidPaise: z.number().int().min(0),
})
export type CommissionsSummary = z.infer<typeof commissionsSummarySchema>

export const commissionsResponseSchema = z.object({
  entries: z.array(commissionLedgerEntrySchema),
  summary: commissionsSummarySchema,
})
export type CommissionsResponse = z.infer<typeof commissionsResponseSchema>

export const financeReportTypeSchema = z.enum([
  'coverage',
  'claims',
  'commissions',
  'payments',
])
export type FinanceReportType = z.infer<typeof financeReportTypeSchema>

export const financeReportGroupBySchema = z.enum([
  'product',
  'member',
  'agent',
  'month',
  'status',
  'kind',
  'type',
])
export type FinanceReportGroupBy = z.infer<typeof financeReportGroupBySchema>

export const financeReportQuerySchema = z.object({
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  groupBy: financeReportGroupBySchema.default('month'),
})
  .refine((q) => new Date(q.from) < new Date(q.to), {
    message: 'from must be before to',
  })
  .refine(
    (q) => new Date(q.to).getTime() - new Date(q.from).getTime() <= 366 * 24 * 60 * 60 * 1000,
    { message: 'report range cannot exceed 366 days' },
  )
export type FinanceReportQuery = z.infer<typeof financeReportQuerySchema>

export const financeReportRowSchema = z.object({
  key: z.string().min(1),
  count: z.number().int().nonnegative(),
  totalPaise: z.number().int().nonnegative().nullable(),
})
export type FinanceReportRow = z.infer<typeof financeReportRowSchema>

export const financeReportResponseSchema = z.object({
  report: financeReportTypeSchema,
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  groupBy: financeReportGroupBySchema,
  rows: z.array(financeReportRowSchema),
})
export type FinanceReportResponse = z.infer<typeof financeReportResponseSchema>

export const financeReportFormatSchema = z.enum(['csv', 'pdf'])
export type FinanceReportFormat = z.infer<typeof financeReportFormatSchema>

export const financeReportExportRequestSchema = financeReportQuerySchema.extend({
  format: financeReportFormatSchema.default('csv'),
})
export type FinanceReportExportRequest = z.infer<typeof financeReportExportRequestSchema>

export const financeReportExportSchema = z.object({
  id: z.string().min(1),
  report: financeReportTypeSchema,
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  groupBy: financeReportGroupBySchema,
  format: financeReportFormatSchema,
  rowCount: z.number().int().nonnegative(),
  exportedBy: z.string().min(1),
  exportedAt: z.iso.datetime(),
})
export type FinanceReportExport = z.infer<typeof financeReportExportSchema>

export const financeReportExportsResponseSchema = z.object({
  exports: z.array(financeReportExportSchema),
})
export type FinanceReportExportsResponse = z.infer<typeof financeReportExportsResponseSchema>
