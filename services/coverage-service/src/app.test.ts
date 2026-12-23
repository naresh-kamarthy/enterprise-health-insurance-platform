import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { app } from './app.ts'

describe('Coverage service', () => {
  it('returns a request id header for log correlation', async () => {
    const response = await request(app).get('/not-a-route')

    expect(response.headers['x-request-id']).toBeTruthy()
  })

  it('uses a stable not-found error shape', async () => {
    const response = await request(app).get('/not-a-route')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('NOT_FOUND')
  })
})
