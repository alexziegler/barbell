export type PRMetric = 'weight' | '1rm' | 'volume';

export type MetricStat = { value: number; dateISO: string };

export type ExercisePRSummary = {
  exerciseId: string;
  exerciseName: string;
  weightPR: MetricStat | null;
  oneRMPR: MetricStat | null;
  volumePR: MetricStat | null;
};

export function detectImprovedMetrics(
  prev: ExercisePRSummary | null | undefined,
  next: ExercisePRSummary | null | undefined,
): PRMetric[] {
  if (!next) return [];

  const metrics: PRMetric[] = [];

  const nextWeight = Number(next.weightPR?.value ?? NaN);
  const prevWeight = Number(prev?.weightPR?.value ?? NaN);
  if (Number.isFinite(nextWeight) && (!Number.isFinite(prevWeight) || nextWeight > prevWeight)) {
    metrics.push('weight');
  }

  const nextOneRM = Number(next.oneRMPR?.value ?? NaN);
  const prevOneRM = Number(prev?.oneRMPR?.value ?? NaN);
  if (Number.isFinite(nextOneRM) && (!Number.isFinite(prevOneRM) || nextOneRM > prevOneRM)) {
    metrics.push('1rm');
  }

  const nextVolume = Number(next.volumePR?.value ?? NaN);
  const prevVolume = Number(prev?.volumePR?.value ?? NaN);
  if (Number.isFinite(nextVolume) && (!Number.isFinite(prevVolume) || nextVolume > prevVolume)) {
    metrics.push('volume');
  }

  return metrics;
}

export const THOUSAND_LB_TARGET_KG = 1000 / 2.20462;

export type ClubProgress = {
  benchKg: number | null;
  deadliftKg: number | null;
  squatKg: number | null;
  totalKg: number | null;
  percent: number;
  reachedTarget: boolean;
};

export function computeThousandLbProgress(prs: ExercisePRSummary[]): ClubProgress {
  let squatKg: number | null = null;
  let benchKg: number | null = null;
  let deadliftKg: number | null = null;
  for (const pr of prs) {
    const name = pr.exerciseName.toLowerCase();
    const kg = pr.oneRMPR?.value;
    if (!kg || name.includes('front squat') || name.includes('overhead squat')) continue;
    if (name.includes('squat')) squatKg = Math.max(squatKg ?? 0, kg);
    else if (name.includes('bench')) benchKg = Math.max(benchKg ?? 0, kg);
    else if (name.includes('deadlift')) deadliftKg = Math.max(deadliftKg ?? 0, kg);
  }
  const totalKg = squatKg !== null && benchKg !== null && deadliftKg !== null
    ? squatKg + benchKg + deadliftKg : null;
  return {
    squatKg, benchKg, deadliftKg, totalKg,
    percent: Math.min(100, (totalKg ?? 0) * 100 / THOUSAND_LB_TARGET_KG),
    reachedTarget: totalKg !== null && totalKg >= THOUSAND_LB_TARGET_KG,
  };
}
