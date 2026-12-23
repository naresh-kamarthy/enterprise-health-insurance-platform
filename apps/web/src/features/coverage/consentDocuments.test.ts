import { describe, expect, it } from 'vitest'
import { CONSENT_DOCUMENT_CONTENT, CONSENT_DOCUMENTS } from './consentDocuments'

describe('consent documents', () => {
  it('has matching metadata and content for every consent kind', () => {
    const kinds = CONSENT_DOCUMENTS.map((doc) => doc.kind)
    expect(new Set(kinds).size).toBe(kinds.length)
    for (const kind of kinds) {
      const sections = CONSENT_DOCUMENT_CONTENT[kind as keyof typeof CONSENT_DOCUMENT_CONTENT]
      expect(sections.length).toBeGreaterThan(0)
      for (const section of sections) {
        expect(section.heading.length).toBeGreaterThan(0)
        expect(section.body.length).toBeGreaterThan(0)
      }
    }
  })

  it('pins document versions used in enrollment consents', () => {
    expect(CONSENT_DOCUMENTS.map((d) => d.version)).toEqual(['1.0', '2.1', '1.0'])
  })
})
