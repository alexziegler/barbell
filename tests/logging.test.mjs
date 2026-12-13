import test from 'node:test';
import assert from 'node:assert/strict';
import { adjustedWeight, lastWorkingSet, remaining, clockLabel, workoutPage } from '../src/utils/logging.ts';

test('prefill uses the latest completed working set and accepts bodyweight', () => {
  const valid = { weight: 0, reps: 8, failed: false, notes: null };
  const skipped = [{ ...valid, failed: true }, { ...valid, notes: 'Warm-up' }];
  assert.equal(lastWorkingSet([{ ...valid, weight: 3 }, valid, ...skipped]), valid);
  assert.equal(lastWorkingSet(skipped), undefined);
});

test('weight adjustments handle local decimals and stop at zero', () => {
  assert.equal(adjustedWeight('62,5', 1.25), '63.75');
  assert.equal(adjustedWeight('2.5', -2.5), '0');
  assert.equal(adjustedWeight('1', -1.25), null);
  assert.equal(adjustedWeight('12a', 5), null);
});

test('timer follows wall time across suspended tabs, extension and expiry', () => {
  const end = 120000;
  assert.equal(clockLabel(remaining(end, 30000)), '1:30');
  assert.equal(clockLabel(remaining(end + 30000, 30000)), '2:00');
  assert.equal(remaining(end, 119999), 1);
  assert.equal(remaining(end, 130000), 0);
});

test('history returns whole days across batch boundaries in workout order', async () => {
  const rows = ['C3', 'C2', 'C1', 'B2', 'B1', 'A1'];
  const page = await workoutPage(async (i, n) => rows.slice(i, i + n), row => row[0], 2, 2);
  assert.deepEqual(page.days, [{ day: 'C', sets: ['C1','C2','C3'] }, { day: 'B', sets: ['B1','B2'] }]);
  assert.equal(page.more, true);
});

test('history handles more than 1000 rows and detects the last page', async () => {
  const rows = Array.from({ length: 1250 }, (_, i) => 1249 - i);
  const page = await workoutPage(async (i, n) => rows.slice(i, i + n), row => row < 100 ? 'old' : 'new', 2);
  assert.equal(page.days[0].sets.length, 1150);
  assert.equal(page.days[1].sets.length, 100);
  assert.equal(page.more, false);
  assert.deepEqual(await workoutPage(async () => [], String, 1), { days: [], more: false });
});
