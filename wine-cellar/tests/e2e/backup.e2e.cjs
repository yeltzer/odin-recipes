'use strict';
// Automatic backup (js/backup.js) against an in-memory GitHub (tests/fake-github.cjs).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');
const { fakeGithub } = require('../fake-github.cjs');

before(h.setup);
after(h.teardown);

const mock = (gh) => async (ctx) => ctx.route('https://api.github.com/**', async (route) => {
  const r = route.request();
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  const out = gh.handle({ method: r.method(), url: r.url(), headers: r.headers(), body: r.postData() });
  if (out.offline) return route.abort('internetdisconnected');
  return route.fulfill({ status: out.status, headers: cors, contentType: 'application/json', body: typeof out.body === 'string' ? out.body : JSON.stringify(out.body) });
});
const opts = (gh, more = {}) => ({ mobile: true, mocks: mock(gh), timeout: 20000, allowConsoleErrors: [/Failed to load resource/], ...more });
async function connect(page, gh, token = gh.token) {
  await h.nav(page, 'settings');
  await page.locator('#backup-repo').fill(`https://github.com/${gh.repo}`);
  await page.locator('#backup-token').fill(token);
  await page.locator('#backup-form button[type=submit]').click();
}
const status = (page, re) => page.locator('#backup-status').filter({ hasText: re }).waitFor();
const poll = async (fn) => { for (let i = 0; i < 150; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 100)); } assert.fail('timed out'); };

test('set up once, then changes are backed up by themselves; a new phone gets everything back', async () => {
  const gh = fakeGithub();
  await h.withApp(opts(gh), async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await h.nav(page, 'settings');
    await page.locator('#s-key').fill('sk-ant-secret');
    await page.locator('#s-key').press('Tab');
    await h.setSetting(page, '#s-currency', '€');
    await connect(page, gh);
    await status(page, /Last backup: just now/);
    assert.equal(await page.locator('#backup-token').inputValue(), '', 'key not left on the page');
    const n = gh.cellar().wines.length;
    assert.ok(n > 5);
    const all = JSON.stringify([...gh.files().values()]);
    assert.ok(!all.includes(gh.token) && !all.includes('sk-ant-secret'), 'no keys in the backup');
    const bottles = () => gh.cellar().wines.reduce((s, w) => s + w.quantity, 0);
    const before = bottles();
    await h.nav(page, 'cellar');
    await page.locator('#wine-list [data-inc]').first().click();
    await poll(() => bottles() === before + 1);
    const o = await h.noHorizontalOverflow(page);
    assert.ok(o.sw <= o.iw);
  });
  const wines = gh.cellar().wines.length;
  await h.withApp(opts(gh), async ({ page, dialogs }) => {
    await h.openApp(page);
    await page.locator('#empty-restore').click();
    await connect(page, gh);
    await status(page, /already a cellar backup/);
    await page.locator('#backup-choose-restore').click();
    await h.waitToast(page, /Backup restored/);
    assert.match(dialogs.log.at(-1).message, new RegExp(`${wines} wines`));
    assert.equal((await h.dbAll(page, 'wines')).length, wines);
    await h.nav(page, 'settings');
    assert.equal(await page.locator('#s-currency').inputValue(), '€');
    assert.equal(await page.locator('#s-key').inputValue(), '');
    await status(page, /^On, saving to/);
  });
});

test('an existing backup is never overwritten by connecting; an older version can be restored', async () => {
  const gh = fakeGithub();
  await h.withApp(opts(gh), async ({ page, dialogs }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await connect(page, gh);
    await status(page, /just now/);
    const first = gh.head;
    const n = gh.cellar().wines.length;
    // Another device replaces the backup with one wine.
    gh.commitElsewhere({ ...gh.cellar(), wines: gh.cellar().wines.slice(0, 1), consumed: [] });
    const theirs = gh.head;
    await h.nav(page, 'cellar');
    await page.locator('#wine-list [data-inc]').first().click();
    await h.nav(page, 'settings');
    await status(page, /changed by another device/);
    assert.equal(gh.head, theirs, 'not overwritten');
    await h.nav(page, 'dashboard');
    assert.match(await page.locator('#backup-warning').innerText(), /paused/);
    await h.nav(page, 'settings');
    dialogs.answers.push(true);
    await page.locator('#backup-choose-restore').click();
    await h.waitToast(page, /Backup restored/);
    assert.equal((await h.dbAll(page, 'wines')).length, 1);
    await h.nav(page, 'settings');
    await page.locator('#backup-restore').click();
    await page.locator('#backup-version').selectOption(first);
    await page.locator('#backup-version-go').click();
    await poll(async () => (await h.dbAll(page, 'wines')).length === n);
  });
});

test('erasing this device keeps the backup and forgets the key', async () => {
  const gh = fakeGithub();
  await h.withApp(opts(gh), async ({ page, dialogs }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await connect(page, gh);
    await status(page, /just now/);
    const head = gh.head;
    await page.locator('#clear-all').click();
    await h.waitToast(page, /All data erased/);
    assert.match(dialogs.log.at(-1).message, /GitHub/);
    await page.waitForTimeout(5000);
    assert.equal(gh.head, head);
    await h.nav(page, 'settings');
    assert.ok(await page.locator('#backup-form').isVisible());
    assert.ok(!JSON.stringify(await h.dbAll(page, 'settings')).includes(gh.token));
  });
});

test('problems are explained: wrong kind of key, public repository, expired key, offline', async () => {
  const gh = fakeGithub({ isPrivate: false });
  await h.withApp(opts(gh), async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await connect(page, gh, `ghp_${'x'.repeat(36)}`);
    await h.waitToast(page, /every repository/);
    assert.equal(gh.log.length, 0, 'a broad key is never sent');
    await connect(page, gh);
    await h.waitToast(page, /is public/);
    assert.equal(gh.head, null);
    gh.isPrivate = true;
    await connect(page, gh);
    await status(page, /just now/);
    const add = async () => { await h.nav(page, 'cellar'); await page.locator('#wine-list [data-inc]').first().click(); await h.nav(page, 'settings'); };
    gh.fail = () => ({ offline: true });
    await add();
    await status(page, /You’re offline/);
    gh.fail = () => ({ status: 401, body: {} });
    await add();
    await status(page, /Not backing up.*expired/);
    await h.nav(page, 'dashboard');
    assert.match(await page.locator('#backup-warning').innerText(), /isn’t being backed up/);
    gh.fail = null;
    await h.nav(page, 'settings');
    await page.locator('#backup-now').click();
    await status(page, /just now/);
    assert.ok(await page.locator('#backup-warning').isHidden());
  });
});
