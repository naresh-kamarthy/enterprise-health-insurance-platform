import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'
import { AgentEventModel } from './infrastructure/mongoModels.ts'

const testPrincipals: Record<string, Principal> = {
  'admin@example.com': { subject: 'usr_admin_test', roles: ['PLATFORM_ADMIN'], displayName: 'Test Admin' },
  'agent@example.com': { subject: 'usr_agent_test', roles: ['AGENT'], displayName: 'Test Agent' },
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
  'agent-reader@example.com': { subject: 'usr_agent_reader_test', roles: ['AGENT'], displayName: 'Test Agent Reader' },
}

async function login(email: string) {
  const principal = testPrincipals[email]
  if (!principal) throw new Error(`Unknown test user: ${email}`)
  return testAccessToken(principal)
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` }
}

let idemCounter = 0
function idemKey() {
  idemCounter += 1
  return `agt-idem-${String(idemCounter).padStart(6, '0')}`
}

function validAgent(overrides: Record<string, unknown> = {}) {
  return {
    fullName: 'Ravi Kumar',
    email: 'ravi.agent@example.com',
    licenseNumber: 'IRDAI-AG-12345',
    licenseExpiry: '2027-03-31',
    territory: 'Maharashtra',
    productIds: ['prod_health_basic'],
    ...overrides,
  }
}

describe('agent management', () => {
  it('rejects unauthenticated and non-admin creation', async () => {
    const anonymous = await request(app)
      .post('/api/v1/agents')
      .set('Idempotency-Key', idemKey())
      .send(validAgent())
    expect(anonymous.status).toBe(401)

    const memberToken = await login('member@example.com')
    const denied = await request(app)
      .post('/api/v1/agents')
      .set(auth(memberToken))
      .set('Idempotency-Key', idemKey())
      .send(validAgent())
    expect(denied.status).toBe(403)
  })

  it('creates an agent idempotently and publishes an outbox event', async () => {
    const adminToken = await login('admin@example.com')
    const key = idemKey()

    const first = await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', key)
      .send(validAgent())

    expect(first.status).toBe(201)
    expect(first.body.reference).toMatch(/^AGT-\d{4}-\d{6}$/)
    expect(first.body.status).toBe('PENDING')
    expect(first.body.licenseNumber).toBe('IRDAI-AG-12345')
    expect(first.body.assignedMemberIds).toEqual([])

    const replay = await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', key)
      .send(validAgent())
    expect(replay.status).toBe(200)
    expect(replay.body.id).toBe(first.body.id)

    const event = await AgentEventModel.findOne({ agentId: first.body.id }).lean()
    expect(event).toBeTruthy()
    expect(event.type).toBe('agents.agent.updated')
    expect(event.status).toBe('PENDING')
    expect(event.reference).toBe(first.body.reference)
  })

  it('enforces the status lifecycle', async () => {
    const adminToken = await login('admin@example.com')
    const created = await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey())
      .send(validAgent({ licenseNumber: 'IRDAI-AG-20001', email: 'agent2@example.com' }))
    expect(created.status).toBe(201)
    const agentId = created.body.id as string

    // PENDING -> SUSPENDED is not allowed.
    const bad = await request(app)
      .post(`/api/v1/agents/${agentId}/status`)
      .set(auth(adminToken))
      .send({ status: 'SUSPENDED' })
    expect(bad.status).toBe(409)
    expect(bad.body.error.code).toBe('INVALID_TRANSITION')

    const activated = await request(app)
      .post(`/api/v1/agents/${agentId}/status`)
      .set(auth(adminToken))
      .send({ status: 'ACTIVE', note: 'License verified' })
    expect(activated.status).toBe(200)
    expect(activated.body.status).toBe('ACTIVE')
    expect(activated.body.statusHistory).toHaveLength(2)

    const suspended = await request(app)
      .post(`/api/v1/agents/${agentId}/status`)
      .set(auth(adminToken))
      .send({ status: 'SUSPENDED', note: 'Compliance hold' })
    expect(suspended.status).toBe(200)
    expect(suspended.body.status).toBe('SUSPENDED')

    const reactivated = await request(app)
      .post(`/api/v1/agents/${agentId}/status`)
      .set(auth(adminToken))
      .send({ status: 'ACTIVE' })
    expect(reactivated.status).toBe(200)

    const terminated = await request(app)
      .post(`/api/v1/agents/${agentId}/status`)
      .set(auth(adminToken))
      .send({ status: 'TERMINATED', note: 'Contract ended' })
    expect(terminated.status).toBe(200)
    expect(terminated.body.status).toBe('TERMINATED')

    // TERMINATED is terminal.
    const revive = await request(app)
      .post(`/api/v1/agents/${agentId}/status`)
      .set(auth(adminToken))
      .send({ status: 'ACTIVE' })
    expect(revive.status).toBe(409)
  })

  it('supports hierarchy, profile updates, and member assignment', async () => {
    const adminToken = await login('admin@example.com')

    const agency = await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey())
      .send(validAgent({
        fullName: 'Agency Principal',
        licenseNumber: 'IRDAI-AG-30001',
        email: 'principal@example.com',
        agencyId: 'agency_mh_01',
      }))
    expect(agency.status).toBe(201)

    const subAgent = await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey())
      .send(validAgent({
        fullName: 'Sub Agent',
        licenseNumber: 'IRDAI-AG-30002',
        email: 'sub@example.com',
        agencyId: 'agency_mh_01',
        parentAgentId: agency.body.id,
      }))
    expect(subAgent.status).toBe(201)
    expect(subAgent.body.parentAgentId).toBe(agency.body.id)

    // Self-parenting is rejected.
    const selfParent = await request(app)
      .patch(`/api/v1/agents/${agency.body.id}`)
      .set(auth(adminToken))
      .send({ parentAgentId: agency.body.id })
    expect(selfParent.status).toBe(422)

    const updated = await request(app)
      .patch(`/api/v1/agents/${subAgent.body.id}`)
      .set(auth(adminToken))
      .send({ territory: 'Pune', productIds: ['prod_health_basic', 'prod_health_plus'] })
    expect(updated.status).toBe(200)
    expect(updated.body.territory).toBe('Pune')
    expect(updated.body.productIds).toHaveLength(2)

    // Assign a member; duplicate assignment to another agent conflicts.
    const assign = await request(app)
      .post(`/api/v1/agents/${subAgent.body.id}/assignments`)
      .set(auth(adminToken))
      .send({ memberId: 'mbr_test_1' })
    expect(assign.status).toBe(200)
    expect(assign.body.assignedMemberIds).toContain('mbr_test_1')

    const other = await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey())
      .send(validAgent({
        fullName: 'Other Agent',
        licenseNumber: 'IRDAI-AG-30003',
        email: 'other@example.com',
      }))
    const conflict = await request(app)
      .post(`/api/v1/agents/${other.body.id}/assignments`)
      .set(auth(adminToken))
      .send({ memberId: 'mbr_test_1' })
    expect(conflict.status).toBe(409)
    expect(conflict.body.error.code).toBe('MEMBER_ALREADY_ASSIGNED')

    const unassign = await request(app)
      .delete(`/api/v1/agents/${subAgent.body.id}/assignments/mbr_test_1`)
      .set(auth(adminToken))
    expect(unassign.status).toBe(200)
    expect(unassign.body.assignedMemberIds).not.toContain('mbr_test_1')
  })

  it('scopes visibility: agents see only their own profile', async () => {
    const adminToken = await login('admin@example.com')
    const created = await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey())
      .send(validAgent({
        fullName: 'Linked Agent',
        licenseNumber: 'IRDAI-AG-40001',
        email: 'linked@example.com',
        userId: 'usr_agent_test',
      }))
    expect(created.status).toBe(201)

    const agentToken = await login('agent@example.com')
    const me = await request(app).get('/api/v1/agents/me').set(auth(agentToken))
    expect(me.status).toBe(200)
    expect(me.body.id).toBe(created.body.id)

    const list = await request(app).get('/api/v1/agents').set(auth(agentToken))
    expect(list.status).toBe(200)
    expect(list.body.agents).toHaveLength(1)
    expect(list.body.agents[0].id).toBe(created.body.id)

    const detail = await request(app)
      .get(`/api/v1/agents/${created.body.id}`)
      .set(auth(agentToken))
    expect(detail.status).toBe(200)

    // Duplicate userId linkage is rejected.
    const dup = await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey())
      .send(validAgent({
        fullName: 'Duplicate Link',
        licenseNumber: 'IRDAI-AG-40002',
        email: 'dup@example.com',
        userId: 'usr_agent_test',
      }))
    expect(dup.status).toBe(409)
    expect(dup.body.error.code).toBe('DUPLICATE_USER')

    // AGENT principals get scoped read access but cannot mutate.
    const agentReaderToken = await login('agent-reader@example.com')
    const agentReaderList = await request(app).get('/api/v1/agents').set(auth(agentReaderToken))
    expect(agentReaderList.status).toBe(200)
    const agentReaderWrite = await request(app)
      .post(`/api/v1/agents/${created.body.id}/status`)
      .set(auth(agentReaderToken))
      .send({ status: 'ACTIVE' })
    expect(agentReaderWrite.status).toBe(403)
  })

  it('filters agents by status and agency', async () => {
    const adminToken = await login('admin@example.com')
    await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey())
      .send(validAgent({
        fullName: 'Filter Agent',
        licenseNumber: 'IRDAI-AG-50001',
        email: 'filter@example.com',
        agencyId: 'agency_del_01',
      }))

    const byAgency = await request(app)
      .get('/api/v1/agents?agencyId=agency_del_01')
      .set(auth(adminToken))
    expect(byAgency.status).toBe(200)
    expect(byAgency.body.agents.length).toBeGreaterThanOrEqual(1)
    expect(byAgency.body.agents.every((a: { agencyId: string }) => a.agencyId === 'agency_del_01')).toBe(true)

    const byStatus = await request(app)
      .get('/api/v1/agents?status=PENDING')
      .set(auth(adminToken))
    expect(byStatus.status).toBe(200)
    expect(byStatus.body.agents.every((a: { status: string }) => a.status === 'PENDING')).toBe(true)
  })

  it('resolves the caller assignment via GET /agents/assignments/me', async () => {
    const adminToken = await login('admin@example.com')
    const memberToken = await login('member@example.com')
    const agentToken = await login('agent@example.com')

    // No assignment yet.
    const before = await request(app).get('/api/v1/agents/assignments/me').set(auth(memberToken))
    expect(before.status).toBe(200)
    expect(before.body.memberId).toBe('mbr_test_1')
    expect(before.body.agent).toBeNull()

    const created = await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey())
      .send(validAgent({
        fullName: 'Assignment Agent',
        licenseNumber: 'IRDAI-AG-60001',
        email: 'assignment@example.com',
      }))
    expect(created.status).toBe(201)

    const assign = await request(app)
      .post(`/api/v1/agents/${created.body.id}/assignments`)
      .set(auth(adminToken))
      .send({ memberId: 'mbr_test_1' })
    expect(assign.status).toBe(200)

    const after = await request(app).get('/api/v1/agents/assignments/me').set(auth(memberToken))
    expect(after.status).toBe(200)
    expect(after.body.memberId).toBe('mbr_test_1')
    expect(after.body.agent.id).toBe(created.body.id)
    expect(after.body.agent.fullName).toBe('Assignment Agent')
    expect(after.body.agent.assignedMemberIds).toBeUndefined()

    // Agents resolve to their own linked profile (usr_agent_test is linked to
    // an agent created in an earlier test in this file).
    const agentView = await request(app).get('/api/v1/agents/assignments/me').set(auth(agentToken))
    expect(agentView.status).toBe(200)
    expect(agentView.body.memberId).toBeNull()
    expect(agentView.body.agent).not.toBeNull()

    // Admins without a member profile get empty fields.
    const adminView = await request(app).get('/api/v1/agents/assignments/me').set(auth(adminToken))
    expect(adminView.status).toBe(200)
    expect(adminView.body.memberId).toBeNull()
    expect(adminView.body.agent).toBeNull()

    const unassign = await request(app)
      .delete(`/api/v1/agents/${created.body.id}/assignments/mbr_test_1`)
      .set(auth(adminToken))
    expect(unassign.status).toBe(200)
  })

  it('covers lookup, mutation, and assignment error branches', async () => {
    const adminToken = await login('admin@example.com')
    const memberToken = await login('member@example.com')
    const agentReaderToken = await login('agent-reader@example.com')

    const created = await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey())
      .send(validAgent({
        fullName: 'Edge Agent',
        licenseNumber: 'IRDAI-AG-70001',
        email: 'edge@example.com',
      }))
    expect(created.status).toBe(201)
    const agentId = created.body.id as string

    // Policyholders cannot list or read agent details.
    const memberList = await request(app).get('/api/v1/agents').set(auth(memberToken))
    expect(memberList.status).toBe(403)

    const memberDetail = await request(app)
      .get(`/api/v1/agents/${agentId}`)
      .set(auth(memberToken))
    expect(memberDetail.status).toBe(403)

    // Other agents cannot read this profile.
    const foreignAgent = await request(app)
      .get(`/api/v1/agents/${agentId}`)
      .set(auth(agentReaderToken))
    expect(foreignAgent.status).toBe(403)

    // Unknown ids 404 across read/update/status/assignment routes.
    const missingDetail = await request(app)
      .get('/api/v1/agents/agt_missing')
      .set(auth(adminToken))
    expect(missingDetail.status).toBe(404)

    const missingPatch = await request(app)
      .patch('/api/v1/agents/agt_missing')
      .set(auth(adminToken))
      .send({ fullName: 'Nope' })
    expect(missingPatch.status).toBe(404)

    const missingStatus = await request(app)
      .post('/api/v1/agents/agt_missing/status')
      .set(auth(adminToken))
      .send({ status: 'ACTIVE' })
    expect(missingStatus.status).toBe(404)

    const missingAssign = await request(app)
      .post('/api/v1/agents/agt_missing/assignments')
      .set(auth(adminToken))
      .send({ memberId: 'mbr_test_1' })
    expect(missingAssign.status).toBe(404)

    const missingUnassign = await request(app)
      .delete('/api/v1/agents/agt_missing/assignments/mbr_test_1')
      .set(auth(adminToken))
    expect(missingUnassign.status).toBe(404)

    // Invalid payloads.
    const badPatch = await request(app)
      .patch(`/api/v1/agents/${agentId}`)
      .set(auth(adminToken))
      .send({ fullName: '' })
    expect(badPatch.status).toBe(400)

    const badStatusBody = await request(app)
      .post(`/api/v1/agents/${agentId}/status`)
      .set(auth(adminToken))
      .send({ status: 'PUBLISHED' })
    expect(badStatusBody.status).toBe(400)

    const badAssignBody = await request(app)
      .post(`/api/v1/agents/${agentId}/assignments`)
      .set(auth(adminToken))
      .send({ memberId: '' })
    expect(badAssignBody.status).toBe(400)

    // Update with an unknown parent and a duplicate userId.
    const badParent = await request(app)
      .patch(`/api/v1/agents/${agentId}`)
      .set(auth(adminToken))
      .send({ parentAgentId: 'agt_missing' })
    expect(badParent.status).toBe(404)

    const linked = await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey())
      .send(validAgent({
        fullName: 'Linked Edge Agent',
        licenseNumber: 'IRDAI-AG-70002',
        email: 'linkededge@example.com',
        userId: 'usr_linked_edge',
      }))
    expect(linked.status).toBe(201)

    const dupUser = await request(app)
      .patch(`/api/v1/agents/${agentId}`)
      .set(auth(adminToken))
      .send({ userId: 'usr_linked_edge' })
    expect(dupUser.status).toBe(409)
    expect(dupUser.body.error.code).toBe('DUPLICATE_USER')

    // Create with an unknown parent or an agency-mismatched parent.
    const orphan = await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey())
      .send(validAgent({
        licenseNumber: 'IRDAI-AG-70003',
        email: 'orphan@example.com',
        parentAgentId: 'agt_missing',
      }))
    expect(orphan.status).toBe(404)

    // Agency-mismatched parent is rejected.
    const agencyA = await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey())
      .send(validAgent({
        fullName: 'Agency A Principal',
        licenseNumber: 'IRDAI-AG-70005',
        email: 'agencya@example.com',
        agencyId: 'agency_a',
      }))
    expect(agencyA.status).toBe(201)

    const mismatched = await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey())
      .send(validAgent({
        licenseNumber: 'IRDAI-AG-70006',
        email: 'mismatch@example.com',
        agencyId: 'agency_b',
        parentAgentId: agencyA.body.id,
      }))
    expect(mismatched.status).toBe(422)
    expect(mismatched.body.error.code).toBe('AGENCY_MISMATCH')

    // Unassigning a member that was never assigned 404s.
    const neverAssigned = await request(app)
      .delete(`/api/v1/agents/${agentId}/assignments/mbr_never`)
      .set(auth(adminToken))
    expect(neverAssigned.status).toBe(404)
    expect(neverAssigned.body.error.code).toBe('MEMBER_NOT_ASSIGNED')
  })

  it('enforces license expiry and terminated-agent rules', async () => {
    const adminToken = await login('admin@example.com')

    const expired = await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey())
      .send(validAgent({
        fullName: 'Expired License Agent',
        licenseNumber: 'IRDAI-AG-80001',
        email: 'expired@example.com',
        licenseExpiry: '2020-01-01',
      }))
    expect(expired.status).toBe(201)
    expect(expired.body.licenseExpired).toBe(true)

    const activate = await request(app)
      .post(`/api/v1/agents/${expired.body.id}/status`)
      .set(auth(adminToken))
      .send({ status: 'ACTIVE' })
    expect(activate.status).toBe(409)
    expect(activate.body.error.code).toBe('LICENSE_EXPIRED')

    const assignExpired = await request(app)
      .post(`/api/v1/agents/${expired.body.id}/assignments`)
      .set(auth(adminToken))
      .send({ memberId: 'mbr_test_1' })
    expect(assignExpired.status).toBe(409)
    expect(assignExpired.body.error.code).toBe('LICENSE_EXPIRED')

    // Terminated agents reject new assignments.
    const lifecycle = await request(app)
      .post('/api/v1/agents')
      .set(auth(adminToken))
      .set('Idempotency-Key', idemKey())
      .send(validAgent({
        fullName: 'Terminated Agent',
        licenseNumber: 'IRDAI-AG-80002',
        email: 'terminated@example.com',
      }))
    expect(lifecycle.status).toBe(201)
    await request(app)
      .post(`/api/v1/agents/${lifecycle.body.id}/status`)
      .set(auth(adminToken))
      .send({ status: 'ACTIVE' })
    await request(app)
      .post(`/api/v1/agents/${lifecycle.body.id}/status`)
      .set(auth(adminToken))
      .send({ status: 'TERMINATED' })

    const assignTerminated = await request(app)
      .post(`/api/v1/agents/${lifecycle.body.id}/assignments`)
      .set(auth(adminToken))
      .send({ memberId: 'mbr_test_2' })
    expect(assignTerminated.status).toBe(409)
    expect(assignTerminated.body.error.code).toBe('AGENT_TERMINATED')
  })
})
