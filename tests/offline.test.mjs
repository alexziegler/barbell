import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acknowledge, drain, emptySnapshot, enqueue, mergeRemote } from '../src/utils/offline.ts';

function action(key, kind = 'insert', id = 'a', weight = 80) {
  return { key, kind, row: { id, weight, user_id: 'owner', performed_at: '2026-03-28T22:30Z' } };
}

function fixture(...changes) {
  let state = changes.reduce((s, c) => enqueue(s, c, 'owner'), emptySnapshot());
  return {
    read: () => state,
    save: change => { state = enqueue(state, change, 'owner'); },
    sync: (send, records = async () => {}) =>
      drain('owner', state, send, async fn => (state = fn(state)), records),
  };
}

test('cache merge retains local edits and tombstones and rejects stale refreshes', () => {
  const local = fixture(action(1), action(2, 'update', 'a', 92), action(3, 'delete', 'b'));
  const current = local.read();
  const remote = [action(4).row, action(5, 'insert', 'b').row];
  const next = mergeRemote(current, current.revision, remote, []);
  assert.deepEqual(next.rows.map(s => [s.id, s.weight]), [['a', 92]]);
  const confirmed = acknowledge(current, 1);
  assert.equal(mergeRemote(confirmed, current.revision, remote, []), confirmed);
});

test('rejects writes and replay across account boundaries', async () => {
  assert.throws(() => enqueue(emptySnapshot(), action(1), 'other'));
  let writes = 0;
  await assert.rejects(drain('other', fixture(action(1)).read(), async () => { writes++; }));
  assert.equal(writes, 0);
});

test('lost insert response retries with the same ID and preserves a subsequent remote edit', async () => {
  const local = fixture(action(1));
  const remote = new Map();
  async function send({ row }) {
    if (!remote.has(row.id)) remote.set(row.id, row.weight);
  }
  await assert.rejects(local.sync(async c => { await send(c); throw new TypeError('Offline'); }));
  assert.equal(local.read().pending.length, 1);
  remote.set('a', 95);
  await local.sync(send);
  assert.deepEqual([...remote], [['a', 95]]);
  assert.equal(local.read().pending.length, 0);
});

test('failed PR refresh retries only record work after a restart', async () => {
  const local = fixture(action(1));
  let writes = 0;
  const send = async () => { writes++; };
  await assert.rejects(local.sync(send, async () => { throw Error('unavailable'); }));
  assert.equal(local.read().rebuild, true);
  assert.equal(local.read().pending.length, 0);
  await local.sync(send, async id => assert.equal(id, undefined));
  assert.equal(writes, 1);
  assert.equal(local.read().rebuild, false);
});

test('a rejected set blocks dependent changes but other sets sync in order', async () => {
  const local = fixture(action(1), action(2, 'delete'), action(3, 'insert', 'b'));
  const sent = [];
  await assert.rejects(local.sync(async change => {
    sent.push(change.key);
    if (change.key === 1) throw Error('rejected');
  }));
  assert.deepEqual(sent, [1, 3]);
  assert.deepEqual(local.read().pending.map(c => c.key), [1, 2]);
  await local.sync(async change => { sent.push(change.key); });
  assert.deepEqual(sent, [1, 3, 1, 2]);
});

test('changes queued during sync survive acknowledgement', async () => {
  const local = fixture(action(1));
  await local.sync(async () => local.save(action(2, 'update', 'a', 90)));
  assert.deepEqual(local.read().pending.map(c => c.key), [2]);
  assert.equal(local.read().rows[0].weight, 90);
});
