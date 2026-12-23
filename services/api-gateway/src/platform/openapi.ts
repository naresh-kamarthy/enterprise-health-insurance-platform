import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Router, type Request, type Response } from 'express'
import { parse, stringify } from 'yaml'

const SPEC_RELATIVE_PATH = 'docs/api/openapi.yaml'

function resolveSpecPath(): string | undefined {
  const moduleDir = path.dirname(fileURLToPath(import.meta.url))
  const candidates = [
    // src/platform or dist/platform -> repo root is four levels up
    path.resolve(moduleDir, '../../../../', SPEC_RELATIVE_PATH),
    // service directory as cwd (npm -w) -> repo root is two levels up
    path.resolve(process.cwd(), '../..', SPEC_RELATIVE_PATH),
    // repo root as cwd
    path.resolve(process.cwd(), SPEC_RELATIVE_PATH),
  ]
  return candidates.find((candidate) => existsSync(candidate))
}

const SPEC_PATH = resolveSpecPath()

// Mirrors the gateway proxy mounts in app.ts so Swagger UI groups
// operations controller-wise, matching the downstream service boundaries.
const TAG_RULES: ReadonlyArray<readonly [prefix: string, tag: string]> = [
  ['/api/v1/auth', 'Auth'],
  ['/api/v1/admin', 'Admin'],
  ['/api/v1/members', 'Members'],
  ['/api/v1/providers', 'Providers'],
  ['/api/v1/products', 'Products'],
  ['/api/v1/quotes', 'Quotes'],
  ['/api/v1/underwriting', 'Underwriting'],
  ['/api/v1/coverage', 'Coverage'],
  ['/api/v1/prior-authorizations', 'Prior Authorizations'],
  ['/api/v1/claims', 'Claims'],
  ['/api/v1/review', 'Review'],
  ['/api/v1/documents', 'Documents'],
  ['/api/v1/investigations', 'Investigations'],
  ['/api/v1/workflows', 'Workflows'],
  ['/api/v1/finance', 'Finance'],
  ['/api/v1/agents', 'Agents'],
  ['/api/v1/payments', 'Payments'],
]

interface OpenApiDocument {
  tags?: Array<{ name: string; description?: string }>
  paths?: Record<string, Record<string, unknown>>
}

function tagForPath(pathname: string): string {
  for (const [prefix, tag] of TAG_RULES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return tag
    }
  }
  return 'Other'
}

let cachedSpec: { mtimeMs: number; body: string } | undefined

function loadTaggedSpec(): string {
  const mtimeMs = statSync(SPEC_PATH!).mtimeMs
  if (cachedSpec?.mtimeMs === mtimeMs) {
    return cachedSpec.body
  }

  const document = parse(readFileSync(SPEC_PATH!, 'utf8')) as OpenApiDocument
  const usedTags = new Set<string>()

  for (const [pathname, item] of Object.entries(document.paths ?? {})) {
    const tag = tagForPath(pathname)
    usedTags.add(tag)
    for (const operation of Object.values(item)) {
      if (operation && typeof operation === 'object' && 'responses' in operation) {
        ;(operation as { tags?: string[] }).tags = [tag]
      }
    }
  }

  document.tags = TAG_RULES.map(([, tag]) => ({ name: tag })).filter(({ name }) =>
    usedTags.has(name),
  )
  if (usedTags.has('Other')) {
    document.tags!.push({ name: 'Other' })
  }

  const body = stringify(document)
  cachedSpec = { mtimeMs, body }
  return body
}

const DOCS_CSP = [
  "default-src 'none'",
  "script-src 'self' https://cdn.jsdelivr.net",
  "style-src https://cdn.jsdelivr.net 'unsafe-inline'",
  "img-src 'self' data: https://cdn.jsdelivr.net",
  "font-src https://cdn.jsdelivr.net data:",
  "connect-src 'self'",
].join('; ')

const UI_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>EHIM Platform API — Docs</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css">
</head>
<body>
<div id="swagger-ui"></div>
<script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script src="/api/docs/swagger-init.js"></script>
</body>
</html>`

const INIT_JS = `window.ui = SwaggerUIBundle({
  url: '/api/docs/openapi.yaml',
  dom_id: '#swagger-ui',
  deepLinking: true,
  presets: [SwaggerUIBundle.presets.apis],
  tagsSorter: 'alpha',
})
`

function setDocsHeaders(response: Response) {
  response.setHeader('content-security-policy', DOCS_CSP)
  response.setHeader('x-content-type-options', 'nosniff')
}

export function createOpenApiRouter() {
  const router = Router()

  router.get('/', (_request: Request, response: Response) => {
    setDocsHeaders(response)
    response.type('html').send(UI_HTML)
  })

  router.get('/swagger-init.js', (_request: Request, response: Response) => {
    setDocsHeaders(response)
    response.type('js').send(INIT_JS)
  })

  router.get('/openapi.yaml', (_request: Request, response: Response) => {
    if (!SPEC_PATH) {
      response.status(503).json({
        error: {
          code: 'OPENAPI_SPEC_UNAVAILABLE',
          message: `OpenAPI spec not found (expected ${SPEC_RELATIVE_PATH})`,
        },
      })
      return
    }
    setDocsHeaders(response)
    response.type('yaml').send(loadTaggedSpec())
  })

  return router
}
