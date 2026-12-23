import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { fetchUserDirectory } from '../auth/api'
import { fetchMemberDirectory } from '../members/api'

export function shortId(id: string) {
  return id.length > 14 ? `${id.slice(0, 10)}…` : id
}

export function useUserNameById(enabled: boolean) {
  const query = useQuery({
    queryKey: ['user-directory'],
    queryFn: fetchUserDirectory,
    enabled,
  })
  return useMemo(
    () => new Map((query.data ?? []).map((user) => [user.id, user.displayName])),
    [query.data],
  )
}

export function useMemberNameById(memberIds: string[]) {
  const query = useQuery({
    queryKey: ['members', 'lookup', memberIds.join(',')],
    queryFn: () => fetchMemberDirectory(memberIds),
    enabled: memberIds.length > 0,
  })
  return useMemo(
    () => new Map((query.data ?? []).map((member) => [member.id, member.fullName])),
    [query.data],
  )
}
