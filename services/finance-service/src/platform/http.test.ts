import { describe, expect, it, vi } from 'vitest'
import { errorHandler, notFoundHandler } from './http.ts'
import type { NextFunction, Request, Response } from 'express'

function mockResponse() {
  const response = {
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code
      return this
    },
    json(payload: unknown) {
      this.body = payload
      return this
    },
  }
  return response as unknown as Response & { statusCode: number; body: unknown }
}

describe('http handlers', () => {
  it('notFoundHandler returns the stable 404 shape', () => {
    const response = mockResponse()
    notFoundHandler({} as Request, response, vi.fn() as NextFunction)
    expect(response.statusCode).toBe(404)
    expect(response.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Route not found' } })
  })

  it('errorHandler logs and returns a generic 500', () => {
    const response = mockResponse()
    const error = new Error('boom')
    errorHandler(error, {} as Request, response, vi.fn() as NextFunction)
    expect(response.statusCode).toBe(500)
    expect(response.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error' },
    })
  })
})
