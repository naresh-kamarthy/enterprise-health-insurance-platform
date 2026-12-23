/**
 * Returns a placeholder value while data is pending, or the actual value otherwise.
 */
export function pendingValue(isPending: boolean, value: string): string {
  return isPending ? '—' : value
}

/**
 * Pick the column count (2-4 per row) that wastes the least grid space.
 */
export function pickGridCols(count: number): number {
  let best = 2
  let bestWaste = Infinity
  for (let cols = 2; cols <= 4; cols++) {
    const waste = Math.ceil(count / cols) * cols - count
    if (waste < bestWaste || (waste === bestWaste && cols > best)) {
      best = cols
      bestWaste = waste
    }
  }
  return best
}

/**
 * Lower rank = more urgent; the attention queue is sorted by this so
 * blocked/failed work surfaces above routine pending items.
 */
export function attentionRank(status: string): number {
  const s = status.toUpperCase()
  if (['FAILED', 'REJECTED', 'DENIED', 'SUSPENDED'].includes(s)) return 0
  if (
    [
      'OPEN',
      'PENDING',
      'SUBMITTED',
      'UNDER_REVIEW',
      'IN_REVIEW',
      'IN_PROGRESS',
      'FINDINGS_RECORDED',
      'REQUESTED',
      'PROCESSING',
      'QUOTED',
      'ACCRUED',
      'PARTIALLY_APPROVED',
      'DRAFT',
    ].includes(s)
  ) {
    return 1
  }
  return 2
}
