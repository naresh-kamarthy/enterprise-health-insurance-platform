import {
  Alert,
  Dialog,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  Stack,
} from '@mui/material'
import CloseOutlinedIcon from '@mui/icons-material/CloseOutlined'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Suspense, useState } from 'react'
import type { MemberDirectoryEntry, Quote } from '@ehim/contracts'
import { useAuthStore } from '../auth/authStore'
import { fetchMyAgentAssignment, getMyAgent } from '../agents/api'
import {
  fetchMemberDependentsById,
  fetchMemberDirectory,
  fetchMemberProfileById,
} from '../members/api'
import { AppShell } from '@/app/shell/AppShell'
import { AsyncState } from '@/shared/components/ui'
import { hasAnyRole, SELF_COVERAGE_ROLES } from '@/app/shell/navigation'
import { useToast } from '@/shared/components/toastContext'
import { lazyNamed } from '@/shared/lib/lazyNamed'
import {
  createQuote,
  fetchActiveProducts,
  fetchMyDependents,
  fetchMyProfile,
  fetchQuote,
  fetchQuotes,
} from './api'
import type { QuoteComposerSubmit } from './QuoteComposer'

// The composer form, result card (with consent dialog), and history list are
// the heavy interactive parts — load each only when its section renders.
const QuoteComposer = lazyNamed<{
  subtitle?: string
  products: Awaited<ReturnType<typeof fetchActiveProducts>>
  memberOptions: { ref: string; label: string }[]
  isAgent: boolean
  quoteMember: MemberDirectoryEntry | null
  onQuoteMemberChange: (member: MemberDirectoryEntry | null) => void
  agentMembers: MemberDirectoryEntry[]
  agentMembersLoading: boolean
  agentHasNoMembers: boolean
  onSubmit: (values: QuoteComposerSubmit) => void
  isPending: boolean
}>(() => import('./QuoteComposer'), 'QuoteComposer')
const QuoteResultCard = lazyNamed<{
  quote: Quote
  productName: string
  canEnroll: boolean
}>(() => import('./QuoteResultCard'), 'QuoteResultCard')
const QuoteHistoryCard = lazyNamed<{
  quotes: Quote[]
  isPending: boolean
  isError: boolean
  error: unknown
  isAdmin: boolean
  subtitle?: string
  ownAgentName?: string
  filterable?: boolean
  productLabel: (quote: Quote) => string
  memberLabel: (quote: Quote) => string
  viewQuoteId: string | null
  onSelect: (quoteId: string) => void
}>(() => import('./QuoteHistoryCard'), 'QuoteHistoryCard')

export function QuotePage() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const principal = useAuthStore((state) => state.principal)
  const isSelfMember = hasAnyRole(principal, SELF_COVERAGE_ROLES)
  const isAgent = hasAnyRole(principal, ['AGENT'])
  const isAdmin = hasAnyRole(principal, ['PLATFORM_ADMIN'])
  const isPendingAccount =
    principal?.accountStatus === 'PENDING' || principal?.accountStatus === 'REJECTED'

  const productsQuery = useQuery({ queryKey: ['products', 'active'], queryFn: fetchActiveProducts })
  const agentQuery = useQuery({
    queryKey: ['agents', 'me'],
    queryFn: getMyAgent,
    enabled: isAgent && !isPendingAccount,
  })
  const agent = agentQuery.data
  const assignmentQuery = useQuery({
    queryKey: ['agents', 'assignment', 'me'],
    queryFn: fetchMyAgentAssignment,
    enabled: isSelfMember && !isAgent && !isPendingAccount,
  })
  const assignedAgent = assignmentQuery.data?.agent ?? null
  const assignedMemberIds = agent?.assignedMemberIds ?? []
  const agentMembersQuery = useQuery({
    queryKey: ['members', 'directory', assignedMemberIds.join(',')],
    queryFn: () => fetchMemberDirectory(assignedMemberIds),
    enabled: isAgent && !isPendingAccount && assignedMemberIds.length > 0,
  })
  const [quoteMember, setQuoteMember] = useState<MemberDirectoryEntry | null>(null)
  const [viewQuoteId, setViewQuoteId] = useState<string | null>(null)
  const quoteDetailQuery = useQuery({
    queryKey: ['quotes', 'detail', viewQuoteId],
    queryFn: () => fetchQuote(viewQuoteId as string),
    enabled: Boolean(viewQuoteId),
  })
  const quoteMemberId = quoteMember?.id ?? ''
  const quoteMemberProfileQuery = useQuery({
    queryKey: ['members', 'profile', quoteMemberId],
    queryFn: () => fetchMemberProfileById(quoteMemberId),
    enabled: isAgent && Boolean(quoteMemberId),
  })
  const quoteMemberDependentsQuery = useQuery({
    queryKey: ['members', 'dependents', quoteMemberId],
    queryFn: () => fetchMemberDependentsById(quoteMemberId),
    enabled: isAgent && Boolean(quoteMemberId),
  })
  const profileQuery = useQuery({
    queryKey: ['members', 'me'],
    queryFn: fetchMyProfile,
    enabled: isSelfMember && !isPendingAccount,
  })
  const dependentsQuery = useQuery({
    queryKey: ['members', 'me', 'dependents'],
    queryFn: fetchMyDependents,
    enabled: isSelfMember && !isPendingAccount,
  })
  const quotesQuery = useQuery({
    queryKey: ['quotes'],
    queryFn: fetchQuotes,
    enabled: (isSelfMember || isAgent || isAdmin) && !isPendingAccount,
  })

  const createMutation = useMutation({
    mutationFn: createQuote,
    onSuccess: (quote) => {
      toast.success(`Quote ${quote.id} generated.`)
      setViewQuoteId(quote.id)
      void queryClient.invalidateQueries({ queryKey: ['quotes'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const products = productsQuery.data ?? []
  const productById = new Map(products.map((product) => [product.id, product]))
  const quoteProductLabel = (quote: Quote) => {
    const product = productById.get(quote.productId)
    return product ? `${product.name} (${product.code})` : quote.productId
  }
  const quoteMemberLabel = (quote: Quote) => {
    const primary =
      quote.members.find((member) => member.relationship === 'SELF') ?? quote.members[0]
    if (!primary) return ''
    const others = quote.members.length - 1
    return others > 0 ? `${primary.fullName} +${others}` : primary.fullName
  }
  const dependents = dependentsQuery.data ?? []
  const memberOptions = isAgent
    ? [
        {
          ref: 'self',
          label: `${quoteMemberProfileQuery.data?.fullName ?? 'Primary member'} (primary)`,
        },
        ...(quoteMemberDependentsQuery.data ?? []).map((dependent) => ({
          ref: dependent.id,
          label: `${dependent.fullName} (${dependent.relationship.toLowerCase()})`,
        })),
      ]
    : [
        { ref: 'self', label: `${profileQuery.data?.fullName ?? 'Primary member'} (self)` },
        ...dependents.map((dependent) => ({
          ref: dependent.id,
          label: `${dependent.fullName} (${dependent.relationship.toLowerCase()})`,
        })),
      ]
  // Policyholders must be assigned to an agent before they can create quotes;
  // agents quote on behalf of their assigned members as before.
  const canBindQuote = isSelfMember
    ? isAgent || Boolean(assignedAgent)
    : isAgent && Boolean(agent)
  const showQuoteComposer = !(isAdmin && !isSelfMember && !isAgent)

  const detailQuote = quoteDetailQuery.data

  const historyCard = isSelfMember || isAgent || isAdmin ? (
    <Suspense fallback={null}>
      <QuoteHistoryCard
        quotes={quotesQuery.data ?? []}
        isPending={quotesQuery.isPending}
        isError={quotesQuery.isError}
        error={quotesQuery.error}
        isAdmin={isAdmin}
        {...(isAgent
          ? {
              subtitle: 'Quotes you have generated for your assigned members.',
              ownAgentName: agent?.fullName,
              filterable: true,
            }
          : {})}
        productLabel={quoteProductLabel}
        memberLabel={quoteMemberLabel}
        viewQuoteId={viewQuoteId}
        onSelect={setViewQuoteId}
      />
    </Suspense>
  ) : null

  if (isPendingAccount) {
    return (
      <AppShell>
        <Grid container spacing={3} sx={{ pt: { xs: 2, md: 3 } }}>
          <Grid size={{ xs: 12 }}>
            <Alert severity="info">
              Your account is pending approval. You can browse plans now — creating and
              binding quotes unlocks once your account is activated.
            </Alert>
          </Grid>
        </Grid>
      </AppShell>
    )
  }

  return (
    <AppShell>
      <Grid container spacing={3} sx={{ pt: { xs: 2, md: 3 } }}>
        {showQuoteComposer ? (
        <Grid size={{ xs: 12, md: 5 }}>
          <Stack spacing={3}>
            {canBindQuote ? (
              <Suspense fallback={null}>
                <QuoteComposer
                  {...(isAgent && agent
                    ? { subtitle: `Quoted as ${agent.fullName}` }
                    : assignedAgent
                      ? { subtitle: `Your agent: ${assignedAgent.fullName}` }
                      : {})}
                  products={products}
                  memberOptions={memberOptions}
                  isAgent={isAgent}
                  quoteMember={quoteMember}
                  onQuoteMemberChange={setQuoteMember}
                  agentMembers={agentMembersQuery.data ?? []}
                  agentMembersLoading={agentMembersQuery.isFetching}
                  agentHasNoMembers={assignedMemberIds.length === 0}
                  onSubmit={(values) =>
                    createMutation.mutate({
                      productId: values.productId,
                      planVersionId: values.planVersionId,
                      memberRefs: values.memberRefs,
                      ...(isAgent && agent && quoteMemberId
                        ? { memberId: quoteMemberId, agentId: agent.id }
                        : {}),
                    })
                  }
                  isPending={createMutation.isPending}
                />
              </Suspense>
            ) : isSelfMember && !isAgent ? (
              assignmentQuery.isPending ? (
                <Alert severity="info">Checking your agent assignment…</Alert>
              ) : assignmentQuery.isError ? (
                <Alert severity="warning">
                  {(assignmentQuery.error as Error).message}
                </Alert>
              ) : (
                <Alert severity="info">
                  Your account is not linked to an agent yet. An agent must be assigned
                  to your account before you can get a quote — contact your agent or the
                  platform administrator.
                </Alert>
              )
            ) : isAgent ? (
              <Alert severity="info">
                {agentQuery.isPending
                  ? 'Loading your agent profile…'
                  : agentQuery.isError
                    ? (agentQuery.error as Error).message
                    : 'No agent profile is linked to your account — ask an administrator to register you as an agent.'}
              </Alert>
            ) : (
              <Alert severity="info">
                Member profile binding is scoped to POLICYHOLDER and AGENT accounts.
              </Alert>
            )}

          </Stack>
        </Grid>
        ) : null}

        <Grid size={{ xs: 12, md: showQuoteComposer ? 7 : 12 }}>
          {historyCard}
        </Grid>
      </Grid>

      {/* Quote detail — overlays the page so history never shifts */}
      <Dialog
        open={viewQuoteId !== null}
        onClose={() => setViewQuoteId(null)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontFamily: '"Sora", Inter, sans-serif',
            fontWeight: 800,
            color: '#101828',
          }}
        >
          Quote details
          <IconButton
            aria-label="Close quote details"
            onClick={() => setViewQuoteId(null)}
            size="small"
            sx={{ color: '#667085' }}
          >
            <CloseOutlinedIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ bgcolor: '#f8fafc' }}>
          <AsyncState
            isPending={quoteDetailQuery.isPending}
            isError={quoteDetailQuery.isError}
            error={quoteDetailQuery.error}
            isEmpty={!detailQuote}
          >
            {detailQuote && (
              <Suspense fallback={null}>
                <QuoteResultCard
                  quote={detailQuote}
                  productName={quoteProductLabel(detailQuote)}
                  canEnroll={isSelfMember}
                />
              </Suspense>
            )}
          </AsyncState>
        </DialogContent>
      </Dialog>
    </AppShell>
  )
}
