import express from 'express'
import type { Server } from 'node:http'

const createdAt = '2026-01-01T00:00:00.000Z'
const updatedAt = '2026-01-01T00:00:00.000Z'

const stubAgent = {
  id: 'agt_test_1',
  reference: 'AGT-2026-000001',
  userId: 'usr_agent_test',
  fullName: 'Test Agent',
  email: 'agent@example.com',
  phone: null,
  agencyId: null,
  parentAgentId: null,
  licenseNumber: 'IRDAI-AG-TEST',
  licenseExpiry: '2027-12-31',
  licenseExpired: false,
  status: 'ACTIVE',
  territory: null,
  productIds: [],
  assignedMemberIds: ['mbr_test_1'],
  statusHistory: [
    {
      status: 'PENDING',
      changedAt: createdAt,
      changedBy: 'usr_admin_test',
      note: 'Agent registered',
    },
  ],
  createdBy: 'usr_admin_test',
  createdAt,
  updatedAt,
}

function tokenSub(request: express.Request) {
  const token = request.headers.authorization?.replace(/^Bearer /, '') ?? ''
  const payload = token.split('.')[1]
  if (!payload) return undefined
  try {
    return (JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub?: string }).sub
  } catch {
    return undefined
  }
}

function listen(app: express.Express) {
  return new Promise<{ url: string; server: Server }>((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      resolve({ url: `http://127.0.0.1:${port}`, server })
    })
  })
}

export async function startStubDownstreams() {
  const agentApp = express()
  agentApp.get('/api/v1/agents/me', (req, res) => {
    if (tokenSub(req) === stubAgent.userId) {
      res.json(stubAgent)
      return
    }
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'not found' } })
  })

  const agent = await listen(agentApp)

  return {
    agentUrl: agent.url,
    async close() {
      await new Promise<void>((resolve) => agent.server.close(() => resolve()))
    },
  }
}
