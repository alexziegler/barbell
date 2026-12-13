const pad = (n: number) => String(n).padStart(2, '0');

export function localDay(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function localMinute(date: Date) {
  return `${localDay(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function editedTimestamp(value: string, original: string) {
  // Preserve seconds and the original offset during the repeated hour at DST end.
  if (value === localMinute(new Date(original))) return original;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || localMinute(date) !== value) return null;
  return date.toISOString();
}

export function validateSet(weightInput: string, reps: number, rpe: number | null, allowZero = false) {
  const decimal = weightInput.trim().replace(',', '.');
  const weight = Number(decimal);
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(decimal) || !Number.isFinite(weight)) {
    return { error: 'Enter a weight of zero or more.' } as const;
  }
  if (weight === 0 && !allowZero) {
    return { error: 'Enter a positive weight for this exercise.' } as const;
  }
  if (!Number.isSafeInteger(reps) || reps < 1) {
    return { error: 'Enter at least one whole rep, including for failed attempts.' } as const;
  }
  if (rpe !== null && (!Number.isInteger(rpe * 2) || rpe < 1 || rpe > 10)) {
    return { error: 'Enter RPE from 1 to 10 in half-point steps.' } as const;
  }
  return { weight } as const;
}
