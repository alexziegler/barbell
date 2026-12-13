import test from 'node:test';
import assert from 'node:assert/strict';
import { localDay, localMinute, editedTimestamp, validateSet } from '../src/utils/workout.ts';
import { createSetWriter } from '../src/utils/setWriter.ts';

process.env.TZ = 'Europe/Amsterdam';

test('today switches at local midnight in winter and summer', () => {
  assert.equal(localDay(new Date('2026-12-12T23:30Z')), '2026-12-13');
  assert.equal(localDay(new Date('2026-07-13T22:30Z')), '2026-07-14');
});

test('editing reps preserves the exact instant, including the repeated DST hour', () => {
  for (const iso of ['2026-07-14T16:00:12.123Z', '2026-10-25T00:30Z', '2026-10-25T01:30Z']) {
    assert.equal(editedTimestamp(localMinute(new Date(iso)), iso), iso);
  }
});

test('moving a set uses local time and rejects nonexistent times', () => {
  const original = '2026-01-01T10:00Z';
  assert.equal(editedTimestamp('2026-07-14T18:00', original), '2026-07-14T16:00:00.000Z');
  assert.equal(editedTimestamp('2026-03-29T02:30', original), null);
  assert.equal(editedTimestamp('', original), null);
});

test('localized decimal weights, bodyweight and failed attempts', () => {
  assert.equal(validateSet('62,5', 5, 7.5).weight, 62.5);
  assert.ok(validateSet('0', 5, null).error);
  assert.equal(validateSet('0', 5, null, true).weight, 0);
  assert.ok(validateSet('100', 0, 10).error);
});

test('rejects invalid weights, reps and effort ratings', () => {
  for (const w of ['-2', '', '.', '1e3', '1,2.3']) assert.ok(validateSet(w, 5, null).error);
  for (const r of [0, -1, 1.5, NaN]) assert.ok(validateSet('2', r, 5).error);
  for (const e of [0, 10.5, 1.1, NaN]) assert.ok(validateSet('2', 4, e).error);
});

const noop = async () => {};
test('double tap writes once and unlocks after refresh', async () => {
  const run = createSetWriter();
  let writes = 0;
  const write = async () => { writes++; return 'set'; };
  const first = run(write, noop, async id => id);
  assert.equal(await run(write, noop, noop), undefined);
  assert.equal((await first).prs.value, 'set');
  assert.equal(writes, 1);
  await run(write, noop, noop);
  assert.equal(writes, 2);
});

test('failed PR refresh leaves a confirmed write and refreshed workout', async () => {
  const run = createSetWriter();
  const result = await run(noop, noop, async () => { throw Error('RPC failed'); });
  assert.equal(result.workout.status, 'fulfilled');
  assert.equal(result.prs.status, 'rejected');
});

test('failed writes skip refresh and release the lock', async () => {
  const run = createSetWriter();
  let refreshed = false;
  await assert.rejects(run(async () => { throw Error('write'); }, async () => { refreshed = true; }, noop));
  assert.equal(refreshed, false);
  assert.ok(await run(noop, noop, noop));
});

import { dailyMetrics, setMetrics, estimate1RM } from '../src/utils/oneRM.ts';
import { computeThousandLbProgress } from '../src/utils/prs.ts';

test('Brzycki estimates match native limits and single reps', () => {
  assert.equal(estimate1RM(100, 1), 100);
  assert.equal(estimate1RM(100, 5), 112.5);
  assert.equal(estimate1RM(100, 12), 144);
  assert.equal(estimate1RM(100, 13), null);
  assert.equal(estimate1RM(0, 5), null);
});

test('warm-ups count only for volume, failed sets never count', () => {
  const ordinary = { weight: 150, reps: 2, failed: false, notes: null };
  const blank = { heaviest: null, oneRM: null, mostReps: null, volume: 0 };
  assert.deepEqual(setMetrics({ ...ordinary, failed: true }), blank);
  assert.deepEqual(setMetrics({ ...ordinary, notes: 'Warm-up' }), { ...blank, volume: 300 });
  assert.deepEqual(setMetrics({ ...ordinary, weight: 0 }), { ...blank, mostReps: 2 });
  assert.deepEqual(setMetrics({ ...ordinary, reps: 13 }), { ...blank, heaviest: 150, mostReps: 13, volume: 1950 });
});

test('club total requires all three lifts and follows native name exclusions', () => {
  const lift = (exerciseName, value) => ({ exerciseName, oneRMPR: { value } });
  const prs = [lift('Bench press', 200), lift('Deadlift', 260), lift('Front squat', 200), lift('Overhead squat', 220)];
  assert.equal(computeThousandLbProgress(prs).totalKg, null);
  assert.equal(computeThousandLbProgress(prs).reachedTarget, false);
  const complete = computeThousandLbProgress([...prs, lift('Back squat', 150), lift('Squat', 160)]);
  assert.equal(complete.totalKg, 620);
  assert.equal(complete.reachedTarget, true);
});

test('native and SQL daylight-saving fixture groups by current device day', () => {
  const set = (weight, reps, performed_at, notes = null, failed = false) =>
    ({ weight, reps, performed_at, notes, failed });
  const sets = [
    set(100, 5, '2026-03-28T22:30Z'),
    set(150, 2, '2026-03-28T23:30Z', 'Warm-up'),
    set(300, 1, '2026-03-29T01:30Z', null, true),
    set(30, 13, '2026-03-29T02:30Z'),
  ];
  assert.deepEqual(dailyMetrics(sets, localDay), [
    { day: '2026-03-28', heaviest: 100, oneRM: 112.5, mostReps: 5, volume: 500 },
    { day: '2026-03-29', heaviest: 30, oneRM: null, mostReps: 13, volume: 690 },
  ]);
  const ny = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' });
  assert.deepEqual(dailyMetrics(sets, ny.format), [
    { day: '2026-03-28', heaviest: 100, oneRM: 112.5, mostReps: 13, volume: 1190 },
  ]);
});
