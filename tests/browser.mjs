import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import assert from 'node:assert/strict';
const host = resolve(process.argv[2]);
const { chromium } = await import(join(dirname(host), 'node_modules/playwright-core/index.mjs'));
const dir = await mkdtemp(join(tmpdir(), 'matter-browser-'));
const file = join(dir, 'local');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const preview = spawn(process.execPath, ['tests/preview.mjs', host], {
  env: { ...process.env, PREVIEW_FILE: file },
  stdio: 'inherit',
});
const done = once(preview, 'exit');
try {
  let url;
  for (let i = 0; i < 120; i++) {
    if (preview.exitCode !== null) throw Error('Preview exited');
    url = await readFile(file, 'utf8').catch(() => null);
    if (
      url &&
      (await fetch(new URL('/healthz', url))
        .then((r) => r.ok)
        .catch(() => false))
    )
      break;
    await delay(500);
  }
  assert.ok(url);
  const p = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  p.setDefaultTimeout(10000);
  await p.goto(url);
  await p.getByText('Connected', { exact: true }).first().waitFor({ state: 'attached' });
  await p.waitForTimeout(1000);
  await p.getByRole('button', { name: 'Pages', exact: true }).click();
  await p.waitForTimeout(500);
  await p.getByText('Matters', { exact: true }).first().click();
  await p.waitForTimeout(800);
  const root = p.locator('.matters-page');
  await root.locator('.mt-row').first().waitFor();
  const shot = async (name) => {
    if (process.env.SCREENSHOTS)
      await p.screenshot({ path: join(process.env.SCREENSHOTS, name + '.png') });
  };
  await shot('desktop');
  await p.setViewportSize({ width: 1920, height: 1080 });
  assert.ok((await root.boundingBox()).width > 1500);
  const sidebar = root.locator('.mt-left');
  assert.ok((await sidebar.boundingBox()).width <= 360);
  const divider = root.getByRole('separator', { name: 'Matter list width' });
  const width = async () => (await sidebar.boundingBox()).width;
  assert.equal(await width(), 340);
  const box = await divider.boundingBox();
  await p.mouse.move(box.x + 6, box.y + 120);
  await p.mouse.down();
  await p.mouse.move(box.x + 86, box.y + 120, { steps: 8 });
  await p.mouse.up();
  assert.equal(await width(), 420);
  await p.reload();
  await sidebar.waitFor();
  assert.equal(await width(), 420);
  await divider.press('ArrowLeft');
  assert.equal(await width(), 410);
  await divider.press('Home');
  assert.equal(await width(), 280);
  await divider.press('End');
  assert.equal(await width(), 560);
  await p.setViewportSize({ width: 920, height: 900 });
  await p.waitForFunction(() => document.querySelector('.mt-left')?.offsetWidth < 560);
  await p.setViewportSize({ width: 1920, height: 1080 });
  await p.waitForFunction(() => document.querySelector('.mt-left')?.offsetWidth === 560);
  await divider.dblclick();
  assert.equal(await width(), 340);
  console.log('Sidebar resize and persistence OK');
  const title = await root.locator('h2').innerText();
  await root.getByRole('button', { name: 'Hide matter list' }).click();
  assert.ok(await sidebar.isHidden());
  await root.getByRole('button', { name: 'Show matter list' }).click();
  assert.ok(await sidebar.isVisible());
  assert.equal(await root.locator('h2').innerText(), title);
  await p.setViewportSize({ width: 1440, height: 950 });
  const click = async (name) => root.getByRole('button', { name, exact: true }).click();
  const field = (name, v) => root.getByLabel(name, { exact: true }).fill(v);
  const wait = (text) => root.getByText(text, { exact: true }).first().waitFor();
  const workspace = (v) => root.getByLabel('Workspace', { exact: true }).selectOption(v);
  assert.ok(await root.getByLabel('Schedule').isHidden());
  assert.ok((await root.locator('.mt-row').first().boundingBox()).height < 72);
  assert.equal(
    await root.locator('.mt-list,.mt-right').getByText('Operations', { exact: true }).count(),
    0,
  );
  await click('Filters');
  assert.deepEqual(await root.locator('.mt-right h3').allTextContents(), ['Sources', 'Notes']);
  assert.deepEqual(await root.locator('.mt-filters label span').allTextContents(), [
    'Tag',
    'Schedule',
    'Sort by',
  ]);
  const tag = root.getByLabel('Tag', { exact: true });
  await tag.selectOption('Equipment');
  assert.equal(await root.locator('.mt-row').count(), 2);
  await tag.selectOption('');
  const sort = root.getByLabel('Sort by', { exact: true });
  await sort.selectOption('created');
  assert.equal(
    await root.locator('.mt-row strong').first().innerText(),
    'Repair the studio lights',
  );
  await root.locator('.mt-row').first().click();
  await p.mouse.move(1, 1);
  await shot('filters');
  await tag.selectOption('Events');
  assert.deepEqual(await root.locator('.mt-row strong').allTextContents(), [
    'Book a venue for the workshop',
    'Order frames for the March show',
    'Confirm exhibition dates',
  ]);
  await tag.selectOption('');
  await sort.selectOption('priority');
  await root.getByLabel('Schedule').selectOption('review_on');
  await click('Filters (1)');
  assert.ok(await root.getByLabel('Schedule').isHidden());
  await wait('Confirm exhibition dates');
  if ((await root.locator('.mt-row').count()) !== 1) throw Error('Filter');
  await root.locator('.mt-tabs button').last().click();
  await click('Filters');
  await tag.selectOption('Operations');
  await wait('Archive last season’s work');
  await workspace('secondary');
  await wait('No open matters.');
  await click('+ New matter');
  await field('Title', 'Synthetic test');
  await field('Summary', 'Review train refund');
  await field('Source label', 'Ticket');
  await click('Create matter');
  await wait('Review train refund');
  await click('Edit');
  await field('Next action', 'Call support');
  await click('Save changes');
  await wait('Next action');
  await click('Add note');
  await field('Note', 'Called');
  await click('Save note');
  await wait('Called');
  await click('Close');
  await field('Resolution', 'Paid');
  await click('Close matter');
  await wait('Resolution');
  await click('Reopen');
  await click('Reopen matter');
  await wait('Reopened. Previous closure: Paid');
  await workspace('main');
  await wait('Renew the studio lease');
  if (await root.getByText('Synthetic test').count()) throw Error('Isolation');
  console.log('write journey OK');
  await p.emulateMedia({ colorScheme: 'dark' });
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(500);
  await p.mouse.move(1, 1);
  assert.ok(await divider.isHidden());
  await shot('mobile');
  await click('Filters');
  await tag.selectOption('Equipment');
  await sort.selectOption('created');
  assert.ok(await root.evaluate((n) => n.scrollWidth === n.clientWidth));
  await shot('mobile-filters');
  await tag.selectOption('');
  await sort.selectOption('priority');
  await click('Filters');
  await root.locator('.mt-row').first().click();
  await clickCheck();
  async function clickCheck() {
    await root.getByRole('button', { name: '← Back to list' }).waitFor();
    assert.ok(await root.evaluate((n) => n.scrollWidth === n.clientWidth));
    await shot('detail');
    await root.locator('.mt-back').click();
  }
  await p.setViewportSize({ width: 1440, height: 950 });
  await click('Chat');
  await p.getByText('No messages yet', { exact: true }).waitFor();
  await p.waitForTimeout(500);
  assert.equal(await width(), 340);
  await shot('dock');
  console.log('Mobile and chat OK');
  const link = async (workspace, matter) => {
    const target = new URL('/plugin', url);
    target.search = new URLSearchParams({
      plugin: 'matters',
      id: 'notebook',
      'p.workspace': workspace,
      'p.matter': matter,
    });
    await p.goto(target.href);
  };
  await link('main', 'archive');
  await root.getByRole('heading', { name: 'Archive last season’s work' }).waitFor();
  await wait('Backup verified.');
  await link('secondary', 'archive');
  await wait('Matter “archive” not found in secondary.');
  assert.equal(await root.locator('.mt-row').count(), 0);
  await p.setViewportSize({ width: 390, height: 844 });
  await link('main', 'audio');
  await root.getByRole('heading', { name: 'Replace the field recorder' }).waitFor();
  console.log('Direct links OK');
} finally {
  await browser.close();
  preview.kill('SIGTERM');
  await done;
  await rm(dir, { recursive: true, force: true });
}
