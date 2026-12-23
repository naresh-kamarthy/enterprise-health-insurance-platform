import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  FormControlLabel,
  Link,
  Stack,
  Typography,
} from '@mui/material'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { ConsentKind, Quote } from '@ehim/contracts'
import { enrollFromQuote } from '../coverage/api'
import { ConsentDocumentsDialog } from '../coverage/ConsentDocumentsDialog'
import { CONSENT_DOCUMENTS } from '../coverage/consentDocuments'
import { coverageTypeLabel, formatINRFromPaise } from '@/shared/lib/format'
import { SectionCard, StatusChip } from '@/shared/components/ui'
import { useToast } from '@/shared/components/toastContext'

const DISPLAY_FONT = '"Sora", Inter, sans-serif'

function PremiumRow({ label, value, strong = false, muted = false }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline', py: 0.4 }}>
      <Typography
        variant="body2"
        sx={{ color: muted ? '#98a2b3' : '#475467', fontSize: '0.83rem' }}
      >
        {label}
      </Typography>
      <Typography
        variant="body2"
        sx={{
          fontWeight: strong ? 800 : 600,
          color: strong ? '#101828' : muted ? '#98a2b3' : '#344054',
          fontFamily: strong ? DISPLAY_FONT : undefined,
          fontSize: strong ? '1.02rem' : '0.85rem',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {value}
      </Typography>
    </Stack>
  )
}

export function QuoteResultCard({
  quote,
  productName,
  canEnroll,
}: {
  quote: Quote
  productName: string
  canEnroll: boolean
}) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [consentAccepted, setConsentAccepted] = useState(false)
  const [consentDoc, setConsentDoc] = useState<ConsentKind | null>(null)
  const enrollMutation = useMutation({
    mutationFn: () => enrollFromQuote(quote.id),
    onSuccess: (coverage) => {
      toast.success(`Coverage ${coverage.id} activated`)
      void queryClient.invalidateQueries({ queryKey: ['coverages'] })
      void queryClient.invalidateQueries({ queryKey: ['coverage'] })
      void queryClient.invalidateQueries({ queryKey: ['quotes'] })
    },
    onError: (error) => toast.error((error as Error).message),
  })

  const premiumRows = [
    { label: 'Base premium', value: formatINRFromPaise(quote.premium.basePremiumPaise) },
    { label: 'Age loadings', value: formatINRFromPaise(quote.premium.ageLoadingPaise) },
    { label: 'Dependent loadings', value: formatINRFromPaise(quote.premium.dependentLoadingPaise) },
    {
      label: 'Floater discount',
      value: `−${formatINRFromPaise(quote.premium.floaterDiscountPaise)}`,
      muted: quote.premium.floaterDiscountPaise === 0,
    },
    {
      label: `GST (${quote.premium.gstBps / 100}%)`,
      value: formatINRFromPaise(quote.premium.gstPaise),
    },
  ]

  const enrollmentBlocked =
    quote.underwritingStatus === 'PENDING' ||
    quote.underwritingStatus === 'UNDER_REVIEW' ||
    quote.underwritingStatus === 'DECLINED'

  return (
    <SectionCard
      title={`Quote for ${productName}`}
      subtitle={`Version ${quote.planVersion} · ${coverageTypeLabel(quote.coverageType)} · valid until ${new Date(quote.expiresAt).toLocaleDateString('en-IN')}`}
      actions={
        <>
          <StatusChip status={quote.status} />
          {quote.underwritingStatus !== 'NOT_REQUIRED' ? (
            <Chip
              size="small"
              variant="outlined"
              color={
                quote.underwritingStatus === 'APPROVED'
                  ? 'success'
                  : quote.underwritingStatus === 'DECLINED'
                    ? 'error'
                    : 'warning'
              }
              label={`Underwriting: ${quote.underwritingStatus}`}
            />
          ) : null}
        </>
      }
    >
        {/* Covered members */}
        <Stack spacing={0} sx={{ mb: 2 }}>
          {quote.members.map((member) => (
            <Stack
              key={member.memberRef}
              direction="row"
              sx={{
                justifyContent: 'space-between',
                alignItems: 'center',
                py: 1,
                borderBottom: '1px solid #f1f5f9',
                '&:last-child': { borderBottom: 0 },
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 650, color: '#101828' }}>
                  {member.fullName}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {member.relationship} · age {member.age}
                </Typography>
              </Box>
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#344054', fontVariantNumeric: 'tabular-nums' }}>
                {formatINRFromPaise(member.premiumPaise)}
              </Typography>
            </Stack>
          ))}
        </Stack>

        {/* Premium summary */}
        <Box
          sx={{
            p: 2,
            borderRadius: '12px',
            bgcolor: '#f8fafc',
            border: '1px solid #eef1f6',
          }}
        >
          {premiumRows.map((row) => (
            <PremiumRow key={row.label} label={row.label} value={row.value} muted={row.muted} />
          ))}
          <Box sx={{ borderTop: '1px solid #e4e7ec', mt: 0.75, pt: 1 }}>
            <PremiumRow
              label="Total premium"
              value={formatINRFromPaise(quote.premium.totalPremiumPaise)}
              strong
            />
          </Box>
        </Box>

        {quote.agentName ? (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
            Quoted by {quote.agentName}
          </Typography>
        ) : null}
        {quote.status === 'QUOTED' && !canEnroll ? (
          <Alert severity="info" sx={{ mt: 2 }}>
            This quote was created on behalf of the member. The member must sign in to their
            account, review it, and accept it to activate coverage.
          </Alert>
        ) : null}
        {quote.status === 'QUOTED' && canEnroll && (
          <Box sx={{ mt: 2.5 }}>
            {enrollMutation.isSuccess ? (
              <Alert severity="success">
                Coverage {enrollMutation.data.id} activated
              </Alert>
            ) : (
              <Stack spacing={1.5}>
                {quote.underwritingStatus === 'PENDING' || quote.underwritingStatus === 'UNDER_REVIEW' ? (
                  <Alert severity="info">
                    This application is awaiting an underwriting decision. You will be able to enroll once it is approved.
                  </Alert>
                ) : null}
                {quote.underwritingStatus === 'DECLINED' ? (
                  <Alert severity="error">
                    This application was declined by underwriting and can no longer be enrolled.
                  </Alert>
                ) : null}
                <Box
                  sx={{
                    p: 1.5,
                    borderRadius: '12px',
                    border: '1px solid #eef1f6',
                    bgcolor: '#ffffff',
                  }}
                >
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={consentAccepted}
                        disabled={enrollmentBlocked}
                        onChange={(event) => setConsentAccepted(event.target.checked)}
                      />
                    }
                    label={
                      <span>
                        I accept{' '}
                        {CONSENT_DOCUMENTS.map((doc, index) => (
                          <span key={doc.kind}>
                            {index > 0 ? ', ' : ''}
                            <Link
                              component="button"
                              type="button"
                              variant="body2"
                              onClick={(event) => {
                                event.preventDefault()
                                event.stopPropagation()
                                setConsentDoc(doc.kind)
                              }}
                            >
                              {doc.title} (v{doc.version})
                            </Link>
                          </span>
                        ))}
                        .
                      </span>
                    }
                  />
                </Box>
                <Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
                  <Button
                    variant="contained"
                    disabled={!consentAccepted || enrollMutation.isPending || enrollmentBlocked}
                    onClick={() => enrollMutation.mutate()}
                  >
                    {enrollMutation.isPending ? 'Enrolling…' : 'Accept & enroll'}
                  </Button>
                </Stack>
              </Stack>
            )}
          </Box>
        )}
        <ConsentDocumentsDialog
          open={consentDoc !== null}
          initialKind={consentDoc ?? undefined}
          onClose={() => setConsentDoc(null)}
        />
    </SectionCard>
  )
}
