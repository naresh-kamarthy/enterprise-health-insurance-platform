import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Tab,
  Tabs,
  Typography,
} from '@mui/material'
import { useEffect, useState } from 'react'
import type { ConsentKind } from '@ehim/contracts'
import { CONSENT_DOCUMENT_CONTENT, CONSENT_DOCUMENTS } from './consentDocuments'

interface ConsentDocumentsDialogProps {
  open: boolean
  onClose: () => void
  initialKind?: ConsentKind
}

export function ConsentDocumentsDialog({ open, onClose, initialKind }: ConsentDocumentsDialogProps) {
  const initialIndex = Math.max(
    0,
    CONSENT_DOCUMENTS.findIndex((doc) => doc.kind === initialKind),
  )
  const [tabIndex, setTabIndex] = useState(initialIndex)

  useEffect(() => {
    if (open) setTabIndex(initialIndex)
  }, [open, initialIndex])

  const activeIndex = tabIndex < CONSENT_DOCUMENTS.length ? tabIndex : initialIndex
  const activeDoc = CONSENT_DOCUMENTS[activeIndex]
  const sections = activeDoc ? CONSENT_DOCUMENT_CONTENT[activeDoc.kind] : []

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>Legal documents</DialogTitle>
      <DialogContent dividers>
        <Tabs
          value={activeIndex}
          onChange={(_event, value: number) => setTabIndex(value)}
          variant="scrollable"
          scrollButtons="auto"
          sx={{ mb: 2 }}
        >
          {CONSENT_DOCUMENTS.map((doc) => (
            <Tab key={doc.kind} label={`${doc.title} (v${doc.version})`} />
          ))}
        </Tabs>
        {activeDoc && (
          <>
            <Typography variant="h6" sx={{ mb: 2 }}>
              {activeDoc.title}
            </Typography>
            {sections.map((section) => (
              <Typography key={section.heading} variant="body2" sx={{ mb: 2, whiteSpace: 'pre-line' }}>
                <Box component="span" sx={{ fontWeight: 700, display: 'block', mb: 0.5 }}>
                  {section.heading}
                </Box>
                {section.body}
              </Typography>
            ))}
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  )
}
