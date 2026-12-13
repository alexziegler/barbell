// Matches WorkoutSet.canEstimateMax and OneRepMaxCalculator.brzycki.
export function estimate1RM(weight: number, reps: number) {
  if (weight <= 0 || !Number.isInteger(reps) || reps < 1 || reps > 12) return null;
  return weight * (36 / (37 - reps));
}

type MetricSet = { weight: number; reps: number; failed: boolean; notes: string | null };

export function setMetrics(set: MetricSet) {
  const working = !set.failed && set.notes !== 'Warm-up' && set.reps > 0;
  const weight = Number(set.weight);
  return {
    heaviest: working && weight > 0 ? weight : null,
    oneRM: working ? estimate1RM(weight, set.reps) : null,
    mostReps: working ? set.reps : null,
    volume: set.failed ? 0 : weight * set.reps,
  };
}

export function dailyMetrics(
  sets: (MetricSet & { performed_at: string })[],
  dayFor: (date: Date) => string,
) {
  const days = new Map<string, { heaviest: number; oneRM: number; mostReps: number; volume: number }>();
  for (const set of sets) {
    if (set.failed) continue;
    const day = dayFor(new Date(set.performed_at));
    const metrics = setMetrics(set);
    const current = days.get(day) ?? { heaviest: 0, oneRM: 0, mostReps: 0, volume: 0 };
    days.set(day, {
      heaviest: Math.max(current.heaviest, metrics.heaviest ?? 0),
      oneRM: Math.max(current.oneRM, metrics.oneRM ?? 0),
      mostReps: Math.max(current.mostReps, metrics.mostReps ?? 0),
      volume: current.volume + metrics.volume,
    });
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, metrics]) => ({
    day,
    heaviest: metrics.heaviest || null,
    oneRM: metrics.oneRM || null,
    mostReps: metrics.mostReps || null,
    volume: metrics.volume || null,
  }));
}
