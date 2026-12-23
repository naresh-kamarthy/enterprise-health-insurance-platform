import { Alert, Tab, Tabs, Typography } from '@mui/material'
import { Suspense, useState } from 'react'
import { useAuthStore } from '../auth/authStore'
import { AppShell } from '@/app/shell/AppShell'
import { hasAnyRole } from '@/app/shell/navigation'
import { lazyNamed } from '@/shared/lib/lazyNamed'
import { SectionCard } from '@/shared/components/ui'

const FINANCE_VIEW_ROLES = ['PLATFORM_ADMIN'] as const
const RULE_MANAGE_ROLES = ['PLATFORM_ADMIN'] as const

// Each tab body is its own async chunk — the finance route shell stays small
// and only the active panel's code (forms, tables, report engine) is fetched.
const RulesPanel = lazyNamed<{ canManage: boolean }>(
  () => import('./panels/RulesPanel'),
  'RulesPanel',
)
const LedgerPanel = lazyNamed(
  () => import('./panels/LedgerPanel'),
  'LedgerPanel',
)
const ReportsPanel = lazyNamed(
  () => import('./panels/ReportsPanel'),
  'ReportsPanel',
)
const ExportsPanel = lazyNamed(
  () => import('./panels/ExportsPanel'),
  'ExportsPanel',
)

function PanelFallback() {
  return (
    <SectionCard title="Loading…">
      <Typography variant="body2" color="text.secondary">
        Loading panel…
      </Typography>
    </SectionCard>
  )
}

export function FinancePage() {
  const principal = useAuthStore((state) => state.principal)
  const canView = hasAnyRole(principal, FINANCE_VIEW_ROLES)
  const canManage = hasAnyRole(principal, RULE_MANAGE_ROLES)
  const [tab, setTab] = useState(0)

  if (!canView) {
    return (
      <AppShell title="Finance & commissions" subtitle="Restricted workspace.">
        <Alert severity="warning">
          Your role does not have access to finance operations. Contact a platform administrator.
        </Alert>
      </AppShell>
    )
  }

  return (
    <AppShell>
      <Tabs
        value={tab}
        onChange={(_e, value: number) => setTab(value)}
        sx={{ mb: 2, pt: { xs: 2, md: 3 } }}
      >
        <Tab label="Commission rules" />
        <Tab label="Commission ledger" />
        <Tab label="Reports" />
        <Tab label="Export history" />
      </Tabs>
      <Suspense fallback={<PanelFallback />}>
        {tab === 0 ? <RulesPanel canManage={canManage} /> : null}
        {tab === 1 ? <LedgerPanel /> : null}
        {tab === 2 ? <ReportsPanel /> : null}
        {tab === 3 ? <ExportsPanel /> : null}
      </Suspense>
    </AppShell>
  )
}
