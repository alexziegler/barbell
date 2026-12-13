import type { SetEntry } from '../types';

export function lastWorkingSet<T extends Pick<SetEntry, 'failed' | 'notes' | 'reps'>>(oldestFirst: T[]) {
  return [...oldestFirst].reverse().find(s => !s.failed && s.notes !== 'Warm-up' && s.reps > 0);
}

export function adjustedWeight(input: string, delta: number) {
  const value = Number(input.replace(',', '.')) + delta;
  return Number.isFinite(value) && value >= 0 ? String(Number(value.toFixed(6))) : null;
}

export const restPresets = [30, 60, 90, 120, 150, 180, 240, 300];

export function remaining(end: number, now: number) {
  return Math.max(0, Math.ceil((end - now) / 1000));
}

export function clockLabel(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

// Read through the last day, including when a database page splits that day.
export async function workoutPage<T>(
  fetchBatch: (offset: number, size: number) => Promise<T[]>,
  dayOf: (row: T) => string,
  limit: number,
  size = 250,
) {
  const groups = new Map<string, T[]>();
  let offset = 0;
  let more = false;
  while (!more) {
    const batch = await fetchBatch(offset, size);
    for (const row of batch) {
      const day = dayOf(row);
      if (!groups.has(day)) {
        if (groups.size === limit) { more = true; break; }
        groups.set(day, []);
      }
      groups.get(day)!.push(row);
    }
    if (batch.length < size) break;
    offset += batch.length;
  }
  const days = Array.from(groups, ([day, rows]) => ({ day, sets: rows.reverse() }));
  return { days, more };
}
