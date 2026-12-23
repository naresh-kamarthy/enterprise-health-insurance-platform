import { Router, type Response } from 'express'
import {
  commissionRulesQuerySchema,
  commissionRulesResponseSchema,
  commissionsQuerySchema,
  commissionsResponseSchema,
  createCommissionRuleRequestSchema,
  financeReportExportRequestSchema,
  financeReportExportsResponseSchema,
  financeReportQuerySchema,
  financeReportTypeSchema,
  type FinanceReportType,
} from '@ehim/contracts'
import { requireAuth } from '../../platform/auth.ts'
import type { AuthenticatedRequest } from '../../platform/auth.ts'
import {
  activateCommissionRule,
  createCommissionRule,
  exportFinanceReport,
  getFinanceReport,
  listCommissionRules,
  listCommissions,
  listFinanceExports,
  retireCommissionRule,
} from './finance.service.ts'
import { financeRepository } from './finance.container.ts'

export const financeRouter = Router()

financeRouter.use(requireAuth)

function validationError(response: Response, message: string) {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message } })
}

function notFound(response: Response, message: string) {
  response.status(404).json({ error: { code: 'NOT_FOUND', message } })
}

function financeError(response: Response, reason: string) {
  switch (reason) {
    case 'FORBIDDEN':
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role for this operation' } })
      return
    case 'NOT_FOUND':
      notFound(response, 'Commission rule not found')
      return
    case 'INVALID_STATE':
      response.status(409).json({ error: { code: 'INVALID_STATE', message: 'Invalid commission rule state transition' } })
      return
    case 'UNKNOWN_EVENT_TYPE':
      validationError(response, 'eventType must be a commissionable platform event type')
      return
    case 'DOWNSTREAM_UNAVAILABLE':
      response.status(502).json({
        error: { code: 'DOWNSTREAM_UNAVAILABLE', message: 'A required service is unavailable' },
      })
      return
    case 'INVALID_EFFECTIVE_WINDOW':
      validationError(response, 'effectiveTo must be after effectiveFrom')
      return
    case 'INVALID_GROUP_BY':
      validationError(response, 'groupBy is not supported for this report')
      return
    default:
      response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: reason } })
  }
}

function bearerToken(request: AuthenticatedRequest) {
  const header = request.headers.authorization
  return header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''
}

function parseReportParam(value: string): FinanceReportType | undefined {
  const parsed = financeReportTypeSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

function parseReportQuery(request: AuthenticatedRequest, response: Response) {
  const parsed = financeReportQuerySchema.safeParse(request.query)
  if (!parsed.success) {
    validationError(response, parsed.error.issues[0]?.message ?? 'Invalid report query')
    return undefined
  }
  return parsed.data
}

// --- commission rules ---

financeRouter.get('/commission-rules', async (request: AuthenticatedRequest, response: Response) => {
  const query = commissionRulesQuerySchema.safeParse(request.query)
  if (!query.success) {
    validationError(response, query.error.issues[0]?.message ?? 'Invalid query')
    return
  }
  const result = await listCommissionRules(financeRepository, request.principal!, {
    ...(query.data.code ? { code: query.data.code } : {}),
    ...(query.data.status ? { status: query.data.status } : {}),
    limit: query.data.limit ?? 50,
  })
  if (!result.ok) return financeError(response, result.reason)
  response.json(commissionRulesResponseSchema.parse({ rules: result.rules }))
})

financeRouter.post('/commission-rules', async (request: AuthenticatedRequest, response: Response) => {
  const body = createCommissionRuleRequestSchema.safeParse(request.body)
  if (!body.success) {
    validationError(response, body.error.issues[0]?.message ?? 'Invalid request body')
    return
  }
  const result = await createCommissionRule(financeRepository, request.principal!, body.data)
  if (!result.ok) return financeError(response, result.reason)
  response.status(201).json({ rule: result.rule })
})

financeRouter.post('/commission-rules/:id/activate', async (request: AuthenticatedRequest, response: Response) => {
  const result = await activateCommissionRule(
    financeRepository,
    request.principal!,
    String(request.params.id),
  )
  if (!result.ok) return financeError(response, result.reason)
  response.json({ rule: result.rule })
})

financeRouter.post('/commission-rules/:id/retire', async (request: AuthenticatedRequest, response: Response) => {
  const result = await retireCommissionRule(
    financeRepository,
    request.principal!,
    String(request.params.id),
  )
  if (!result.ok) return financeError(response, result.reason)
  response.json({ rule: result.rule })
})

// --- commission ledger ---

financeRouter.get('/commissions', async (request: AuthenticatedRequest, response: Response) => {
  const query = commissionsQuerySchema.safeParse(request.query)
  if (!query.success) {
    validationError(response, query.error.issues[0]?.message ?? 'Invalid query')
    return
  }
  const result = await listCommissions(financeRepository, request.principal!, bearerToken(request), {
    ...(query.data.ruleId ? { ruleId: query.data.ruleId } : {}),
    ...(query.data.status ? { status: query.data.status } : {}),
    ...(query.data.from ? { from: new Date(query.data.from) } : {}),
    ...(query.data.to ? { to: new Date(query.data.to) } : {}),
    limit: query.data.limit ?? 100,
  })
  if (!result.ok) return financeError(response, result.reason)
  response.json(
    commissionsResponseSchema.parse({ entries: result.entries, summary: result.summary }),
  )
})

// --- reports ---

financeRouter.get('/reports/exports', async (request: AuthenticatedRequest, response: Response) => {
  const limit = Math.min(Number(request.query.limit) || 50, 200)
  const result = await listFinanceExports(financeRepository, request.principal!, limit)
  if (!result.ok) return financeError(response, result.reason)
  response.json(financeReportExportsResponseSchema.parse({ exports: result.exports }))
})

financeRouter.get('/reports/:report', async (request: AuthenticatedRequest, response: Response) => {
  const report = parseReportParam(String(request.params.report))
  if (!report) return notFound(response, 'Unknown report type')
  const query = parseReportQuery(request, response)
  if (!query) return
  const result = await getFinanceReport(financeRepository, request.principal!, report, query)
  if (!result.ok) return financeError(response, result.reason)
  response.json(result.report)
})

financeRouter.post('/reports/:report/export', async (request: AuthenticatedRequest, response: Response) => {
  const report = parseReportParam(String(request.params.report))
  if (!report) return notFound(response, 'Unknown report type')
  const body = financeReportExportRequestSchema.safeParse(request.body)
  if (!body.success) {
    validationError(response, body.error.issues[0]?.message ?? 'Invalid export request')
    return
  }
  const result = await exportFinanceReport(
    financeRepository,
    request.principal!,
    report,
    body.data,
    body.data.format,
  )
  if (!result.ok) return financeError(response, result.reason)
  response.json({ export: result.export, csv: result.csv })
})
