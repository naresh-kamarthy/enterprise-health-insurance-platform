import { describe, expect, it, vi } from 'vitest'
import { ProviderPicker } from '@/shared/components/ProviderPicker'
import { fetchProviders } from '@/features/providers/api'
import { renderWithProviders, chooseMuiSelect } from './helpers'

vi.mock('@/features/providers/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/providers/api')>()
  return { ...actual, fetchProviders: vi.fn() }
})

describe('ProviderPicker', () => {
  it('lists active providers and reports selection changes', async () => {
    vi.mocked(fetchProviders).mockResolvedValue([
      { id: 'prov_1', name: 'City Clinic', type: 'HOSPITAL' },
      { id: 'prov_2', name: 'Lab One', type: 'LAB' },
    ] as never)
    const onChange = vi.fn()

    const first = renderWithProviders(<ProviderPicker providerId="" onChange={onChange} />)
    await chooseMuiSelect('Treating provider / hospital (optional)', /City Clinic/)
    expect(onChange).toHaveBeenCalledWith('prov_1')
    first.unmount()

    renderWithProviders(<ProviderPicker providerId="prov_1" onChange={onChange} />)
    await chooseMuiSelect('Treating provider / hospital (optional)', /Not specified/)
    expect(onChange).toHaveBeenCalledWith('')
  })
})
