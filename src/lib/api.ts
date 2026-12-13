import { lastWorkingSet, workoutPage } from '../utils/logging';
import { supabase } from './supabaseClient';
import type { Exercise, SetEntry } from '../types';
import { localDay } from '../utils/workout';
import type { ExercisePRSummary } from '../utils/prs';

function deviceZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function localDayStartISO(dayISO: string) {
  // dayISO = 'YYYY-MM-DD' in local tz
  const d = new Date(`${dayISO}T00:00:00`);
  return d.toISOString(); // converts local midnight → UTC ISO for Supabase
}

function localNextDayStartISO(dayISO: string) {
  const d = new Date(`${dayISO}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return d.toISOString();
}

export async function getExercises(): Promise<Exercise[]> {
  const { data, error } = await supabase
    .from('exercises')
    .select('id, user_id, name, short_name, is_bodyweight')
    .order('name', { ascending: true });
  if (error) throw error;
  return (data ?? []) as Exercise[];
}

export async function updateSet(
  id: string,
  patch: Partial<Pick<SetEntry,'exercise_id'|'weight'|'reps'|'rpe'|'failed'>> & { performed_at?: string }
): Promise<SetEntry> {
  const { data, error } = await supabase.from('sets').update(patch).eq('id', id).select('*').single();
  if (error) throw error;
  return data as SetEntry;
}

export async function deleteSet(id: string): Promise<SetEntry> {
  const { data, error } = await supabase.from('sets').delete().eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function restoreSet(row: SetEntry) {
  const { error } = await supabase.from('sets').insert(row);
  if (error) throw error;
}

export async function signOut() { await supabase.auth.signOut(); }

// After inserting a set, update PRs; returns which metrics are new PRs
export async function upsertPRForSet(setId: string): Promise<{
  new_weight?: boolean;
  new_1rm?: boolean;
  new_volume?: boolean;
  club_total_1rm?: number | null;       // sum of best Bench + Deadlift + Squat 1RM
  club_reached_1000?: boolean;   // true if just crossed >= 1000
}> {
  const { data, error } = await supabase.rpc('upsert_pr_for_set', { p_set_id: setId, p_timezone: deviceZone() });
  if (error) throw error;
  // Return with safe defaults so callers don't crash if fields are missing
  return ({
    new_weight: false,
    new_1rm: false,
    new_volume: false,
    ...((data ?? {}) as any),
  });
}

export async function recomputePRs(): Promise<void> {
  // Keep the rebuild in a single database transaction.
  const { error } = await supabase.rpc('recompute_prs', { p_timezone: deviceZone() });
  if (error) throw error;
}

// Fetch precomputed PRs for the current user, both metrics
export async function getPRs(): Promise<ExercisePRSummary[]> {
  const { data, error } = await supabase
    .rpc('workout_records', { p_timezone: deviceZone() })
    .select('exercise_id, metric, value, performed_at, exercise:exercises(name)');
  if (error) throw error;

  const byEx: Record<string, {
    name: string;
    weight?: { value: number; dateISO: string };
    onerm?: { value: number; dateISO: string };
    volume?: { value: number; dateISO: string };
  }> = {};

  for (const r of (data ?? []) as any[]) {
    const exId = r.exercise_id as string;
    const metric = r.metric as string;
    const name = r.exercise?.name ?? '—';
    if (!byEx[exId]) byEx[exId] = { name };
    if (metric === 'weight') byEx[exId].weight = { value: Number(r.value), dateISO: r.performed_at };
    if (metric === '1rm') byEx[exId].onerm = { value: Number(r.value), dateISO: r.performed_at };
    if (metric === 'volume') byEx[exId].volume = { value: Number(r.value), dateISO: r.performed_at };
  }

  return Object.entries(byEx)
    .map(([exerciseId, v]) => ({
      exerciseId,
      exerciseName: v.name,
      weightPR: v.weight ?? null,
      oneRMPR: v.onerm ?? null,
      volumePR: v.volume ?? null,
    }))
    .sort((a, b) => a.exerciseName.localeCompare(b.exerciseName));
}


export async function createExercise(input: { name: string; short_name: string | null; is_bodyweight: boolean }) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');
  const payload = {
    user_id: user.id,
    name: input.name.trim(),
    is_bodyweight: input.is_bodyweight,
    short_name: input.short_name?.trim() || null,
  };
  const { data, error } = await supabase
    .from('exercises')
    .insert(payload)
    .select('*')
    .single();
  if (error) throw error;
  return data as Exercise;
}

// Create a set (sets-only; uses performed_at)
export async function addSetBare(set: {
  user_id: string;
  exercise_id: string;
  weight: number;
  reps: number;
  rpe?: number | null;
  failed?: boolean;
  performed_at?: string;   // ISO string
}) {
  // The account comes from AuthGate. Supabase enforces ownership through RLS.
  const payload = {
    user_id: set.user_id,
    exercise_id: set.exercise_id,
    weight: set.weight,
    reps: set.reps,
    rpe: set.rpe ?? null,
    failed: !!set.failed,
    performed_at: set.performed_at ?? new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('sets')
    .insert(payload)
    .select('*, exercise:exercises(*)')
    .single();
  if (error) throw error;
  return data as SetEntry & { exercise: Exercise };
}

// List sets for a specific local day [start, end)
export async function listSetsByDay(dayISO: string) {
  const startISO = localDayStartISO(dayISO);
  const endISO = localNextDayStartISO(dayISO);
  const { data, error } = await supabase
    .from('sets')
    .select('*, exercise:exercises(*)')
    .gte('performed_at', startISO)
    .lt('performed_at', endISO)
    .order('performed_at', { ascending: true });
  if (error) throw error;
  return data as (SetEntry & { exercise: Exercise })[];
}

export type WorkoutSet = SetEntry & { exercise: Exercise };
export type WorkoutDay = { day: string; sets: WorkoutSet[] };

export function listWorkouts(exerciseId: string, before?: string, limit = 20) {
  return workoutPage<WorkoutSet>(async (offset, size) => {
    let query = supabase.from('sets').select('*, exercise:exercises(*)')
      .order('performed_at', { ascending: false }).order('id', { ascending: false });
    if (exerciseId) query = query.eq('exercise_id', exerciseId);
    if (before) query = query.lt('performed_at', localDayStartISO(before));
    const { data, error } = await query.range(offset, offset + size - 1);
    if (error) throw error;
    return data as WorkoutSet[];
  }, row => localDay(new Date(row.performed_at)), limit, limit === 1 ? 24 : 250);
}

export async function previousWorkout(exerciseId: string, today: string) {
  const { days, more } = await listWorkouts(exerciseId, today, 1);
  const previous = days[0];
  const last = lastWorkingSet(previous?.sets ?? []);
  if (last || !more) return { previous, last };
  // An entire session may consist of failed attempts or warm-ups.
  const { data, error } = await supabase.from('sets').select('*')
    .eq('exercise_id', exerciseId).lt('performed_at', localDayStartISO(previous.day))
    .eq('failed', false).or('notes.is.null,notes.neq.Warm-up')
    .order('performed_at', { ascending: false }).order('id', { ascending: false })
    .limit(1).maybeSingle();
  if (error) throw error;
  return { previous, last: data as SetEntry | null };
}
