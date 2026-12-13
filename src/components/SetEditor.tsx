import { effortColor } from './SetGroups';
import { useContext, useEffect, useState } from 'react';
import { ArrowDownToLine, Repeat2, Plus, Minus, ChevronsUpDown } from 'lucide-react';
import { useLog } from './WorkoutSync';
import { Rest } from './RestTimer';
import { previousWorkout, type WorkoutDay } from '../lib/api';
import type { Exercise, SetEntry } from '../types';
import { adjustedWeight, restPresets, clockLabel } from '../utils/logging';
import { validateSet } from '../utils/workout';
import { formatNumber } from '../utils/format';

type Input = Pick<SetEntry, 'weight' | 'reps' | 'rpe' | 'failed' | 'performed_at'>;

function summary(set: SetEntry) {
  return (set.weight ? formatNumber(set.weight) + ' kg' : 'Bodyweight') + ' × ' + set.reps;
}

export default function SetEditor({ exercise, today, latest, busy, onAdd }: {
  exercise?: Exercise; today: string; latest?: SetEntry; busy: boolean;
  onAdd: (input: Input) => void;
}) {
  const { online } = useLog();
  const [invalid, setInvalid] = useState('');
  const rest = useContext(Rest)!;
  const [previous, setPrevious] = useState<WorkoutDay>();
  const [prior, setPrior] = useState<SetEntry | null>();
  const [loadError, setLoadError] = useState(false);
  const last = latest ?? prior;
  const [draft, setDraft] = useState<{ weight: string; reps: string }>();
  const weight = draft?.weight ?? String(last?.weight ?? (exercise?.is_bodyweight ? 0 : 60));
  const reps = draft?.reps ?? String(last?.reps ?? 5);
  const [includeRpe, setIncludeRpe] = useState(true);
  const [rpe, setRpe] = useState(5);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!online || !exercise) return;
    setLoadError(false);
    let active = true;
    previousWorkout(exercise.id, today).then(({ previous, last }) => {
      if (!active) return;
      setPrevious(previous);
      setPrior(last ?? null);
    }).catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [exercise?.id, today, online]);

  function submit(inputWeight: string, count: number, effort: number | null, failed: boolean) {
    if (!exercise) return;
    const result = validateSet(inputWeight, count, effort, exercise?.is_bodyweight);
    if (result.error) return setInvalid(result.error);
    setInvalid('');
    onAdd({ weight: result.weight, reps: count, rpe: effort, failed, performed_at: new Date().toISOString() });
  }

  return <div className="set-editor" onChange={() => setInvalid('')} onKeyDown={event => {
    if (event.key === 'Enter' && ['load', 'count'].includes((event.target as HTMLElement).id)) {
      event.preventDefault();
      if (!event.repeat) event.currentTarget.querySelector<HTMLButtonElement>('.primary')?.click();
    }
  }}>
    {invalid && <span className="input-error" role="alert">{invalid}</span>}
    {online && loadError && <span role="alert">Could not load the previous workout.</span>}
    {previous && <details className="previous-workout">
      <summary>Previous workout · {new Date(previous.day + 'T00:00:00').toLocaleDateString('en-GB', { dateStyle: 'medium' })}</summary>
      {previous.sets.map(item =>
        <button key={item.id} disabled={busy} onClick={() => setDraft({ weight: String(item.weight), reps: String(item.reps) })}>
          {summary(item)} {item.failed && ' · Failed'} {item.notes === 'Warm-up' && ' · Warm-up'}
          <ArrowDownToLine size={15} />
        </button>
      )}
    </details>}
    {exercise && <div className="input-row auto-rest">
      <label htmlFor="rest">Auto rest</label>
      <div className="value-picker">
        <select id="rest" value={rest.durations[exercise.id] ?? 0}
          onChange={e => rest.configure(exercise.id, Number(e.target.value))}>
          <option value={0}>Off</option>
          {restPresets.map(s => <option key={s} value={s}>{clockLabel(s)}</option>)}
        </select>
        <ChevronsUpDown size={16} />
      </div>
    </div>}
    <fieldset className="details-fields" disabled={!exercise}>
      <h2 className="section-label">Set Details</h2>
      <div className="input-group">
        <div className="input-row">
          <label htmlFor="load">{exercise?.is_bodyweight ? 'Added weight' : 'Weight'}</label>
          <input id="load" type="text" inputMode="decimal" value={weight} onChange={e => setDraft({ weight: e.target.value, reps })} />
          <span className="unit">kg</span>
        </div>
        <div className="weight-steps">
        {[-5, -2.5, -1.25, 1.25, 2.5, 5].map(delta => {
          const adjusted = adjustedWeight(weight, delta);
          return <button key={delta} disabled={adjusted === null}
            onClick={() => adjusted !== null && setDraft({ weight: adjusted, reps })}>
            {delta > 0 ? '+' : ''}{delta}
          </button>;
        })}
      </div>
        <div className="input-row">
          <label htmlFor="count">Reps</label>
          <input id="count" type="number" min={1} step={1} value={reps} onChange={e => setDraft({ weight, reps: e.target.value })} />
          <div className="stepper">
            <button aria-label="Decrease reps" disabled={Number(reps) <= 1} onClick={() => setDraft({weight, reps: String(Number(reps) - 1)})}><Minus size={18}/></button>
            <button aria-label="Increase reps" onClick={() => setDraft({weight, reps: String(Number(reps) + 1)})}><Plus size={18}/></button>
          </div>
        </div>
      </div>
      <h2 className="section-label">Difficulty (RPE)</h2>
      <div className="input-group">
        <div className="input-row toggle-row">
          <label htmlFor="effort-toggle">Log RPE</label>
          <input className="switch" id="effort-toggle" type="checkbox" role="switch" checked={includeRpe} onChange={e => setIncludeRpe(e.target.checked)} />
          <label htmlFor="failed">Failed</label>
          <input id="failed" className="switch" role="switch" type="checkbox" checked={failed} onChange={e => setFailed(e.target.checked)} />
        </div>
        {includeRpe && <div className="effort">
          <div className="input-row"><label htmlFor="effort">RPE</label>
            <output htmlFor="effort" style={{color: effortColor(rpe)}}>{rpe}</output>
          </div>
          <input id="effort" className="rpe-slider" type="range" min={1} max={10}
            value={rpe} onChange={e => setRpe(e.target.valueAsNumber)} />
        </div>}
      </div>
    </fieldset>
    <div className="form-actions">
      <button className="primary" disabled={!exercise || busy || (online && !draft && !last && prior === undefined && !loadError)}
        onClick={() => submit(weight, Number(reps), includeRpe ? rpe : null, failed)}>
        {busy ? 'Saving…' : 'Log Set'}
      </button>
    </div>
    {last && <button className="repeat-set" disabled={busy}
      onClick={() => submit(String(last.weight), last.reps, last.rpe, false)}>
      <Repeat2 size={16} /> Repeat {summary(last)}
    </button>}
  </div>;
}
