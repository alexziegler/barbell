import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CloudOff, RefreshCw } from 'lucide-react';
import { Account } from '../auth/AuthGate';
import { getExercises, listSetsByDay, type WorkoutSet } from '../lib/api';
import { syncAccount, verify } from '../lib/sync';
import { snapshot } from '../lib/workoutCache';
import { emptySnapshot, enqueue, mergeRemote, type Change, type Snapshot } from '../utils/offline';
import { localDay } from '../utils/workout';
import type { Exercise } from '../types';

function useWorkoutSync() {
  const owner = useContext(Account);
  const [state, setState] = useState(emptySnapshot);
  const [online, setOnline] = useState(navigator.onLine);
  const [noShell, setNoShell] = useState(!('serviceWorker' in navigator));
  const [failed, setFailed] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [record, setRecord] = useState<Awaited<ReturnType<typeof syncAccount>>>();
  const [today, setToday] = useState(localDay);
  const [syncing, setSyncing] = useState(false);
  const channel = useRef<BroadcastChannel>();
  const running = useRef(false);
  const again = useRef(false);
  const pending = state.pending.length + Number(state.rebuild);

  const read = useCallback(async () => {
    try {
      const current = await snapshot(owner);
      setState(current);
      setStorageFailed(false);
      return current;
    } catch {
      setStorageFailed(true);
    }
  }, [owner]);

  const sync = useCallback(async () => {
    if (!navigator.onLine) return;
    if (running.current) { again.current = true; return; }
    running.current = true;
    setSyncing(true);
    try {
      do {
        again.current = false;
        const result = await syncAccount(owner);
        if (result) setRecord(result);
        setFailed(false);
      } while (again.current);
    } catch {
      setFailed(true);
    } finally {
      running.current = false;
      setSyncing(false);
      await read();
      channel.current?.postMessage('updated');
    }
  }, [owner, read]);

  const refresh = useCallback(async () => {
    const day = localDay();
    setToday(day);
    const current = await read();
    if (!current || !navigator.onLine) return;
    if (current.pending.length || current.rebuild) await sync();
    try {
      await verify(owner);
      const baseline = await snapshot(owner);
      const [exercises, rows] = await Promise.all([getExercises(), listSetsByDay(day)]);
      await verify(owner);
      if (day !== localDay() || rows.some(s => s.user_id !== owner) ||
          exercises.some(ex => ex.user_id && ex.user_id !== owner)) return;
      const next = await snapshot(owner, s => mergeRemote(s, baseline.revision, rows, exercises));
      setState(next);
      if (!next.pending.length && !next.rebuild) setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [owner, read, sync]);

  useEffect(() => {
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel('barbell:' + owner);
      channel.current.onmessage = () => { void read(); };
    }
    const resume = () => {
      setOnline(navigator.onLine);
      if (!document.hidden) void refresh();
    };
    const unavailable = () => setNoShell(true);
    window.addEventListener('barbell-offline-unavailable', unavailable);
    const offline = () => setOnline(false);
    let midnight: number;
    function schedule() {
      const next = new Date();
      next.setHours(24, 0, 0, 0);
      midnight = window.setTimeout(() => { resume(); schedule(); }, next.getTime() - Date.now());
    }
    schedule();
    void refresh();
    window.addEventListener('online', resume);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', resume);
    return () => {
      clearTimeout(midnight);
      window.removeEventListener('barbell-offline-unavailable', unavailable);
      channel.current?.close();
      channel.current = undefined;
      window.removeEventListener('online', resume);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [owner, read, refresh]);

  useEffect(() => {
    if (!online || (!failed && !pending)) return;
    const retry = setInterval(() => { if (!running.current) void refresh(); }, 30000);
    return () => clearInterval(retry);
  }, [online, failed, pending, refresh]);

  async function commit(fn: (s: Snapshot) => Snapshot) {
    const saved = await snapshot(owner, fn);
    setState(saved);
    setStorageFailed(false);
    channel.current?.postMessage('updated');
  }

  async function save(kind: Change['kind'], row: WorkoutSet) {
    const change = { key: crypto.randomUUID(), kind, row };
    await commit(value => enqueue(value, change, owner));
    void sync();
  }

  async function addExercise(exercise: Exercise) {
    await commit(value => ({ ...value, exercises: [...value.exercises.filter(e => e.id !== exercise.id), exercise],
      revision: value.revision + 1 }));
  }

  return { ...state, noShell, save, addExercise, record, refresh, online, today, syncing, failed, storageFailed, count: pending };
}

const SyncContext = createContext<ReturnType<typeof useWorkoutSync> | null>(null);
export const useLog = () => useContext(SyncContext)!;

export function WorkoutSync({ children }: { children: ReactNode }) {
  const value = useWorkoutSync();
  const { count, online, syncing, failed, refresh, storageFailed } = value;
  const status = storageFailed ? 'Device storage unavailable. Logging is paused.'
    : !online ? 'Offline · Changes stay on this device until you reconnect.'
    : failed ? 'Could not sync. Check your connection and account.'
    : count ? 'Saving changes from this device…' : '';
  return <SyncContext.Provider value={value}>
    {status && <div className="sync-status" role="status">
      {!online ? <CloudOff size={18} /> : <RefreshCw size={18} />}
      <span>{status} {count > 0 && !syncing && `(${count} pending)`}</span>
      {online && !syncing && <button onClick={refresh}>Retry</button>}
    </div>}
    {value.noShell && <p role="alert">Offline reopening unavailable in this browser.</p>}
    {!online && !value.exercises.length && <p role="status">Connect once to download your exercises before logging offline.</p>}
    {children}
  </SyncContext.Provider>;
}
