import { createTheme, alpha } from '@mui/material/styles'

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#2f4ecb',
      light: '#6375e8',
      dark: '#1e318f',
      contrastText: '#ffffff',
    },
    secondary: {
      main: '#0f766e',
      light: '#14b8a6',
      dark: '#115e59',
      contrastText: '#ffffff',
    },
    success: {
      main: '#10b981',
      light: '#d1fae5',
      dark: '#047857',
      contrastText: '#ffffff',
    },
    warning: {
      main: '#f59e0b',
      light: '#fef3c7',
      dark: '#b45309',
      contrastText: '#1f2937',
    },
    error: {
      main: '#ef4444',
      light: '#fee2e2',
      dark: '#b91c1c',
      contrastText: '#ffffff',
    },
    info: {
      main: '#0284c7',
      light: '#e0f2fe',
      dark: '#0369a1',
      contrastText: '#ffffff',
    },
    background: {
      default: '#f4f6fa',
      paper: '#ffffff',
    },
    text: {
      primary: '#101828',
      secondary: '#5f6b7a',
    },
    divider: '#e7eaf1',
  },
  typography: {
    fontFamily: [
      'Inter',
      '-apple-system',
      'BlinkMacSystemFont',
      '"Segoe UI"',
      'Roboto',
      '"Helvetica Neue"',
      'Arial',
      'sans-serif',
    ].join(','),
    h4: {
      fontFamily: '"Sora", Inter, sans-serif',
      fontWeight: 700,
      letterSpacing: '-0.035em',
      color: '#101828',
    },
    h5: {
      fontFamily: '"Sora", Inter, sans-serif',
      fontWeight: 700,
      letterSpacing: '-0.03em',
      color: '#101828',
    },
    h6: {
      fontWeight: 600,
      letterSpacing: '-0.01em',
      color: '#0f172a',
    },
    subtitle1: {
      fontWeight: 600,
      color: '#1e293b',
    },
    subtitle2: {
      fontWeight: 600,
      color: '#475569',
    },
    body1: {
      color: '#1e293b',
    },
    body2: {
      color: '#475569',
    },
    button: {
      textTransform: 'none',
      fontWeight: 600,
      letterSpacing: '0.01em',
    },
  },
  shape: {
    borderRadius: 12,
  },
  shadows: [
    'none',
    '0 1px 2px rgba(16, 24, 40, 0.05)',
    '0 1px 3px rgba(16, 24, 40, 0.07), 0 1px 2px rgba(16, 24, 40, 0.04)',
    '0 2px 6px -1px rgba(16, 24, 40, 0.08), 0 1px 3px rgba(16, 24, 40, 0.04)',
    '0 4px 10px -2px rgba(16, 24, 40, 0.09), 0 2px 5px -1px rgba(16, 24, 40, 0.04)',
    '0 6px 14px -3px rgba(16, 24, 40, 0.10), 0 3px 6px -2px rgba(16, 24, 40, 0.04)',
    '0 8px 20px -4px rgba(16, 24, 40, 0.11), 0 4px 8px -3px rgba(16, 24, 40, 0.04)',
    '0 10px 24px -5px rgba(16, 24, 40, 0.12), 0 5px 10px -4px rgba(16, 24, 40, 0.04)',
    '0 12px 28px -6px rgba(16, 24, 40, 0.13), 0 6px 12px -5px rgba(16, 24, 40, 0.04)',
    '0 14px 32px -7px rgba(16, 24, 40, 0.14), 0 7px 14px -6px rgba(16, 24, 40, 0.04)',
    '0 16px 40px -8px rgba(16, 24, 40, 0.16), 0 8px 16px -7px rgba(16, 24, 40, 0.05)',
    '0 20px 48px -10px rgba(16, 24, 40, 0.18), 0 10px 20px -9px rgba(16, 24, 40, 0.05)',
    '0 24px 56px -12px rgba(16, 24, 40, 0.20), 0 12px 24px -11px rgba(16, 24, 40, 0.06)',
    '0 28px 64px -14px rgba(16, 24, 40, 0.22), 0 14px 28px -13px rgba(16, 24, 40, 0.06)',
    '0 32px 72px -16px rgba(16, 24, 40, 0.24), 0 16px 32px -15px rgba(16, 24, 40, 0.07)',
    '0 36px 80px -18px rgba(16, 24, 40, 0.26), 0 18px 36px -17px rgba(16, 24, 40, 0.08)',
    '0 40px 90px -20px rgba(16, 24, 40, 0.28), 0 20px 40px -19px rgba(16, 24, 40, 0.09)',
    '0 44px 100px -22px rgba(16, 24, 40, 0.30), 0 22px 44px -21px rgba(16, 24, 40, 0.10)',
    '0 48px 110px -24px rgba(16, 24, 40, 0.32), 0 24px 48px -23px rgba(16, 24, 40, 0.11)',
    '0 52px 120px -26px rgba(16, 24, 40, 0.34), 0 26px 52px -25px rgba(16, 24, 40, 0.12)',
    '0 56px 130px -28px rgba(16, 24, 40, 0.36), 0 28px 56px -27px rgba(16, 24, 40, 0.13)',
    '0 60px 140px -30px rgba(16, 24, 40, 0.38), 0 30px 60px -29px rgba(16, 24, 40, 0.14)',
    '0 64px 150px -32px rgba(16, 24, 40, 0.40), 0 32px 64px -31px rgba(16, 24, 40, 0.15)',
    '0 68px 160px -34px rgba(16, 24, 40, 0.42), 0 34px 68px -33px rgba(16, 24, 40, 0.16)',
    '0 72px 170px -36px rgba(16, 24, 40, 0.44), 0 36px 72px -35px rgba(16, 24, 40, 0.17)',
  ],
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: {
          backgroundColor: '#f4f6fa',
          scrollBehavior: 'smooth',
        },
        body: {
          fontFeatureSettings: '"cv02", "cv03", "cv04", "cv11"',
          textRendering: 'optimizeLegibility',
        },
        'a': {
          color: 'inherit',
          textDecoration: 'none',
        },
        '::selection': {
          backgroundColor: alpha('#2f4ecb', 0.16),
        },
        '.ehim-page-enter': {
          animation: 'ehimPageEnter 320ms cubic-bezier(0.22, 1, 0.36, 1) both',
        },
        '@keyframes ehimPageEnter': {
          from: { opacity: 0, transform: 'translateY(8px)' },
          to: { opacity: 1, transform: 'translateY(0)' },
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 10,
          padding: '8px 18px',
          fontWeight: 600,
          letterSpacing: '0.005em',
          boxShadow: 'none',
          transition: 'background-color 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease',
          '&:hover': {
            boxShadow: '0 8px 18px -10px rgba(16, 24, 40, 0.35)',
          },
          '&:active': {
            transform: 'translateY(1px)',
          },
          '&.Mui-focusVisible': {
            outline: '2px solid #2f4ecb',
            outlineOffset: 2,
          },
        },
        sizeSmall: {
          padding: '5px 14px',
          fontSize: '0.82rem',
        },
        sizeMedium: {
          padding: '8px 20px',
        },
        sizeLarge: {
          padding: '12px 26px',
          fontSize: '0.95rem',
        },
        outlined: {
          borderColor: '#d0d5dd',
          color: '#344054',
          backgroundColor: '#ffffff',
          '&:hover': {
            borderColor: '#98a2b3',
            backgroundColor: '#f8fafc',
          },
        },
        text: {
          color: '#475569',
          '&:hover': {
            backgroundColor: alpha('#2f4ecb', 0.06),
          },
        },
      },
      variants: [
        {
          props: { variant: 'contained', color: 'primary' },
          style: {
            background: 'linear-gradient(135deg, #2f4ecb 0%, #1e318f 100%)',
            boxShadow: '0 10px 24px -14px rgba(47, 78, 203, 0.75)',
            '&:hover': {
              background: 'linear-gradient(135deg, #243db8 0%, #17286f 100%)',
              boxShadow: '0 14px 28px -14px rgba(47, 78, 203, 0.85)',
            },
            '&.Mui-disabled': {
              background: '#c7d0e8',
              color: '#ffffff',
              boxShadow: 'none',
            },
          },
        },
      ],
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          color: '#475569',
          borderRadius: 8,
          transition: 'background-color 0.15s ease, color 0.15s ease',
          '&:hover': {
            backgroundColor: alpha('#2f4ecb', 0.06),
            color: '#2f4ecb',
          },
        },
      },
    },
    MuiMenu: {
      styleOverrides: {
        paper: {
          borderRadius: 14,
          border: '1px solid #e7eaf1',
          boxShadow: '0 18px 44px -18px rgba(16, 24, 40, 0.28), 0 6px 14px -10px rgba(16, 24, 40, 0.16)',
          marginTop: 6,
        },
        list: {
          padding: '6px',
        },
      },
    },
    MuiMenuItem: {
      styleOverrides: {
        root: {
          borderRadius: 7,
          fontSize: '0.875rem',
          color: '#1e293b',
          '&:hover': {
            backgroundColor: alpha('#2f4ecb', 0.05),
          },
          '&.Mui-selected': {
            backgroundColor: alpha('#2f4ecb', 0.08),
            color: '#2f4ecb',
            fontWeight: 600,
            '&:hover': {
              backgroundColor: alpha('#2f4ecb', 0.12),
            },
          },
        },
      },
    },
    MuiSelect: {
      styleOverrides: {
        icon: {
          color: '#94a3b8',
        },
        select: {
          '&:focus': {
            backgroundColor: 'transparent',
          },
        },
      },
    },
    MuiCheckbox: {
      styleOverrides: {
        root: {
          color: '#94a3b8',
          padding: '6px',
          '&.Mui-checked': {
            color: '#2f4ecb',
          },
        },
      },
    },
    MuiRadio: {
      styleOverrides: {
        root: {
          color: '#94a3b8',
          padding: '6px',
          '&.Mui-checked': {
            color: '#2f4ecb',
          },
        },
      },
    },
    MuiFormControlLabel: {
      styleOverrides: {
        label: {
          fontSize: '0.875rem',
          color: '#334155',
        },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: {
          borderRadius: 12,
          fontSize: '0.86rem',
        },
        standard: {
          border: '1px solid',
        },
        action: {
          paddingTop: 0,
          alignItems: 'center',
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 16,
          borderColor: '#e7eaf1',
          boxShadow: '0 1px 2px rgba(16, 24, 40, 0.04), 0 1px 3px rgba(16, 24, 40, 0.03)',
          transition: 'box-shadow 0.22s ease, border-color 0.22s ease, transform 0.22s ease',
          '&:hover': {
            borderColor: '#d8deea',
            boxShadow: '0 12px 30px -18px rgba(16, 24, 40, 0.18), 0 2px 6px -4px rgba(16, 24, 40, 0.06)',
          },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          borderRadius: 999,
          fontWeight: 600,
          fontSize: '0.75rem',
          letterSpacing: '0.005em',
        },
        sizeSmall: {
          height: 24,
          fontSize: '0.72rem',
        },
        sizeMedium: {
          height: 30,
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 10,
          backgroundColor: '#ffffff',
          transition: 'border-color 0.16s ease, box-shadow 0.16s ease, background-color 0.16s ease',
          '& .MuiOutlinedInput-notchedOutline': {
            borderColor: '#d0d5dd',
          },
          '&:hover .MuiOutlinedInput-notchedOutline': {
            borderColor: '#98a2b3',
          },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
            borderColor: '#2f4ecb',
            borderWidth: 2,
          },
          '&.Mui-focused': {
            boxShadow: '0 0 0 4px rgba(47, 78, 203, 0.10)',
          },
          '&.Mui-disabled': {
            backgroundColor: '#f8fafc',
          },
          '& .MuiInputBase-inputSizeSmall': {
            padding: '8.5px 12px',
            fontSize: '0.875rem',
          },
        },
        input: {
          color: '#101828',
          '&::placeholder': {
            color: '#98a2b3',
            opacity: 1,
          },
        },
      },
    },
    MuiInputLabel: {
      styleOverrides: {
        root: {
          color: '#667085',
          fontSize: '0.875rem',
          fontWeight: 500,
          '&.Mui-focused': {
            color: '#2f4ecb',
          },
          '&.Mui-error': {
            color: '#ef4444',
          },
        },
        sizeSmall: {
          fontSize: '0.82rem',
        },
      },
    },
    MuiInputBase: {
      styleOverrides: {
        input: {
          color: '#0f172a',
        },
      },
    },
    MuiFormHelperText: {
      styleOverrides: {
        root: {
          color: '#64748b',
          fontSize: '0.75rem',
          marginLeft: 0,
          marginRight: 0,
        },
      },
    },
    MuiFilledInput: {
      styleOverrides: {
        root: {
          backgroundColor: '#f8fafc',
          '&:hover': {
            backgroundColor: '#f1f5f9',
          },
          '&.Mui-focused': {
            backgroundColor: '#ffffff',
          },
        },
      },
    },
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundColor: '#ffffff',
          color: '#0f172a',
          boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
          borderBottom: '1px solid #e2e8f0',
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
      },
    },
    MuiTableHead: {
      styleOverrides: {
        root: {
          '& .MuiTableCell-head': {
            fontWeight: 700,
            fontSize: '0.7rem',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: '#667085',
            backgroundColor: '#f8fafc',
            borderBottom: '1px solid #e7eaf1',
            whiteSpace: 'nowrap',
          },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          borderColor: '#eef1f6',
          padding: '12px 16px',
          color: '#344054',
        },
        sizeSmall: {
          padding: '9px 14px',
        },
      },
    },
    MuiTableBody: {
      styleOverrides: {
        root: {
          '& .MuiTableRow-root:hover .MuiTableCell-root': {
            backgroundColor: '#f8fafc',
          },
        },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          transition: 'background-color 0.15s ease',
          '&:last-child .MuiTableCell-root': {
            borderBottom: 0,
          },
        },
      },
    },
    MuiTabs: {
      styleOverrides: {
        indicator: {
          height: 3,
          borderRadius: '3px 3px 0 0',
          background: 'linear-gradient(90deg, #2f4ecb, #0f766e)',
        },
        root: {
          '& .MuiTabs-flexContainer': {
            gap: '4px',
          },
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          minHeight: 44,
          fontSize: '0.85rem',
          color: '#64748b',
          borderRadius: '8px 8px 0 0',
          '&.Mui-selected': {
            color: '#2f4ecb',
          },
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: 16,
          boxShadow: '0 24px 64px -16px rgba(15, 23, 42, 0.28), 0 8px 20px -8px rgba(15, 23, 42, 0.12)',
          border: '1px solid #e6eaf2',
        },
      },
    },
    MuiDialogTitle: {
      styleOverrides: {
        root: {
          fontWeight: 700,
          letterSpacing: '-0.01em',
          padding: '20px 24px 8px',
        },
      },
    },
    MuiDialogContent: {
      styleOverrides: {
        root: {
          padding: '8px 24px 16px',
        },
      },
    },
    MuiTooltip: {
      styleOverrides: {
        tooltip: {
          backgroundColor: '#101828',
          fontSize: '0.75rem',
          fontWeight: 500,
          borderRadius: 8,
          padding: '7px 11px',
          boxShadow: '0 8px 20px -8px rgba(16, 24, 40, 0.35)',
        },
        arrow: {
          color: '#101828',
        },
      },
    },
    MuiList: {
      styleOverrides: {
        root: {
          padding: '4px 0',
        },
      },
    },
    MuiListItem: {
      styleOverrides: {
        root: {
          paddingLeft: 8,
          paddingRight: 8,
          borderRadius: 12,
          transition: 'background-color 0.16s ease',
        },
        divider: {
          borderColor: '#eef1f6',
        },
      },
    },
    MuiListItemButton: {
      styleOverrides: {
        root: {
          borderRadius: 10,
          transition: 'background-color 0.16s ease, color 0.16s ease, box-shadow 0.16s ease',
          '&.Mui-selected': {
            backgroundColor: alpha('#2f4ecb', 0.08),
            color: '#1e318f',
            '&:hover': {
              backgroundColor: alpha('#2f4ecb', 0.12),
            },
          },
        },
      },
    },
    MuiListItemText: {
      styleOverrides: {
        primary: {
          fontWeight: 600,
          color: '#101828',
        },
        secondary: {
          color: '#667085',
          fontSize: '0.8rem',
          lineHeight: 1.45,
        },
      },
    },
    MuiDivider: {
      styleOverrides: {
        root: {
          borderColor: '#e7eaf1',
        },
      },
    },
    MuiDialogActions: {
      styleOverrides: {
        root: {
          padding: '12px 24px 20px',
          gap: 8,
        },
      },
    },
    MuiSnackbar: {
      styleOverrides: {
        root: {
          '& .MuiAlert-root': {
            borderRadius: 12,
            boxShadow: '0 18px 40px -18px rgba(16, 24, 40, 0.35)',
          },
        },
      },
    },
    MuiSkeleton: {
      styleOverrides: {
        root: {
          borderRadius: 8,
        },
      },
    },
  },
})
