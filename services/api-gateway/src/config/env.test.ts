import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { envSchema } from './env.ts'

const envExamplePath = fileURLToPath(new URL('../../../../.env.example', import.meta.url))

// PORT is intentionally absent from the shared .env.example: each service
// has its own default port in src/config/env.ts.
const perServiceKeys = new Set(['PORT'])

function envExampleKeys() {
  return readFileSync(envExamplePath, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'))
    .map((line) => line.split('=')[0])
}

describe('environment configuration boundary', () => {
  it('documents every shared env var in the root .env.example', () => {
    const schemaKeys = Object.keys(envSchema.shape).filter((key) => !perServiceKeys.has(key))
    const exampleKeys = envExampleKeys()

    for (const key of schemaKeys) {
      expect(exampleKeys).toContain(key)
    }
  })
})
