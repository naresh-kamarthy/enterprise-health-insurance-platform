import { FormControl, InputLabel, MenuItem, Select } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { fetchProviders } from '@/features/providers/api'
import { providerTypeLabel } from '@/shared/lib/format'

export function ProviderPicker({
  providerId,
  onChange,
}: {
  providerId: string
  onChange: (value: string) => void
}) {
  const providersQuery = useQuery({
    queryKey: ['providers', 'active'],
    queryFn: () => fetchProviders('ACTIVE'),
  })
  const providers = providersQuery.data ?? []

  return (
    <FormControl size="small" fullWidth>
      <InputLabel id="provider-picker-label">Treating provider / hospital (optional)</InputLabel>
      <Select
        labelId="provider-picker-label"
        label="Treating provider / hospital (optional)"
        value={providerId}
        onChange={(event) => onChange(event.target.value)}
      >
        <MenuItem value="">
          <em>Not specified</em>
        </MenuItem>
        {providers.map((provider) => (
          <MenuItem key={provider.id} value={provider.id}>
            {provider.name} · {providerTypeLabel(provider.type)}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  )
}
