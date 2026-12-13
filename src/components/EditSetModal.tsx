import { useEffect, useState } from 'react';
import type { Exercise } from '../types';

import { editedTimestamp, localMinute, validateSet } from '../utils/workout';

export default function EditSetModal({
  open,
  busy,
  set,
  exercises,
  onClose,
  onSave,
  onDelete,
}: {
  busy: boolean;
  open: boolean;
  set: any | null;
  exercises: Exercise[];
  onClose: () => void;
  onSave: (patch: { exercise_id: string; weight: number; reps: number; rpe: number | null; failed: boolean; performed_at?: string }) => void;
  onDelete?: () => void;
}) {
  const [exerciseId, setExerciseId] = useState<string>('');
  const [reps, setReps] = useState<number>(0);
  const [rpe, setRpe] = useState<number | ''>('');
  const [failed, setFailed] = useState<boolean>(false);
  const [weightStr, setWeightStr] = useState<string>('');
  const [performedAt, setPerformedAt] = useState<string>('');

  useEffect(() => {
    if (!open || !set) return;
    setExerciseId(set.exercise_id);
    setReps(Number(set.reps));
    setRpe(set.rpe ?? '');
    setFailed(!!set.failed);
    setWeightStr(String(set.weight).replace('.', ','));
    const base = set.performed_at || set.created_at || new Date().toISOString();
    setPerformedAt(localMinute(new Date(base)));
  }, [open, set]);

  if (!open || !set) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={busy ? undefined : onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>✏️ Edit Set</h3>
        <form className="form-grid" onSubmit={(event) => {
          event.preventDefault();
          const effort = rpe === '' ? null : rpe;
          const allowZero = (set.exercise_id === exerciseId && Number(set.weight) === 0)
            || exercises.some(ex => ex.id === exerciseId && ex.is_bodyweight);
          const result = validateSet(weightStr, reps, effort, allowZero);
          if (result.error) return alert(result.error);
          const timestamp = editedTimestamp(performedAt, set.performed_at ?? set.created_at);
          if (!timestamp) return alert('Choose a valid local date and time.');
          onSave({ exercise_id: exerciseId, weight: result.weight, reps, rpe: effort, failed, performed_at: timestamp });
        }}>
          <div className="form-field">
            <label>Exercise</label>
            <select value={exerciseId} onChange={(e) => setExerciseId(e.target.value)}>
              {exercises.map((ex) => (
                <option key={ex.id} value={ex.id}>{ex.name}</option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label>Weight (kg)</label>
            <input className="input-compact" type="text" inputMode="decimal" pattern="[0-9]*[.,]?[0-9]*" value={weightStr} onChange={(e) => setWeightStr(e.target.value)} />
          </div>

          <div className="form-field">
            <label>Reps</label>
            <input className="input-compact" type="number" value={Number.isFinite(reps) ? reps : ''} onChange={(e) => setReps(e.target.valueAsNumber)} />
          </div>

          <div className="form-field">
            <label>RPE</label>
            <input className="input-compact" type="number" step={0.5} value={rpe} onChange={(e) => setRpe(e.target.value === '' ? '' : parseFloat(e.target.value))} />
          </div>

          <div className="form-field">
            <label>Failed</label>
            <input type="checkbox" checked={failed} onChange={(e) => setFailed(e.target.checked)} />
          </div>

          <div className="form-field">
            <label>Date & Time</label>
            <input required type="datetime-local" value={performedAt} onChange={(e) => setPerformedAt(e.target.value)} />
          </div>

          <div className="form-actions">
            {onDelete && (
              <button disabled={busy} type="button" onClick={onDelete}>Delete</button>
            )}
            <button disabled={busy} type="button" className="ghost" onClick={onClose}>Cancel</button>
            <button disabled={busy} type="submit" className="primary">Save</button>
          </div>
        </form>
      </div>
    </div>
  );
}

