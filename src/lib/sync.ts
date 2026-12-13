import { supabase } from './supabaseClient';
import { snapshot } from './workoutCache';
import { drain, type Change } from '../utils/offline';
import { recomputePRs, upsertPRForSet } from './api';

export async function verify(owner: string) {
  const { data, error } = await supabase.auth.getSession();
  if (error || data.session?.user.id !== owner) throw new TypeError('Sign in to sync this account');
}

async function send({ kind, row }: Change) {
  const { exercise, ...set } = row;
  await verify(set.user_id);
  const table = supabase.from('sets');
  if (kind === 'insert') {
    // The device creates the ID once. A retry never overwrites a newer edit.
    const { error } = await table.upsert(set, { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw error;
  } else if (kind === 'delete') {
    const { data, error } = await table.delete().eq('user_id', set.user_id).eq('id', set.id).select('id');
    if (error) throw error;
    if (!data.length) {
      await verify(set.user_id);
      const check = await table.select('id').eq('user_id', set.user_id).eq('id', set.id);
      if (check.error || check.data.length) throw new Error('Deletion not confirmed');
    }
  } else {
    const { weight, reps, rpe, failed, exercise_id, performed_at } = set;
    const { error } = await table.update({ weight, reps, rpe, failed, exercise_id, performed_at })
      .eq('user_id', set.user_id).eq('id', set.id).select('id').single();
    if (error) throw error;
  }
}

export async function syncAccount(owner: string) {
  const run = async (): Promise<{ id: string; flags: Awaited<ReturnType<typeof upsertPRForSet>> } | undefined> => {
    const initial = await snapshot(owner);
    let record;
    await drain(owner, initial, send, fn => snapshot(owner, fn), async id => {
      await verify(owner);
      if (id) record = { id, flags: await upsertPRForSet(id) };
      else await recomputePRs();
    });
    return record;
  };
  return navigator.locks ? navigator.locks.request('barbell-sync:' + owner, run) : run();
}
