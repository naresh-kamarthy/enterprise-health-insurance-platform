import type { Agent } from '@ehim/contracts'
import { Stack, Typography } from '@mui/material'
import { formatDateIN, formatDateTimeIN } from '@/shared/lib/format'
import { shortId } from './agentHooks'

export function AgentFacts({
  agent,
  userNameById,
}: {
  agent: Agent
  userNameById?: Map<string, string>
}) {
  return (
    <Stack spacing={0.5} sx={{ mb: 2 }}>
      <Typography variant="body2">
        <strong>{agent.fullName}</strong> · {agent.reference}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {agent.email ?? 'No email'} {agent.phone ? `· ${agent.phone}` : ''}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        License {agent.licenseNumber}
        {agent.licenseExpiry ? ` (expires ${formatDateIN(agent.licenseExpiry)})` : ''}
        {agent.agencyId ? ` · agency ${agent.agencyId}` : ''}
        {agent.parentAgentId ? ` · parent ${agent.parentAgentId}` : ''}
        {agent.territory ? ` · territory ${agent.territory}` : ''}
      </Typography>
      {agent.licenseExpired ? (
        <Typography variant="body2" color="error">
          License expired
          {agent.licenseExpiry ? ` on ${formatDateIN(agent.licenseExpiry)}` : ''} — renew the
          license to activate the agent, assign members, or create quotes.
        </Typography>
      ) : null}
      <Typography variant="body2" color="text.secondary">
        Products: {agent.productIds.length > 0 ? agent.productIds.join(', ') : ' unrestricted'}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        Assigned members: {agent.assignedMemberIds.length}
      </Typography>
      <Typography variant="caption" color="text.secondary">
        Created {formatDateTimeIN(agent.createdAt)} by{' '}
        {userNameById?.get(agent.createdBy) ?? shortId(agent.createdBy)}
      </Typography>
    </Stack>
  )
}
