import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const text = z.string().trim().min(1);
const date = z.iso.date();
const timestamp = z.iso.datetime({ offset: true });
const link = z
  .url({ protocol: /^https?$/ })
  .refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password && !/[\s<>]/u.test(value);
  }, 'Use an HTTP(S) URL without credentials, spaces or angle brackets')
  .meta({ description: 'HTTP(S) URL without credentials, spaces or angle brackets' });
const actor = z.strictObject({
  source: text,
  agent: text.optional(),
  session_id: text.optional(),
  session_url: link.optional(),
});
const reference = z.strictObject({ label: text, url: link.optional(), date: date.optional() });
const note = z.strictObject({ text, date });
export const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Expected a lowercase slug');
const unique = (values: string[]) => new Set(values).size === values.length;
export const status = z.enum(['open', 'closed']);
const fields = z.strictObject({
  title: text,
  summary: text,
  tags: z.array(text).refine(unique, 'Duplicate tag').meta({ uniqueItems: true }),
  next_action: text.nullable(),
  waiting_for: text.nullable(),
  review_on: date.nullable(),
  due_on: date.nullable(),
  sources: z.array(reference).min(1),
});
export const matter = fields
  .extend({
    id,
    status,
    notes: z.array(note),
    closed_reason: text.nullable(),
    created_at: timestamp,
    updated_at: timestamp,
    updated_by: actor,
    revision: z.int().positive(),
  })
  .refine((m) => Date.parse(m.updated_at) >= Date.parse(m.created_at), 'Update predates creation')
  .refine(
    (m) =>
      m.status === 'open'
        ? m.closed_reason === null
        : !!m.closed_reason && !m.next_action && !m.waiting_for && !m.review_on && !m.due_on,
    'Closed matters require a reason and no outstanding actions or dates',
  );
export const registry = z
  .strictObject({ version: z.literal(1), matters: z.array(matter) })
  .refine((r) => unique(r.matters.map((m) => m.id)), 'Duplicate matter id');
export type Matter = z.infer<typeof matter>;
export type Registry = z.infer<typeof registry>;
const attribution = actor.default({ source: 'cli' });
export const add = fields.extend({
  id: id.optional(),
  by: attribution,
  tags: fields.shape.tags.default([]),
  status: status.default('open'),
  closed_reason: text.nullable().default(null),
  notes: z.array(note).default([]),
  next_action: text.nullable().default(null),
  waiting_for: text.nullable().default(null),
  review_on: date.nullable().default(null),
  due_on: date.nullable().default(null),
});
const write = z.strictObject({ revision: z.int().positive(), by: attribution });
const edits = fields
  .partial()
  .refine((c) => Object.keys(c).length > 0, 'No changes supplied')
  .meta({ minProperties: 1 });
export const operations = {
  update: write.extend({ changes: edits }),
  close: write.extend({ reason: text }),
  reopen: write.extend({ changes: edits.optional() }),
  note: write.extend({ text, date: date.optional() }),
  snooze: write.extend({ until: date }),
};
export type Operation = 'add' | keyof typeof operations;

export function find(r: Registry, key: string) {
  const m = r.matters.find((x) => x.id === key);
  if (!m) throw Error('Unknown matter: ' + key);
  return m;
}

export function mutate(r: Registry, op: Operation, key: string, input: unknown, today: string) {
  const now = new Date().toISOString();
  if (op === 'add') {
    const { by, id: requested, ...data } = add.parse(input);
    const m = matter.parse({
      ...data,
      id: requested ?? randomUUID(),
      created_at: now,
      updated_at: now,
      updated_by: by,
      revision: 1,
    });
    if (r.matters.some((x) => x.id === m.id)) throw Error('Matter already exists');
    r.matters.push(m);
    return m;
  }
  const old = find(r, key);
  const { revision, by } = write.loose().parse(input);
  if (revision !== old.revision) throw Error('Revision conflict: reload the matter before writing');
  const m = { ...old, revision: revision + 1, updated_by: by, updated_at: now };
  switch (op) {
    case 'update':
      Object.assign(m, operations.update.parse(input).changes);
      break;
    case 'close': {
      if (old.status !== 'open') throw Error('Already closed');
      const { reason } = operations.close.parse(input);
      Object.assign(m, {
        status: 'closed',
        closed_reason: reason,
        next_action: null,
        waiting_for: null,
        review_on: null,
        due_on: null,
      });
      break;
    }
    case 'reopen': {
      if (old.status !== 'closed') throw Error('Already open');
      const { changes } = operations.reopen.parse(input);
      m.notes = [
        ...old.notes,
        { date: today, text: 'Reopened. Previous closure: ' + old.closed_reason },
      ];
      Object.assign(m, changes, { status: 'open', closed_reason: null });
      break;
    }
    case 'snooze': {
      const { until } = operations.snooze.parse(input);
      if (old.status !== 'open' || until <= today)
        throw Error('Snooze needs an open matter and a future date');
      m.review_on = until;
      break;
    }
    case 'note': {
      const entry = operations.note.parse(input);
      m.notes = [...old.notes, { date: entry.date ?? today, text: entry.text }];
      break;
    }
  }
  const checked = matter.parse(m);
  r.matters[r.matters.indexOf(old)] = checked;
  return checked;
}
