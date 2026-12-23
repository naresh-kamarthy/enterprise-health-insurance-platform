import type { MemberEventListFilter, MemberEventRecord } from './eventInbox.types.ts'

export interface EventInboxRepository {
  insertEvent(record: MemberEventRecord): Promise<boolean>
  listEvents(filter: MemberEventListFilter): Promise<MemberEventRecord[]>
  claimProcessedEvent(eventId: string): Promise<boolean>
  releaseProcessedEvent(eventId: string): Promise<void>
}
