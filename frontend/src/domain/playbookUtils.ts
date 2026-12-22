/**
 * Pure helper functions for Playbook Builder and Run History.
 *
 * Why keep these separate from React components?
 * Small pure functions are deterministic and trivial to unit-test without
 * mounting DOM trees or mocking network calls.
 */

export const MIN_PLAYBOOK_STEPS = 2;
export const MAX_PLAYBOOK_STEPS = 20;

/**
 * Format an ISO timestamp returned by FastAPI/SQLite into a readable local label.
 *
 * SQLite strips timezone offsets on read (e.g. "2026-12-22T16:28:34.822449").
 * Because our backend always writes UTC, appending "Z" when no offset is
 * present ensures browsers interpret the timestamp accurately instead of
 * treating it as local wall-clock time.
 */
export function formatUtcTimestamp(isoString: string): string {
  const trimmed = isoString.trim();
  if (!trimmed) {
    return "";
  }
  const hasTimezone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed);
  const parsed = new Date(hasTimezone ? trimmed : `${trimmed}Z`);
  if (Number.isNaN(parsed.getTime())) {
    return trimmed;
  }
  return parsed.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Compute clamped percentage progress (0..100) for the playbook progress bar. */
export function calculateProgressPercent(completed: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  const clamped = Math.min(Math.max(completed, 0), total);
  return Math.round((clamped / total) * 100);
}

/** Return a new array with the item at `index` shifted up (-1) or down (+1). */
export function moveItem<T>(
  items: readonly T[],
  index: number,
  direction: -1 | 1,
): T[] {
  const targetIndex = index + direction;
  if (index < 0 || index >= items.length || targetIndex < 0 || targetIndex >= items.length) {
    return [...items];
  }
  const copy = [...items];
  const current = copy[index];
  const target = copy[targetIndex];
  copy[index] = target;
  copy[targetIndex] = current;
  return copy;
}
