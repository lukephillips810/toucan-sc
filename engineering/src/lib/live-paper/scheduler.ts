export const PAPER_SCAN_INTERVAL_MS = 30_000

/** Absolute deadline shared by all tabs; independent of component mount/timer phase. */
export function paperScanDueAt(lastScanAt: string | null): number {
  return lastScanAt === null ? 0 : Date.parse(lastScanAt) + PAPER_SCAN_INTERVAL_MS
}
