import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Agent } from '@ehim/contracts'
import { AgentFacts } from './agentUi'

function agent(overrides: Partial<Agent> = {}): Agent {
  return {
    id: 'agt_1',
    reference: 'AGT-0001',
    userId: 'usr_1',
    fullName: 'Ravi Kumar',
    email: 'ravi@example.com',
    phone: '+919876543210',
    agencyId: null,
    parentAgentId: null,
    licenseNumber: 'IRDAI-AG-12345',
    licenseExpiry: null,
    licenseExpired: false,
    status: 'ACTIVE',
    territory: null,
    productIds: [],
    assignedMemberIds: [],
    statusHistory: [],
    createdBy: 'usr_admin_test',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as Agent
}

afterEach(cleanup)

describe('AgentFacts', () => {
  it('renders the agent summary with optional fields', () => {
    render(
      <AgentFacts
        agent={agent({
          email: null,
          licenseExpiry: '2030-01-01',
          agencyId: 'agy_1',
          parentAgentId: 'agt_parent',
          territory: 'North',
          productIds: ['prd_1'],
          assignedMemberIds: ['m1', 'm2'],
          licenseExpired: true,
        })}
        userNameById={new Map([['usr_admin_test', 'Admin User']])}
      />,
    )
    expect(screen.getByText(/Ravi Kumar/)).toBeTruthy()
    expect(screen.getByText(/No email/)).toBeTruthy()
    expect(screen.getByText(/License IRDAI-AG-12345/)).toBeTruthy()
    expect(screen.getByText(/agency agy_1/)).toBeTruthy()
    expect(screen.getByText(/parent agt_parent/)).toBeTruthy()
    expect(screen.getByText(/territory North/)).toBeTruthy()
    expect(screen.getByText(/License expired/)).toBeTruthy()
    expect(screen.getByText(/prd_1/)).toBeTruthy()
    expect(screen.getByText(/Assigned members: 2/)).toBeTruthy()
    expect(screen.getByText(/Admin User/)).toBeTruthy()
  })

  it('renders unrestricted products and falls back to short id', () => {
    render(<AgentFacts agent={agent({ createdBy: 'usr_very_long_identifier_here' })} />)
    expect(screen.getByText(/unrestricted/)).toBeTruthy()
    expect(screen.getByText(/usr_very_l…/)).toBeTruthy()
  })

  it('handles missing phone and expired license without an expiry date', () => {
    render(
      <AgentFacts
        agent={agent({ phone: null, licenseExpired: true, licenseExpiry: null })}
      />,
    )
    expect(screen.getByText(/License expired/)).toBeTruthy()
    expect(screen.queryByText(/expires/)).toBeNull()
  })
})
