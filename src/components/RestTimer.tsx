import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Timer } from 'lucide-react';
import { Account } from '../auth/AuthGate';
import useSessionState from '../hooks/useSessionState';
import { clockLabel, remaining, restPresets } from '../utils/logging';

type Interval = { end: number; label: string; setId?: string };
type RestControls = {
  start: (seconds: number, label: string, setId?: string, start?: number) => void;
  cancelSet: (id: string) => void;
  durations: Record<string, number>;
  configure: (id: string, seconds: number) => void;
};
export const Rest = createContext<RestControls | null>(null);

export function RestProvider({ children }: { children: ReactNode }) {
  const account = useContext(Account);
  const key = 'barbell:rest:' + account;
  const [timer, setTimer] = useSessionState<Interval | null>(key, null);
  const [durations, setDurations] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}; }
    catch { return {}; }
  });
  const controls: RestControls = {
    durations,
    configure(id, seconds) {
      const next = { ...durations, [id]: seconds };
      setDurations(next);
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* In-memory only */ }
    },
    start(seconds, label, setId, start = Date.now()) {
      if (restPresets.includes(seconds)) setTimer({ end: start + seconds * 1000, label, setId });
    },
    cancelSet(id) { setTimer(prev => prev?.setId === id ? null : prev); },
  };
  return <Rest.Provider value={controls}>
    {timer && <Countdown key={timer.end} timer={timer} stop={() => setTimer(null)}
      extend={() => setTimer({ ...timer, end: timer.end + 30000 })} />}
    {children}
  </Rest.Provider>;
}

function Countdown({ timer, stop, extend }: { timer: Interval; stop: () => void; extend: () => void }) {
  const [seconds, setSeconds] = useState(() => remaining(timer.end, Date.now()));
  const active = seconds > 0;
  useEffect(() => {
    if (!active) return;
    const tick = () => setSeconds(remaining(timer.end, Date.now()));
    const handle = window.setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(handle);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [active, timer.end]);

  return <div className="rest-banner">
    <Timer size={18} />
    <span>{timer.label}</span>
    {active ? <>
      <strong role="timer">{clockLabel(seconds)}</strong>
      <button onClick={extend}>+30s</button>
    </> : <strong role="status">Rest complete</strong>}
    <button onClick={stop}>{active ? 'Stop' : 'Dismiss'}</button>
  </div>;
}
