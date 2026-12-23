import type {
  ProductCoverageType,
  PremiumRules,
  QuotePremiumBreakdown,
} from '@ehim/contracts'

type PricedPerson = {
  age: number
  relationship: 'SELF' | 'SPOUSE' | 'CHILD' | 'PARENT' | 'OTHER'
}

function applyBps(amountPaise: number, bps: number) {
  return Math.round((amountPaise * bps) / 10000)
}

function ageLoadingFor(age: number, rules: PremiumRules) {
  const band = rules.ageBandLoadings.find((entry) => age >= entry.minAge && age <= entry.maxAge)
  return band ? applyBps(rules.basePremiumPaise, band.loadingBps) : 0
}

function dependentLoadingFor(relationship: PricedPerson['relationship'], rules: PremiumRules) {
  if (relationship === 'SELF') return 0
  const loading = rules.dependentLoadings.find((entry) => entry.relationship === relationship)
  return loading ? applyBps(rules.basePremiumPaise, loading.loadingBps) : 0
}

export function personPremiumPaise(person: PricedPerson, rules: PremiumRules) {
  return (
    rules.basePremiumPaise +
    ageLoadingFor(person.age, rules) +
    dependentLoadingFor(person.relationship, rules)
  )
}

export function computePremium(
  people: PricedPerson[],
  rules: PremiumRules,
  coverageType: ProductCoverageType,
): QuotePremiumBreakdown {
  let basePremiumPaise = 0
  let ageLoadingPaise = 0
  let dependentLoadingPaise = 0
  let subtotalPaise = 0

  for (const person of people) {
    const ageLoad = ageLoadingFor(person.age, rules)
    const depLoad = dependentLoadingFor(person.relationship, rules)

    basePremiumPaise += rules.basePremiumPaise
    ageLoadingPaise += ageLoad
    dependentLoadingPaise += depLoad
    subtotalPaise += rules.basePremiumPaise + ageLoad + depLoad
  }

  const floaterDiscountPaise =
    coverageType === 'FAMILY_FLOATER' && people.length > 1
      ? applyBps(subtotalPaise, rules.familyFloaterDiscountBps)
      : 0

  const taxablePaise = subtotalPaise - floaterDiscountPaise
  const gstPaise = applyBps(taxablePaise, rules.gstBps)

  return {
    basePremiumPaise,
    ageLoadingPaise,
    dependentLoadingPaise,
    subtotalPaise,
    floaterDiscountPaise,
    taxablePaise,
    gstBps: rules.gstBps,
    gstPaise,
    totalPremiumPaise: taxablePaise + gstPaise,
  }
}
