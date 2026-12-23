export type MemberEventRecord = {
  id: string
  type: string
  aggregateId: string | null
  memberId: string
  coverageId: string | null
  occurredAt: Date
  receivedAt: Date
}

export type MemberEventListFilter = {
  memberId: string
  limit: number
}
