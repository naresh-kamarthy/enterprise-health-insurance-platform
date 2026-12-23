import { loadSecretsIntoEnv } from './secrets.ts'

// Entrypoint for `node --import @ehim/security/bootstrap`: injects secrets
// into process.env before the service's env schema is parsed. Exits the
// process on failure — a service must not start with missing secrets.
try {
  await loadSecretsIntoEnv()
} catch (error) {
  // eslint-disable-next-line no-console -- runs before the logger exists
  console.error(
    JSON.stringify({
      msg: 'secrets.load_failed',
      error: error instanceof Error ? error.message : String(error),
    }),
  )
  process.exit(1)
}
