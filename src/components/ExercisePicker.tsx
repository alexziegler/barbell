import { useState } from 'react';
import type { Exercise } from '../types';
import AddExerciseModal from './AddExerciseModal';

export default function ExercisePicker({
  value, onChange, onCreated, exercises, busy,
}: {
  value: string | null;
  onChange: (id: string) => void;
  onCreated: (ex: Exercise) => void;
  exercises: Exercise[];
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="exercise-picker">
      <label>Exercise</label>
        <div className="exercise-picker-row">
          <select disabled={busy} aria-label="Exercise" value={value ?? ''} onChange={e => onChange(e.target.value)}>
            <option value="" disabled>Select…</option>
            {exercises.map(e => (
              <option key={e.id} value={e.id}>
                {e.short_name ?? e.name}
              </option>
            ))}
          </select>
          <button disabled={busy} aria-label="Add exercise" type="button" className="add-exercise-btn" onClick={() => setOpen(true)}>+</button>
        </div>

      <AddExerciseModal
        open={open}
        onClose={() => setOpen(false)}
        onCreated={(ex) => {
          onCreated(ex);
          onChange(ex.id);
        }}
      />
    </div>
  );
}