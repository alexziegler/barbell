import { Account } from '../auth/AuthGate';
import { Rest } from '../components/RestTimer';
import UndoNotice from '../components/UndoNotice';
import { lastWorkingSet } from '../utils/logging';
import { localDay } from '../utils/workout';
import { useSetMutation } from '../hooks/useSetMutation';
import { useContext, useEffect, useState, useMemo, useRef } from 'react';
import { NotebookPen, BarChart2, Dumbbell, Edit3, Trash2 } from 'lucide-react';
import ExercisePicker from '../components/ExercisePicker';
import SetEditor from '../components/SetEditor';
import EditSetModal from '../components/EditSetModal';
import { addSetBare, listSetsByDay, updateSet, getExercises, type WorkoutSet } from '../lib/api';
import { formatNumber } from '../utils/format';
import type { Exercise } from '../types';
import useSessionState from '../hooks/useSessionState';
import type { PRMetric } from '../utils/prs';

interface GroupedExercise {
  exercise: Exercise;
  sets: WorkoutSet[];
}

interface SetPatch {
  weight?: number;
  reps?: number;
  rpe?: number | null;
  failed?: boolean;
  performed_at?: string;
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
  const [today, setToday] = useState(localDay);
  const [exerciseId, setExerciseId] = useSessionState<string | null>('log:exerciseId:' + userId, null);
  const [celebration, setCelebration] = useState('');
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [sets, setSets] = useState<WorkoutSet[]>([]);
  const [editingSetId, setEditingSetId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const editingSet = useMemo(() => sets.find(s => s.id === editingSetId) || null, [editingSetId, sets]);

  // Memoized values
  const groupedSets = useMemo(() => groupSetsByExercise(sets), [sets]);
  const selectedExercise = useMemo(() => 
    exercises.find(e => e.id === exerciseId), [exercises, exerciseId]
  );

  // Load data
  useEffect(() => { 
    getExercises().then(setExercises).catch(err => {
      console.error('Failed to load exercises:', err);
      setError('Failed to load exercises');
    }); 
  }, []);

  const revision = useRef(0);
  const refreshSets = async () => {
    const request = ++revision.current;
    const day = localDay();
    setToday(day);
    const rows = await listSetsByDay(day);
    if (request === revision.current) setSets(rows);
  };
  const { busy, message, mutate, remove, undoLast, undoLabel } = useSetMutation(async () => {
    setEditingSetId(null);
    setCelebration('');
    await refreshSets();
  }, undefined, rest.cancelSet);

  useEffect(() => {
    let timer: number;
    function loadToday() {
      refreshSets().catch(() => setError("Failed to load today's sets"));
      const midnight = new Date();
      midnight.setHours(24, 0, 0, 0);
      timer = window.setTimeout(loadToday, Math.max(0, midnight.getTime() - Date.now()));
    }
    loadToday();
    return () => window.clearTimeout(timer);
  }, []);

  const onAddSet = async (s: { weight: number; reps: number; rpe?: number|null; failed?: boolean; performed_at?: string }) => {
    if (!exerciseId) { 
      setError('Please select an exercise first');
      return; 
    }
    
    setError(null);
    setCelebration('');
    const flags = await mutate(async () => {
      const row = await addSetBare({ ...s, user_id: userId, exercise_id: exerciseId });
      revision.current++;
      rest.start(rest.durations[exerciseId], selectedExercise?.name ?? 'Rest', row.id, Date.parse(row.performed_at));
      setSets(current => [...current.filter(item => item.id !== row.id), row]);
      return row.id;
    }, async () => { if (today !== localDay()) await refreshSets(); });
    if (!flags) return;
    const hits = { weight: flags.new_weight, '1rm': flags.new_1rm, volume: flags.new_volume };
    const labels = METRIC_ORDER.filter(metric => hits[metric]).map(metric => METRIC_LABEL[metric]);
    if (flags.club_reached_1000) setCelebration('You reached the 1,000 lb club!');
    else if (labels.length) setCelebration('New record · ' + labels.join(' / '));
  };

  const onSaveSet = (id: string, patch: SetPatch) =>
    mutate(async () => { await updateSet(id, patch); });

  const onDelete = (id: string) => {
    return remove(id);
  };

  return (
    <div className="page-container">
      {message && <p role="alert">{message}</p>}
      {error && (
        <div className="error-message">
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
          <ExercisePicker exercises={exercises} busy={busy} value={selectedExercise?.id ?? null} onChange={setExerciseId} onCreated={ex => setExercises(list => [...list, ex])} />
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
    <UndoNotice label={celebration || undoLabel} busy={busy} onUndo={undoLast} />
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
        onSaveSet(editingSet.id, patch);
      }}
    />
    </div>
  );
}
