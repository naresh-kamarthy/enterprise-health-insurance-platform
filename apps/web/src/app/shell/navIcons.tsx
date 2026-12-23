import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined'
import PersonOutlineOutlinedIcon from '@mui/icons-material/PersonOutlineOutlined'
import CalculateOutlinedIcon from '@mui/icons-material/CalculateOutlined'
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined'
import MedicalServicesOutlinedIcon from '@mui/icons-material/MedicalServicesOutlined'
import LocalHospitalOutlinedIcon from '@mui/icons-material/LocalHospitalOutlined'
import PolicyOutlinedIcon from '@mui/icons-material/PolicyOutlined'
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined'
import PaidOutlinedIcon from '@mui/icons-material/PaidOutlined'
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined'
import FactCheckOutlinedIcon from '@mui/icons-material/FactCheckOutlined'
import AccountTreeOutlinedIcon from '@mui/icons-material/AccountTreeOutlined'
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined'
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined'
import GavelOutlinedIcon from '@mui/icons-material/GavelOutlined'
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined'
import type { NavIconKey } from './navigation'

export function renderNavIcon(iconKey: NavIconKey) {
  switch (iconKey) {
    case 'dashboard':
      return <DashboardOutlinedIcon fontSize="small" />
    case 'profile':
      return <PersonOutlineOutlinedIcon fontSize="small" />
    case 'quotes':
      return <CalculateOutlinedIcon fontSize="small" />
    case 'coverage':
      return <VerifiedUserOutlinedIcon fontSize="small" />
    case 'claims':
      return <ReceiptLongOutlinedIcon fontSize="small" />
    case 'products':
      return <MedicalServicesOutlinedIcon fontSize="small" />
    case 'providers':
      return <LocalHospitalOutlinedIcon fontSize="small" />
    case 'audit':
      return <PolicyOutlinedIcon fontSize="small" />
    case 'finance':
      return <PaidOutlinedIcon fontSize="small" />
    case 'investigations':
      return <FactCheckOutlinedIcon fontSize="small" />
    case 'automations':
      return <AccountTreeOutlinedIcon fontSize="small" />
    case 'underwriting':
      return <GavelOutlinedIcon fontSize="small" />
    case 'agents':
      return <GroupsOutlinedIcon fontSize="small" />
    case 'payments':
      return <AccountBalanceWalletOutlinedIcon fontSize="small" />
    case 'users':
      return <ManageAccountsOutlinedIcon fontSize="small" />
    case 'security':
      return <ShieldOutlinedIcon fontSize="small" />
  }
}
