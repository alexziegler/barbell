import { createSetWriter } from '../utils/setWriter';
import { useState } from 'react';
import type { SetEntry } from '../types';
import { deleteSet, restoreSet, getPRs, recomputePRs } from '../lib/api';
import type { ExercisePRSummary } from '../utils/prs';

export function useSetMutation(
  refresh: () => Promise<void>,
  setPRs: (records: ExercisePRSummary[]) => void,
  onRemove?: (id: string) => void,
) {
  const [undo, setUndo] = useState<SetEntry | null>(null);
  const [run] = useState(createSetWriter);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function refreshRecords() {
    await recomputePRs();
    setPRs(await getPRs());
  }

  async function mutate(write: () => Promise<void>, afterWrite = refresh) {
    const result = await run(async () => {
      setBusy(true);
      setMessage('');
      await write();
      setUndo(null);
    }, afterWrite, refreshRecords).catch(error => {
      console.error(error);
      setBusy(false);
      alert('Could not confirm the change. Check your workout before retrying.');
    });
    if (!result) return;
    setBusy(false);
    const { workout, prs } = result;
    if (workout.status === 'rejected' || prs.status === 'rejected') {
      const warnings = ['Change saved.'];
      if (workout.status === 'rejected') {
        console.error(workout.reason);
        warnings.push('Reload to see the latest sets.');
      }
      if (prs.status === 'rejected') {
        console.error(prs.reason);
        warnings.push('Records may be outdated. Use Rebuild PRs in Settings.');
      }
      setMessage(warnings.join(' '));
    }
    return prs.status === 'fulfilled' ? prs.value : undefined;
  }

  function remove(id: string) {
    let row: SetEntry;
    return mutate(async () => { row = await deleteSet(id); }, async () => {
      setUndo(row);
      onRemove?.(id);
      await refresh();
    });
  }

  function undoLast() {
    if (!undo) return;
    return mutate(() => restoreSet(undo));
  }

  const undoLabel = undo && 'Set deleted';
  return { busy, message, mutate, remove, undoLast, undoLabel };
}
