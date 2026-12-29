import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, symlink, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mutate, registry } from '../dist/model.js';
import { notebook, render } from '../dist/storage.js';
import { select, group } from '../dist/cli.js';

const today = '2026-05-01';
const entry = {
  id: 'sample',
  title: 'Example',
  summary: 'Awaiting a decision',
  sources: [{ label: 'Meeting' }],
};
function fixture(extra = {}) {
  const r = { version: 1, matters: [] };
  const run = (op, payload) => mutate(r, op, 'sample', payload, today);
  const m = run('add', { ...entry, ...extra });
  return { r, run, m };
}
async function dir(t) {
  const root = await mkdtemp(join(tmpdir(), 'matters-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}
test('minimal input, attribution and defaults', () => {
  const { m } = fixture();
  assert.deepEqual(m.updated_by, { source: 'cli' });
  for (const key of ['next_action', 'waiting_for', 'review_on', 'due_on', 'closed_reason'])
    assert.equal(m[key], null);
  assert.deepEqual(m.tags, []);
  assert.deepEqual(m.notes, []);
  assert.equal(m.updated_at, m.created_at);
  assert.equal(m.revision, 1);
});
test('accepts dated references and conversation attribution without a public link', () => {
  const by = { source: 'conversation', agent: 'one', session_id: 'local' };
  const { m } = fixture({
    by,
    sources: [{ label: 'Email', url: 'https://example.org/message', date: today }],
  });
  assert.deepEqual(m.updated_by, by);
  assert.equal(m.sources[0].date, today);
});
test('invalid records, duplicate IDs and reversed timestamps fail validation', () => {
  for (const extra of [
    { sources: [] },
    { sources: [{ label: 'x', url: 'javascript:bad' }] },
    { sources: [{ label: 'x', url: 'https://u:p@example.org/' }] },
    { tags: ['a', 'a'] },
    { closed_reason: 'x' },
    { status: 'closed' },
    { status: 'closed', closed_reason: 'Done', review_on: today },
    { title: '   ' },
    { review_on: '2026-02-29' },
    { revision: 3 },
    { category: 'test' },
  ])
    assert.throws(() => fixture(extra));
  const { run, m, r } = fixture();
  assert.throws(() => run('add', entry), /already exists/);
  assert.throws(() => registry.parse({ ...r, matters: [m, m] }));
  assert.throws(() =>
    registry.parse({ ...r, matters: [{ ...m, updated_at: '2000-01-01T00:00:00Z' }] }),
  );
});
test('create closed and reopen without an action, preserving the old reason', () => {
  const { run } = fixture({ status: 'closed', closed_reason: 'Reimbursed' });
  const b = run('reopen', { revision: 1 });
  assert.equal(b.status, 'open');
  assert.equal(b.closed_reason, null);
  assert.match(b.notes[0].text, /Reimbursed/);
  assert.equal(b.notes[0].date, today);
  assert.throws(() => run('reopen', { revision: 2 }));
});
test('note appends current and historical dates without resetting earlier notes', () => {
  const { run } = fixture();
  run('note', { text: 'Today', revision: 1 });
  const next = run('note', { text: 'Earlier', date: '2025-11-18', revision: 2 });
  assert.deepEqual(next.notes, [
    { date: today, text: 'Today' },
    { date: '2025-11-18', text: 'Earlier' },
  ]);
  assert.throws(() => run('update', { revision: 3, changes: { notes: [] } }));
  assert.throws(() => run('update', { revision: 3, changes: {} }));
});
test('snooze moves review only; closure clears pending work', () => {
  const { run } = fixture({ due_on: today, next_action: 'Check', waiting_for: 'Email' });
  assert.throws(() => run('snooze', { revision: 1, until: today }));
  const a = run('snooze', { revision: 1, until: '2026-05-02' });
  assert.equal(a.due_on, today);
  const c = run('close', { revision: 2, reason: 'Done' });
  for (const key of ['next_action', 'waiting_for', 'review_on', 'due_on'])
    assert.equal(c[key], null);
  assert.throws(() => run('update', { revision: 3, changes: { due_on: today } }));
  assert.throws(() => run('close', { revision: 3, reason: 'Again' }));
});
test('due and review filters skip undated and future items', () => {
  const { m } = fixture();
  const due = { ...m, due_on: today };
  const review = { ...m, review_on: '2026-04-30' };
  const all = [m, due, review, { ...m, due_on: '2026-06-01', review_on: '2027-01-01' }];
  assert.deepEqual(select(all, { due: true }, today), [due]);
  assert.deepEqual(select(all, { review: true }, today), [review]);
});
test('tag groups contain only ID, title and status and support filtering', () => {
  const { m } = fixture({ tags: ['trip', 'work'] });
  const other = { ...m, id: 'two', status: 'closed', tags: ['trip'] };
  const all = [m, other];
  assert.equal(group(all).tags[0].count, 2);
  assert.deepEqual(group(select(all, { status: 'closed' }, today)), {
    tags: [{ tag: 'trip', count: 1, matters: [{ id: 'two', title: 'Example', status: 'closed' }] }],
  });
  assert.deepEqual(select(all, { tag: 'work' }, today), [m]);
});
test('writes are isolated, private, valid and automatically exported', async (t) => {
  const root = await dir(t);
  const b = notebook(root);
  const other = notebook(await dir(t));
  await b.change((r) => mutate(r, 'add', '', entry, today));
  const json = join(root, '.matters', 'matters.json');
  const md = join(root, 'memory', 'matters.md');
  const before = await readFile(json, 'utf8');
  assert.equal((await other.load()).matters.length, 0);
  await assert.rejects(
    b.change((r) => mutate(r, 'update', 'sample', { revision: 1, changes: { title: '' } }, today)),
  );
  assert.equal(await readFile(json, 'utf8'), before);
  await b.change((r) => mutate(r, 'close', 'sample', { revision: 1, reason: 'Resolved' }, today));
  const markdown = await readFile(md, 'utf8');
  assert.match(markdown, /CLOSED/);
  assert.match(markdown, /Resolved/);
  assert.equal(markdown, render(await b.load()));
  for (const f of [json, md]) assert.equal((await stat(f)).mode & 0o077, 0);
  await rm(md);
  await b.change(() => {}, true);
  assert.equal(await readFile(md, 'utf8'), markdown);
  await rm(json);
  await assert.rejects(b.load(), /missing/);
});
test('concurrent writers cannot clobber changes', async (t) => {
  const b = notebook(await dir(t));
  await b.change((r) => mutate(r, 'add', '', entry, today));
  const results = await Promise.allSettled(
    ['first', 'second'].map((text) =>
      b.change((r) => mutate(r, 'note', 'sample', { text, revision: 1 }, today)),
    ),
  );
  assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1);
  assert.match(results.find((x) => x.status === 'rejected').reason.message, /Revision conflict/);
  assert.equal((await b.load()).matters[0].notes.length, 1);
});
test('protect existing Markdown, reject symlinked storage and never reset corrupt JSON', async (t) => {
  const root = await dir(t);
  const b = notebook(root);
  const save = () => b.change((r) => mutate(r, 'add', '', entry, today));
  await mkdir(join(root, 'memory'));
  const md = join(root, 'memory', 'matters.md');
  await writeFile(md, 'My notes');
  await assert.rejects(save(), /overwrite/);
  assert.equal(await readFile(md, 'utf8'), 'My notes');
  const data = join(root, '.matters', 'matters.json');
  await writeFile(data, '{');
  await assert.rejects(save());
  assert.equal(await readFile(data, 'utf8'), '{');
  const root2 = await dir(t);
  await symlink(join(root, '.matters'), join(root2, '.matters'));
  await assert.rejects(notebook(root2).load(), /regular workspace/);
});
