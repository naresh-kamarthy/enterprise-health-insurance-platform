import type { FinanceReportResponse } from '@ehim/contracts'
import { formatDateTimeIN } from '@/shared/lib/format'

/**
 * jspdf + autotable (~350 kB) are loaded on demand so they never ship in the
 * finance route chunk until an export is actually requested.
 */
export async function exportFinanceReportPdf(result: FinanceReportResponse): Promise<void> {
  const { jsPDF } = await import('jspdf')
  const { autoTable } = await import('jspdf-autotable')

  const doc = new jsPDF()
  doc.setFontSize(14)
  doc.text(`${result.report} report`, 14, 15)
  doc.setFontSize(9)
  doc.setTextColor(100)
  doc.text(
    `Group by: ${result.groupBy} · ${formatDateTimeIN(result.from)} - ${formatDateTimeIN(result.to)}`,
    14,
    22,
  )
  autoTable(doc, {
    startY: 28,
    head: [['Key', 'Count', 'Total (INR)']],
    body: result.rows.map((row) => [
      row.key,
      String(row.count),
      // jsPDF's built-in fonts can't encode the rupee sign — use INR prefix.
      row.totalPaise === null
        ? '—'
        : `INR ${(row.totalPaise / 100).toLocaleString('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}`,
    ]),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [30, 41, 59] },
    alternateRowStyles: { fillColor: [245, 247, 250] },
  })
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
  doc.save(`${result.report}-${result.groupBy}-${stamp}.pdf`)
}
