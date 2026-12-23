import {
  Chip,
  Grid,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  Typography,
} from '@mui/material'
import ChevronRightOutlinedIcon from '@mui/icons-material/ChevronRightOutlined'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { ROLE_FLOW_SUMMARIES } from '@/app/shell/navigation'
import { useAuthStore } from '../auth/authStore'
import { AppShell } from '@/app/shell/AppShell'
import { pickGridCols } from './dashboardUtils'
import type { DashboardData } from './dashboardData'
import { buildKpis } from './dashboardKpis'
import { selectAttentionItems } from './dashboardAttention'
// recharts is heavy — each card suspends independently so the KPI strip and
// attention queue render before the chart bundle arrives.
const DonutStatusCard = lazy(() =>
  import('./dashboardCharts').then((mod) => ({ default: mod.DonutStatusCard })),
)
const FinanceTrendCard = lazy(() =>
  import('./dashboardCharts').then((mod) => ({ default: mod.FinanceTrendCard })),
)
const MonthlyVolumeCard = lazy(() =>
  import('./dashboardCharts').then((mod) => ({ default: mod.MonthlyVolumeCard })),
)
const StatusBarCard = lazy(() =>
  import('./dashboardCharts').then((mod) => ({ default: mod.StatusBarCard })),
)

function ChartCardFallback() {
  return (
    <SectionCard title="Analytics">
      <Typography variant="body2" color="text.secondary">
        Loading chart…
      </Typography>
    </SectionCard>
  )
}
import { SectionCard, StatCard, StatusChip, EmptyState } from '@/shared/components/ui'
import { LiveBadge } from '@/shared/components/LiveBadge'

/**
 * Staff operations dashboard — claims intake, coverage ops, finance,
 * underwriting, investigations, and administration. Every role sees only the
 * modules its permissions unlock; the header subtitle comes from the role's
 * flow summary so each persona gets a distinct workspace framing.
 */
export function OperationsDashboard({ d }: { d: DashboardData }) {
  const navigate = useNavigate()
  const principal = useAuthStore((state) => state.principal)

  const kpis = buildKpis(d)
  const attentionItems = selectAttentionItems(d, principal)

  // Analytics cards are collected first so the grid can size them to fill
  // the row — with fewer than three cards, xl:4 would leave dead space.
  const analyticsCards: ReactNode[] = []
  if (d.canFinance) {
    analyticsCards.push(<FinanceTrendCard key="finance-trend" enabled={d.canFinance} />)
  }
  if (d.canIntake && !d.isSelf) {
    analyticsCards.push(
      <DonutStatusCard
        key="intake-pipeline"
        title="Intake pipeline"
        subtitle="Claims & authorizations by status"
        datasets={[
          { label: 'Claims', slices: d.claimsStatusSlices },
          { label: 'Authorizations', slices: d.paStatusSlices },
        ]}
      />,
      <MonthlyVolumeCard
        key="intake-volume"
        title="Intake volume"
        subtitle="New claims & authorizations per month"
        series={[
          { label: 'Claims', color: '#2f4ecb', dates: d.claims.map((c) => c.createdAt) },
          { label: 'Authorizations', color: '#0f766e', dates: d.priorAuths.map((p) => p.createdAt) },
        ]}
      />,
    )
  }
  const investigationsCard = d.canInvestigate ? (
    <DonutStatusCard
      key="investigations"
      title="Investigations"
      subtitle="Fraud & document review workload"
      datasets={[{ label: 'Cases', slices: d.investigationStatusSlices }]}
    />
  ) : null
  if (d.canCoverageOps) {
    analyticsCards.push(
      <StatusBarCard
        key="renewal-pipeline"
        title="Renewal pipeline"
        subtitle="Policies due by month · next 90 days"
        slices={d.renewalBuckets}
      />,
    )
  }
  if (d.canViewAgents) {
    analyticsCards.push(
      <StatusBarCard
        key="agent-network"
        title="Agent network"
        subtitle="Distribution partners by status"
        slices={d.agentStatusSlices}
      />,
    )
  }
  const planCatalogueCard = d.canManageProducts ? (
    <StatusBarCard
      key="plan-catalogue"
      title="Plan catalogue"
      subtitle="Health products by lifecycle status"
      slices={d.productStatusSlices}
    />
  ) : null
  if (d.canManageProviders) {
    analyticsCards.push(
      <StatusBarCard
        key="provider-network"
        title="Provider network"
        subtitle="Care providers by status"
        slices={d.providerStatusSlices}
    />,
    )
  }

  // Dashboard shows only the most important signals: cap KPIs and charts,
  // and sort the attention queue so urgent items lead.
  const visibleKpis = kpis.slice(0, 6)
  const visibleAnalytics = analyticsCards.slice(0, 6)

  const [daypart] = useState(() => {
    const hour = new Date().getHours()
    return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  })
  const firstName = principal?.displayName?.split(' ')[0] ?? 'there'
  const primaryRole = principal?.roles[0]
  const roleSummary = primaryRole ? ROLE_FLOW_SUMMARIES[primaryRole] : undefined

  const analyticsCols = pickGridCols(Math.max(visibleAnalytics.length, 2))
  const analyticsCardSize =
    visibleAnalytics.length === 1
      ? { xs: 12 }
      : { xs: 12, md: 6, xl: 12 / analyticsCols }

  return (
    <AppShell
      title={`${daypart}, ${firstName}`}
      subtitle={
        roleSummary
          ? `${roleSummary.title} workspace — ${roleSummary.scopeNote}`
          : 'Your operational snapshot across policies, claims, and reviews — updated live.'
      }
      actions={<LiveBadge />}
    >
      <Stack spacing={2.5}>
        {/* KPI strip — three per row so larger sets wrap into two tidy rows */}
        {visibleKpis.length > 0 && (
          <Grid container spacing={2}>
            {visibleKpis.map((kpi) => (
              <Grid key={kpi.label} size={{ xs: 12, sm: 6, lg: 4 }}>
                <StatCard
                  label={kpi.label}
                  value={kpi.value}
                  hint={kpi.hint}
                  icon={kpi.icon}
                  tone={kpi.tone}
                  onClick={() => navigate(kpi.path)}
                />
              </Grid>
            ))}
          </Grid>
        )}

        {/* Analytics */}
        {visibleAnalytics.length > 0 && (
          <Grid container spacing={2}>
            {visibleAnalytics.map((card, index) => (
              <Grid key={index} size={analyticsCardSize}>
                <Suspense fallback={<ChartCardFallback />}>
                  {card}
                </Suspense>
              </Grid>
            ))}
          </Grid>
        )}

        {/* Work queue + highlighted analytics — equal-width columns */}
        <Grid container spacing={2}>
          {[
            ...(planCatalogueCard ? [planCatalogueCard] : []),
            ...(investigationsCard ? [investigationsCard] : []),
          ].map((card) => (
            <Grid
              key={card.key}
              size={{
                xs: 12,
                lg: 12 / ([planCatalogueCard, investigationsCard].filter(Boolean).length + 1),
              }}
            >
              <Suspense fallback={<ChartCardFallback />}>
                {card}
              </Suspense>
            </Grid>
          ))}
          <Grid
            size={{
              xs: 12,
              lg: 12 / ([planCatalogueCard, investigationsCard].filter(Boolean).length + 1),
            }}
          >
            <SectionCard
              title="Needs attention"
              subtitle="Aggregated work queue across every module your role can act on."
              actions={
                attentionItems.length > 0 ? (
                  <Chip
                    size="small"
                    color="warning"
                    label={`${attentionItems.length} open`}
                    sx={{ fontWeight: 700 }}
                  />
                ) : undefined
              }
            >
              {attentionItems.length === 0 ? (
                <EmptyState
                  title="Nothing needs attention right now"
                  description="New claims, renewals, and reviews will surface here the moment they arrive."
                />
              ) : (
                <List dense disablePadding>
                  {attentionItems.slice(0, 12).map((item) => (
                    <ListItemButton
                      key={item.id}
                      onClick={() => navigate(item.path)}
                      sx={{
                        borderRadius: '10px',
                        px: 1.5,
                        py: 1,
                        mb: '2px',
                        '&:hover': { bgcolor: '#f8fafc' },
                      }}
                    >
                      <ListItemText
                        primary={
                          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
                            <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>
                              {item.title}
                            </Typography>
                            <StatusChip status={item.status} />
                          </Stack>
                        }
                        secondary={
                          <Typography variant="caption" color="text.secondary" noWrap>
                            {item.detail}
                          </Typography>
                        }
                      />
                      <ChevronRightOutlinedIcon sx={{ fontSize: 18, color: '#94a3b8' }} />
                    </ListItemButton>
                  ))}
                </List>
              )}
            </SectionCard>
          </Grid>
        </Grid>
      </Stack>
    </AppShell>
  )
}
