import { createSetWriter } from '../utils/setWriter';
import { useState } from 'react';
import type { SetEntry } from '../types';
import { deleteSet, restoreSet, getPRs, recomputePRs, upsertPRForSet } from '../lib/api';
import type { ExercisePRSummary } from '../utils/prs';

export function useSetMutation(
  refresh: () => Promise<void>,
  setPRs?: (records: ExercisePRSummary[]) => void,
  onRemove?: (id: string) => void,
) {
  const [undo, setUndo] = useState<{ added: string } | { deleted: SetEntry } | null>(null);
  const [run] = useState(createSetWriter);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function refreshRecords(id: string | void) {
    const flags = id ? await upsertPRForSet(id).catch(error => {
      console.warn('Incremental PR update failed. Rebuilding records.', error);
      return null;
    }) : null;
    // The insert RPC already rebuilds all metrics for the affected exercise.
    if (!flags) await recomputePRs();
    if (setPRs) setPRs(await getPRs());
    return flags;
  }

  async function mutate(write: () => Promise<string | void>, afterWrite = refresh) {
    const result = await run(async () => {
      setBusy(true);
      setMessage('');
      const id = await write();
      setUndo(id ? { added: id } : null);
      return id;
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
      setUndo({ deleted: row });
      onRemove?.(id);
      await refresh();
    });
  }

  function undoLast() {
    if (!undo) return;
    return mutate(async () => {
      if ('deleted' in undo) await restoreSet(undo.deleted);
      else {
        await deleteSet(undo.added);
        onRemove?.(undo.added);
      }
    });
  }

  const undoLabel = undo && ('deleted' in undo ? 'Set deleted' : 'Set added');
  return { busy, message, mutate, remove, undoLast, undoLabel };
}
