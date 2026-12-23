import {
  Autocomplete,
  Avatar,
  Box,
  Button,
  Chip,
  FormControl,
  FormHelperText,
  FormLabel,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import CheckIcon from '@mui/icons-material/Check'
import CalculateOutlinedIcon from '@mui/icons-material/CalculateOutlined'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import type { HealthPlanProduct, MemberDirectoryEntry, PlanVersion } from '@ehim/contracts'
import { SectionCard, StatusChip } from '@/shared/components/ui'
import { fetchActivePlanVersions } from './api'

const quoteFormSchema = z.object({
  productId: z.string().min(1, 'Select a plan'),
  planVersionId: z.string().min(1, 'Select a plan version'),
  memberRefs: z
    .array(z.string())
    .min(1, 'Select at least one member')
    .max(10, 'A quote can cover at most 10 members'),
})

export type QuoteFormValues = z.infer<typeof quoteFormSchema>
export type QuoteComposerSubmit = {
  productId: string
  planVersionId?: string
  memberRefs: string[]
}

export function QuoteComposer({
  subtitle,
  products,
  memberOptions,
  isAgent,
  quoteMember,
  onQuoteMemberChange,
  agentMembers,
  agentMembersLoading,
  agentHasNoMembers,
  onSubmit,
  isPending,
}: {
  subtitle?: string
  products: HealthPlanProduct[]
  memberOptions: { ref: string; label: string }[]
  isAgent: boolean
  quoteMember: MemberDirectoryEntry | null
  onQuoteMemberChange: (member: MemberDirectoryEntry | null) => void
  agentMembers: MemberDirectoryEntry[]
  agentMembersLoading: boolean
  agentHasNoMembers: boolean
  onSubmit: (values: QuoteComposerSubmit) => void
  isPending: boolean
}) {
  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<QuoteFormValues>({
    resolver: zodResolver(quoteFormSchema),
    defaultValues: { productId: '', planVersionId: '', memberRefs: [] },
  })

  const productId = useWatch({ control, name: 'productId' })

  const versionsQuery = useQuery({
    queryKey: ['products', productId, 'versions', 'active'],
    queryFn: () => fetchActivePlanVersions(productId),
    enabled: Boolean(productId),
  })

  useEffect(() => {
    const versions = versionsQuery.data
    if (versions && versions.length > 0) {
      setValue('planVersionId', versions[0]?.id ?? '', { shouldValidate: true })
    }
  }, [versionsQuery.data, setValue])

  const versions: PlanVersion[] = versionsQuery.data ?? []

  return (
    <SectionCard
      title="Quote builder"
      subtitle={subtitle ?? 'Pick a plan, choose who to cover, and get an instant premium estimate.'}
    >
      <Stack
        component="form"
        spacing={2.5}
        onSubmit={handleSubmit((values) =>
          onSubmit({
            productId: values.productId,
            planVersionId: values.planVersionId || undefined,
            memberRefs: values.memberRefs,
          }),
        )}
      >
        {isAgent ? (
          <Box>
            <Autocomplete
              size="small"
              options={agentMembers}
              getOptionLabel={(option) => option.fullName}
              value={quoteMember}
              onChange={(_, option) => {
                onQuoteMemberChange(option)
                setValue('memberRefs', [])
              }}
              isOptionEqualToValue={(option, value) => option.id === value.id}
              loading={agentMembersLoading}
              renderOption={(props, option) => (
                <li {...props} key={option.id}>
                  <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', width: '100%' }}>
                    <Avatar sx={{ width: 30, height: 30, fontSize: '0.75rem', fontWeight: 800, bgcolor: '#eef2ff', color: '#2f4ecb' }}>
                      {option.fullName.split(' ').map((part) => part[0]).slice(0, 2).join('')}
                    </Avatar>
                    <Typography variant="body2" sx={{ fontWeight: 650, flex: 1, minWidth: 0 }} noWrap>
                      {option.fullName}
                    </Typography>
                    <StatusChip status={option.status} />
                  </Stack>
                </li>
              )}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Quoting for member"
                  placeholder="Select an assigned member…"
                  helperText={
                    agentHasNoMembers
                      ? 'No members are assigned to your agent profile yet.'
                      : 'The member accepts and enrolls the quote themselves.'
                  }
                />
              )}
            />
            {quoteMember && (
              <Box
                sx={{
                  mt: 1.5,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.5,
                  px: 1.75,
                  py: 1.5,
                  borderRadius: '12px',
                  border: '1px solid #d3ddfb',
                  bgcolor: '#f5f7ff',
                }}
              >
                <Avatar
                  sx={{ width: 38, height: 38, fontSize: '0.85rem', fontWeight: 800, bgcolor: '#2f4ecb', color: '#ffffff' }}
                >
                  {quoteMember.fullName.split(' ').map((part) => part[0]).slice(0, 2).join('')}
                </Avatar>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                    <Typography variant="body2" sx={{ fontWeight: 750, color: '#101828' }} noWrap>
                      {quoteMember.fullName}
                    </Typography>
                    <StatusChip status={quoteMember.status} />
                  </Stack>
                  <Typography variant="caption" color="text.secondary">
                    Primary member — add covered family members below
                  </Typography>
                </Box>
                <Chip size="small" color="primary" variant="outlined" label="Client" sx={{ fontWeight: 700 }} />
              </Box>
            )}
          </Box>
        ) : null}

        <FormControl fullWidth error={Boolean(errors.productId)}>
          <InputLabel id="quote-product-label">Health plan</InputLabel>
          <Select
            labelId="quote-product-label"
            label="Health plan"
            value={productId}
            onChange={(event) => {
              setValue('productId', event.target.value, { shouldValidate: true })
              setValue('planVersionId', '', { shouldValidate: false })
            }}
          >
            {products.map((product) => (
              <MenuItem key={product.id} value={product.id}>
                <Stack sx={{ minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 650 }} noWrap>
                    {product.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" noWrap>
                    {product.coverageType === 'FAMILY_FLOATER' ? 'Family floater' : 'Individual'} plan
                  </Typography>
                </Stack>
              </MenuItem>
            ))}
          </Select>
          <FormHelperText>{errors.productId?.message}</FormHelperText>
        </FormControl>

        <Controller
          name="planVersionId"
          control={control}
          render={({ field }) => (
            <FormControl fullWidth disabled={!productId || versions.length === 0} error={Boolean(errors.planVersionId)}>
              <InputLabel id="quote-version-label">Plan version</InputLabel>
              <Select labelId="quote-version-label" label="Plan version" {...field}>
                {versions.map((version) => (
                  <MenuItem key={version.id} value={version.id}>
                    Version {version.version} · effective {version.effectiveFrom}
                  </MenuItem>
                ))}
              </Select>
              <FormHelperText>
                {errors.planVersionId?.message ??
                  (versions.length === 0 && productId ? 'No active versions for this plan' : '')}
              </FormHelperText>
            </FormControl>
          )}
        />

        <Controller
          name="memberRefs"
          control={control}
          render={({ field, fieldState }) => (
            <FormControl component="fieldset" error={Boolean(fieldState.error)}>
              <FormLabel
                component="legend"
                sx={{ fontSize: '0.85rem', fontWeight: 650, color: '#344054' }}
              >
                Covered members
              </FormLabel>
              <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', mt: 0.75 }}>
                {memberOptions.map((option) => {
                  const selected = field.value.includes(option.ref)
                  return (
                    <Box
                      key={option.ref}
                      component="button"
                      type="button"
                      onClick={() =>
                        field.onChange(
                          selected
                            ? field.value.filter((ref) => ref !== option.ref)
                            : [...field.value, option.ref],
                        )
                      }
                      sx={{
                        px: 1.5,
                        py: 0.8,
                        borderRadius: '999px',
                        cursor: 'pointer',
                        font: 'inherit',
                        fontSize: '0.8rem',
                        fontWeight: 650,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 0.6,
                        border: `1px solid ${selected ? '#c7d2fe' : '#e4e7ec'}`,
                        bgcolor: selected ? '#eef2ff' : '#ffffff',
                        color: selected ? '#1e318f' : '#344054',
                        transition: 'border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease',
                        '&:hover': { borderColor: '#2f4ecb' },
                      }}
                    >
                      {selected && <CheckIcon sx={{ fontSize: 14 }} />}
                      {option.label}
                    </Box>
                  )
                })}
              </Stack>
              <FormHelperText>{fieldState.error?.message}</FormHelperText>
            </FormControl>
          )}
        />

        <Button
          type="submit"
          variant="contained"
          size="large"
          fullWidth
          startIcon={<CalculateOutlinedIcon />}
          disabled={
            isPending ||
            products.length === 0 ||
            (isAgent && !quoteMember)
          }
        >
          {isPending ? 'Calculating…' : 'Get quote'}
        </Button>
      </Stack>
    </SectionCard>
  )
}
