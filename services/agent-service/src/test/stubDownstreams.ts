import express from 'express'
import type { Server } from 'node:http'

const createdAt = '2026-01-01T00:00:00.000Z'
const updatedAt = '2026-01-01T00:00:00.000Z'

const stubMemberProfile = {
  id: 'mbr_test_1',
  userId: 'usr_member_test',
  fullName: 'Test Member',
  dateOfBirth: '1990-05-15',
  gender: 'MALE',
  phone: null,
  email: 'member@example.com',
  address: null,
  status: 'ACTIVE',
  createdAt,
  updatedAt,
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
  const memberApp = express()
  memberApp.get('/api/v1/members/me', (_req, res) => res.json(stubMemberProfile))
  memberApp.get('/api/v1/members/me/dependents', (_req, res) => res.json({ dependents: [] }))

  const member = await listen(memberApp)

  return {
    memberUrl: member.url,
    async close() {
      await new Promise<void>((resolve) => member.server.close(() => resolve()))
    },
  }
}
