import { afterEach, describe, expect, it, vi } from 'vitest'

const METHODS = [
  'createWorkflowRun',
  'updateWorkflowRun',
  'findWorkflowRunById',
  'listWorkflowRuns',
] as const

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('workflows container', () => {
  it('fails fast when the repository is not initialized', async () => {
    vi.resetModules()
    const { workflowRepository } = await import('./workflows.container.ts')
    const repo = workflowRepository as unknown as Record<string, () => unknown>
    for (const method of METHODS) {
      expect(() => repo[method]()).toThrow(/not been initialized/)
    }
  })

  it('initWorkflowRepository requires MONGODB_URI', async () => {
    const original = process.env.MONGODB_URI
    delete process.env.MONGODB_URI
    vi.resetModules()
    try {
      const { initWorkflowRepository } = await import('./workflows.container.ts')
      await expect(initWorkflowRepository()).rejects.toThrow('MONGODB_URI is required')
    } finally {
      if (original !== undefined) process.env.MONGODB_URI = original
    }
  })
})
