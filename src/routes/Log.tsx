import { Account } from '../auth/AuthGate';
import { Rest } from '../components/RestTimer';
import UndoNotice from '../components/UndoNotice';
import { lastWorkingSet, restPresets, clockLabel } from '../utils/logging';
import { localDay } from '../utils/workout';
import { useLog } from '../components/WorkoutSync';
import { useContext, useState, useMemo, useRef } from 'react';
import { Dumbbell, Timer } from 'lucide-react';
import ExercisePicker from '../components/ExercisePicker';
import SetEditor from '../components/SetEditor';
import EditSetModal from '../components/EditSetModal';
import type { WorkoutSet } from '../lib/api';
import SetGroups from '../components/SetGroups';
import useSessionState from '../hooks/useSessionState';
import type { PRMetric } from '../utils/prs';

const METRIC_ORDER: PRMetric[] = ['weight', '1rm', 'volume'];
const METRIC_LABEL: Record<PRMetric, string> = {
  weight: 'Heaviest',
  '1rm': 'Best 1RM',
  volume: 'Best Volume',
};

export default function Log() {

  const userId = useContext(Account);
  const rest = useContext(Rest)!;
  const log = useLog();
  const { today, exercises } = log;
  const sets = useMemo(() => log.rows.filter(row => localDay(new Date(row.performed_at)) === today), [log.rows, today]);
  const [exerciseId, setExerciseId] = useSessionState<string | null>('log:exerciseId:' + userId, null);
  const [undo, setUndo] = useState<{ kind: 'insert' | 'delete'; row: WorkoutSet } | null>(null);
  const [saving, setSaving] = useState(false);
  const locked = useRef(false);
  const busy = saving || log.storageFailed;
  const [editingSetId, setEditingSetId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const editingSet = useMemo(() => sets.find(s => s.id === editingSetId) || null, [editingSetId, sets]);

  // Memoized values
  const selectedExercise = useMemo(() => 
    exercises.find(e => e.id === exerciseId), [exercises, exerciseId]
  );

  async function save(kind: 'insert' | 'update' | 'delete', row: WorkoutSet, reversing = false) {
    if (locked.current) return;
    locked.current = true;
    setSaving(true);
    setError(null);
    try {
      await log.save(kind, row);
      setEditingSetId(null);
      setUndo(reversing || kind === 'update' ? null : { kind, row });
      if (kind === 'delete') rest.cancelSet(row.id);
      if (kind === 'insert' && !reversing) {
        rest.start(rest.durations[row.exercise_id], row.exercise.name, row.id, Date.parse(row.performed_at));
      }
    } catch {
      setError('Could not save on this device. Check available storage and try again.');
    } finally {
      locked.current = false;
      setSaving(false);
    }
  }

  const onAddSet = (input: Pick<WorkoutSet, 'weight' | 'reps' | 'rpe' | 'failed' | 'performed_at'>) => {
    if (!selectedExercise) return;
    return save('insert', { ...input, id: crypto.randomUUID(), user_id: userId,
      exercise_id: selectedExercise.id, exercise: selectedExercise, notes: null, created_at: new Date().toISOString() });
  };

  function onDelete(id: string) {
    const row = sets.find(item => item.id === id);
    if (row) void save('delete', row);
  }

  function undoLast() {
    if (undo) void save(undo.kind === 'insert' ? 'delete' : 'insert', undo.row, true);
  }

  const flags = undo?.kind === 'insert' && log.record?.id === undo.row.id ? log.record.flags : null;
  const hits = { weight: flags?.new_weight, '1rm': flags?.new_1rm, volume: flags?.new_volume };
  const labels = METRIC_ORDER.filter(metric => hits[metric]).map(metric => METRIC_LABEL[metric]);
  const undoLabel = !undo ? null : undo.kind === 'delete' ? 'Set deleted'
    : flags?.club_reached_1000 ? 'You reached the 1,000 lb club!'
    : labels.length ? 'New record · ' + labels.join(' / ') : 'Set added';

  return (
    <div className="page-container log-page">

      {error && (
        <div className="error-message" role="alert">
          {error}
          <button 
            className="error-dismiss" 
            onClick={() => setError(null)}
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}

      <div className="log-layout">
        <section className="log-entry">
          <div className="screen-heading">
            <h1>Log</h1>
            <div className="timer-menu" title="Start rest timer">
              <Timer size={21} />
              <select aria-label="Start rest timer" value="" onChange={event => rest.start(Number(event.target.value), selectedExercise?.name ?? 'Rest')}>
                <option value="" disabled>Start rest timer</option>
                {restPresets.map(seconds => <option key={seconds} value={seconds}>{clockLabel(seconds)}</option>)}
              </select>
            </div>
          </div>
          <ExercisePicker exercises={exercises} busy={busy} value={selectedExercise?.id ?? null}
            onChange={setExerciseId} onCreated={log.addExercise} />
          <SetEditor key={selectedExercise?.id + today} exercise={selectedExercise} today={today}
            latest={lastWorkingSet(sets.filter(set => set.exercise_id === exerciseId))}
            busy={busy} onAdd={onAddSet} />
        </section>

        <section className="today-panel">
          <div className="screen-heading">
            <h2>Today’s Sets</h2>
            <time dateTime={today}>{new Date(today + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</time>
          </div>
          {sets.length ? <SetGroups sets={sets} busy={busy} onEdit={row => setEditingSetId(row.id)} onDelete={onDelete} /> :
            <div className="empty-workout"><Dumbbell size={38} /><span>No sets logged yet</span></div>}
        </section>
      </div>
      <UndoNotice label={undoLabel} busy={busy} onUndo={undoLast} />
      {/* Edit Set Modal */}
      <EditSetModal
        busy={busy}
        open={!!editingSet}
        set={editingSet}
        exercises={exercises}
        onClose={() => setEditingSetId(null)}
        onDelete={editingSet ? (() => onDelete(editingSet.id)) : undefined}
        onSave={(patch) => {
          if (!editingSet) return;
          const exercise = exercises.find(ex => ex.id === patch.exercise_id);
          if (exercise) void save('update', { ...editingSet, ...patch, exercise });
        }}
      />
    </div>
  );
}
