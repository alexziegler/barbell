import useSessionState from '../hooks/useSessionState';

import { validateSet } from '../utils/workout';

const STORAGE_BASE_KEY = 'log:set-editor';

export default function SetEditor({
  onAdd,
  busy,
  bodyweight,
  units,
}: {
  busy: boolean;
  bodyweight: boolean;
  onAdd: (s: { weight: number; reps: number; rpe?: number|null; failed?: boolean; performed_at?: string }) => void;
  units: 'kg'|'lb';
}) {
  const [weightInput, setWeightInput] = useSessionState<string>(`${STORAGE_BASE_KEY}:weight:${units}`, '');
  const [reps, setReps] = useSessionState<number>(`${STORAGE_BASE_KEY}:reps:${units}`, 5);
  const [includeRpe, setIncludeRpe] = useSessionState<boolean>(`${STORAGE_BASE_KEY}:include-rpe`, true);
  const [rpe, setRpe] = useSessionState<number>(`${STORAGE_BASE_KEY}:rpe:${units}`, 5);
  const [failed, setFailed] = useSessionState<boolean>(`${STORAGE_BASE_KEY}:failed`, false);

  const submit = () => {
    const effort = includeRpe ? rpe : null;
    const result = validateSet(weightInput, reps, effort, bodyweight);
    if (result.error) return alert(result.error);
    // Use current time for new sets
    const performedISO = new Date().toISOString();

    onAdd({
      weight: result.weight,
      reps,
      rpe: effort,
      failed,
      performed_at: performedISO,
    });
  };

  return (
    <div className="set-editor">
      <div className="form-row">
        <div className="form-field weight-field">
          <label>{bodyweight ? "Added weight" : "Weight"} ({units})</label>
          <input
            type="text"
            inputMode="decimal"
            pattern="[0-9]*[.,]?[0-9]*"
            value={weightInput}
            onChange={(e) => setWeightInput(e.target.value)}
            placeholder={units === 'kg' ? 'e.g., 62,5' : 'e.g., 137,5'}
          />
        </div>

        <div className="form-field reps-field">
          <label>Reps</label>
          <input type="number" step={1} value={Number.isFinite(reps) ? reps : ''} onChange={e => setReps(e.target.valueAsNumber)} />
        </div>
      </div>

      <div className="form-row">
        <div className="form-field rpe-field">
          <label><input type="checkbox" checked={includeRpe} onChange={e => setIncludeRpe(e.target.checked)} /> Log RPE (1–10)</label>
          {includeRpe && <div className="rpe-container">
            <input
              className="rpe-slider"
              type="range"
              min={1}
              max={10}
              step={1}
              value={rpe}
              onChange={(e) => setRpe(parseInt(e.target.value))}
            />
            <span className="rpe-value">{rpe}</span>
          </div>}
        </div>

        <div className="form-field failed-field">
          <label>Failed</label>
          <input type="checkbox" checked={failed} onChange={e => setFailed(e.target.checked)} />
        </div>
      </div>

      <div className="form-actions">
        <button className="primary" disabled={busy} onClick={submit}>Add set</button>
      </div>
    </div>
  );
}
