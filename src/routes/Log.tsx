import { Account } from '../auth/AuthGate';
import { Rest } from '../components/RestTimer';
import UndoNotice from '../components/UndoNotice';
import { lastWorkingSet } from '../utils/logging';
import { localDay } from '../utils/workout';
import { useLog } from '../components/WorkoutSync';
import { useContext, useState, useMemo, useRef } from 'react';
import { NotebookPen, BarChart2, Dumbbell, Edit3, Trash2 } from 'lucide-react';
import ExercisePicker from '../components/ExercisePicker';
import SetEditor from '../components/SetEditor';
import EditSetModal from '../components/EditSetModal';
import type { WorkoutSet } from '../lib/api';
import { formatNumber } from '../utils/format';
import type { Exercise } from '../types';
import useSessionState from '../hooks/useSessionState';
import type { PRMetric } from '../utils/prs';

interface GroupedExercise {
  exercise: Exercise;
  sets: WorkoutSet[];
}

const METRIC_ORDER: PRMetric[] = ['weight', '1rm', 'volume'];
const METRIC_LABEL: Record<PRMetric, string> = {
  weight: 'Heaviest',
  '1rm': 'Best 1RM',
  volume: 'Best Volume',
};

// Helper functions
const groupSetsByExercise = (sets: WorkoutSet[]): GroupedExercise[] => {
  const grouped = sets.reduce((acc, set) => {
    const exerciseId = set.exercise_id;
    if (!acc[exerciseId]) {
      acc[exerciseId] = {
        exercise: set.exercise,
        sets: []
      };
    }
    acc[exerciseId].sets.push(set);
    return acc;
  }, {} as Record<string, GroupedExercise>);

  return Object.values(grouped);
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
  const groupedSets = useMemo(() => groupSetsByExercise(sets), [sets]);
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
    <div className="page-container">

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

      {/* Log a Set Block */}
      <div className="card">
        <h3 className="page-title">
          <NotebookPen size={18} className="text-primary" style={{ marginRight: 8 }} />
          Log a Set
        </h3>
        
        {/* Exercise Selection */}
        <div className="mb-lg mt-lg">
          <ExercisePicker exercises={exercises} busy={busy} value={selectedExercise?.id ?? null} onChange={setExerciseId} onCreated={log.addExercise} />
        </div>

        {/* Set Editor */}
        {selectedExercise && (
          <SetEditor key={selectedExercise.id + today} exercise={selectedExercise} today={today}
            latest={lastWorkingSet(sets.filter(set => set.exercise_id === exerciseId))}
            busy={busy} onAdd={onAddSet} />
        )}


        {!selectedExercise && (
          <div className="empty-state empty-state--small">
            <div className="empty-state__icon text-primary"><Dumbbell size={32} /></div>
            <div className="empty-state__title">Select an exercise to start logging sets</div>
          </div>
        )}
      </div>

        {/* Today's Sets Block */}
      <div className="card">
        <h3 className="page-title mb-base">
          <BarChart2 size={18} className="text-primary" style={{ marginRight: 8 }} />
          Today's Sets
          {sets.length > 0 && (
            <span className="page-subtitle">
              ({sets.length} set{sets.length > 1 ? 's' : ''})
            </span>
          )}
        </h3>
        
        {groupedSets.length ? (
          <div className="space-y-lg ">
                  {groupedSets.map(({ exercise, sets: exerciseSets }) => (
                      <div key={exercise.id} className="exercise-group">
                        <div className="exercise-header">
                          <div className="exercise-badge">
                            {exercise.short_name ?? exercise.name}
                          </div>
                          <div className="exercise-count">
                            {exerciseSets.length} set{exerciseSets.length > 1 ? 's' : ''}
                          </div>
                        </div>
                        
                        <div className="exercise-sets">
                  {exerciseSets.map((s: WorkoutSet) => (
                      <div key={s.id} className="set-row">
                        <div className="set-info">
                          <span className="set-weight">{Number(s.weight) === 0 ? "Bodyweight" : formatNumber(Number(s.weight))}</span>
                          <span className="set-separator">×</span>
                          <span className="set-reps">{s.reps}</span>
                          {s.rpe && (
                            <>
                              <span className="set-separator">(</span>
                              <span className="set-rpe">{s.rpe}</span>
                              <span className="set-separator">)</span>
                            </>
                          )}
                          {s.notes === 'Warm-up' && <span>Warm-up</span>}
                          {s.failed && <span className="set-failed">❌</span>}
                        </div>
                        <div className="set-actions">
                          <button 
                            disabled={busy}
                            className="ghost btn-icon"
                            onClick={() => setEditingSetId(s.id)}
                            aria-label={`Edit set: ${formatNumber(Number(s.weight))} kg × ${s.reps} reps`}
                          >
                            <Edit3 size={16} />
                          </button>
                          <button 
                            disabled={busy}
                            className="ghost btn-icon"
                            onClick={() => onDelete(s.id)}
                            aria-label={`Delete set: ${formatNumber(Number(s.weight))} kg × ${s.reps} reps`}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>
                    ))}
                        </div>
                      </div>
                    ))}
                  </div>
        ) : (
          <div className="empty-state">
            <div className="empty-state__icon text-primary"><BarChart2 size={40} /></div>
            <div className="empty-state__title">No sets logged today yet</div>
            <div className="empty-state__subtitle">Start by selecting an exercise above</div>
          </div>
        )}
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
