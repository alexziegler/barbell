// src/routes/Charts.tsx
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { getExercises, getPRs } from '../lib/api';
import { localDay } from '../utils/workout';
import { dailyMetrics, estimate1RM } from '../utils/oneRM';
import { formatNumber } from '../utils/format';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';

type Exercise = { id: string; name: string };
type Timeframe = '1y' | 'all' | '6m' | '3m' | '1m';

type Point = {
  dateISO: string;          // full ISO for sorting
  dateLabel: string;        // DD/MM/YYYY for ticks
  heaviest: number | null;  // heaviest successful single-set weight
  oneRM: number | null;     // estimated 1RM (Brzycki)
  mostReps: number | null;
  volume: number | null;    // sum(weight * reps) successful sets
  trend?: number;           // trend line value based on previous 4 weeks
};

type RPEPoint = {
  dateISO: string;
  dateLabel: string;
  score: number;            // aggregated RPE score across all exercises for the day
  badges: string;           // "BS · P · DL" style label
};

function formatDDMMYYYY(iso: string | number | Date) {
  return new Date(iso).toLocaleDateString('en-GB');
}

function startDateFor(tf: Timeframe): Date | null {
  const d = new Date();
  if (tf === 'all') return null;
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 1 - ({ '1m': 30, '3m': 90, '6m': 180, '1y': 365 })[tf]);
  return d;
}

// Keep days complete even when the API caps a response below the history size.
async function chartSets(start: Date | null, exerciseId?: string) {
  const rows = [];
  const size = 500;
  while (true) {
    let query = supabase.from('sets')
      .select('id, exercise_id, weight, reps, rpe, failed, notes, performed_at, exercise:exercises(name, short_name)')
      .eq('failed', false)
      .order('performed_at').order('id');
    if (exerciseId) query = query.eq('exercise_id', exerciseId);
    if (start) query = query.gte('performed_at', start.toISOString());
    const { data, error } = await query.range(rows.length, rows.length + size - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < size) return rows;
  }
}

function useCompact() {
  const [compact, setCompact] = useState<boolean>(() => window.innerWidth < 600);
  useEffect(() => {
    const onResize = () => setCompact(window.innerWidth < 600);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return compact;
}

function calculateTrendLine(data: Point[]): Point[] {
  if (data.length < 2) return data;
  
  return data.map((point, index) => {
    const currentDate = new Date(point.dateISO);
    
    // Calculate the date 4 weeks ago from the current point
    const fourWeeksAgo = new Date(currentDate);
    fourWeeksAgo.setDate(fourWeeksAgo.getDate() - 28); // 4 weeks = 28 days
    
    // Get all data points from the last 4 weeks (including current point)
    const recentData = data.filter(p => {
      const pointDate = new Date(p.dateISO);
      return pointDate >= fourWeeksAgo && pointDate <= currentDate;
    });
    
    // Need at least 2 points for trend calculation
    if (recentData.length < 2) return point;
    
    // Group data by week for more stable trend calculation
    const weeklyData = new Map<string, number[]>();
    
    recentData.forEach(p => {
      const pointDate = new Date(p.dateISO);
      // Get the start of the week (Monday)
      const dayOfWeek = pointDate.getDay();
      const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const monday = new Date(pointDate);
      monday.setDate(monday.getDate() - daysToMonday);
      const weekKey = localDay(monday);
      
      if (p.heaviest !== null) {
        const existing = weeklyData.get(weekKey) || [];
        existing.push(p.heaviest);
        weeklyData.set(weekKey, existing);
      }
    });
    
    // Calculate weekly averages and sort by date
    const weeklyAverages = Array.from(weeklyData.entries())
      .map(([weekKey, weights]) => ({
        weekKey,
        date: new Date(weekKey),
        averageWeight: weights.reduce((sum, w) => sum + w, 0) / weights.length
      }))
      .sort((a, b) => a.date.getTime() - b.date.getTime());
    
    if (weeklyAverages.length < 2) return point;
    
    // Calculate linear regression using weekly averages
    const n = weeklyAverages.length;
    const xValues = weeklyAverages.map((_, i) => i);
    const yValues = weeklyAverages.map(w => w.averageWeight);
    
    // Calculate slope and intercept for linear regression
    const sumX = xValues.reduce((a, b) => a + b, 0);
    const sumY = yValues.reduce((a, b) => a + b, 0);
    const sumXY = xValues.reduce((a, b, i) => a + b * yValues[i], 0);
    const sumXX = xValues.reduce((a, b) => a + b * b, 0);
    
    const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
    const intercept = (sumY - slope * sumX) / n;
    
    // Calculate trend value for current point
    // Use the slope to project forward from the last week's average
    const lastWeekIndex = n - 1;
    const trend = slope * lastWeekIndex + intercept;
    
    return { ...point, trend: Math.max(0, trend) };
  });
}

export default function Charts() {
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [exerciseId, setExerciseId] = useState<string>('');
  const [timeframe, setTimeframe] = useState<Timeframe>('3m');

  const [data, setData] = useState<Point[]>([]);
  const [chartError, setChartError] = useState(false);
  const [rpeError, setRpeError] = useState(false);
  const [loading, setLoading] = useState(false);

  // Daily RPE score data (all exercises aggregated)
  const [rpeData, setRpeData] = useState<RPEPoint[]>([]);
  const [rpeLoading, setRpeLoading] = useState(false);

  const compact = useCompact();
  const xTicks = useMemo(() => {
    if (!data.length) return [];
    const maxTicks = compact ? 5 : 8;
    const step = Math.max(1, Math.ceil(data.length / maxTicks));
    // Recharts XAxis uses values from dataKey; we use dateLabel
    return data.filter((_, i) => i % step === 0).map(p => p.dateLabel);
  }, [data, compact]);

  // visibility toggles
  const [showHeaviest, setShowHeaviest] = useState(true); // blue
  const [showOneRM, setShowOneRM] = useState(false);      // red (disabled by default)
  const [showReps, setShowReps] = useState(false);
  const [showVolume, setShowVolume] = useState(false);    // green (off by default)
  const [showTrend, setShowTrend] = useState(true);       // purple (trend line)

  useEffect(() => {
    getExercises().then((list) => {
      setExercises(list.map((e: any) => ({ id: e.id, name: e.name })));
      if (list.length && !exerciseId) setExerciseId(list[0].id);
    });
  }, []); // load once

  useEffect(() => {
    if (!exerciseId) { setData([]); return; }

    let active = true;
    const fetchData = async () => {
      setChartError(false);
      setLoading(true);
      try {
        const rows = await chartSets(startDateFor(timeframe), exerciseId);

        const points = dailyMetrics(rows, localDay).map(({ day, ...metrics }) => {
          const date = new Date(day + 'T00:00:00');
          return { ...metrics, dateISO: date.toISOString(), dateLabel: date.toLocaleDateString('en-GB') };
        });

        // Calculate trend line
        const pointsWithTrend = calculateTrendLine(points);
        if (active) setData(pointsWithTrend);
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchData().catch(() => { if (active) setChartError(true); });
    return () => { active = false; };
  }, [exerciseId, timeframe]);

  const exName = useMemo(() => exercises.find(e => e.id === exerciseId)?.name ?? '—', [exercises, exerciseId]);

  // Compute daily RPE score across all exercises, respecting timeframe
  useEffect(() => {
    let active = true;
    const run = async () => {
      setRpeError(false);
      setRpeLoading(true);
      try {
        // Map exerciseId -> best 1RM PR for normalization
        const prList = await getPRs();
        const oneRMByExercise = new Map<string, number>();
        for (const pr of prList) {
          if (pr.oneRMPR?.value) oneRMByExercise.set(pr.exerciseId, Number(pr.oneRMPR.value));
        }

        const rows = await chartSets(startDateFor(timeframe));

        const byDay = new Map<string, number>(); // YYYY-MM-DD -> score
        const labelsByDay = new Map<string, Set<string>>(); // YYYY-MM-DD -> set of labels

        for (const r of rows) {
          if (r.notes === 'Warm-up' || r.rpe == null) continue;
          const key = localDay(new Date(r.performed_at));
          const reps = Number(r.reps) || 0;
          const weight = Number(r.weight) || 0;
          const rpe = Number(r.rpe);

          // Normalize by exercise-specific best 1RM if available
          const pr1rm = oneRMByExercise.get(r.exercise_id);
          const reference = pr1rm ?? estimate1RM(weight, reps);
          if (!reference) continue;
          const relative = weight / reference;

          // RPE factor (0..1), emphasize harder sets while not zeroing moderate work
          const rpeFactor = Math.max(0, Math.min(1, rpe / 10));

          const setScore = reps * relative * rpeFactor;
          byDay.set(key, (byDay.get(key) || 0) + setScore);

          // collect exercise label for the badges
          const exercise = r.exercise as unknown as { name: string; short_name: string | null } | null;
          const label = exercise?.short_name ?? exercise?.name ?? '—';
          const setForDay = labelsByDay.get(key) ?? new Set<string>();
          setForDay.add(label);
          labelsByDay.set(key, setForDay);
        }

        const points = Array.from(byDay.entries())
          .map(([key, val]) => {
            const [y, m, d] = key.split('-').map(Number);
            const dt = new Date(y, m - 1, d);
            const labels = Array.from(labelsByDay.get(key) ?? new Set<string>()).sort();
            return {
              dateISO: dt.toISOString(),
              dateLabel: dt.toLocaleDateString('en-GB'),
              score: val,
              badges: labels.join(' · '),
            } as RPEPoint;
          })
          .sort((a, b) => new Date(a.dateISO).getTime() - new Date(b.dateISO).getTime());

        if (active) setRpeData(points);
      } finally {
        if (active) setRpeLoading(false);
      }
    };
    run().catch(() => { if (active) setRpeError(true); });
    return () => { active = false; };
  }, [timeframe]);

  const rpeXTicks = useMemo(() => {
    if (!rpeData.length) return [];
    const maxTicks = compact ? 5 : 8;
    const step = Math.max(1, Math.ceil(rpeData.length / maxTicks));
    return rpeData.filter((_, i) => i % step === 0).map(p => p.dateLabel);
  }, [rpeData, compact]);

  return (
    <div className="page-container charts-page">
      <h1>Charts</h1>
      {/* Controls */}
      <div className="card controls">
        <div className="controls__row">
          <div className="controls__field">
            <label htmlFor="chart-exercise">Exercise</label>
            <select id="chart-exercise" value={exerciseId} onChange={(e) => setExerciseId(e.target.value)}>
              {exercises.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </div>

          <div className="controls__field">
            <div className="segments" role="group" aria-label="Time range">
              {(['1m', '3m', '6m', '1y', 'all'] as const).map(range =>
                <button key={range} aria-pressed={range === timeframe} onClick={() => setTimeframe(range)}>
                  {range === 'all' ? 'All' : range.toUpperCase()}
                </button>)}
            </div>
          </div>

          <div className="controls__field">

            <div className="controls__series" role="group" aria-label="Chart series">
              <button
                className={`btn-toggle ${showHeaviest ? 'is-active' : ''}`}
                aria-pressed={showHeaviest} onClick={() => setShowHeaviest(v => !v)}
                type="button"
              >Heaviest</button>
              <button
                className={`btn-toggle ${showOneRM ? 'is-active' : ''}`}
                aria-pressed={showOneRM} onClick={() => setShowOneRM(v => !v)}
                type="button"
              >1RM</button>
              <button
                className={`btn-toggle ${showVolume ? 'is-active' : ''}`}
                aria-pressed={showVolume} onClick={() => setShowVolume(v => !v)}
                type="button"
              >Volume</button>
              <button type="button" className={`btn-toggle ${showReps ? 'is-active' : ''}`}
                aria-pressed={showReps} onClick={() => setShowReps(v => !v)}>Most reps</button>
              <button
                className={`btn-toggle ${showTrend ? 'is-active' : ''}`}
                aria-pressed={showTrend} onClick={() => setShowTrend(v => !v)}
                type="button"
              >Trend</button>
            </div>
          </div>
        </div>
      </div>

      {/* Chart */}
      <div className="chart-card">
        <h3 className="chart-title">{exName}</h3>
        {loading ? (
          <p>Loading…</p>
        ) : chartError ? (
          <p role="alert">Could not load this exercise. Reload to try again.</p>
        ) : data.length === 0 ? (
          <p>No data for this selection.</p>
        ) : (
          <ResponsiveContainer>
            <LineChart data={data} margin={{ top: 8, right: 0, left: 4, bottom: 8 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis
                dataKey="dateLabel"
                ticks={xTicks}
                tick={{ fontSize: compact ? 11 : 12 }}
              />
              <YAxis yAxisId="left" width={38} tick={{ fontSize: 11 }} axisLine={false} tickLine={false}
                allowDecimals={false} hide={!showHeaviest && !showOneRM && !showTrend} />
              <YAxis yAxisId="right" orientation="right" width={46} tick={{ fontSize: 11 }}
                axisLine={false} tickLine={false} allowDecimals={false} hide={!showVolume} />
              <YAxis yAxisId="reps" width={30} tick={{ fontSize: 11 }} axisLine={false} tickLine={false}
                hide={!showReps} allowDecimals={false} />
              <Line dataKey="mostReps" name="Most reps" yAxisId="reps" stroke="#64d2ff"
                strokeWidth={2} hide={!showReps} isAnimationActive={false} />
              <Tooltip formatter={(v:any, name) => [formatNumber(Number(v)), name]} />
              <Legend content={({ payload }) => <div className="chart-key">
                {payload?.filter(item => !item.inactive).map(item =>
                  <span key={String(item.dataKey)} style={{ color: item.color }}>{item.value}</span>)}
              </div>} />
              <Line 
                type="monotone" 
                dataKey="heaviest" 
                name="Heaviest (kg)"
                yAxisId="left" 
                stroke="#ff4664"
                strokeWidth={2} 
                dot={{ r: 2 }} connectNulls
                hide={!showHeaviest}
                isAnimationActive={false}
              />
              <Line 
                type="monotone" 
                dataKey="oneRM"   
                name="Estimated 1RM (kg)"
                yAxisId="left" 
                stroke="#ffae48"
                strokeWidth={2} 
                dot={{ r: 2 }} connectNulls
                hide={!showOneRM}
                isAnimationActive={false}
              />
              <Line 
                type="monotone" 
                dataKey="volume"  
                name="Volume (kg)"
                yAxisId="right" 
                stroke="#10b981" 
                strokeWidth={2} 
                dot={{ r: 2 }} connectNulls
                hide={!showVolume}
                isAnimationActive={false}
              />
              <Line 
                type="monotone" 
                dataKey="trend"  
                name="Trend (4 weeks)" 
                yAxisId="left" 
                stroke="#8b5cf6" 
                strokeWidth={2} 
                dot={{ r: 2 }} connectNulls
                hide={!showTrend}
                isAnimationActive={false}
                strokeDasharray="5 5"
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Daily RPE score (all exercises) */}
      <div className="chart-card">
        <h3 className="chart-title">Daily RPE Score</h3>
        {rpeLoading ? (
          <p>Loading…</p>
        ) : rpeError ? (
          <p role="alert">Could not load RPE scores. Reload to try again.</p>
        ) : rpeData.length === 0 ? (
          <p>No data for this selection.</p>
        ) : (
          <ResponsiveContainer>
            <LineChart data={rpeData} margin={{ top: 8, right: 0, left: 4, bottom: 8 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis
                dataKey="dateLabel"
                ticks={rpeXTicks}
                tick={{ fontSize: compact ? 11 : 12 }}
              />
              <YAxis width={36} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip 
                formatter={(v:any) => [formatNumber(Number(v)), 'RPE score']}
                labelFormatter={(label: any, payload: any[]) => {
                  const badges = payload?.[0]?.payload?.badges ?? '';
                  return badges ? `${label} — ${badges}` : label;
                }}
              />
              <Legend />
              <Line
                type="monotone"
                dataKey="score"
                name="RPE score"
                stroke="#ff4664"
                strokeWidth={2}
                dot={{ r: 2 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
