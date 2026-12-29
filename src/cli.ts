import type { Command } from 'commander';
import { z } from 'zod';
import { find, mutate, status, type Matter } from './model.js';
import { notebook } from './storage.js';
import { commandSchema, schemaHelp } from './schema.js';

type Context = { workspace: string; timeZone?: string };
type Filters = { status?: string; tag?: string; due?: boolean; review?: boolean };
export function select(items: Matter[], filter: Filters, today: string) {
  if (filter.status) status.parse(filter.status);
  return items.filter(
    (m) =>
      (!filter.status || m.status === filter.status) &&
      (!filter.tag || m.tags.includes(filter.tag)) &&
      (!filter.due || (m.status === 'open' && m.due_on && m.due_on <= today)) &&
      (!filter.review || (m.status === 'open' && m.review_on && m.review_on <= today)),
  );
}
export function group(items: Matter[]) {
  const groups = new Map<string, Pick<Matter, 'id' | 'title' | 'status'>[]>();
  for (const { id, title, status, tags } of items)
    for (const tag of tags) {
      if (!groups.has(tag)) groups.set(tag, []);
      groups.get(tag)!.push({ id, title, status });
    }
  return {
    tags: [...groups]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([tag, matters]) => ({ tag, count: matters.length, matters })),
  };
}
async function input() {
  if (process.stdin.isTTY) throw Error('Pipe a JSON object to stdin');
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Error('Expected one JSON object on stdin');
  }
}
function output(value: unknown) {
  process.stdout.write(JSON.stringify(value) + '\n');
}
export function register(program: Command, resolveContext: () => Context) {
  registerCommands(program.command('matters'), resolveContext);
}

export function registerCommands(root: Command, resolveContext: () => Context) {
  root.description('Manage matters in the current workspace');
  type Book = ReturnType<typeof notebook>;
  function action<T extends unknown[]>(
    fn: (book: Book, today: string, ...args: T) => Promise<unknown>,
  ) {
    return async (...args: T) => {
      try {
        const command = args[args.length - 1] as Command;
        if (command.opts().schema) {
          output(commandSchema(command.name()));
          return;
        }
        if (command.registeredArguments.length && !args[0])
          throw Error('Missing required matter ID');
        const { workspace, timeZone } = resolveContext();
        const today = new Intl.DateTimeFormat('sv-SE', { timeZone }).format(new Date());
        output(await fn(notebook(workspace), today, ...args));
      } catch (e) {
        const error =
          e instanceof z.ZodError
            ? e.issues.map((i) => i.path.join('.') + ': ' + i.message).join('; ')
            : e instanceof Error
              ? e.message
              : 'Failed to manage matters';
        output({ error });
        process.exitCode = 1;
      }
    };
  }
  root
    .command('list')
    .description('List matching matters')
    .option('--status <state>', 'open or closed')
    .option('--tag <tag>', 'Match an exact tag')
    .option('--due', 'Deadline today or overdue')
    .option('--review', 'Scheduled for review today or earlier')
    .action(
      action(async (book, today, o: Filters) => {
        const matters = select((await book.load()).matters, o, today);
        return { count: matters.length, matters };
      }),
    );
  root
    .command('tags')
    .description('Group matters by tag')
    .option('--status <state>', 'open or closed')
    .action(
      action(async (book, today, o: Filters) =>
        group(select((await book.load()).matters, o, today)),
      ),
    );
  root
    .command('show [id]')
    .description('Show a matter and its revision')
    .action(action(async (book, _, key: string) => find(await book.load(), key)));
  root
    .command('validate')
    .description('Validate the registry and count open and closed matters')
    .action(
      action(async (book) => {
        const { matters } = await book.load();
        const open = matters.filter((m) => m.status === 'open').length;
        return { valid: true, open, closed: matters.length - open };
      }),
    );
  root
    .command('export')
    .description('Rebuild memory/matters.md')
    .action(
      action(async (book) =>
        book.change((r) => ({ count: r.matters.length, path: 'memory/matters.md' }), true),
      ),
    );
  for (const op of ['add', 'update', 'close', 'reopen', 'note', 'snooze'] as const) {
    const label =
      op === 'note' ? 'Append a dated note' : op[0].toUpperCase() + op.slice(1) + ' a matter';
    root
      .command(op + (op === 'add' ? '' : ' [id]'))
      .description(label + ' using JSON on stdin')
      .action(
        action(async (book, today, key: string) => {
          const payload = await input();
          return book.change((r) => mutate(r, op, op === 'add' ? '' : key, payload, today));
        }),
      );
  }
  for (const command of root.commands) command.option('--schema', schemaHelp);
}
