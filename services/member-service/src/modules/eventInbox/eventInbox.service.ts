import type { MemberEvent, Principal } from '@ehim/contracts'
import { membersRepository } from '../members/index.ts'
import { eventInboxRepository } from './eventInbox.container.ts'
import type { MemberEventRecord } from './eventInbox.types.ts'

const DEFAULT_EVENT_LIMIT = 50

function toMemberEventResponse(record: MemberEventRecord): MemberEvent {
  return {
    id: record.id,
    type: record.type,
    aggregateId: record.aggregateId,
    memberId: record.memberId,
    coverageId: record.coverageId,
    occurredAt: record.occurredAt.toISOString(),
    receivedAt: record.receivedAt.toISOString(),
  }
}

export async function listMyEvents(
  principal: Principal,
  limit: number,
): Promise<MemberEvent[] | undefined> {
  const member = await membersRepository.findMemberByUserId(principal.subject)
  if (!member) return undefined
  const records = await eventInboxRepository.listEvents({
    memberId: member.id,
    limit: limit || DEFAULT_EVENT_LIMIT,
  })
  return records.map(toMemberEventResponse)
}
