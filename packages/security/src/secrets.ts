import { readFile } from 'node:fs/promises'

/**
 * Secrets management bootstrap.
 *
 * Runs before each service parses its env schema (wired through
 * `node --import @ehim/security/bootstrap` in the dev/start scripts) and
 * populates process.env from an external secret store. Precedence:
 * variables already present in the environment always win — the secret
 * store only fills gaps, so local .env overrides never get clobbered.
 *
 * Supported sources (first match wins):
 *   SECRETS_FILE         — path to a JSON file. Accepts either a flat
 *                          {"KEY": "value"} map or an AWS Secrets Manager
 *                          GetSecretValue response ({"SecretString": "..."}).
 *   SECRETS_MANAGER_ARN  — AWS Secrets Manager ARN; the SecretString is
 *                          fetched with the default credential chain
 *                          (env vars, instance role, IRSA, ~/.aws).
 *   SECRETS_MANAGER_REGION — AWS region for the Secrets Manager call
 *                          (defaults to AWS_REGION / us-east-1).
 *
 * When none of these are set this is a no-op, so local development keeps
 * working with the plain root .env file.
 */

export type SecretsSource = 'file' | 'secrets-manager' | 'none'

function detectSource(env: NodeJS.ProcessEnv): SecretsSource {
  if (env.SECRETS_FILE) return 'file'
  if (env.SECRETS_MANAGER_ARN) return 'secrets-manager'
  return 'none'
}

function unwrapSecretString(raw: string): Record<string, string> {
  const parsed: unknown = JSON.parse(raw)
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Secret payload must be a JSON object')
  }
  const record = parsed as Record<string, unknown>
  // AWS GetSecretValue shape: {"SecretString": "{\"KEY\":\"value\"}"}
  if (typeof record.SecretString === 'string') {
    const inner: unknown = JSON.parse(record.SecretString)
    if (typeof inner !== 'object' || inner === null) {
      throw new Error('SecretString payload must be a JSON object')
    }
    return inner as Record<string, string>
  }
  return record as Record<string, string>
}

async function loadFromFile(path: string): Promise<Record<string, string>> {
  return unwrapSecretString(await readFile(path, 'utf8'))
}

async function loadFromSecretsManager(
  arn: string,
  region: string,
): Promise<Record<string, string>> {
  // Dynamic import keeps the AWS SDK out of the boot path for deployments
  // that use SECRETS_FILE or no secret store at all.
  const { SecretsManagerClient, GetSecretValueCommand } = await import(
    '@aws-sdk/client-secrets-manager'
  )
  const client = new SecretsManagerClient({ region })
  const result = await client.send(new GetSecretValueCommand({ SecretId: arn }))
  if (!result.SecretString) {
    throw new Error(`Secret ${arn} has no SecretString payload`)
  }
  return unwrapSecretString(result.SecretString)
}

/**
 * Loads secrets into process.env. Returns the number of variables injected.
 * Never logs secret values — only the source and count.
 */
export async function loadSecretsIntoEnv(
  env: NodeJS.ProcessEnv = process.env,
): Promise<number> {
  const source = detectSource(env)
  if (source === 'none') return 0

  let secrets: Record<string, string>
  if (source === 'file') {
    secrets = await loadFromFile(env.SECRETS_FILE as string)
  } else {
    const region =
      env.SECRETS_MANAGER_REGION ?? env.AWS_REGION ?? 'us-east-1'
    secrets = await loadFromSecretsManager(
      env.SECRETS_MANAGER_ARN as string,
      region,
    )
  }

  let injected = 0
  for (const [key, value] of Object.entries(secrets)) {
    if (typeof value !== 'string') continue
    if (env[key] === undefined) {
      env[key] = value
      injected += 1
    }
  }
  // eslint-disable-next-line no-console -- runs before the logger exists
  console.log(
    JSON.stringify({
      msg: 'secrets.loaded',
      source,
      injected,
      skipped: Object.keys(secrets).length - injected,
    }),
  )
  return injected
}
