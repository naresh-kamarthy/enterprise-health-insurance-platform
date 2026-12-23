import {
  AppBar,
  Avatar,
  Badge,
  Box,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
} from '@mui/material'
import HealthAndSafetyOutlinedIcon from '@mui/icons-material/HealthAndSafetyOutlined'
import MenuOutlinedIcon from '@mui/icons-material/MenuOutlined'
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined'
import ChevronLeftOutlinedIcon from '@mui/icons-material/ChevronLeftOutlined'
import ChevronRightOutlinedIcon from '@mui/icons-material/ChevronRightOutlined'
import KeyboardArrowDownOutlinedIcon from '@mui/icons-material/KeyboardArrowDownOutlined'
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined'
import { alpha } from '@mui/material/styles'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { fetchMe, logout, refreshSession } from '@/features/auth/api'
import { useAuthStore } from '@/features/auth/authStore'
import { queryClient } from '@/shared/lib/queryClient'
import { fetchRenewalNotices } from '@/features/coverage/api'
import { renderNavIcon } from './navIcons'
import {
  getNavItemsForPrincipal,
  hasAnyRole,
  SELF_COVERAGE_ROLES,
  type NavSection,
} from './navigation'

const SIDEBAR_WIDTH = 280
const SIDEBAR_COLLAPSED_WIDTH = 88
const CURRENT_YEAR = new Date().getFullYear()

const SIDEBAR_BG =
  'radial-gradient(120% 55% at 50% -5%, rgba(56, 189, 248, 0.14) 0%, transparent 58%),' +
  'radial-gradient(90% 45% at 100% 100%, rgba(15, 118, 110, 0.12) 0%, transparent 55%),' +
  'linear-gradient(180deg, #0b1220 0%, #101a33 58%, #0d1f2d 100%)'
const ACCENT = '#2dd4bf'
const DISPLAY_FONT = '"Sora", Inter, sans-serif'

const SECTION_LABELS: Record<NavSection, string> = {
  workspace: 'Workspace',
  operations: 'Insurance Operations',
  governance: 'Governance & Security',
}

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
      <Box
        sx={{
          width: compact ? 38 : 42,
          height: compact ? 38 : 42,
          borderRadius: '13px',
          background: 'linear-gradient(135deg, #2f4ecb 0%, #0f766e 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#ffffff',
          boxShadow: '0 12px 26px -10px rgba(47, 78, 203, 0.75), inset 0 1px 0 rgba(255,255,255,0.22)',
          flexShrink: 0,
        }}
      >
        <HealthAndSafetyOutlinedIcon sx={{ fontSize: compact ? 20 : 23 }} />
      </Box>
      {!compact && (
        <Box>
          <Typography sx={{ fontFamily: DISPLAY_FONT, fontWeight: 800, fontSize: '1.05rem', letterSpacing: '-0.03em', color: '#f8fafc', lineHeight: 1.15 }}>
            CareShield
          </Typography>
          <Typography sx={{ fontSize: '0.64rem', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#7dd3fc' }}>
            Health Insurance OS
          </Typography>
        </Box>
      )}
    </Stack>
  )
}

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title?: string
  subtitle?: string
  actions?: ReactNode
  children: ReactNode
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const principal = useAuthStore((state) => state.principal)
  const clearSession = useAuthStore((state) => state.clearSession)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [userMenuAnchor, setUserMenuAnchor] = useState<HTMLElement | null>(null)

  const accountRestricted =
    principal?.accountStatus === 'INVITED' ||
    principal?.accountStatus === 'PENDING' ||
    principal?.accountStatus === 'REJECTED'
  const canReceiveRenewalNotices = hasAnyRole(principal, SELF_COVERAGE_ROLES) && !accountRestricted
  const setSession = useAuthStore((state) => state.setSession)

  // Poll the account status while restricted so admin approve/reject
  // decisions take effect without requiring a manual re-login. The session
  // is only refreshed when the status actually changed.
  useEffect(() => {
    if (!accountRestricted) return
    const interval = window.setInterval(() => {
      void (async () => {
        try {
          const me = await fetchMe()
          if (me.accountStatus && me.accountStatus !== principal?.accountStatus) {
            const session = await refreshSession()
            if (session) setSession(session)
          }
        } catch {
          // Transient failures are ignored; the next tick retries.
        }
      })()
    }, 30_000)
    return () => window.clearInterval(interval)
  }, [accountRestricted, principal?.accountStatus, setSession])

  const unreadNoticesQuery = useQuery({
    queryKey: ['renewal-notices', 'unread-count'],
    queryFn: () => fetchRenewalNotices(true),
    enabled: canReceiveRenewalNotices,
    refetchInterval: canReceiveRenewalNotices ? 30_000 : false,
  })

  const unreadCount = canReceiveRenewalNotices ? (unreadNoticesQuery.data?.length ?? 0) : 0

  async function handleLogout() {
    await logout()
    clearSession()
    queryClient.clear()
    navigate('/login', { replace: true })
  }

  const navItems = getNavItemsForPrincipal(principal)
  const sections: NavSection[] = ['workspace', 'operations', 'governance']
  const activeNavItem = navItems.find(
    (item) =>
      location.pathname === item.path ||
      (item.path !== '/' && location.pathname.startsWith(`${item.path}/`)),
  )
  const activeSection = activeNavItem?.section

  const userInitials = principal?.displayName
    ? principal.displayName
        .split(' ')
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'U'

  function handleNavigate(path: string) {
    navigate(path)
    setMobileOpen(false)
  }

  function openUserMenu(event: MouseEvent<HTMLElement>) {
    setUserMenuAnchor(event.currentTarget)
  }

  function closeUserMenu() {
    setUserMenuAnchor(null)
  }

  const renderSidebar = (rail: boolean, showToggle = true) => (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: SIDEBAR_BG,
        color: '#dbe4f0',
        borderRight: '1px solid rgba(148, 163, 184, 0.14)',
      }}
    >
      <Box
        sx={{
          px: rail ? 1 : 2,
          pt: 2.5,
          pb: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: rail ? 'center' : 'space-between',
          gap: 1,
        }}
      >
        <Box onClick={() => handleNavigate('/')} sx={{ width: 'fit-content', cursor: 'pointer' }}>
          <BrandMark compact={rail} />
        </Box>
      </Box>

      <Box
        sx={{
          flex: 1,
          overflowY: 'auto',
          px: rail ? 0.75 : 1.25,
          pb: 1,
          scrollbarWidth: 'thin',
          scrollbarColor: 'rgba(148,163,184,0.25) transparent',
          '&::-webkit-scrollbar': { width: 6 },
          '&::-webkit-scrollbar-thumb': { bgcolor: 'rgba(148,163,184,0.22)', borderRadius: 999 },
        }}
      >
        {sections.map((section) => {
          const sectionItems = navItems.filter((item) => item.section === section)
          if (sectionItems.length === 0) return null

          return (
            <Box key={section} sx={{ mb: 2.5 }}>
              {!rail && (
                <Typography
                  variant="caption"
                  sx={{
                    px: 1.25,
                    pb: 0.8,
                    display: 'block',
                    fontWeight: 800,
                    fontSize: '0.62rem',
                    letterSpacing: '0.14em',
                    textTransform: 'uppercase',
                    color: '#64748b',
                  }}
                >
                  {SECTION_LABELS[section]}
                </Typography>
              )}
              <List dense disablePadding>
                {sectionItems.map((item) => {
                  const isActive = location.pathname === item.path
                  const badgeCount = item.showUnreadNoticesBadge ? unreadCount : 0

                  const button = (
                    <ListItemButton
                      key={item.path}
                      selected={isActive}
                      aria-label={item.label}
                      onClick={() => handleNavigate(item.path)}
                      sx={{
                        position: 'relative',
                        borderRadius: '12px',
                        mb: '4px',
                        py: rail ? 1.1 : 0.9,
                        px: rail ? 0 : 1.25,
                        justifyContent: rail ? 'center' : 'flex-start',
                        color: isActive ? '#ffffff' : '#aeb9cc',
                        bgcolor: isActive ? alpha(ACCENT, 0.13) : 'transparent',
                        border: `1px solid ${isActive ? alpha(ACCENT, 0.24) : 'transparent'}`,
                        transition: 'background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease',
                        '&::before': {
                          content: '""',
                          position: 'absolute',
                          left: rail ? 8 : 0,
                          top: '50%',
                          width: isActive ? 3 : 0,
                          height: isActive ? 22 : 0,
                          borderRadius: 999,
                          bgcolor: ACCENT,
                          transform: 'translateY(-50%)',
                          transition: 'height 0.16s ease, width 0.16s ease',
                        },
                        '&:hover': {
                          bgcolor: isActive ? alpha(ACCENT, 0.18) : 'rgba(148,163,184,0.09)',
                          color: '#f8fafc',
                        },
                        '&.Mui-selected': {
                          bgcolor: alpha(ACCENT, 0.13),
                          color: '#ffffff',
                          '&:hover': {
                            bgcolor: alpha(ACCENT, 0.18),
                          },
                        },
                      }}
                    >
                      <ListItemIcon
                        sx={{
                          minWidth: rail ? 0 : 36,
                          color: isActive ? ACCENT : '#8296b0',
                        }}
                      >
                        {badgeCount > 0 ? (
                          <Badge
                            badgeContent={rail ? undefined : badgeCount}
                            variant={rail ? 'dot' : 'standard'}
                            sx={{
                              '& .MuiBadge-badge': {
                                bgcolor: '#fb7185',
                                color: '#fff',
                                fontWeight: 800,
                                fontSize: '0.62rem',
                                ...(rail ? { right: 4, top: 4 } : {}),
                              },
                            }}
                          >
                            {renderNavIcon(item.iconKey)}
                          </Badge>
                        ) : (
                          renderNavIcon(item.iconKey)
                        )}
                      </ListItemIcon>
                      {!rail && (
                        <ListItemText
                          primary={
                            <Typography
                              variant="body2"
                              sx={{
                                fontWeight: isActive ? 750 : 550,
                                fontSize: '0.85rem',
                                color: 'inherit',
                                letterSpacing: '0.005em',
                              }}
                            >
                              {item.label}
                            </Typography>
                          }
                        />
                      )}
                    </ListItemButton>
                  )

                  return rail ? (
                    <Tooltip key={item.path} title={item.label} placement="right">
                      {button}
                    </Tooltip>
                  ) : (
                    button
                  )
                })}
              </List>
            </Box>
          )
        })}
      </Box>

      <Box sx={{ px: rail ? 1 : 1.5, pb: 1.5, pt: 1, borderTop: '1px solid rgba(148,163,184,0.14)', display: 'flex', flexDirection: 'column' }}>
        {showToggle && (
          <Tooltip title={rail ? 'Expand sidebar' : 'Collapse sidebar'} placement="right">
            <IconButton
              aria-label={rail ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setCollapsed((value) => !value)}
              sx={{
                mb: 1,
                width: 34,
                height: 34,
                alignSelf: rail ? 'center' : 'flex-end',
                display: 'flex',
                color: '#aeb9cc',
                border: '1px solid rgba(148,163,184,0.18)',
                bgcolor: 'rgba(255,255,255,0.04)',
                '&:hover': { color: '#ffffff', bgcolor: 'rgba(255,255,255,0.08)' },
              }}
            >
              {rail ? (
                <ChevronRightOutlinedIcon sx={{ fontSize: 17 }} />
              ) : (
                <ChevronLeftOutlinedIcon sx={{ fontSize: 17 }} />
              )}
            </IconButton>
          </Tooltip>
        )}

        {principal && (
          <Box
            component="button"
            type="button"
            onClick={openUserMenu}
            aria-label="Open account menu"
            sx={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: rail ? 'center' : 'flex-start',
              gap: 1.25,
              p: rail ? 0.75 : 1,
              borderRadius: '14px',
              border: '1px solid rgba(148,163,184,0.16)',
              bgcolor: 'rgba(255,255,255,0.045)',
              color: 'inherit',
              font: 'inherit',
              textAlign: 'left',
              cursor: 'pointer',
              transition: 'background-color 0.16s ease, border-color 0.16s ease',
              '&:hover': { bgcolor: 'rgba(255,255,255,0.08)', borderColor: 'rgba(148,163,184,0.28)' },
            }}
          >
            <Avatar
              sx={{
                width: 36,
                height: 36,
                fontSize: '0.74rem',
                fontWeight: 800,
                background: 'linear-gradient(135deg, #2f4ecb 0%, #0f766e 100%)',
                color: '#ffffff',
                flexShrink: 0,
              }}
            >
              {userInitials}
            </Avatar>
            {!rail && (
              <>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 700, color: '#f8fafc', lineHeight: 1.2 }} noWrap>
                    {principal.displayName}
                  </Typography>
                  <Typography variant="caption" sx={{ display: 'block', color: '#8fa0b8', fontSize: '0.68rem', lineHeight: 1.3, mt: 0.2 }} noWrap>
                    {principal.accountStatus ? `${principal.accountStatus.toLowerCase()} · ` : ''}
                    {principal.roles.join(' · ')}
                  </Typography>
                </Box>
                <KeyboardArrowDownOutlinedIcon sx={{ fontSize: 18, color: '#8fa0b8' }} />
              </>
            )}
          </Box>
        )}
      </Box>
    </Box>
  )

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', bgcolor: '#f4f6fa' }}>
      {/* Mobile Navigation Drawer */}
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: 'block', md: 'none' },
          '& .MuiDrawer-paper': { width: SIDEBAR_WIDTH, boxSizing: 'border-box', bgcolor: 'transparent' },
        }}
      >
        {renderSidebar(false, false)}
      </Drawer>

      {/* Main Layout: Persistent Sidebar + Content */}
      <Box sx={{ display: 'flex', flex: 1 }}>
        <Box
          component="nav"
          aria-label="Primary navigation"
          sx={{
            display: { xs: 'none', md: 'block' },
            width: collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_WIDTH,
            flexShrink: 0,
            alignSelf: 'flex-start',
            position: 'sticky',
            top: 0,
            height: '100vh',
            transition: 'width 0.22s ease',
          }}
        >
          {renderSidebar(collapsed)}
        </Box>

        <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          {/* Top Bar */}
          <AppBar
            position="sticky"
            elevation={0}
            sx={{
              bgcolor: 'rgba(255,255,255,0.84)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              borderBottom: '1px solid #e7eaf1',
              boxShadow: '0 1px 2px rgba(16, 24, 40, 0.04)',
            }}
          >
            <Toolbar sx={{ justifyContent: 'space-between', px: { xs: 2, md: 3 }, minHeight: { xs: 52, md: 60 }, gap: 2 }}>
              <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
                <IconButton
                  aria-label="Open navigation menu"
                  onClick={() => setMobileOpen((open) => !open)}
                  sx={{ display: { xs: 'inline-flex', md: 'none' }, color: '#344054' }}
                >
                  <MenuOutlinedIcon />
                </IconButton>
                <Box sx={{ display: { xs: 'flex', md: 'none' }, alignItems: 'center' }}>
                  <BrandMark compact />
                  <Typography sx={{ fontFamily: DISPLAY_FONT, fontWeight: 800, fontSize: '1rem', color: '#101828', ml: 1 }}>
                    CareShield
                  </Typography>
                </Box>
                <Box sx={{ display: { xs: 'none', md: 'block' }, minWidth: 0 }}>
                  <Typography variant="caption" sx={{ display: 'block', color: '#667085', fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }} noWrap>
                    {activeSection ? SECTION_LABELS[activeSection] : 'CareShield'}
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 750, color: '#101828', lineHeight: 1.2 }} noWrap>
                    {activeNavItem?.label ?? title ?? 'Workspace'}
                  </Typography>
                </Box>
              </Stack>

              {/* Account and notifications */}
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                {canReceiveRenewalNotices && (
                  <Tooltip title={unreadCount > 0 ? `${unreadCount} unread renewal notice${unreadCount === 1 ? '' : 's'}` : 'Renewal notices'}>
                    <IconButton
                      aria-label="Renewal notices"
                      onClick={() => handleNavigate('/coverage')}
                      sx={{ color: '#475467', border: '1px solid #e4e7ec', borderRadius: '10px', '&:hover': { color: '#2f4ecb', borderColor: '#c7d2fe', bgcolor: '#eef2ff' } }}
                    >
                      <Badge
                        badgeContent={unreadCount}
                        color="error"
                        sx={{ '& .MuiBadge-badge': { fontWeight: 800, fontSize: '0.62rem' } }}
                      >
                        <NotificationsActiveOutlinedIcon fontSize="small" />
                      </Badge>
                    </IconButton>
                  </Tooltip>
                )}

                {principal && (
                  <Stack
                    direction="row"
                    spacing={1}
                    onClick={openUserMenu}
                    sx={{
                      display: { xs: 'flex', md: 'none' },
                      alignItems: 'center',
                      bgcolor: '#ffffff',
                      py: '3px',
                      pl: '3px',
                      pr: 1,
                      borderRadius: '999px',
                      border: '1px solid #e4e7ec',
                      cursor: 'pointer',
                      transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                      '&:hover': { borderColor: '#c7d2fe', boxShadow: '0 6px 16px -10px rgba(47,78,203,0.45)' },
                    }}
                  >
                    <Avatar
                      sx={{
                        width: 30,
                        height: 30,
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        background: 'linear-gradient(135deg, #2f4ecb 0%, #0f766e 100%)',
                        color: '#ffffff',
                      }}
                    >
                      {userInitials}
                    </Avatar>
                    <KeyboardArrowDownOutlinedIcon sx={{ fontSize: 17, color: '#667085' }} />
                  </Stack>
                )}
              </Stack>
            </Toolbar>
          </AppBar>

          {/* Page Header — skipped entirely when a page renders its own header */}
          {(title != null || subtitle != null || actions != null) && (
          <Box sx={{ px: { xs: 2, md: 0 }, pt: { xs: 2.5, md: 3.5 }, pb: { xs: 2, md: 1 } }}>
            <Box sx={{ maxWidth: 1280, mx: 'auto', width: '100%' }}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={2}
                sx={{ justifyContent: 'space-between', alignItems: { sm: 'flex-end' }, gap: 2 }}
              >
                <Box>
                  {title && (
                    <Typography
                      variant="h4"
                      component="h1"
                      sx={{ fontFamily: DISPLAY_FONT, fontWeight: 800, color: '#101828', letterSpacing: '-0.035em', fontSize: { xs: '1.65rem', md: '2rem' }, lineHeight: 1.15 }}
                    >
                      {title}
                    </Typography>
                  )}
                  {subtitle && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, maxWidth: 760, fontSize: '0.9rem', lineHeight: 1.6 }}>
                      {subtitle}
                    </Typography>
                  )}
                </Box>
                {actions && <Box sx={{ flexShrink: 0 }}>{actions}</Box>}
              </Stack>
            </Box>
          </Box>
          )}

          {/* Main Content Area */}
          <Box
            component="main"
            className="ehim-page-enter"
            key={location.pathname}
            sx={{ flex: 1, pb: 6 }}
          >
            <Box sx={{ maxWidth: 1280, mx: 'auto', width: '100%', px: { xs: 2, md: 3 } }}>{children}</Box>
          </Box>

          {/* Subtle Footer */}
          <Box sx={{ py: 1.25, px: 3, borderTop: '1px solid #e7eaf1', bgcolor: '#fbfcfe', mt: 'auto' }}>
            <Box sx={{ maxWidth: 1280, mx: 'auto', width: '100%' }}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1 }}
              >
                <Typography variant="caption" color="text.secondary">
                  © {CURRENT_YEAR} CareShield Enterprise Health Insurance Platform
                </Typography>
              </Stack>
            </Box>
          </Box>
        </Box>
      </Box>

      <Menu
        anchorEl={userMenuAnchor}
        open={Boolean(userMenuAnchor)}
        onClose={closeUserMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { minWidth: 280, borderRadius: '14px' } } }}
      >
        {principal && (
          <Box sx={{ px: 2, py: 1.75, minWidth: 260 }}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
              <Avatar
                sx={{
                  width: 42,
                  height: 42,
                  fontWeight: 800,
                  background: 'linear-gradient(135deg, #2f4ecb 0%, #0f766e 100%)',
                  color: '#ffffff',
                }}
              >
                {userInitials}
              </Avatar>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 750, color: '#101828' }} noWrap>
                  {principal.displayName}
                </Typography>
                {principal.email && (
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }} noWrap>
                    {principal.email}
                  </Typography>
                )}
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }} noWrap>
                  {principal.roles.join(' · ')}
                </Typography>
              </Box>
            </Stack>
          </Box>
        )}
        <Divider />
        <MenuItem
          onClick={() => {
            closeUserMenu()
            void handleLogout()
          }}
          sx={{ color: '#b42318' }}
        >
          <ListItemIcon sx={{ color: 'inherit' }}>
            <LogoutOutlinedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="Sign out" />
        </MenuItem>
      </Menu>
    </Box>
  )
}
