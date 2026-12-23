import { FormControl, InputLabel, MenuItem, Select } from '@mui/material'
import type { QuoteCoveredMember } from '@ehim/contracts'

export function PatientSelect({
  members,
  selectedMember,
  onChange,
}: {
  members: QuoteCoveredMember[]
  selectedMember: QuoteCoveredMember | undefined
  onChange: (memberRef: string) => void
}) {
  if (members.length === 0) return null
  return (
    <FormControl size="small" fullWidth required>
      <InputLabel id="patient-select-label">Patient / member treated</InputLabel>
      <Select
        labelId="patient-select-label"
        label="Patient / member treated"
        value={selectedMember?.memberRef ?? ''}
        onChange={(event) => onChange(event.target.value)}
      >
        {members.map((member) => (
          <MenuItem key={member.memberRef} value={member.memberRef}>
            {member.fullName} · {member.relationship.toLowerCase()} · age {member.age}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  )
}
