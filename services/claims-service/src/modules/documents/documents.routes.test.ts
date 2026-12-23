import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Principal } from '@ehim/contracts'
import { app } from '../../app.ts'
import { testAccessToken } from '../../test/tokenHelper.ts'
import { documentStore } from './documents.container.ts'
import { DocumentModel } from './infrastructure/mongoModels.ts'

const testPrincipals: Record<string, Principal> = {
  'member@example.com': { subject: 'usr_member_test', roles: ['POLICYHOLDER'], displayName: 'Test Member' },
  'other@example.com': { subject: 'usr_other_test', roles: ['POLICYHOLDER'], displayName: 'Test Other' },
  'provider@example.com': { subject: 'usr_provider_test', roles: ['PROVIDER_STAFF'], displayName: 'Test Provider' },
  'examiner@example.com': { subject: 'usr_examiner_test', roles: ['CLAIMS_ANALYST'], displayName: 'Test Examiner' },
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
  return `doc-idem-${String(idemCounter).padStart(6, '0')}`
}

// Minimal PDF header + body, well under the 4KB test upload limit.
const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'utf8')
const PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('fake-png-body', 'utf8'),
])

function uploadBody(overrides: Record<string, unknown> = {}) {
  return {
    subjectType: 'CLAIM',
    subjectId: '',
    fileName: 'discharge-summary.pdf',
    contentType: 'application/pdf',
    contentBase64: PDF_BYTES.toString('base64'),
    ...overrides,
  }
}

async function createClaim(token: string, amountPaise: number) {
  const response = await request(app)
    .post('/api/v1/claims')
    .set(auth(token))
    .set('Idempotency-Key', idemKey())
    .send({
      coverageId: 'cov_active',
      serviceDateFrom: '2026-06-10',
      claimedAmountPaise: amountPaise,
    })
  if (response.status !== 201) throw new Error(`claim setup failed: ${response.status}`)
  return response.body.id as string
}

describe('document upload validation', () => {
  it('rejects unauthenticated uploads', async () => {
    const response = await request(app)
      .post('/api/v1/documents')
      .set('Idempotency-Key', idemKey())
      .send(uploadBody())

    expect(response.status).toBe(401)
  })

  it('rejects uploads without an Idempotency-Key', async () => {
    const token = await login('member@example.com')
    const response = await request(app)
      .post('/api/v1/documents')
      .set(auth(token))
      .send(uploadBody())

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('rejects unsupported content types', async () => {
    const token = await login('member@example.com')
    const claimId = await createClaim(token, 100001)
    const response = await request(app)
      .post('/api/v1/documents')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send(
        uploadBody({
          subjectId: claimId,
          contentType: 'text/html',
          contentBase64: Buffer.from('<html></html>').toString('base64'),
        }),
      )

    expect(response.status).toBe(415)
    expect(response.body.error.code).toBe('UNSUPPORTED_FILE_TYPE')
  })

  it('rejects files whose bytes do not match the declared type', async () => {
    const token = await login('member@example.com')
    const claimId = await createClaim(token, 100002)
    const response = await request(app)
      .post('/api/v1/documents')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send(
        uploadBody({
          subjectId: claimId,
          contentType: 'application/pdf',
          contentBase64: Buffer.from('this is not a pdf').toString('base64'),
        }),
      )

    expect(response.status).toBe(422)
    expect(response.body.error.code).toBe('FILE_CONTENT_MISMATCH')
  })

  it('rejects oversized uploads', async () => {
    const token = await login('member@example.com')
    const claimId = await createClaim(token, 100003)
    const big = Buffer.concat([PDF_BYTES, Buffer.alloc(5000, 0x20)])
    const response = await request(app)
      .post('/api/v1/documents')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send(uploadBody({ subjectId: claimId, contentBase64: big.toString('base64') }))

    expect(response.status).toBe(413)
    expect(response.body.error.code).toBe('FILE_TOO_LARGE')
  })

  it('rejects invalid base64 payloads', async () => {
    const token = await login('member@example.com')
    const claimId = await createClaim(token, 100004)
    const response = await request(app)
      .post('/api/v1/documents')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send(uploadBody({ subjectId: claimId, contentBase64: '!!!not-base64!!!' }))

    expect(response.status).toBe(400)
  })

  it('rejects uploads against unknown subjects', async () => {
    const token = await login('member@example.com')
    const response = await request(app)
      .post('/api/v1/documents')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send(uploadBody({ subjectId: 'clm_missing' }))

    expect(response.status).toBe(404)
  })
})

describe('document lifecycle and access', () => {
  it('stores, lists, and downloads a document for the owner', async () => {
    const token = await login('member@example.com')
    const claimId = await createClaim(token, 200001)

    const uploaded = await request(app)
      .post('/api/v1/documents')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send(uploadBody({ subjectId: claimId }))

    expect(uploaded.status).toBe(201)
    expect(uploaded.body.reference).toMatch(/^DOC-\d{4}-\d{6}$/)
    expect(uploaded.body.status).toBe('CLEAN')
    expect(uploaded.body.subjectType).toBe('CLAIM')
    expect(uploaded.body.subjectId).toBe(claimId)
    expect(uploaded.body.memberId).toBe('mbr_test_1')
    expect(uploaded.body).not.toHaveProperty('storageKey')
    expect(uploaded.body.scannedAt).toBeTruthy()

    const list = await request(app)
      .get(`/api/v1/documents?subjectType=CLAIM&subjectId=${claimId}`)
      .set(auth(token))
    expect(list.status).toBe(200)
    expect(list.body.documents).toHaveLength(1)
    expect(list.body.documents[0].id).toBe(uploaded.body.id)

    const download = await request(app)
      .get(`/api/v1/documents/${uploaded.body.id}/content`)
      .set(auth(token))
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => callback(null, Buffer.concat(chunks)))
      })
    expect(download.status).toBe(200)
    expect(download.headers['content-type']).toContain('application/pdf')
    expect(download.headers['content-disposition']).toContain('attachment')
    expect(download.headers['x-content-type-options']).toBe('nosniff')
    expect(Buffer.compare(download.body as Buffer, PDF_BYTES)).toBe(0)
  })

  it('replays idempotency keys and deduplicates identical content', async () => {
    const token = await login('member@example.com')
    const claimId = await createClaim(token, 200002)
    const key = idemKey()

    const first = await request(app)
      .post('/api/v1/documents')
      .set(auth(token))
      .set('Idempotency-Key', key)
      .send(uploadBody({ subjectId: claimId }))
    const replay = await request(app)
      .post('/api/v1/documents')
      .set(auth(token))
      .set('Idempotency-Key', key)
      .send(uploadBody({ subjectId: claimId }))
    const sameContent = await request(app)
      .post('/api/v1/documents')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send(uploadBody({ subjectId: claimId }))

    expect(first.status).toBe(201)
    expect(replay.status).toBe(200)
    expect(replay.body.id).toBe(first.body.id)
    expect(sameContent.status).toBe(200)
    expect(sameContent.body.id).toBe(first.body.id)
  })

  it('hides documents from unrelated members but allows staff reviewers', async () => {
    const memberToken = await login('member@example.com')
    const otherToken = await login('other@example.com')
    const examinerToken = await login('examiner@example.com')
    const claimId = await createClaim(memberToken, 200003)

    const uploaded = await request(app)
      .post('/api/v1/documents')
      .set(auth(memberToken))
      .set('Idempotency-Key', idemKey())
      .send(uploadBody({ subjectId: claimId }))
    expect(uploaded.status).toBe(201)

    const foreignList = await request(app)
      .get(`/api/v1/documents?subjectType=CLAIM&subjectId=${claimId}`)
      .set(auth(otherToken))
    expect(foreignList.status).toBe(404)

    const foreignMeta = await request(app)
      .get(`/api/v1/documents/${uploaded.body.id}`)
      .set(auth(otherToken))
    expect(foreignMeta.status).toBe(404)

    const foreignContent = await request(app)
      .get(`/api/v1/documents/${uploaded.body.id}/content`)
      .set(auth(otherToken))
    expect(foreignContent.status).toBe(404)

    // Provider staff without org linkage to this claim cannot see it either.
    const providerToken = await login('provider@example.com')
    const providerMeta = await request(app)
      .get(`/api/v1/documents/${uploaded.body.id}`)
      .set(auth(providerToken))
    expect(providerMeta.status).toBe(404)

    const examinerList = await request(app)
      .get(`/api/v1/documents?subjectType=CLAIM&subjectId=${claimId}`)
      .set(auth(examinerToken))
    expect(examinerList.status).toBe(200)
    expect(examinerList.body.documents).toHaveLength(1)

    const examinerContent = await request(app)
      .get(`/api/v1/documents/${uploaded.body.id}/content`)
      .set(auth(examinerToken))
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => callback(null, Buffer.concat(chunks)))
      })
    expect(examinerContent.status).toBe(200)
  })

  it('blocks content download for quarantined documents', async () => {
    const memberToken = await login('member@example.com')
    const claimId = await createClaim(memberToken, 200004)

    const storageKey = `documents/test/quarantined-${Date.now()}.pdf`
    await documentStore.put(storageKey, PDF_BYTES)
    const seeded = await DocumentModel.create({
      _id: `doc_quar_${Date.now()}`,
      reference: 'DOC-2026-999999',
      subjectType: 'CLAIM',
      subjectId: claimId,
      memberId: 'mbr_test_1',
      userId: 'usr_member_test',
      fileName: 'quarantined.pdf',
      contentType: 'application/pdf',
      sizeBytes: PDF_BYTES.length,
      sha256: 'deadbeef',
      storageKey,
      status: 'QUARANTINED',
      idempotencyKey: `seeded-${Date.now()}`,
      createdAt: new Date(),
      scannedAt: new Date(),
    })

    const meta = await request(app)
      .get(`/api/v1/documents/${seeded._id}`)
      .set(auth(memberToken))
    expect(meta.status).toBe(200)
    expect(meta.body.status).toBe('QUARANTINED')

    const content = await request(app)
      .get(`/api/v1/documents/${seeded._id}/content`)
      .set(auth(memberToken))
    expect(content.status).toBe(403)
    expect(content.body.error.code).toBe('DOCUMENT_QUARANTINED')
  })

  it('supports prior-authorization subjects and png content', async () => {
    const token = await login('member@example.com')
    const pa = await request(app)
      .post('/api/v1/prior-authorizations')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send({
        coverageId: 'cov_active',
        procedureCode: 'PROC-DOC-1',
        serviceDate: '2026-06-15',
      })
    expect(pa.status).toBe(201)

    const uploaded = await request(app)
      .post('/api/v1/documents')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send(
        uploadBody({
          subjectType: 'PRIOR_AUTHORIZATION',
          subjectId: pa.body.id,
          fileName: 'scan.png',
          contentType: 'image/png',
          contentBase64: PNG_BYTES.toString('base64'),
        }),
      )

    expect(uploaded.status).toBe(201)
    expect(uploaded.body.subjectType).toBe('PRIOR_AUTHORIZATION')

    const download = await request(app)
      .get(`/api/v1/documents/${uploaded.body.id}/content`)
      .set(auth(token))
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => callback(null, Buffer.concat(chunks)))
      })
    expect(download.status).toBe(200)
    expect(download.headers['content-type']).toContain('image/png')
    expect(Buffer.compare(download.body as Buffer, PNG_BYTES)).toBe(0)
  })
})

describe('member identity documents', () => {
  it('stores and lists an identity proof on the member profile', async () => {
    const token = await login('member@example.com')

    const uploaded = await request(app)
      .post('/api/v1/documents')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send(
        uploadBody({
          subjectType: 'MEMBER_PROFILE',
          subjectId: 'mbr_test_1',
          fileName: 'aadhaar.pdf',
        }),
      )

    expect(uploaded.status).toBe(201)
    expect(uploaded.body.subjectType).toBe('MEMBER_PROFILE')
    expect(uploaded.body.subjectId).toBe('mbr_test_1')
    expect(uploaded.body.memberId).toBe('mbr_test_1')

    const list = await request(app)
      .get('/api/v1/documents?subjectType=MEMBER_PROFILE&subjectId=mbr_test_1')
      .set(auth(token))
    expect(list.status).toBe(200)
    expect(list.body.documents.map((doc: { id: string }) => doc.id)).toContain(
      uploaded.body.id,
    )
  })

  it('stores an identity proof on a covered dependent', async () => {
    const token = await login('member@example.com')

    const uploaded = await request(app)
      .post('/api/v1/documents')
      .set(auth(token))
      .set('Idempotency-Key', idemKey())
      .send(
        uploadBody({
          subjectType: 'DEPENDENT',
          subjectId: 'dep_test_1',
          fileName: 'dependent-id.png',
          contentType: 'image/png',
          contentBase64: PNG_BYTES.toString('base64'),
        }),
      )

    expect(uploaded.status).toBe(201)
    expect(uploaded.body.subjectType).toBe('DEPENDENT')
    expect(uploaded.body.subjectId).toBe('dep_test_1')
    expect(uploaded.body.memberId).toBe('mbr_test_1')
  })

  it('rejects member-subject uploads from other policyholders and staff', async () => {
    const otherToken = await login('other@example.com')
    const otherUpload = await request(app)
      .post('/api/v1/documents')
      .set(auth(otherToken))
      .set('Idempotency-Key', idemKey())
      .send(uploadBody({ subjectType: 'MEMBER_PROFILE', subjectId: 'mbr_test_1' }))
    expect(otherUpload.status).toBe(404)

    const staffToken = await login('provider@example.com')
    const staffUpload = await request(app)
      .post('/api/v1/documents')
      .set(auth(staffToken))
      .set('Idempotency-Key', idemKey())
      .send(uploadBody({ subjectType: 'MEMBER_PROFILE', subjectId: 'mbr_test_1' }))
    expect(staffUpload.status).toBe(404)
  })
})
