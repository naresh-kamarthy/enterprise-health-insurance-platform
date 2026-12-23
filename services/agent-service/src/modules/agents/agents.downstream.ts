import { memberProfileSchema, type MemberProfile } from '@ehim/contracts'
import { env } from '../../config/env.ts'

export class DownstreamError extends Error {
  readonly service: string
  readonly status: number

  constructor(service: string, status: number) {
    super(`${service} request failed with status ${status}`)
    this.name = 'DownstreamError'
    this.service = service
    this.status = status
  }
}

interface MemberDirectory {
  getMyProfile(accessToken: string): Promise<MemberProfile | undefined>
}

export class HttpMemberDirectory implements MemberDirectory {
  async getMyProfile(accessToken: string) {
    const response = await fetch(`${env.MEMBER_SERVICE_URL}/api/v1/members/me`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(env.DOWNSTREAM_TIMEOUT_MS),
    })

    if (response.status === 404 || response.status === 403) return undefined
    if (!response.ok) throw new DownstreamError('member-service', response.status)

    const parsed = memberProfileSchema.safeParse(await response.json())
    return parsed.success ? parsed.data : undefined
  }
}
