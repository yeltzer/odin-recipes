import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createBackup, parseRepo, tokenProblem, packBackup, unpackBackup } from '../js/backup.js';

const { fakeGithub } = createRequire(import.meta.url)('./fake-github.cjs');
const PHOTO = (c) => `data:image/jpeg;base64,${c.repeat(400)}`;
const wine = (id, photo) => ({ id, producer: `P${id}`, quantity: 1, ...(photo ? { photo } : {}) });
const cellar = (...wines) => ({ app: 'cellarbook', version: 1, exportedAt: new Date().toISOString(), wines, consumed: [], racks: [], valueSnapshots: [] });

/** One device: its own stored connection and cellar. */
function device(gh, data = cellar(wine('1', PHOTO('A')))) {
  const d = { cfg: null, data, online: true };
  d.backup = createBackup({
    store: { get: async () => (d.cfg ? { ...d.cfg } : null), set: async (c) => { d.cfg = c; } },
    collect: async () => ({ ...d.data, exportedAt: new Date().toISOString() }),
    fetch: gh.fetch, delayMs: 5, retryMs: 20, isOnline: () => d.online,
  });
  d.connect = () => d.backup.connect({ token: gh.token, repo: gh.repo });
  return d;
}
const until = async (fn) => { for (let i = 0; i < 200; i++) { if (fn()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail('timed out'); };

test('repository names and keys', () => {
  assert.equal(parseRepo(' https://github.com/me/cellar-backup/ '), 'me/cellar-backup');
  assert.equal(parseRepo('me/cellar.git'), 'me/cellar');
  for (const bad of ['', 'me', 'me/..', 'a/b/c', 'https://evil.com/me/x', 'me/x?y=1']) assert.equal(parseRepo(bad), '', bad);
  assert.equal(tokenProblem(`github_pat_${'a'.repeat(40)}`), '');
  assert.match(tokenProblem(`ghp_${'a'.repeat(36)}`), /every repository/);
  assert.ok(tokenProblem('') && tokenProblem('sk-ant-123'));
});

test('pack and unpack: photos apart, shared once, export time not a change', async () => {
  const d = cellar(wine('1', PHOTO('A')), wine('2', PHOTO('A')), wine('3'));
  const p = await packBackup(d);
  assert.equal(p.photos.size, 1);
  assert.ok(!p.json.includes('base64') && !p.json.includes('exportedAt'));
  assert.deepEqual(unpackBackup(JSON.parse(p.json), p.photos).wines, d.wines);
  assert.equal((await packBackup({ ...d, exportedAt: 'later' })).hash, p.hash);
  assert.equal(unpackBackup(JSON.parse(p.json), new Map()).wines[0].photo, undefined, 'a lost photo is dropped');
});

test('first backup into an empty repository, then only real changes', async () => {
  const gh = fakeGithub();
  const d = device(gh);
  assert.equal(await d.connect(), 'saved');
  assert.equal(gh.cellar().wines.length, 1);
  assert.equal(JSON.stringify([...gh.files().values()]).includes(gh.token), false, 'key never saved');
  assert.equal(await d.backup.backUpNow(), 'same');
  d.data = cellar(wine('2', PHOTO('B')));
  assert.equal(await d.backup.backUpNow(), 'saved');
  assert.equal([...gh.files().keys()].filter((p) => p.startsWith('photos/')).length, 1, 'the old photo leaves the newest version');
  assert.equal((await d.backup.versions()).length, 2);
});

test('scheduled after a change; retried after being offline', async () => {
  const gh = fakeGithub();
  const d = device(gh);
  await d.connect();
  gh.fail = () => ({ offline: true });
  d.data = cellar(wine('1'), wine('2'));
  await d.backup.schedule();
  await until(() => d.cfg.errorCode === 'offline');
  assert.ok(d.cfg.dirtySince);
  gh.fail = null;
  await until(() => gh.cellar().wines.length === 2);
  await until(() => !d.cfg.error);
});

test('an empty cellar never replaces a backup', async () => {
  const gh = fakeGithub();
  const d = device(gh);
  await d.connect();
  d.data = cellar();
  assert.equal(await d.backup.backUpNow(), 'empty');
  assert.equal(await d.backup.backUpNow({ takeOver: true }), 'empty');
  assert.equal(gh.cellar().wines.length, 1);
});

test('a new phone: nothing is overwritten until the person chooses; restore brings photos back', async () => {
  const gh = fakeGithub();
  await device(gh, cellar(wine('1', PHOTO('A')), wine('2'))).connect();
  const before = gh.head;
  const phone = device(gh, cellar(wine('9')));
  assert.equal(await phone.connect(), 'choose');
  assert.equal(await phone.backup.backUpNow(), 'off');
  await phone.backup.schedule();
  assert.equal(gh.head, before);
  const { data, done } = await phone.backup.fetchVersion();
  assert.equal(data.wines[0].photo, PHOTO('A'));
  phone.data = data;
  await done();
  phone.data = cellar(...data.wines, wine('3'));
  assert.equal(await phone.backup.backUpNow(), 'saved');
  assert.equal(gh.cellar().wines.length, 3);
});

test('another device’s change stops backups until the person chooses, and can be restored from history', async () => {
  const gh = fakeGithub();
  const d = device(gh);
  await d.connect();
  const mine = gh.head;
  gh.commitElsewhere(cellar(wine('7'), wine('8')));
  d.data = cellar(wine('1'), wine('2'), wine('3'));
  await assert.rejects(d.backup.backUpNow(), { code: 'choose' });
  assert.equal(d.cfg.linked, false);
  assert.equal(gh.cellar().wines.length, 2, 'theirs untouched');
  assert.equal(await d.backup.backUpNow({ takeOver: true }), 'saved');
  assert.equal(gh.cellar().wines.length, 3);
  assert.equal((await d.backup.fetchVersion(mine)).data.wines.length, 1);
});

test('a lost reply after saving isn’t mistaken for another device', async () => {
  const gh = fakeGithub();
  const d = device(gh);
  await d.connect();
  gh.afterRef = () => ({ offline: true });
  d.data = cellar(wine('1'), wine('2'));
  await assert.rejects(d.backup.backUpNow(), { code: 'offline' });
  gh.afterRef = null;
  d.data = cellar(wine('1'), wine('2'), wine('3'));
  assert.equal(await d.backup.backUpNow(), 'saved');
});

test('refuses a public repository, at connect and later', async () => {
  const gh = fakeGithub({ isPrivate: false });
  const d = device(gh);
  await assert.rejects(d.connect(), { code: 'public' });
  assert.equal(d.cfg, null);
  assert.equal(gh.head, null, 'nothing written');
  gh.isPrivate = true;
  await d.connect();
  const head = gh.head;
  gh.isPrivate = false;
  d.data = cellar(wine('5'));
  await assert.rejects(d.backup.backUpNow(), { code: 'public' });
  assert.equal(gh.head, head);
});

test('expired and read-only keys are explained', async () => {
  const gh = fakeGithub();
  const d = device(gh);
  gh.readOnly = true;
  await assert.rejects(d.connect(), { code: 'write' });
  gh.readOnly = false;
  await d.backup.backUpNow({ takeOver: true });
  gh.token = 'other';
  d.data = cellar(wine('4'));
  await assert.rejects(d.backup.backUpNow(), { code: 'auth' });
  assert.match(d.cfg.error, /expired/);
});

test('disconnecting mid-backup stops it, and the key doesn’t come back', async () => {
  const gh = fakeGithub();
  const d = device(gh);
  await d.connect();
  const head = gh.head;
  d.data = cellar(wine('6'));
  let off;
  gh.fail = (m, p) => { if (m === 'POST' && p.endsWith('/git/commits') && !off) off = d.backup.disconnect(); return null; };
  await assert.rejects(d.backup.backUpNow(), { code: 'stopped' });
  await off;
  assert.equal(d.cfg, null);
  assert.equal(gh.head, head);
});

test('many photos go up in batches', async () => {
  const gh = fakeGithub();
  const wines = Array.from({ length: 90 }, (_, i) => wine(String(i), `data:image/jpeg;base64,${String(i).padStart(4, '0')}${'x'.repeat(90000)}`));
  const d = device(gh, cellar(...wines));
  await d.connect();
  assert.equal(gh.files().size, 92, 'photos, cellar.json, README');
  assert.ok(gh.log.length < 20, `${gh.log.length} requests`);
});

test('a stream of price updates shares one later backup, and never delays a real change', async () => {
  const gh = fakeGithub();
  const d = device(gh);
  await d.connect();
  const n = gh.commits().length;
  d.data = cellar(wine('1'), wine('2'));
  await d.backup.schedule({ slowMs: 60_000 });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(gh.commits().length, n, 'not yet');
  await d.backup.schedule();
  await d.backup.schedule({ slowMs: 60_000 });
  await until(() => gh.commits().length === n + 1);
});
