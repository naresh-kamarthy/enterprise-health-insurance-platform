import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Link as MuiLink,
  Stack,
  Typography,
} from '@mui/material'
import ArrowBackOutlinedIcon from '@mui/icons-material/ArrowBackOutlined'
import ArrowForwardOutlinedIcon from '@mui/icons-material/ArrowForwardOutlined'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import type { MemberAddress } from '@ehim/contracts'
import { AuthLayout } from './AuthLayout'
import { RegisterAside } from './RegisterAside'
import { register } from './api'
import { useAuthStore } from './authStore'
import { fetchMemberProfile, updateMemberProfile, uploadIdentityDocument } from '../members/api'
import { FieldLabel } from './RegisterStepper'
import { RegisterStepper } from './RegisterStepper'
import { AccountStep, AddressStep, IdentityStep, PersonalStep } from './registerSteps'
import {
  registerSchema,
  STEPS,
  type RegisterFormValues,
} from './registerForm'

export function RegisterPage() {
  const navigate = useNavigate()
  const setSession = useAuthStore((state) => state.setSession)
  const principal = useAuthStore((state) => state.principal)
  const isHydrating = useAuthStore((state) => state.isHydrating)

  const [activeStep, setActiveStep] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [onboardingError, setOnboardingError] = useState<string | null>(null)

  const {
    register: registerField,
    control,
    handleSubmit,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      displayName: '',
      email: '',
      password: '',
      confirmPassword: '',
      dateOfBirth: '',
      gender: 'UNDISCLOSED',
      phone: '',
      line1: '',
      city: '',
      state: '',
      postalCode: '',
    },
  })

  const selectedDocument = useWatch({ control, name: 'document' })
  const watchedName = useWatch({ control, name: 'displayName' })
  const watchedEmail = useWatch({ control, name: 'email' })
  const watchedPhone = useWatch({ control, name: 'phone' })

  if (isHydrating) {
    return null
  }

  if (principal) {
    return <Navigate to="/" replace />
  }

  async function completeOnboarding(values: RegisterFormValues) {
    const profile = await fetchMemberProfile()
    const address: MemberAddress = {
      line1: values.line1.trim(),
      line2: null,
      city: values.city.trim(),
      state: values.state.trim(),
      postalCode: values.postalCode.trim(),
      country: 'IN',
    }
    await updateMemberProfile({
      fullName: values.displayName.trim(),
      dateOfBirth: values.dateOfBirth,
      gender: values.gender,
      phone: values.phone.trim(),
      address,
    })
    await uploadIdentityDocument(profile.id, values.document)
  }

  async function onRegister(values: RegisterFormValues) {
    setError(null)
    setOnboardingError(null)
    try {
      const session = await register({
        email: values.email.trim(),
        password: values.password,
        displayName: values.displayName.trim(),
        dateOfBirth: values.dateOfBirth,
        gender: values.gender,
        phone: values.phone.trim(),
        address: {
          line1: values.line1.trim(),
          line2: null,
          city: values.city.trim(),
          state: values.state.trim(),
          postalCode: values.postalCode.trim(),
          country: 'IN',
        },
      })
      setSession(session)
      try {
        await completeOnboarding(values)
      } catch (onboardingErr) {
        setOnboardingError(
          `Your account was created, but saving your profile or document failed: ${(onboardingErr as Error).message}. You can finish this from your profile page.`,
        )
      }
      navigate('/verify-email', { replace: true })
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function goNext() {
    const step = STEPS[activeStep]
    const valid = await trigger(step.fields, { shouldFocus: true })
    if (valid) setActiveStep((current) => Math.min(current + 1, STEPS.length - 1))
  }

  function goBack() {
    setActiveStep((current) => Math.max(current - 1, 0))
  }

  const stepProps = { registerField, control, errors }
  const renderStep = () => {
    switch (activeStep) {
      case 0:
        return <AccountStep {...stepProps} />
      case 1:
        return <PersonalStep {...stepProps} />
      case 2:
        return <AddressStep {...stepProps} />
      default:
        return (
          <IdentityStep
            {...stepProps}
            selectedDocument={selectedDocument}
            watchedName={watchedName}
            watchedEmail={watchedEmail}
            watchedPhone={watchedPhone}
          />
        )
    }
  }

  const isLastStep = activeStep === STEPS.length - 1
  const step = STEPS[activeStep]

  return (
    <AuthLayout
      brand={<RegisterAside />}
      formMaxWidth={560}
      title="Create your account"
      subtitle="Register with your details and an identity document. Your account becomes active after email verification and approval."
      footer={
        <>
          Already registered?{' '}
          <MuiLink
            component={Link}
            to="/login"
            sx={{ fontWeight: 700, color: '#2f4ecb', textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
          >
            Sign in here
          </MuiLink>
        </>
      }
    >
      {error && (
        <Alert severity="error" sx={{ mb: 2, borderRadius: '12px', fontSize: '0.85rem' }}>
          {error}
        </Alert>
      )}
      {/* v8 ignore next 3 -- setSession redirects to '/' before this alert can render */}
      {onboardingError && (
        <Alert severity="warning" sx={{ mb: 2, borderRadius: '12px', fontSize: '0.85rem' }}>
          {onboardingError}
        </Alert>
      )}

      <RegisterStepper activeStep={activeStep} />

      <Box component="form" onSubmit={handleSubmit(onRegister)} noValidate>
        <FieldLabel>{step.title}</FieldLabel>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2, fontSize: '0.85rem', lineHeight: 1.5 }}>
          {step.description}
        </Typography>

        {renderStep()}

        <Stack direction="row" spacing={1.5} sx={{ mt: 3 }}>
          {activeStep > 0 && (
            <Button
              type="button"
              variant="outlined"
              size="large"
              onClick={goBack}
              disabled={isSubmitting}
              startIcon={<ArrowBackOutlinedIcon />}
              sx={{
                borderRadius: '12px',
                textTransform: 'none',
                fontWeight: 600,
                px: 2.5,
                borderColor: '#cbd5e1',
                color: '#475569',
              }}
            >
              Back
            </Button>
          )}
          {isLastStep ? (
            <Button
              type="submit"
              variant="contained"
              size="large"
              fullWidth
              disabled={isSubmitting}
              sx={{
                py: 1.2,
                fontWeight: 700,
                fontSize: '0.95rem',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #2f4ecb 0%, #0f766e 100%)',
                boxShadow: '0 4px 14px -3px rgba(47, 78, 203, 0.35)',
                '&:hover': {
                  background: 'linear-gradient(135deg, #243db8 0%, #115e59 100%)',
                  boxShadow: '0 6px 20px -4px rgba(47, 78, 203, 0.45)',
                },
              }}
            >
              {isSubmitting ? <CircularProgress size={22} color="inherit" /> : 'Create Account & Continue'}
            </Button>
          ) : (
            <Button
              type="button"
              variant="contained"
              size="large"
              fullWidth
              onClick={goNext}
              endIcon={<ArrowForwardOutlinedIcon />}
              sx={{
                py: 1.2,
                fontWeight: 700,
                fontSize: '0.95rem',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #2f4ecb 0%, #0f766e 100%)',
                boxShadow: '0 4px 14px -3px rgba(47, 78, 203, 0.35)',
                '&:hover': {
                  background: 'linear-gradient(135deg, #243db8 0%, #115e59 100%)',
                  boxShadow: '0 6px 20px -4px rgba(47, 78, 203, 0.45)',
                },
              }}
            >
              Continue
            </Button>
          )}
        </Stack>
      </Box>
    </AuthLayout>
  )
}
