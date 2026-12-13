import { useLog } from './WorkoutSync';
import { Plus, ChevronsUpDown } from 'lucide-react';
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
  const { online } = useLog();
  const [open, setOpen] = useState(false);

  return (
    <div className="exercise-picker">
      <label htmlFor="exercise">Exercise</label>
        <div className="exercise-picker-row">
          <div className="value-picker">
          <select id="exercise" disabled={busy} aria-label="Exercise" value={value ?? ''} onChange={e => onChange(e.target.value)}>
            <option value="" disabled>Select exercise</option>
            {exercises.map(e => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          <ChevronsUpDown size={16} />
          </div>
          <button disabled={busy || !online} aria-label="Add exercise" type="button" className="add-exercise-btn" onClick={() => setOpen(true)}><Plus size={19} /></button>
        </div>

      <AddExerciseModal
        open={open}
        onClose={() => setOpen(false)}
        onCreated={async (ex) => {
          await onCreated(ex);
          onChange(ex.id);
        }}
      />
    </div>
  );
}