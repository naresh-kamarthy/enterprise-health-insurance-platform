import type { PlatformRole } from '@ehim/contracts'
import { hashPasswordSync } from '../modules/auth/auth.passwords.ts'
import { authRepository } from '../modules/auth/index.ts'

export const testPassword = 'TestPassword123!'

type TestUserDefinition = {
  key: string
  email: string
  displayName: string
  roles: PlatformRole[]
}

const testUserDefinitions: TestUserDefinition[] = [
  { key: 'member', email: 'member@example.com', displayName: 'Test Member', roles: ['POLICYHOLDER'] },
  { key: 'provider', email: 'provider@example.com', displayName: 'Test Provider Staff', roles: ['PROVIDER_STAFF'] },
  { key: 'underwriter', email: 'underwriter@example.com', displayName: 'Test Underwriter', roles: ['UNDERWRITER'] },
  { key: 'admin', email: 'admin@example.com', displayName: 'Test Platform Admin', roles: ['PLATFORM_ADMIN'] },
]

const testUserIds = new Map<string, string>()

export function getTestUserId(key: string) {
  const id = testUserIds.get(key)
  if (!id) throw new Error(`Test user '${key}' was not created`)
  return id
}

export async function createTestUsers() {
  const passwordHash = hashPasswordSync(testPassword)

  for (const definition of testUserDefinitions) {
    const user = await authRepository.createUser({
      email: definition.email,
      passwordHash,
      displayName: definition.displayName,
      roles: definition.roles,
    })
    testUserIds.set(definition.key, user.id)
  }
}
