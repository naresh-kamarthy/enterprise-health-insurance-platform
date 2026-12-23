import { platformRoles, type PlatformRole, type Principal } from '@ehim/contracts'

export const SELF_COVERAGE_ROLES = ['POLICYHOLDER'] as const satisfies readonly PlatformRole[]
export const QUOTE_ROLES = ['POLICYHOLDER', 'AGENT', 'PLATFORM_ADMIN'] as const satisfies readonly PlatformRole[]
export const RENEW_ROLES = ['POLICYHOLDER', 'AGENT', 'PLATFORM_ADMIN'] as const satisfies readonly PlatformRole[]
export const STAFF_COVERAGE_ROLES = [
  'AGENT',
  'UNDERWRITER',
  'PROVIDER_STAFF',
  'PLATFORM_ADMIN',
] as const satisfies readonly PlatformRole[]
export const COVERAGE_ROLES = [
  ...SELF_COVERAGE_ROLES,
  ...STAFF_COVERAGE_ROLES,
] as const satisfies readonly PlatformRole[]
export const PRODUCT_BROWSE_ROLES = [
  'POLICYHOLDER',
  'PROVIDER_STAFF',
  'AGENT',
  'UNDERWRITER',
  'CLAIMS_ANALYST',
  'PLATFORM_ADMIN',
] as const satisfies readonly PlatformRole[]
export const PRODUCT_MANAGE_ROLES = ['UNDERWRITER', 'PLATFORM_ADMIN'] as const satisfies readonly PlatformRole[]
export const PROVIDER_BROWSE_ROLES = [
  'POLICYHOLDER',
  'PROVIDER_STAFF',
  'AGENT',
  'UNDERWRITER',
  'PLATFORM_ADMIN',
] as const satisfies readonly PlatformRole[]
export const PROVIDER_MANAGE_ROLES = ['PROVIDER_STAFF', 'PLATFORM_ADMIN'] as const satisfies readonly PlatformRole[]
export const AUDIT_ROLES = ['PLATFORM_ADMIN'] as const satisfies readonly PlatformRole[]
export const ADMIN_USER_ROLES = ['PLATFORM_ADMIN'] as const satisfies readonly PlatformRole[]
export const FINANCE_ROLES = ['PLATFORM_ADMIN'] as const satisfies readonly PlatformRole[]
export const INVESTIGATION_VIEW_ROLES = [
  'UNDERWRITER',
  'CLAIMS_ANALYST',
  'PLATFORM_ADMIN',
] as const satisfies readonly PlatformRole[]
export const WORKFLOW_VIEW_ROLES = [
  'UNDERWRITER',
  'CLAIMS_ANALYST',
  'PLATFORM_ADMIN',
] as const satisfies readonly PlatformRole[]
export const AGENT_ROLES = [
  'AGENT',
  'PLATFORM_ADMIN',
] as const satisfies readonly PlatformRole[]
export const MEMBER_DIRECTORY_ROLES = [
  'PLATFORM_ADMIN',
  'CLAIMS_ANALYST',
  'UNDERWRITER',
  'AGENT',
  'PROVIDER_STAFF',
] as const satisfies readonly PlatformRole[]
export const PAYMENT_ROLES = [
  'POLICYHOLDER',
  'PLATFORM_ADMIN',
] as const satisfies readonly PlatformRole[]
export const UNDERWRITING_ROLES = [
  'UNDERWRITER',
  'PLATFORM_ADMIN',
] as const satisfies readonly PlatformRole[]
export const CLAIM_SUBMIT_ROLES = [
  'POLICYHOLDER',
  'PROVIDER_STAFF',
  'AGENT',
  'PLATFORM_ADMIN',
] as const satisfies readonly PlatformRole[]
export const CLAIM_REVIEW_ROLES = [
  'CLAIMS_ANALYST',
  'PLATFORM_ADMIN',
] as const satisfies readonly PlatformRole[]
export const CLAIM_INTAKE_ROLES = [
  'POLICYHOLDER',
  'PROVIDER_STAFF',
  'AGENT',
  'UNDERWRITER',
  'CLAIMS_ANALYST',
  'PLATFORM_ADMIN',
] as const satisfies readonly PlatformRole[]

export type NavIconKey =
  | 'dashboard'
  | 'profile'
  | 'quotes'
  | 'coverage'
  | 'claims'
  | 'products'
  | 'providers'
  | 'audit'
  | 'finance'
  | 'investigations'
  | 'automations'
  | 'underwriting'
  | 'agents'
  | 'payments'
  | 'users'
  | 'security'

export type NavSection = 'workspace' | 'operations' | 'governance'

interface NavItemConfig {
  label: string
  path: string
  iconKey: NavIconKey
  section: NavSection
  allowedRoles: readonly PlatformRole[]
  showUnreadNoticesBadge?: boolean
}

const NAV_ITEMS: readonly NavItemConfig[] = [
  {
    label: 'Dashboard',
    path: '/',
    iconKey: 'dashboard',
    section: 'workspace',
    allowedRoles: platformRoles,
  },
  {
    label: 'Profile & Dependents',
    path: '/profile',
    iconKey: 'profile',
    section: 'workspace',
    allowedRoles: SELF_COVERAGE_ROLES,
  },
  {
    label: 'Quotes & Rating',
    path: '/quotes',
    iconKey: 'quotes',
    section: 'operations',
    allowedRoles: QUOTE_ROLES,
  },
  {
    label: 'Coverage & Renewals',
    path: '/coverage',
    iconKey: 'coverage',
    section: 'operations',
    allowedRoles: COVERAGE_ROLES,
    showUnreadNoticesBadge: true,
  },
  {
    label: 'Claims & Authorizations',
    path: '/claims',
    iconKey: 'claims',
    section: 'operations',
    allowedRoles: CLAIM_INTAKE_ROLES,
  },
  {
    label: 'Investigations',
    path: '/investigations',
    iconKey: 'investigations',
    section: 'operations',
    allowedRoles: INVESTIGATION_VIEW_ROLES,
  },
  {
    label: 'Automations',
    path: '/automations',
    iconKey: 'automations',
    section: 'operations',
    allowedRoles: WORKFLOW_VIEW_ROLES,
  },
  {
    label: 'Underwriting',
    path: '/underwriting',
    iconKey: 'underwriting',
    section: 'operations',
    allowedRoles: UNDERWRITING_ROLES,
  },
  {
    label: 'Plans',
    path: '/products',
    iconKey: 'products',
    section: 'operations',
    allowedRoles: PRODUCT_BROWSE_ROLES,
  },
  {
    label: 'Providers',
    path: '/providers',
    iconKey: 'providers',
    section: 'operations',
    allowedRoles: PROVIDER_BROWSE_ROLES,
  },
  {
    label: 'Agents',
    path: '/agents',
    iconKey: 'agents',
    section: 'operations',
    allowedRoles: AGENT_ROLES,
  },
  {
    label: 'Finance & Commissions',
    path: '/finance',
    iconKey: 'finance',
    section: 'operations',
    allowedRoles: FINANCE_ROLES,
  },
  {
    label: 'Payments',
    path: '/payments',
    iconKey: 'payments',
    section: 'operations',
    allowedRoles: PAYMENT_ROLES,
  },
  {
    label: 'User Administration',
    path: '/admin/users',
    iconKey: 'users',
    section: 'governance',
    allowedRoles: ADMIN_USER_ROLES,
  },
  {
    label: 'Audit Log',
    path: '/admin/audit',
    iconKey: 'audit',
    section: 'governance',
    allowedRoles: AUDIT_ROLES,
  },
  {
    label: 'Security & MFA',
    path: '/account/security',
    iconKey: 'security',
    section: 'governance',
    allowedRoles: platformRoles,
  },
]

export function hasAnyRole(
  principal: Principal | null | undefined,
  roles: readonly PlatformRole[],
): boolean {
  if (!principal) return false
  return principal.roles.some((role) => roles.includes(role))
}

// Self-registered policyholders keep a minimal workspace until admin approval:
// complete their profile and estimate premiums. PENDING accounts may also use
// the quote calculator; security settings stay available only to INVITED
// accounts (e.g. staff completing MFA setup).
function pendingNavPaths(accountStatus: Principal['accountStatus']): ReadonlySet<string> {
  const paths = new Set(['/profile'])
  if (accountStatus === 'PENDING') paths.add('/quotes')
  if (accountStatus === 'INVITED') paths.add('/account/security')
  return paths
}

export function getNavItemsForPrincipal(principal: Principal | null | undefined): NavItemConfig[] {
  if (!principal) return []
  let items = NAV_ITEMS.filter((item) => hasAnyRole(principal, item.allowedRoles))
  // Agents see their own agent profile on /agents; only platform admins get
  // the agent-management directory view, so relabel the item for agents.
  // Provider staff get the patient-coverage verification workspace (no
  // renewal actions), so the label reflects what the page actually does.
  if (!principal.roles.includes('PLATFORM_ADMIN')) {
    items = items.map((item) => {
      if (item.path === '/agents') {
        return { ...item, label: 'Agent Profile', iconKey: 'profile' as const }
      }
      if (item.path === '/coverage' && principal.roles.includes('PROVIDER_STAFF')) {
        return { ...item, label: 'Coverage Verification', iconKey: 'coverage' as const }
      }
      return item
    })
  }
  if (
    principal.accountStatus === 'INVITED' ||
    principal.accountStatus === 'PENDING' ||
    principal.accountStatus === 'REJECTED'
  ) {
    const allowed = pendingNavPaths(principal.accountStatus)
    return items.filter((item) => allowed.has(item.path))
  }
  return items
}

interface RoleFlowSummary {
  title: string
  scopeNote: string
  activeWorkflows: readonly string[]
  upcomingWorkflows: readonly string[]
}

export const ROLE_FLOW_SUMMARIES: Record<PlatformRole, RoleFlowSummary> = {
  POLICYHOLDER: {
    title: 'Policyholder',
    scopeNote: 'Scoped to your own profile, covered dependents, quotes, consents, and policies.',
    activeWorkflows: [
      'Browse active health plans and provider directory',
      'Generate deterministic quotes in INR paise and accept with explicit consents',
      'Track active coverage, 30/7/1-day renewal notices, and contiguous renewals',
      'Submit prior-authorization requests and medical claims against active coverage',
    ],
    upcomingWorkflows: ['Upload claim evidence documents', 'Track adjudication & reimbursement status'],
  },
  PROVIDER_STAFF: {
    title: 'Provider Staff',
    scopeNote: 'Scoped to your provider organization; cannot alter approval status or view member self-service profiles.',
    activeWorkflows: [
      'Manage your provider organization registration',
      'Verify member coverage eligibility by member ID',
      'Browse active health plans and due-renewal feeds',
      'Submit prior-authorization requests and claims scoped to your organization',
    ],
    upcomingWorkflows: ['Upload claim evidence documents', 'Track provider claim status'],
  },
  AGENT: {
    title: 'Agent / Broker',
    scopeNote: 'Commercial distribution role for quoting, enrollment support, and upcoming renewal servicing.',
    activeWorkflows: [
      'Create and manage quotes and premium rating',
      'Check member eligibility and monitor due renewals',
      'Browse active health plans and provider directory',
    ],
    upcomingWorkflows: ['Assigned customer portfolio & commission statements'],
  },
  UNDERWRITER: {
    title: 'Underwriter',
    scopeNote: 'Owns health-plan product & version rules; no unrestricted claims access.',
    activeWorkflows: [
      'Browse all product statuses (DRAFT, ACTIVE, RETIRED) and plan versions',
      'Review member eligibility and due-renewal pipelines',
      'Browse provider network directory',
      'Review referred underwriting applications and record approve/decline decisions',
    ],
    upcomingWorkflows: [],
  },
  CLAIMS_ANALYST: {
    title: 'Claims Analyst',
    scopeNote: 'Adjudication and fraud/document-signal review in one role; human decision required, separated from product authoring and quoting.',
    activeWorkflows: [
      'Inspect active plan benefit rules, room-rent caps, copays, and exclusions',
      'Prior-auth & medical claim adjudication queues with rationale logging',
      'Investigate flagged claims and advisory fraud/document signals',
    ],
    upcomingWorkflows: [],
  },
  PLATFORM_ADMIN: {
    title: 'Platform Administrator',
    scopeNote: 'Technical governance & oversight; exceptional business-data access is audited.',
    activeWorkflows: [
      'Monitor gateway & microservice operational health',
      'Inspect security audit events and provider onboarding statuses',
      'Oversee products, quotes, and coverage due-renewal pipelines',
      'Provision user accounts and assign platform roles',
    ],
    upcomingWorkflows: ['Dead-letter event replay'],
  },
}
