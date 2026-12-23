import {
  Box,
  Button,
  Chip,
  Stack,
} from '@mui/material'
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchRenewalNotices, markRenewalNoticeRead } from './api'
import { AsyncState, RecordRow, SectionCard, StatusChip } from '@/shared/components/ui'
import { useToast } from '@/shared/components/toastContext'

function formatDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN')
}

export function RenewalNoticesPanel() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const noticesQuery = useQuery({
    queryKey: ['renewal-notices'],
    queryFn: () => fetchRenewalNotices(),
    refetchInterval: 60_000,
  })
  const markReadMutation = useMutation({
    mutationFn: markRenewalNoticeRead,
    onSuccess: () => {
      toast.success('Notice marked as read.')
      void queryClient.invalidateQueries({ queryKey: ['renewal-notices'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const notices = noticesQuery.data ?? []
  const unreadCount = notices.filter((notice) => !notice.readAt).length

  return (
    <SectionCard
      title="Renewal notices"
      subtitle="Scheduled reminders before your policies expire."
      actions={
        unreadCount > 0 ? (
          <Chip
            size="small"
            color="warning"
            label={`${unreadCount} unread`}
            sx={{ fontWeight: 700 }}
          />
        ) : undefined
      }
    >
      <AsyncState
        isPending={noticesQuery.isPending}
        isError={noticesQuery.isError}
        error={noticesQuery.error}
        isEmpty={notices.length === 0}
        emptyTitle="You have no renewal notices."
        emptyDescription="Reminders will appear here as your policies approach their renewal date."
      >
        <Box
          sx={{
            maxHeight: 380,
            overflowY: 'auto',
            pr: 0.5,
            mr: -0.5,
            '&::-webkit-scrollbar': { width: 8 },
            '&::-webkit-scrollbar-thumb': {
              bgcolor: '#d8deea',
              borderRadius: '8px',
              border: '2px solid #ffffff',
            },
            '&::-webkit-scrollbar-track': { bgcolor: 'transparent' },
          }}
        >
        <Stack spacing={1.25}>
          {notices.map((notice) => (
            <RecordRow
              key={notice.id}
              leading={
                <Box
                  sx={{
                    width: 34,
                    height: 34,
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    color: notice.readAt ? '#98a2b3' : '#b54708',
                    bgcolor: notice.readAt ? '#f8fafc' : '#fffaeb',
                    border: `1px solid ${notice.readAt ? '#e4e7ec' : '#fedf89'}`,
                  }}
                >
                  <NotificationsActiveOutlinedIcon sx={{ fontSize: 18 }} />
                </Box>
              }
              title={notice.message}
              chips={
                <>
                  <Chip
                    size="small"
                    variant="outlined"
                    color="warning"
                    label={`${notice.daysBeforeRenewal}-day reminder`}
                  />
                  {notice.readAt ? <StatusChip status="READ" /> : null}
                </>
              }
              subtitle={`Renewal date: ${formatDate(notice.renewalDate)}`}
              actions={
                notice.readAt ? undefined : (
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={markReadMutation.isPending}
                    onClick={() => markReadMutation.mutate(notice.id)}
                  >
                    Mark as read
                  </Button>
                )
              }
            />
          ))}
        </Stack>
        </Box>
      </AsyncState>
    </SectionCard>
  )
}
