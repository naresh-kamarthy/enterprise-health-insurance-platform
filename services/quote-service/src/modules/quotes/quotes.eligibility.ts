import type {
  EligibilityRules,
  ProductCoverageType,
  QuoteEligibilityIssue,
} from '@ehim/contracts'

type PersonToQuote = {
  memberRef: string
  relationship: 'SELF' | 'SPOUSE' | 'CHILD' | 'PARENT' | 'OTHER'
  dateOfBirth: string | null
  age: number | null
}

export function computeAge(dateOfBirth: string, asOf: Date) {
  const birth = new Date(`${dateOfBirth}T00:00:00.000Z`)
  let age = asOf.getUTCFullYear() - birth.getUTCFullYear()
  const monthDelta = asOf.getUTCMonth() - birth.getUTCMonth()
  if (monthDelta < 0 || (monthDelta === 0 && asOf.getUTCDate() < birth.getUTCDate())) {
    age -= 1
  }
  return age
}

export function evaluateEligibility(
  people: PersonToQuote[],
  rules: EligibilityRules,
  coverageType: ProductCoverageType,
): QuoteEligibilityIssue[] {
  const issues: QuoteEligibilityIssue[] = []
  const seenRefs = new Set<string>()

  for (const person of people) {
    if (seenRefs.has(person.memberRef)) {
      issues.push({
        memberRef: person.memberRef,
        code: 'DUPLICATE_MEMBER',
        message: 'Member appears more than once in the quote',
      })
      continue
    }
    seenRefs.add(person.memberRef)

    if (person.relationship !== 'SELF') {
      if (!rules.allowedRelationships.includes(person.relationship)) {
        issues.push({
          memberRef: person.memberRef,
          code: 'RELATIONSHIP_NOT_ALLOWED',
          message: `Relationship ${person.relationship} is not covered by this plan`,
        })
        continue
      }

      if (coverageType === 'INDIVIDUAL') {
        issues.push({
          memberRef: person.memberRef,
          code: 'RELATIONSHIP_NOT_ALLOWED',
          message: 'This plan covers the primary member only',
        })
        continue
      }
    }

    if (person.dateOfBirth === null || person.age === null) {
      issues.push({
        memberRef: person.memberRef,
        code: 'MISSING_DOB',
        message: 'Date of birth is required for eligibility and pricing',
      })
      continue
    }

    if (person.relationship === 'SELF') {
      if (person.age < rules.minEntryAge || person.age > rules.maxEntryAge) {
        issues.push({
          memberRef: person.memberRef,
          code: 'AGE_OUT_OF_RANGE',
          message: `Entry age must be between ${rules.minEntryAge} and ${rules.maxEntryAge}`,
        })
      }
    } else if (
      person.relationship === 'CHILD' &&
      rules.maxChildAge !== null &&
      person.age > rules.maxChildAge
    ) {
      issues.push({
        memberRef: person.memberRef,
        code: 'EXCEEDS_MAX_CHILD_AGE',
        message: `Child dependents must be ${rules.maxChildAge} years or younger`,
      })
    }
  }

  return issues
}
