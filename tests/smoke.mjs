// Run with: node tests/smoke.mjs /path/to/openclaw.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { mutate } from '../dist/model.js';

const host = resolve(process.argv[2]);
const root = mkdtempSync(join(tmpdir(), 'matters-smoke-'));
const alpha = join(root, 'alpha'),
  beta = join(root, 'beta'),
  plugin = join(root, 'package'),
  state = join(root, 'state');
const config = join(state, 'openclaw.json');
const environment = {
  PATH: process.env.PATH,
  HOME: join(root, 'home'),
  OPENCLAW_HOME: join(root, 'home'),
  OPENCLAW_STATE_DIR: state,
  OPENCLAW_CONFIG_PATH: config,
  OPENCLAW_NO_RESPAWN: '1',
  NO_COLOR: '1',
};
function run(cmd, args, cwd, options = {}, success = true) {
  const p = spawnSync(cmd, args, { encoding: 'utf8', timeout: 60000, cwd, ...options });
  if (p.error) throw p.error;
  assert.equal(
    p.status === 0,
    success,
    [cmd, ...args, p.status, p.stderr, p.stdout].join(' ').slice(0, 2000),
  );
  return p.stdout;
}
function cli(args, input, cwd = alpha, success = true) {
  return JSON.parse(
    run(
      process.execPath,
      [host, ...args.split(' ')],
      cwd,
      { env: environment, input: input ? JSON.stringify(input) : '' },
      success,
    ),
  );
}
try {
  for (const path of [alpha, beta, state, environment.HOME]) mkdirSync(path, { mode: 0o700 });
  const [{ filename }] = JSON.parse(
    run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', root], process.cwd()),
  );
  run('tar', ['-xzf', join(root, filename)], root);
  run(
    'npm',
    ['install', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'],
    plugin,
  );
  writeFileSync(
    config,
    JSON.stringify({
      agents: {
        ownership: 'explicit',
        defaults: { workspace: alpha, userTimezone: 'Europe/Rome' },
        entries: { main: { workspace: alpha }, secondary: { workspace: beta } },
      },
      plugins: {
        allow: ['matters'],
        load: { paths: [plugin] },
        entries: { matters: { enabled: true } },
      },
    }),
  );
  for (const name of ['matters', 'matters-discovery']) {
    const md = readFileSync(join(plugin, 'skills', name, 'SKILL.md'), 'utf8');
    assert.ok(Buffer.byteLength(md.match(/^description: (.+)$/m)[1]) <= 500);
  }
  const examples = readFileSync(
    join(plugin, 'skills/matters/references/examples.md'),
    'utf8',
  ).split(String.fromCharCode(96).repeat(3));
  const items = examples.filter((x) => x.startsWith('json')).map((x) => JSON.parse(x.slice(4)));
  assert.equal(items.length, 5);
  const r = { version: 1, matters: [] };
  for (const item of items) mutate(r, 'add', '', item, '2026-12-29');
  const skills = cli('skills list --agent secondary --json').skills;
  for (const name of ['matters', 'matters-discovery'])
    assert.ok(
      skills.some((x) => x.name === name && x.eligible && x.modelVisible),
      name,
    );
  console.log('Packaged skill discovery and reference examples OK');
  const writes = {
    add: ['title', 'summary', 'sources'],
    update: ['revision', 'changes'],
    close: ['revision', 'reason'],
    note: ['revision', 'text'],
    snooze: ['revision', 'until'],
    reopen: ['revision'],
  };
  const expected = {
    list: ['count', 'matters'],
    tags: ['tags'],
    validate: ['valid', 'open', 'closed'],
    export: ['count', 'path'],
  };
  for (const name of [...Object.keys(writes), ...Object.keys(expected), 'show']) {
    const spec = cli('matters ' + name + ' --schema', undefined, root);
    assert.equal(spec.command, name);
    assert.equal(
      spec.inputSource,
      name in writes ? 'stdin' : ['list', 'tags'].includes(name) ? 'flags' : 'none',
    );
    assert.deepEqual(
      spec.arguments.required ?? [],
      name === 'show' || (name in writes && name !== 'add') ? ['id'] : [],
    );
    assert.deepEqual(spec.input.required ?? [], writes[name] ?? []);
    for (const part of [spec.input, spec.output, spec.arguments, spec.error]) {
      assert.equal(part.$schema, 'https://json-schema.org/draft/2020-12/schema');
      assert.equal(part.type, 'object');
    }
    if (expected[name]) assert.deepEqual(spec.output.required, expected[name]);
    else assert.deepEqual(new Set(spec.output.required), new Set(Object.keys(r.matters[0])));
    if (name === 'update') assert.equal(spec.input.properties.changes.minProperties, 1);
    if (name === 'list')
      assert.deepEqual(Object.keys(spec.input.properties), ['status', 'tag', 'due', 'review']);
    if (name === 'add') assert.equal(spec.input.properties.tags.uniqueItems, true);
  }
  assert.match(cli('matters show', undefined, alpha, false).error, /required matter ID/);
  assert.match(
    cli('matters close', { revision: 1, reason: 'test' }, alpha, false).error,
    /required matter ID/,
  );
  console.log('11 command schemas and missing-ID safeguards OK');
  const snippet = readFileSync(join(plugin, 'README.md'), 'utf8')
    .split(String.fromCharCode(96).repeat(3))[1]
    .trim()
    .split('\n')
    .slice(1);
  const reply = snippet.map((line) => {
    const command = line.split('openclaw ')[1];
    const input = line.match(/'(\{.+\})'/);
    return cli(command, input ? JSON.parse(input[1]) : undefined);
  });
  assert.deepEqual(
    reply.map((x) => x.revision ?? x.count),
    [1, 1, 2, 3],
  );
  assert.equal(reply[3].status, 'closed');
  assert.match(readFileSync(join(alpha, 'memory/matters.md'), 'utf8'), /Payment received/);
  assert.equal(cli('matters list', undefined, beta).count, 0);
  assert.match(cli('matters list', undefined, root, false).error, /configured agent workspace/);
  console.log('README workflow and workspace separation OK');
  assert.equal(cli('matters tags --status closed').tags[0].matters[0].id, 'refund');
  assert.equal(cli('matters show refund').revision, 3);
  assert.match(
    cli('matters reopen refund', { revision: 2 }, alpha, false).error,
    /Revision conflict/,
  );
  assert.equal(cli('matters reopen refund', { revision: 3 }).status, 'open');
  assert.equal(
    cli('matters update refund', { revision: 4, changes: { due_on: '2000-01-01' } }).revision,
    5,
  );
  assert.equal(cli('matters snooze refund', { revision: 5, until: '2099-01-01' }).revision, 6);
  assert.equal(cli('matters list --due --tag travel').count, 1);
  assert.equal(cli('matters list --review').count, 0);
  assert.equal(cli('matters export').count, 1);
  assert.deepEqual(cli('matters validate'), { valid: true, open: 1, closed: 0 });
  console.log('All 11 CLI commands, stale revision, tags and date filters OK');
} finally {
  rmSync(root, { recursive: true, force: true });
}
