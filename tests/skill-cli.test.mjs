import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
  copyFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

test('standalone skill script only writes in configured roots', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'matters skill '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, 'matters.cjs');
  copyFileSync('skills/matters/scripts/matters.cjs', bin);
  const config = join(root, 'openclaw.json');
  const a = join(root, 'a'),
    b = join(root, 'b');
  for (const dir of [a, b]) mkdirSync(dir);
  writeFileSync(
    config,
    JSON.stringify({
      agents: {
        ownership: 'explicit',
        defaults: { workspace: root },
        entries: { a: { workspace: a }, b: {} },
      },
    }),
  );
  function call(cwd, args, input, ok = true) {
    const p = spawnSync(process.execPath, [bin, ...args.split(' ')], {
      cwd,
      encoding: 'utf8',
      env: { OPENCLAW_CONFIG_PATH: config },
      input: JSON.stringify(input) ?? '',
    });
    assert.equal(p.status, ok ? 0 : 1, p.stderr + p.stdout);
    return JSON.parse(p.stdout);
  }
  const data = { id: 'test', title: 'Test', summary: 'Pending', sources: [{ label: 'Meeting' }] };
  assert.match(call(root, 'add', data, false).error, /configured agent workspace/);
  assert.equal(existsSync(join(root, '.matters')), false);
  assert.equal(call(a, 'add', data).revision, 1);
  assert.equal(call(a, 'list --status open').count, 1);
  assert.equal(call(b, 'list').count, 0);
  assert.equal(call(a, 'close test', { revision: 1, reason: 'Done' }).revision, 2);
  assert.match(call(a, 'reopen test', { revision: 1 }, false).error, /Revision conflict/);
  assert.match(readFileSync(join(a, 'memory/matters.md'), 'utf8'), /Done/);
  for (const command of 'list show tags validate export add update close reopen note snooze'.split(
    ' ',
  ))
    assert.equal(call(root, command + ' --schema').command, command);
});
