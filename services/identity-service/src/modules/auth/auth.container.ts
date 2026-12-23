import { env } from '../../config/env.ts'
import { connectMongo } from '../../infrastructure/mongo.ts'
import { logger } from '../../platform/logger.ts'
import { MongoAuthRepository } from './auth.mongoRepository.ts'
import type {
  AuthRepository,
  CreateEmailVerificationTokenInput,
  CreatePasswordResetTokenInput,
  CreateSessionInput,
  CreateUserInput,
  ReinstateRejectedUserInput,
} from './auth.repository.ts'
import type {
  AuditEvent,
  AuditEventType,
  AuthUser,
  EmailVerificationToken,
  PasswordResetToken,
  RefreshSession,
} from './auth.types.ts'

class UninitializedAuthRepository implements AuthRepository {
  private fail(): never {
    throw new Error('Auth repository has not been initialized')
  }

  createUser(_input: CreateUserInput): Promise<AuthUser> {
    return this.fail()
  }

  reinstateRejectedUser(_userId: string, _input: ReinstateRejectedUserInput): Promise<AuthUser> {
    return this.fail()
  }

  listUsers(): Promise<AuthUser[]> {
    return this.fail()
  }

  findUserByEmail(_email: string): Promise<AuthUser | undefined> {
    return this.fail()
  }

  findUserById(_id: string): Promise<AuthUser | undefined> {
    return this.fail()
  }

  setMfaSecret(_userId: string, _secret: string): Promise<void> {
    return this.fail()
  }

  enableMfa(_userId: string): Promise<void> {
    return this.fail()
  }

  createSession(_input: CreateSessionInput): Promise<RefreshSession> {
    return this.fail()
  }

  findSessionByTokenHash(_tokenHash: string): Promise<RefreshSession | undefined> {
    return this.fail()
  }

  revokeSession(_sessionId: string): Promise<void> {
    return this.fail()
  }

  revokeSessionIfOwned(_sessionId: string, _userId: string): Promise<boolean> {
    return this.fail()
  }

  listSessionsForUser(_userId: string): Promise<RefreshSession[]> {
    return this.fail()
  }

  revokeAllUserSessions(_userId: string): Promise<void> {
    return this.fail()
  }

  createPasswordResetToken(_input: CreatePasswordResetTokenInput): Promise<PasswordResetToken> {
    return this.fail()
  }

  findActivePasswordResetToken(_tokenHash: string): Promise<PasswordResetToken | undefined> {
    return this.fail()
  }

  consumePasswordResetToken(_id: string): Promise<void> {
    return this.fail()
  }

  updateUserPassword(_userId: string, _passwordHash: string): Promise<void> {
    return this.fail()
  }

  createEmailVerificationToken(
    _input: CreateEmailVerificationTokenInput,
  ): Promise<EmailVerificationToken> {
    return this.fail()
  }

  findActiveEmailVerificationToken(_userId: string): Promise<EmailVerificationToken | undefined> {
    return this.fail()
  }

  consumeEmailVerificationToken(_id: string): Promise<void> {
    return this.fail()
  }

  incrementEmailVerificationAttempts(_id: string): Promise<void> {
    return this.fail()
  }

  markEmailVerified(_userId: string): Promise<void> {
    return this.fail()
  }

  setUserStatus(_userId: string, _status: AuthUser['status']): Promise<void> {
    return this.fail()
  }

  recordAuditEvent(_input: {
    type: AuditEventType
    subject: string | null
    metadata?: AuditEvent['metadata']
  }): Promise<void> {
    return this.fail()
  }

  listAuditEvents(): Promise<AuditEvent[]> {
    return this.fail()
  }
}

class DelegatingAuthRepository implements AuthRepository {
  private delegate: AuthRepository = new UninitializedAuthRepository()

  setDelegate(repository: AuthRepository) {
    this.delegate = repository
  }

  createUser(input: CreateUserInput) {
    return this.delegate.createUser(input)
  }

  reinstateRejectedUser(userId: string, input: ReinstateRejectedUserInput) {
    return this.delegate.reinstateRejectedUser(userId, input)
  }

  listUsers() {
    return this.delegate.listUsers()
  }

  findUserByEmail(email: string) {
    return this.delegate.findUserByEmail(email)
  }

  findUserById(id: string) {
    return this.delegate.findUserById(id)
  }

  setMfaSecret(userId: string, secret: string) {
    return this.delegate.setMfaSecret(userId, secret)
  }

  enableMfa(userId: string) {
    return this.delegate.enableMfa(userId)
  }

  createSession(input: CreateSessionInput) {
    return this.delegate.createSession(input)
  }

  findSessionByTokenHash(tokenHash: string) {
    return this.delegate.findSessionByTokenHash(tokenHash)
  }

  revokeSession(sessionId: string) {
    return this.delegate.revokeSession(sessionId)
  }

  revokeSessionIfOwned(sessionId: string, userId: string) {
    return this.delegate.revokeSessionIfOwned(sessionId, userId)
  }

  listSessionsForUser(userId: string) {
    return this.delegate.listSessionsForUser(userId)
  }

  revokeAllUserSessions(userId: string) {
    return this.delegate.revokeAllUserSessions(userId)
  }

  createPasswordResetToken(input: CreatePasswordResetTokenInput) {
    return this.delegate.createPasswordResetToken(input)
  }

  findActivePasswordResetToken(tokenHash: string) {
    return this.delegate.findActivePasswordResetToken(tokenHash)
  }

  consumePasswordResetToken(id: string) {
    return this.delegate.consumePasswordResetToken(id)
  }

  updateUserPassword(userId: string, passwordHash: string) {
    return this.delegate.updateUserPassword(userId, passwordHash)
  }

  createEmailVerificationToken(input: CreateEmailVerificationTokenInput) {
    return this.delegate.createEmailVerificationToken(input)
  }

  findActiveEmailVerificationToken(userId: string) {
    return this.delegate.findActiveEmailVerificationToken(userId)
  }

  consumeEmailVerificationToken(id: string) {
    return this.delegate.consumeEmailVerificationToken(id)
  }

  incrementEmailVerificationAttempts(id: string) {
    return this.delegate.incrementEmailVerificationAttempts(id)
  }

  markEmailVerified(userId: string) {
    return this.delegate.markEmailVerified(userId)
  }

  setUserStatus(userId: string, status: AuthUser['status']) {
    return this.delegate.setUserStatus(userId, status)
  }

  recordAuditEvent(input: {
    type: AuditEventType
    subject: string | null
    metadata?: AuditEvent['metadata']
  }) {
    return this.delegate.recordAuditEvent(input)
  }

  listAuditEvents(): Promise<AuditEvent[]> {
    return this.delegate.listAuditEvents()
  }
}

export const authRepository = new DelegatingAuthRepository()

export async function initAuthRepository() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required for the auth repository')
  }

  await connectMongo()
  authRepository.setDelegate(new MongoAuthRepository())
  logger.info('Using MongoDB auth repository')
}
