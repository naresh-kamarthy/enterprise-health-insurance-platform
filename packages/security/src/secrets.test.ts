import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadSecretsIntoEnv } from './secrets.ts'

function secretFile(contents: string) {
  const dir = mkdtempSync(join(tmpdir(), 'ehim-secrets-'))
  const path = join(dir, 'secrets.json')
  writeFileSync(path, contents)
  return path
}

describe('loadSecretsIntoEnv', () => {
  it('is a no-op when no secret source is configured', async () => {
    const env: NodeJS.ProcessEnv = {}
    await expect(loadSecretsIntoEnv(env)).resolves.toBe(0)
  })

  it('injects flat JSON keys that are not already set', async () => {
    const env: NodeJS.ProcessEnv = {
      SECRETS_FILE: secretFile('{"MONGODB_URI":"mongodb://x","NEW_KEY":"v"}'),
      MONGODB_URI: 'mongodb://existing',
    }
    const injected = await loadSecretsIntoEnv(env)
    expect(injected).toBe(1)
    expect(env.NEW_KEY).toBe('v')
    // Pre-existing environment variables always win.
    expect(env.MONGODB_URI).toBe('mongodb://existing')
  })

  it('unwraps an AWS GetSecretValue SecretString payload', async () => {
    const env: NodeJS.ProcessEnv = {
      SECRETS_FILE: secretFile(
        JSON.stringify({ SecretString: JSON.stringify({ JWT_ACCESS_SECRET: 's3cr3t' }) }),
      ),
    }
    await loadSecretsIntoEnv(env)
    expect(env.JWT_ACCESS_SECRET).toBe('s3cr3t')
  })

  it('rejects non-object payloads', async () => {
    const env: NodeJS.ProcessEnv = { SECRETS_FILE: secretFile('"just-a-string"') }
    await expect(loadSecretsIntoEnv(env)).rejects.toThrow('JSON object')
  })
})
