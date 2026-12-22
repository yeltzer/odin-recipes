'use strict';
// An in-memory stand-in for the few GitHub REST calls js/backup.js makes. Strict where the
// real API is: an empty repository refuses git calls, refs only move forward, the key must match.
const { createHash } = require('node:crypto');

function fakeGithub({ repo = 'me/cellar-backup', token = `github_pat_${'a'.repeat(40)}`, isPrivate = true } = {}) {
  const sha = (s) => createHash('sha1').update(s).digest('hex');
  const blobs = new Map();
  const trees = new Map();
  const commits = new Map();
  const gh = { repo, token, isPrivate, head: null, log: [], fail: null, afterRef: null, readOnly: false };
  const putBlob = (c) => { const h = sha(`blob${c}`); blobs.set(h, c); return h; };
  const putTree = (m) => { const h = sha(`tree${JSON.stringify([...m].sort())}`); trees.set(h, m); return h; };
  const putCommit = (tree, parents, message) => {
    const h = sha(`c${tree}${parents}${message}${commits.size}`);
    commits.set(h, { sha: h, tree, parents, message, date: new Date(1.8e12 + commits.size * 60000).toISOString() });
    return h;
  };
  const listing = (tree) => ({ sha: tree, tree: [...trees.get(tree)].map(([path, h]) => ({ path, sha: h, type: 'blob', mode: '100644' })) });
  gh.files = (commit = gh.head) => (commit ? new Map([...trees.get(commits.get(commit).tree)].map(([p, h]) => [p, blobs.get(h)])) : new Map());
  gh.cellar = (commit) => { const f = gh.files(commit).get('cellar.json'); return f ? JSON.parse(f) : null; };
  gh.commits = () => { const out = []; for (let c = gh.head; c; c = commits.get(c).parents[0]) out.push(c); return out; };
  /** Another device saves its own cellar. */
  gh.commitElsewhere = (data) => {
    const t = new Map(gh.head ? trees.get(commits.get(gh.head).tree) : []);
    t.set('cellar.json', putBlob(JSON.stringify(data)));
    gh.head = putCommit(putTree(t), gh.head ? [gh.head] : [], 'elsewhere');
  };
  /** @returns {{status: number, body: object|string}} */
  gh.handle = ({ method, url, headers = {}, body }) => {
    const u = new URL(url);
    const auth = headers.authorization || headers.Authorization;
    const accept = headers.accept || headers.Accept || '';
    gh.log.push(`${method} ${u.pathname}`);
    const no = (status, message = 'no') => ({ status, body: { message } });
    if (gh.fail) { const f = gh.fail(method, u.pathname); if (f) return f; }
    if (auth !== `Bearer ${gh.token}`) return no(401);
    const root = `/repos/${repo}`;
    if (!u.pathname.startsWith(root)) return no(404);
    const p = u.pathname.slice(root.length);
    const b = body ? JSON.parse(body) : null;
    if (method !== 'GET' && gh.readOnly) return no(403);
    if (method === 'GET' && p === '') return { status: 200, body: { private: gh.isPrivate, default_branch: 'main' } };
    if (method === 'PUT' && p === '/contents/README.md') {
      if (gh.head) return no(422);
      gh.head = putCommit(putTree(new Map([['README.md', putBlob(b.content)]])), [], b.message);
      return { status: 201, body: {} };
    }
    if (!gh.head) return no(409, 'Git Repository is empty.');
    let m;
    if (method === 'GET' && p === '/git/ref/heads/main') return { status: 200, body: { object: { sha: gh.head } } };
    if (method === 'GET' && p === '/commits') return { status: 200, body: gh.commits().filter((c) => gh.files(c).has('cellar.json')).map((c) => ({ sha: c, commit: { message: commits.get(c).message, committer: { date: commits.get(c).date } } })) };
    if (method === 'GET' && (m = p.match(/^\/git\/commits\/(\w+)$/))) return commits.has(m[1]) ? { status: 200, body: { sha: m[1], tree: { sha: commits.get(m[1]).tree } } } : no(404);
    if (method === 'GET' && (m = p.match(/^\/git\/trees\/(\w+)$/))) return trees.has(m[1]) ? { status: 200, body: listing(m[1]) } : no(404);
    if (method === 'GET' && (m = p.match(/^\/git\/blobs\/(\w+)$/))) return blobs.has(m[1]) && accept.includes('raw') ? { status: 200, body: blobs.get(m[1]) } : no(404);
    if (method === 'POST' && p === '/git/trees') {
      if (!trees.has(b.base_tree)) return no(422);
      const t = new Map(trees.get(b.base_tree));
      for (const e of b.tree) { if (e.sha === null) { if (!t.delete(e.path)) return no(422); } else t.set(e.path, putBlob(e.content)); }
      return { status: 201, body: listing(putTree(t)) };
    }
    if (method === 'POST' && p === '/git/commits') return { status: 201, body: { sha: putCommit(b.tree, b.parents, b.message) } };
    if (method === 'PATCH' && p === '/git/refs/heads/main') {
      if (commits.get(b.sha).parents[0] !== gh.head) return no(422, 'Update is not a fast forward');
      gh.head = b.sha;
      if (gh.afterRef) { const f = gh.afterRef(); if (f) return f; }
      return { status: 200, body: {} };
    }
    return no(404);
  };
  gh.fetch = async (url, { method = 'GET', headers = {}, body, signal } = {}) => {
    if (signal?.aborted) throw new Error('aborted');
    const r = gh.handle({ method, url, headers, body });
    if (r === 'offline' || r.offline) throw new TypeError('Failed to fetch');
    return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status, headers: r.headers });
  };
  return gh;
}
module.exports = { fakeGithub };
