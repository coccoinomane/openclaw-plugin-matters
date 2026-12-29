import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { registerGateway } from '../dist/gateway.js';
test('Gateway scopes, workspace isolation, attribution, conflicts and export', async (t) => {
  const roots = new Map();
  for (const key of ['alpha', 'beta']) {
    const workspace = await mkdtemp(join(tmpdir(), 'mt-'));
    roots.set(key, { workspace });
    t.after(() => rm(workspace, { recursive: true, force: true }));
  }
  const methods = new Map();
  registerGateway(
    {
      registerGatewayMethod(name, fn, { scope }) {
        methods.set(name, { fn, scope });
      },
    },
    (id) => roots.get(id),
  );
  assert.equal(methods.get('matters.list').scope, 'operator.read');
  assert.equal(methods.get('matters.change').scope, 'operator.write');
  async function call(params = {}, write = true) {
    let result;
    await methods.get(write ? 'matters.change' : 'matters.list').fn({
      params: { agentId: 'alpha', ...params },
      respond(ok, data, error) {
        result = ok ? data : error;
      },
    });
    return result;
  }
  const input = { id: 'one', title: 'Train', summary: 'Late', sources: [{ label: 'Ticket' }] };
  const first = await call({ op: 'add', input });
  assert.equal(first.updated_by.source, 'control-ui');
  assert.equal(first.revision, 1);
  assert.equal((await call({ agentId: 'beta' }, false)).matters.length, 0);
  assert.equal((await call({ agentId: '../alpha' }, false)).code, 'INVALID_REQUEST');
  assert.equal((await call({ workspace: 'beta' }, false)).code, 'INVALID_REQUEST');
  assert.equal(
    (await call({ op: 'add', input: { ...input, by: { source: 'cli' } } })).code,
    'INVALID_REQUEST',
  );
  const note = { op: 'note', id: 'one', input: { text: 'New', revision: 1 } };
  const pair = await Promise.all([call(note), call(note)]);
  assert.equal(pair.filter((x) => x.revision === 2).length, 1);
  assert.match(pair.find((x) => x.code).message, /Revision conflict/);
  assert.equal(
    (await call({ op: 'close', id: 'one', input: { revision: 2, reason: 'Refund' } })).status,
    'closed',
  );
  assert.equal((await call({ op: 'reopen', id: 'one', input: { revision: 3 } })).status, 'open');
  assert.match(
    await readFile(join(roots.get('alpha').workspace, 'memory/matters.md'), 'utf8'),
    /Refund/,
  );
});
