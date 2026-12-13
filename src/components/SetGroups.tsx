import { Pencil, Trash2 } from 'lucide-react';
import type { WorkoutSet } from '../lib/api';
import { formatNumber } from '../utils/format';

export function effortColor(value: number) {
  if (value < 4) return '#34d579';
  if (value < 6) return `rgb(${(value - 4) * 127.5}, 204, 0)`;
  if (value < 8) return `rgb(255, ${204 * (8 - value) / 2}, 0)`;
  return '#ff5156';
}

const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

export default function SetGroups({ sets, busy, onEdit, onDelete }: {
  sets: WorkoutSet[];
  busy: boolean;
  onEdit: (row: WorkoutSet) => void;
  onDelete?: (id: string) => void;
}) {
  const groups = new Map<string, WorkoutSet[]>();
  for (const set of sets) {
    if (!groups.has(set.exercise_id)) groups.set(set.exercise_id, []);
    groups.get(set.exercise_id)!.push(set);
  }

  return <div className="grouped-sets">
    {Array.from(groups, ([id, rows]) => {
      return <section key={id} className="exercise-group">
        <h3 className="exercise-header">
          {rows[0].exercise.name}
          <AverageRating sets={rows} />
        </h3>
        <div className="exercise-sets">
          {rows.map(row => {
            const load = Number(row.weight) === 0 ? 'Bodyweight' : formatNumber(row.weight) + ' kg';
            const description = load + ' × ' + row.reps;
            return <div key={row.id} className="set-row">
              <div className="set-info">
                <span className="set-weight">{load}</span> × {row.reps}
                {row.notes === 'Warm-up' && <small>Warm-up</small>}
                {row.failed && <small className="text-danger">Failed</small>}
              </div>
              {row.rpe != null && <span className="set-rpe" style={{ color: effortColor(row.rpe) }} aria-label={`RPE ${row.rpe}`}>{row.rpe}</span>}
              <time dateTime={row.performed_at}>{time.format(new Date(row.performed_at))}</time>
              <button disabled={busy} className="ghost btn-icon" onClick={() => onEdit(row)} aria-label={'Edit set: ' + description}>
                <Pencil size={16} />
              </button>
              {onDelete && <button disabled={busy} className="ghost btn-icon delete" onClick={() => onDelete(row.id)} aria-label={'Delete set: ' + description}>
                <Trash2 size={16} />
              </button>}
            </div>;
          })}
        </div>
      </section>;
    })}
  </div>;
}

export function AverageRating({ sets }: { sets: WorkoutSet[] }) {
  const ratings = sets.flatMap(row => row.rpe == null ? [] : [Number(row.rpe)]);
  if (!ratings.length) return null;
  const average = ratings.reduce((a, b) => a + b) / ratings.length;
  return <span className="avg-rating" style={{ color: effortColor(average) }}>
    Avg RPE {average.toFixed(1)}
  </span>;
}
