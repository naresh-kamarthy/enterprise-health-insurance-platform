import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined'
import CategoryOutlinedIcon from '@mui/icons-material/CategoryOutlined'
import FactCheckOutlinedIcon from '@mui/icons-material/FactCheckOutlined'
import GppMaybeOutlinedIcon from '@mui/icons-material/GppMaybeOutlined'
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined'
import HealthAndSafetyOutlinedIcon from '@mui/icons-material/HealthAndSafetyOutlined'
import MedicalServicesOutlinedIcon from '@mui/icons-material/MedicalServicesOutlined'
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined'
import PendingActionsOutlinedIcon from '@mui/icons-material/PendingActionsOutlined'
import PolicyOutlinedIcon from '@mui/icons-material/PolicyOutlined'
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined'
import TravelExploreOutlinedIcon from '@mui/icons-material/TravelExploreOutlined'
import { pendingValue } from './dashboardUtils'
import type { DashboardData, KpiItem } from './dashboardData'

/** Role-scoped KPI strip — capped at six cards by the page before render. */
export function buildKpis(d: DashboardData): KpiItem[] {
  const kpis: KpiItem[] = []

  if (d.isSelf) {
    kpis.push(
      {
        label: 'Active policies',
        value: pendingValue(d.coveragesPending, String(d.activeCoverages.length)),
        hint: d.coveragesPending ? 'Syncing coverage…' : `${d.coverages.length} on file`,
        icon: <PolicyOutlinedIcon fontSize="small" />,
        tone: 'primary',
        path: '/coverage',
      },
      {
        label: 'Renewal notices',
        value: pendingValue(d.noticesPending, String(d.unreadNotices.length)),
        hint: d.unreadNotices.length > 0 ? 'Action needed before expiry' : 'All caught up',
        icon: <NotificationsActiveOutlinedIcon fontSize="small" />,
        tone: d.unreadNotices.length > 0 ? 'warning' : 'success',
        path: '/coverage',
      },
      d.canIntake
        ? {
            label: 'Claims in pipeline',
            value: pendingValue(
              d.claimsPending || d.paPending,
              String(d.openClaims.length + d.openPriorAuths.length),
            ),
            hint: `${d.openClaims.length} claims · ${d.openPriorAuths.length} authorizations`,
            icon: <MedicalServicesOutlinedIcon fontSize="small" />,
            tone: d.openClaims.length + d.openPriorAuths.length > 0 ? 'info' : 'success',
            path: '/claims',
          }
        : {
            label: 'Dependents covered',
            value: pendingValue(d.coveragesPending, String(d.activeCoverages.length)),
            hint: 'Policies you are covered under',
            icon: <HealthAndSafetyOutlinedIcon fontSize="small" />,
            tone: 'info',
            path: '/coverage',
          },
      {
        label: 'Coverage status',
        value: pendingValue(d.eligibilityPending, d.eligible ? 'Eligible' : 'Inactive'),
        hint: d.eligible ? 'Active coverage on file' : 'No active coverage found',
        icon: <HealthAndSafetyOutlinedIcon fontSize="small" />,
        tone: d.eligible ? 'success' : 'neutral',
        path: '/coverage',
      },
      {
        label: 'Pending payments',
        value: pendingValue(d.paymentsPending, String(d.pendingPayments.length)),
        hint: d.pendingPayments.length > 0 ? 'Awaiting provider confirmation' : 'No open payments',
        icon: <ReceiptLongOutlinedIcon fontSize="small" />,
        tone: d.pendingPayments.length > 0 ? 'warning' : 'success',
        path: '/payments',
      },
    )
  } else {
    if (d.canIntake) {
      kpis.push(
        {
          label: 'Claims in review',
          value: pendingValue(d.claimsPending, String(d.openClaims.length)),
          hint: 'Received or under review',
          icon: <MedicalServicesOutlinedIcon fontSize="small" />,
          tone: d.openClaims.length > 0 ? 'info' : 'success',
          path: '/claims',
        },
        {
          label: 'Authorizations pending',
          value: pendingValue(d.paPending, String(d.openPriorAuths.length)),
          hint: 'Submitted or under review',
          icon: <FactCheckOutlinedIcon fontSize="small" />,
          tone: d.openPriorAuths.length > 0 ? 'warning' : 'success',
          path: '/claims',
        },
        {
          label: 'Claims flagged',
          value: pendingValue(d.claimsPending, String(d.flaggedClaims.length)),
          hint: 'Open fraud & document signals',
          icon: <GppMaybeOutlinedIcon fontSize="small" />,
          tone: d.flaggedClaims.length > 0 ? 'warning' : 'success',
          path: '/claims',
        },
      )
    }
    if (d.canInvestigate) {
      kpis.push({
        label: 'Open investigations',
        value: pendingValue(d.investigationsPending, String(d.openInvestigations.length)),
        hint: 'Fraud & document review workload',
        icon: <TravelExploreOutlinedIcon fontSize="small" />,
        tone: d.openInvestigations.length > 0 ? 'info' : 'success',
        path: '/investigations',
      })
    }
    if (d.canUnderwrite) {
      kpis.push({
        label: 'Underwriting queue',
        value: pendingValue(d.uwPending, String(d.openUwCases.length)),
        hint: 'Awaiting or in review',
        icon: <PendingActionsOutlinedIcon fontSize="small" />,
        tone: d.openUwCases.length > 0 ? 'warning' : 'success',
        path: '/underwriting',
      })
    }
    if (d.canCoverageOps) {
      kpis.push({
        label: 'Renewals due · 30d',
        value: pendingValue(d.renewalsPending, String(d.dueRenewals.length)),
        hint: 'Policies nearing expiry',
        icon: <PolicyOutlinedIcon fontSize="small" />,
        tone: d.dueRenewals.length > 0 ? 'warning' : 'success',
        path: '/coverage',
      })
    }
    if (d.canFinance) {
      kpis.push({
        label: 'Accrued commissions',
        value: pendingValue(d.commissionsPending, String(d.accruedCommissions.length)),
        hint: 'Ledger entries awaiting payout',
        icon: <AccountBalanceWalletOutlinedIcon fontSize="small" />,
        tone: d.accruedCommissions.length > 0 ? 'info' : 'neutral',
        path: '/finance',
      })
    }
    if (d.canQuote) {
      kpis.push({
        label: 'Open quotes',
        value: pendingValue(d.quotesPending, String(d.openQuotes.length)),
        hint: 'Generated and awaiting acceptance',
        icon: <ReceiptLongOutlinedIcon fontSize="small" />,
        tone: d.openQuotes.length > 0 ? 'info' : 'neutral',
        path: '/quotes',
      })
    }
    if (d.canAdministerAgents) {
      kpis.push({
        label: 'Agents pending',
        value: pendingValue(d.agentsPending, String(d.pendingAgents.length)),
        hint: 'Awaiting activation',
        icon: <GroupOutlinedIcon fontSize="small" />,
        tone: d.pendingAgents.length > 0 ? 'warning' : 'success',
        path: '/agents',
      })
    }
    if (d.canManageProducts) {
      kpis.push({
        label: 'Draft products',
        value: pendingValue(d.productsPending, String(d.draftProducts.length)),
        hint: 'Not yet published',
        icon: <CategoryOutlinedIcon fontSize="small" />,
        tone: d.draftProducts.length > 0 ? 'info' : 'neutral',
        path: '/products',
      })
    }
    if (d.canManageProviders) {
      kpis.push({
        label: 'Providers pending',
        value: pendingValue(d.providersPending, String(d.pendingProviders.length)),
        hint: 'Awaiting approval',
        icon: <HealthAndSafetyOutlinedIcon fontSize="small" />,
        tone: d.pendingProviders.length > 0 ? 'warning' : 'success',
        path: '/providers',
      })
    }
  }

  return kpis
}
