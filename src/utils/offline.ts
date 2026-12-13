import type { Exercise } from '../types';
import type { WorkoutSet } from '../lib/api';

export type Change = { key: string; kind: 'insert' | 'update' | 'delete'; row: WorkoutSet };
export type Snapshot = {
  exercises: Exercise[];
  rows: WorkoutSet[];
  pending: Change[];
  rebuild: boolean;
  revision: number;
};

export function emptySnapshot(): Snapshot {
  return { exercises: [], rows: [], pending: [], rebuild: false, revision: 0 };
}

export function applyChange(rows: WorkoutSet[], change: Change) {
  const next = rows.filter(row => row.id !== change.row.id);
  if (change.kind !== 'delete') next.push(change.row);
  return next.sort((a, b) => Date.parse(a.performed_at) - Date.parse(b.performed_at));
}

export function enqueue(state: Snapshot, change: Change, owner: string): Snapshot {
  if (change.row.user_id !== owner) throw new Error('Workout account changed');
  return {
    ...state,
    rows: applyChange(state.rows, change),
    pending: [...state.pending, change],
    revision: state.revision + 1,
  };
}

// A remote read started before an edit or acknowledgement must not replace it.
export function mergeRemote(state: Snapshot, revision: number, rows: WorkoutSet[], exercises: Exercise[]) {
  if (revision !== state.revision) return state;
  return { ...state, exercises, rows: state.pending.reduce(applyChange, rows) };
}

// Record maintenance is durable and independent of the write. Losing a response
// from the records RPC must never cause us to replay a confirmed edit.
export function acknowledge(state: Snapshot, key: string): Snapshot {
  return {
    ...state, pending: state.pending.filter(c => c.key !== key),
    rebuild: true, revision: state.revision + 1,
  };
}

export async function drain(
  owner: string,
  initial: Snapshot,
  send: (change: Change) => Promise<void>,
  commit: (fn: (value: Snapshot) => Snapshot) => Promise<Snapshot>,
  records: (insertId?: string) => Promise<void>,
) {
  const blocked = new Set<string>();
  let state = initial;
  for (const change of initial.pending) {
    if (change.row.user_id !== owner) throw new Error('Workout account changed');
    if (blocked.has(change.row.id)) continue;
    try {
      await send(change);
    } catch (error) {
      if (error instanceof TypeError) throw error;
      blocked.add(change.row.id);
      continue;
    }
    state = await commit(value => acknowledge(value, change.key));
  }
  if (state.rebuild) {
    const only = initial.pending.length === 1 && !initial.rebuild && initial.pending[0];
    const id = only && only.kind === 'insert' ? only.row.id : undefined;
    if (id) {
      try { await records(id); } catch { await records(); }
    } else await records();
    state = await commit(value => ({ ...value, rebuild: false }));
  }
  if (blocked.size) throw new Error('Some changes could not sync');
  return state;
}
