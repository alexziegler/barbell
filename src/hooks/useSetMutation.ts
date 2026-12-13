import { createSetWriter } from '../utils/setWriter';
import { useState } from 'react';
import { getPRs, recomputePRs, upsertPRForSet } from '../lib/api';
import type { ExercisePRSummary } from '../utils/prs';

export function useSetMutation(
  refresh: () => Promise<void>,
  setPRs: (records: ExercisePRSummary[]) => void,
) {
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
    const records = await getPRs();
    setPRs(records);
    return { records, flags };
  }

  async function mutate(write: () => Promise<string | void>) {
    const result = await run(async () => {
      setBusy(true);
      setMessage('');
      return write();
    }, refresh, refreshRecords).catch(error => {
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

  return { busy, message, mutate };
}
