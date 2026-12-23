import { describe, expect, it } from 'vitest'
import type { PlatformRole, Principal } from '@ehim/contracts'
import {
  abacContext,
  evaluateAbac,
  type AbacRule,
} from './abac.ts'
import { authorizeClaims } from './abac.policies.ts'

function principal(subject: string, roles: PlatformRole[]): Principal {
  return { subject, roles, displayName: 'Test User' }
}

describe('abac engine', () => {
  const rules: AbacRule[] = [
    {
      id: 'deny-first',
      effect: 'DENY',
      actions: ['test:action'],
      when: (context) => context.resource.flagged === true,
    },
    { id: 'permit-all', effect: 'PERMIT', actions: ['test:action'] },
  ]

  it('returns the first matching rule decision', () => {
    const context = abacContext(principal('u1', ['POLICYHOLDER']), 'test:action', {
      flagged: true,
    })
    const decision = evaluateAbac(rules, context)
    expect(decision.allowed).toBe(false)
    expect(decision.ruleId).toBe('deny-first')
  })

  it('falls through to later rules when predicates do not match', () => {
    const context = abacContext(principal('u1', ['POLICYHOLDER']), 'test:action', {
      flagged: false,
    })
    const decision = evaluateAbac(rules, context)
    expect(decision.allowed).toBe(true)
    expect(decision.ruleId).toBe('permit-all')
  })

  it('denies by default when no rule matches the action', () => {
    const context = abacContext(principal('u1', ['POLICYHOLDER']), 'test:other')
    const decision = evaluateAbac(rules, context)
    expect(decision.allowed).toBe(false)
    expect(decision.reason).toBe('DEFAULT_DENY')
  })
})

describe('claims ABAC policies', () => {
  const member = principal('usr_member', ['POLICYHOLDER'])
  const provider = principal('usr_provider', ['PROVIDER_STAFF'])
  const agent = principal('usr_agent', ['AGENT'])
  const underwriter = principal('usr_underwriter', ['UNDERWRITER'])
  const analyst = principal('usr_analyst', ['CLAIMS_ANALYST'])
  const admin = principal('usr_admin', ['PLATFORM_ADMIN'])

  describe('intake:view', () => {
    const resource = { ownerUserId: 'usr_member', providerOrgId: 'org_1' }

    it('permits the record owner', () => {
      expect(authorizeClaims(member, 'intake:view', resource).allowed).toBe(true)
    })

    it('permits broad staff roles on any record', () => {
      for (const staff of [agent, underwriter, analyst, admin]) {
        expect(authorizeClaims(staff, 'intake:view', resource).allowed).toBe(true)
      }
    })

    it('permits provider staff of the same provider org', () => {
      const decision = authorizeClaims(provider, 'intake:view', resource, {
        viewerProviderOrgId: 'org_1',
      })
      expect(decision.allowed).toBe(true)
      expect(decision.ruleId).toBe('claims.intake.provider-org')
    })

    it('denies provider staff of a different org and unrelated members', () => {
      expect(
        authorizeClaims(provider, 'intake:view', resource, {
          viewerProviderOrgId: 'org_2',
        }).allowed,
      ).toBe(false)
      expect(
        authorizeClaims(principal('usr_other', ['POLICYHOLDER']), 'intake:view', resource)
          .allowed,
      ).toBe(false)
    })
  })

  describe('intake:submit', () => {
    it('permits member, provider, agent and admin submitters', () => {
      for (const submitter of [member, provider, agent, admin]) {
        expect(authorizeClaims(submitter, 'intake:submit').allowed).toBe(true)
      }
    })

    it('denies reviewer-only roles', () => {
      for (const role of [underwriter, analyst] as const) {
        const decision = authorizeClaims(role, 'intake:submit')
        expect(decision.allowed).toBe(false)
        expect(decision.ruleId).toBe('claims.intake.submit.role-required')
      }
    })
  })

  describe('reviewer actions', () => {
    const owned = { ownerUserId: 'usr_analyst' }
    const other = { ownerUserId: 'usr_member' }

    it('permits an analyst to review a record they did not submit', () => {
      const decision = authorizeClaims(analyst, 'intake:decide', other)
      expect(decision.allowed).toBe(true)
      expect(decision.ruleId).toBe('claims.review.permit')
    })

    it('denies the submitter via separation of duties', () => {
      const decision = authorizeClaims(analyst, 'intake:decide', owned)
      expect(decision.allowed).toBe(false)
      expect(decision.ruleId).toBe('claims.review.separation-of-duties')
    })

    it('denies non-reviewer roles before checking ownership', () => {
      const decision = authorizeClaims(provider, 'intake:review-start', other)
      expect(decision.allowed).toBe(false)
      expect(decision.ruleId).toBe('claims.review.role-required')
    })

    it('applies the same rules to every reviewer action', () => {
      for (const action of [
        'intake:review-start',
        'intake:review-queue',
        'intake:decide',
        'intake:adjudicate',
      ]) {
        expect(authorizeClaims(analyst, action, other).allowed).toBe(true)
        expect(authorizeClaims(provider, action, other).allowed).toBe(false)
      }
    })
  })

  describe('intake:coverage-read', () => {
    it('permits self-service viewers on their own coverage', () => {
      const decision = authorizeClaims(member, 'intake:coverage-read', {
        ownerUserId: 'usr_member',
      })
      expect(decision.allowed).toBe(true)
    })

    it('denies self-service viewers on another member\'s coverage', () => {
      const decision = authorizeClaims(member, 'intake:coverage-read', {
        ownerUserId: 'usr_other',
      })
      expect(decision.allowed).toBe(false)
      expect(decision.ruleId).toBe('claims.coverage-read.self-only-not-owner')
    })

    it('permits staff viewers regardless of coverage owner', () => {
      for (const staff of [provider, agent, underwriter, analyst, admin]) {
        expect(
          authorizeClaims(staff, 'intake:coverage-read', {
            ownerUserId: 'usr_other',
          }).allowed,
        ).toBe(true)
      }
    })

    it('passes a bare role check without a resource attribute', () => {
      expect(authorizeClaims(member, 'intake:coverage-read').allowed).toBe(true)
    })
  })

  describe('document actions', () => {
    it('permits upload for submitter roles and denies reviewers', () => {
      expect(authorizeClaims(member, 'document:upload').allowed).toBe(true)
      expect(authorizeClaims(underwriter, 'document:upload').allowed).toBe(false)
      expect(authorizeClaims(analyst, 'document:upload').allowed).toBe(false)
    })

    it('blocks quarantined content but serves flagged content', () => {
      expect(
        authorizeClaims(member, 'document:content', { status: 'QUARANTINED' }).allowed,
      ).toBe(false)
      expect(
        authorizeClaims(member, 'document:content', { status: 'FLAGGED' }).allowed,
      ).toBe(true)
      expect(
        authorizeClaims(member, 'document:content', { status: 'CLEAN' }).allowed,
      ).toBe(true)
    })

    it('restricts admin override and KYC review to platform admins', () => {
      expect(authorizeClaims(admin, 'document:admin-override').allowed).toBe(true)
      expect(authorizeClaims(analyst, 'document:admin-override').allowed).toBe(false)
      expect(authorizeClaims(admin, 'document:kyc-review').allowed).toBe(true)
      expect(authorizeClaims(member, 'document:kyc-review').allowed).toBe(false)
    })
  })

  describe('investigation and workflow actions', () => {
    it('gates investigation view to underwriter/analyst/admin', () => {
      expect(authorizeClaims(underwriter, 'investigation:view').allowed).toBe(true)
      expect(authorizeClaims(analyst, 'investigation:view').allowed).toBe(true)
      expect(authorizeClaims(admin, 'investigation:view').allowed).toBe(true)
      expect(authorizeClaims(member, 'investigation:view').allowed).toBe(false)
      expect(authorizeClaims(provider, 'investigation:view').allowed).toBe(false)
    })

    it('gates investigation actions to analyst/admin', () => {
      expect(authorizeClaims(underwriter, 'investigation:act').allowed).toBe(false)
      expect(authorizeClaims(analyst, 'investigation:act').allowed).toBe(true)
      expect(authorizeClaims(admin, 'investigation:act').allowed).toBe(true)
    })

    it('gates workflow view and trigger like investigations', () => {
      expect(authorizeClaims(underwriter, 'workflow:view').allowed).toBe(true)
      expect(authorizeClaims(member, 'workflow:view').allowed).toBe(false)
      expect(authorizeClaims(underwriter, 'workflow:trigger').allowed).toBe(false)
      expect(authorizeClaims(analyst, 'workflow:trigger').allowed).toBe(true)
    })
  })
})
