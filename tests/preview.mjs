import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { mutate } from '../dist/model.js';
import { notebook } from '../dist/storage.js';
const host = resolve(process.argv[2]);
const root = await mkdtemp(join(tmpdir(), 'matters-preview-'));
const [alpha, beta, state, home] = ['alpha', 'beta', 'state', 'home'].map((s) => join(root, s));
for (const p of [alpha, beta, state, home]) await mkdir(p, { mode: 0o700 });
const date = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const samples = [
  [
    'studio',
    'Renew the studio lease',
    'The landlord offered a two-year term at the current rent. The revised agreement still needs a signature.',
    'Review the break clause',
    'Operations',
  ],
  [
    'exhibit',
    'Confirm exhibition dates',
    'The gallery has reserved two weekends in March.',
    null,
    'Events',
  ],
  [
    'audio',
    'Replace the field recorder',
    'Compare the two shortlisted models outdoors.',
    'Book a listening test',
    'Equipment',
  ],
  [
    'catalog',
    'Print the spring catalogue',
    'The final proofs are ready.',
    'Approve the colour samples',
    'Design',
  ],
  [
    'archive',
    'Archive last season’s work',
    'All files are on the shared drive.',
    null,
    'Operations',
  ],
  [
    'frames',
    'Order frames for the March show',
    'The print sizes are final.',
    'Check delivery times',
    'Events',
  ],
  [
    'insurance',
    'Renew equipment insurance',
    'The broker sent two quotes.',
    'Compare coverage',
    'Operations',
  ],
  [
    'prints',
    'Approve the first print run',
    'The printer sent proofs.',
    'Review the sample set',
    'Design',
  ],
  [
    'venue',
    'Book a venue for the workshop',
    'Both venues are available.',
    'Confirm seating capacity',
    'Events',
  ],
  [
    'lighting',
    'Repair the studio lights',
    'The technician needs a photo.',
    'Send the serial number',
    'Equipment',
  ],
];
await notebook(alpha).change((r) => {
  for (const [i, [id, title, summary, next_action, tag]] of samples.entries())
    mutate(
      r,
      'add',
      id,
      {
        id,
        title,
        summary,
        next_action,
        tags: [tag],
        sources: [
          {
            label: i ? 'Project brief' : 'Revised lease agreement',
            date: date(-5),
            url: 'https://example.org/lease',
          },
        ],
        notes: i
          ? []
          : [{ text: 'The landlord agreed to keep the rent unchanged.', date: date(-3) }],
        waiting_for: i === 1 ? 'Gallery confirmation' : null,
        due_on: i === 0 ? date(-1) : i === 3 ? date(14) : i > 4 ? date(i * 4) : null,
        review_on: i === 1 ? date(0) : i === 2 ? date(3) : null,
        ...(i === 4 ? { status: 'closed', closed_reason: 'Backup verified.' } : {}),
      },
      date(0),
    );
  r.matters.forEach((m, i) => {
    m.created_at = date(i - samples.length) + 'T10:00:00.000Z';
  });
});
const server = createServer();
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const { port } = server.address();
await new Promise((ok) => server.close(ok));
const token = randomBytes(32).toString('hex');
const config = join(state, 'openclaw.json');
await writeFile(
  config,
  JSON.stringify({
    gateway: { mode: 'local', port, bind: 'loopback', auth: { mode: 'token', token } },
    discovery: { mdns: { mode: 'off' } },
    agents: {
      ownership: 'explicit',
      defaults: { workspace: alpha, userTimezone: 'UTC' },
      entries: { main: { workspace: alpha }, secondary: { workspace: beta } },
    },
    plugins: {
      allow: ['matters'],
      load: { paths: [process.cwd()] },
      entries: { matters: { enabled: true } },
    },
  }),
  { mode: 0o600 },
);
const url = 'http://127.0.0.1:' + port + '/#token=' + token;
if (process.env.PREVIEW_FILE) await writeFile(process.env.PREVIEW_FILE, url, { mode: 0o600 });
else console.log('Open the temporary test dashboard locally:', url);
const child = spawn(
  process.execPath,
  [host, 'gateway', 'run', '--port', String(port), '--bind', 'loopback'],
  {
    cwd: root,
    env: {
      PATH: process.env.PATH,
      HOME: home,
      OPENCLAW_HOME: home,
      OPENCLAW_STATE_DIR: state,
      OPENCLAW_CONFIG_PATH: config,
      OPENCLAW_NO_RESPAWN: '1',
      OPENCLAW_SKIP_CHANNELS: '1',
      OPENCLAW_SKIP_CRON: '1',
      NO_COLOR: '1',
    },
    stdio: 'inherit',
  },
);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill('SIGTERM'));
child.on('exit', async (code) => {
  await rm(root, { recursive: true, force: true });
  if (process.env.PREVIEW_FILE) await rm(process.env.PREVIEW_FILE, { force: true });
  process.exitCode = code ?? 0;
});
