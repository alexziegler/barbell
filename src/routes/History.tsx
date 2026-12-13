import { localDay } from '../utils/workout';
import SetGroups, { AverageRating } from '../components/SetGroups';
import { Rest } from '../components/RestTimer';
import UndoNotice from '../components/UndoNotice';
import { useSetMutation } from '../hooks/useSetMutation';
import { useContext, useRef, useEffect, useMemo, useState } from "react";
import { Trophy, Medal, Dumbbell, Search, ChevronDown, ChevronUp, Clock, Weight } from "lucide-react";
import { getExercises, listWorkouts, updateSet, getPRs, type WorkoutDay, type WorkoutSet } from "../lib/api";
import { formatNumber } from "../utils/format";
import EditSetModal from "../components/EditSetModal";
import type { Exercise } from "../types";
import { computeThousandLbProgress, THOUSAND_LB_TARGET_KG, type ExercisePRSummary } from "../utils/prs";

/** DD/MM/YYYY */
function formatDate(isoLike: string | Date) {
  return new Date(isoLike).toLocaleDateString("en-GB");
}

/** Format month and year for display */
function formatMonthYear(isoLike: string | Date) {
  return new Date(isoLike).toLocaleDateString("en-GB", { 
    month: "long", 
    year: "numeric" 
  });
}


export default function History() {
  const rest = useContext(Rest)!;
  const [days, setDays] = useState<WorkoutDay[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const request = useRef(0);

  // Personal Records
  const [prs, setPRs] = useState<ExercisePRSummary[]>([]);
  const [prsExpanded, setPRsExpanded] = useState(false);
  const [prsMetric, setPRsMetric] = useState<'weight' | '1rm' | 'volume'>('weight');
  const [clubExpanded, setClubExpanded] = useState(false);

  // Filters
  const [filterExerciseId, setFilterExerciseId] = useState<string>("");

  const [editingSet, setEditingSet] = useState<WorkoutSet | null>(null);

  async function loadDays(append = false, limit = 20) {
    const current = ++request.current;
    setLoading(true);
    setLoadError(false);
    try {
      const cursor = append ? days[days.length - 1]?.day : undefined;
      const result = await listWorkouts(filterExerciseId, cursor, limit);
      if (current !== request.current) return;
      setDays(prev => append ? [...prev, ...result.days] : result.days);
      setMore(result.more);
    } catch (error) {
      if (current === request.current) setLoadError(true);
      throw error;
    } finally {
      if (current === request.current) setLoading(false);
    }
  }

  useEffect(() => {
    setDays([]);
    setExpanded({});
    setMore(false);
    loadDays().catch(console.error);
  }, [filterExerciseId]);

  useEffect(() => {
    getExercises().then(setExercises).catch(console.error);
    getPRs().then(setPRs).catch(console.error);
  }, []);

  const { busy, message, mutate, remove, undoLast, undoLabel } = useSetMutation(async () => {
    setEditingSet(null);
    await loadDays(false, Math.max(20, days.length));
  }, setPRs, rest.cancelSet);

  const hasNoMatches = filterExerciseId !== "" && !loading && !loadError && days.length === 0;

  // 1000 lb club progress (Bench, Deadlift, Squat based on 1RM PRs)
  const thousandLb = useMemo(() => computeThousandLbProgress(prs), [prs]);
  const thousandLbSurplusKg = Math.max(0, (thousandLb.totalKg ?? 0) - THOUSAND_LB_TARGET_KG);

  return (
    <div className="page-container history-page">
      <h1>History</h1>
      {message && <p role="alert">{message}</p>}
      {/* Filter bar */}
      <div className="card">
        <div className="form-row items-end">
          <div className="form-field">
            <label htmlFor="history-exercise">Filter by exercise</label>
            <select id="history-exercise" disabled={busy} value={filterExerciseId} onChange={(e) => setFilterExerciseId(e.target.value)}>
              <option value="">All exercises</option>
              {exercises.map((e) => (
                <option key={e.id} value={e.id}>
                  {(e as any).short_name ? `${(e as any).short_name} — ${e.name}` : e.name}
                </option>
              ))}
            </select>
          </div>
          {filterExerciseId && (
            <button
              className="ghost"
              disabled={busy} onClick={() => setFilterExerciseId("")}
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Personal Records */}
      <div className="card">
        <div className="row justify-between items-center">
          <h3 className="page-title mb-0">
            <Trophy size={18} className="text-primary" style={{ marginRight: 8 }} />
            Personal Records
            {prs.length > 0 && prsExpanded && (
              <span className="page-subtitle">
                ({prs.filter(pr => (
                  prsMetric === 'weight' ? pr.weightPR : prsMetric === '1rm' ? pr.oneRMPR : pr.volumePR
                )).length} {prsMetric === 'weight' ? 'weight' : prsMetric === '1rm' ? '1RM' : 'volume'} PR{prs.filter(pr => (
                  prsMetric === 'weight' ? pr.weightPR : prsMetric === '1rm' ? pr.oneRMPR : pr.volumePR
                )).length > 1 ? 's' : ''})
              </span>
            )}
          </h3>
          <button 
            className="ghost btn-icon" 
            onClick={() => setPRsExpanded(!prsExpanded)}
            aria-label={prsExpanded ? 'Collapse PRs' : 'Expand PRs'}
          >
            {prsExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
        
        {prsExpanded && (
          <>
            {prs.length > 0 ? (
              <>
                {/* Metric Toggle */}
                <div className="row justify-center mb-base mt-lg">
                  <button
                    className={`btn-toggle ${prsMetric === 'weight' ? 'is-active' : ''}`}
                    onClick={() => setPRsMetric('weight')}
                  >
                    Weight PRs
                  </button>
                  <button
                    className={`btn-toggle ${prsMetric === '1rm' ? 'is-active' : ''}`}
                    onClick={() => setPRsMetric('1rm')}
                  >
                    1RM PRs
                  </button>
                  <button
                    className={`btn-toggle ${prsMetric === 'volume' ? 'is-active' : ''}`}
                    onClick={() => setPRsMetric('volume')}
                  >
                    Volume PRs
                  </button>
                </div>
                
                {/* PR Cards */}
                <div className="pr-grid">
                  {prs
                    .filter(pr => (prsMetric === 'weight' ? pr.weightPR : prsMetric === '1rm' ? pr.oneRMPR : pr.volumePR))
                    .map((pr) => {
                      const prData = prsMetric === 'weight' ? pr.weightPR : prsMetric === '1rm' ? pr.oneRMPR : pr.volumePR;
                      if (!prData) return null;
                      
                      return (
                        <div key={pr.exerciseId} className="pr-stat">
                          <div className="row justify-between items-center">
                            <div className="font-semibold text-small">
                              {pr.exerciseName}
                            </div>
                            <div className="text-right">
                              <div className="font-bold text-large">
                                {formatNumber(Number(prData.value))} {prsMetric === 'volume' ? 'kg·reps' : 'kg'}
                              </div>
                              <div className="text-xs opacity-50">
                                {formatDate(prData.dateISO)}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </>
            ) : (
              <div className="empty-state">
                <div className="empty-state__icon text-primary">
                  <Dumbbell size={40} />
                </div>
                <div className="empty-state__title">No personal records yet</div>
                <div className="empty-state__subtitle">Start logging sets to see your PRs here!</div>
              </div>
            )}
          </>
        )}
      </div>

      {/* 1000 lb Club Progress */}
      <div className="card">
        <div className="row justify-between items-center">
          <h3 className="page-title mb-0">
            <Medal size={18} className="text-primary" style={{ marginRight: 8 }} />
            1,000 lb Club
          </h3>
          <button
            className="ghost btn-icon"
            onClick={() => setClubExpanded(!clubExpanded)}
            aria-label={clubExpanded ? 'Collapse 1000 lb Club' : 'Expand 1000 lb Club'}
          >
            {clubExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
        {clubExpanded && (
          <>
            <div className="mb-base">
              {/* Progress bar */}
              {(() => {
                if (thousandLb.totalKg === null) return <p>Log a qualifying squat, bench and deadlift to see your total.</p>;
                const pct = thousandLb.percent;
                return (
                  <div>
                    <div className="row justify-between items-center mb-sm mt-lg">
                      <div className="text-small opacity-70">Progress</div>
                      <div className="text-small">
                        {formatNumber(thousandLb.totalKg)} / {formatNumber(THOUSAND_LB_TARGET_KG)} kg{" "}
                        <span className="opacity-60">({formatNumber(Number(pct))}%)</span>
                        {thousandLb.reachedTarget && thousandLbSurplusKg > 0 && (
                          <span style={{ marginLeft: 8, color: "var(--color-success, #16a34a)" }}>
                            +{formatNumber(thousandLbSurplusKg)} kg over
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ background: 'var(--color-border)', height: 10, borderRadius: 6, overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: 'var(--color-primary)' }} />
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Breakdown */}
            <div className="pr-grid">
              <div className="pr-stat">
                <div className="row justify-between items-center">
                  <div className="font-semibold text-small">Bench Press 1RM</div>
                  <div className="text-right font-bold text-large">{thousandLb.benchKg != null ? `${formatNumber(thousandLb.benchKg)} kg` : '—'}</div>
                </div>
              </div>
              <div className="pr-stat">
                <div className="row justify-between items-center">
                  <div className="font-semibold text-small">Deadlift 1RM</div>
                  <div className="text-right font-bold text-large">{thousandLb.deadliftKg != null ? `${formatNumber(thousandLb.deadliftKg)} kg` : '—'}</div>
                </div>
              </div>
              <div className="pr-stat">
                <div className="row justify-between items-center">
                  <div className="font-semibold text-small">Squat 1RM</div>
                  <div className="text-right font-bold text-large">{thousandLb.squatKg != null ? `${formatNumber(thousandLb.squatKg)} kg` : '—'}</div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Day list */}
      {!loading && !loadError && !days.length && !filterExerciseId && <p>No workouts yet.</p>}
      {hasNoMatches ? (
        <div className="empty-state">
          <div className="empty-state__icon text-primary">
            <Search size={40} />
          </div>
          <div className="empty-state__title">No sets logged for that exercise</div>
          <div className="empty-state__subtitle">Try another exercise or clear the filter.</div>
        </div>
      ) : (
        days.map(({ day, sets }, index) => {
          const daySets = expanded[day] ? sets : null;
          const prevDay = days[index - 1]?.day;
          const showMonthHeader = index === 0 ||
            !prevDay ||
            day.slice(0, 7) !== prevDay.slice(0, 7);

          return (
            <div key={day}>
              {/* Month header */}
              {showMonthHeader && (
                <div className="month-header">
                  <h3>
                    {formatMonthYear(day + "T00:00:00")}
                  </h3>
                </div>
              )}
              
              {/* Day card */}
              <div className="card history-day">
                <WorkoutSummary day={day} sets={sets} open={!!daySets}
                  toggle={() => setExpanded(prev => ({ ...prev, [day]: !prev[day] }))} />
                {daySets && daySets.length > 0 && (
                  <div className="mt-lg">
                    <SetGroups sets={daySets} busy={busy || loading} onEdit={setEditingSet} />
                  </div>
                )}
              </div>
            </div>
          );
        })
      )}

      {loading && <p role="status">Loading workouts…</p>}
      {loadError && <p role="alert">Could not load workouts.</p>}
      {!loading && (loadError || more) && <button disabled={busy}
        onClick={() => loadDays(!loadError, loadError ? Math.max(days.length, 20) : 20).catch(console.error)}>
        {loadError ? 'Retry' : 'Load older workouts'}
      </button>}
      <UndoNotice label={undoLabel} busy={busy || loading} onUndo={undoLast} />

      <EditSetModal
        busy={busy}
        open={!!editingSet}
        set={editingSet}
        exercises={exercises}
        onClose={() => setEditingSet(null)}
        onSave={(patch) => {
          if (editingSet) mutate(async () => { await updateSet(editingSet.id, patch); });
        }}
        onDelete={editingSet ? (() => {
          remove(editingSet.id);
        }) : undefined}
      />
    </div>
  );
}

function WorkoutSummary({ day, sets, open, toggle }: WorkoutDay & { open: boolean; toggle: () => void }) {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const title = day === localDay() ? 'Today' : day === localDay(yesterday) ? 'Yesterday'
    : new Date(day + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const volume = sets.reduce((sum, s) => sum + (s.failed ? 0 : s.weight * s.reps), 0);
  const times = sets.map(s => Date.parse(s.performed_at));
  const span = Math.max(...times) - Math.min(...times);
  const minutes = Math.floor(span / 60000);
  const duration = minutes >= 60 ? Math.floor(minutes / 60) + ' h ' + minutes % 60 + ' min'
    : minutes ? minutes + ' min' : '<1 min';
  const badges = [...new Set(sets.map(s => s.exercise.short_name ?? s.exercise.name))].sort();
  return <button className="day-summary" onClick={toggle} aria-expanded={open}>
    <span className="day-line">
      <strong>{title}</strong>
      <AverageRating sets={sets} />
      {sets.length} {sets.length === 1 ? 'set' : 'sets'}
      {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
    </span>
    {(span > 0 || volume > 0) && <span className="day-line">
      {span > 0 && <span><Clock size={14} />{duration}</span>}
      {volume > 0 && <span><Weight size={14} />{formatNumber(volume)} kg</span>}
    </span>}
    <span className="day-header">{badges.map(b => <span key={b} className="tag">{b}</span>)}</span>
  </button>;
}
