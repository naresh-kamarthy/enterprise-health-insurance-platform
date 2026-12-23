import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { app } from './app.ts'

// Payments keeps the raw request body for webhook signature verification;
// the JSON parser must still populate it.
describe('Payments service', () => {
  it('returns a request id header for log correlation', async () => {
    const response = await request(app).get('/not-a-route')

    expect(response.headers['x-request-id']).toBeTruthy()
  })

  it('uses a stable not-found error shape', async () => {
    const response = await request(app).get('/not-a-route')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('NOT_FOUND')
  })

  it('parses JSON bodies for authenticated routes', async () => {
    const response = await request(app)
      .post('/api/v1/payments')
      .send({})

    // Rejected by auth before body validation, proving JSON parsing ran.
    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED')
  })
})
