// Offline test of the Worker: validation, CORS, dry run, and the Hub commit it would make (fetch is mocked).
import worker from './src/index.js';
import { readFileSync } from 'node:fs';

const sample = readFileSync(new URL('../../tools/analysis/sample/sem-focus-stig-example.json', import.meta.url), 'utf8');
const env = { DATASET_REPO: 'rmsreis/sem-view-alignment', HF_TOKEN: 'test-token', ALLOWED_ORIGINS: 'http://localhost:8768' };
const post = (body, origin = 'http://localhost:8768', e = env) => worker.fetch(new Request('https://x.workers.dev/submit', { method: 'POST', body, headers: { origin, 'content-type': 'text/plain' } }), e);
let calls = [];
globalThis.fetch = async (url, init) => { calls.push({ url, init }); return new Response('{}', { status: 200 }); };
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };

let r = await post(sample);
ok(r.status === 200 && (await r.json()).ok, 'valid session accepted');
ok(r.headers.get('access-control-allow-origin') === 'http://localhost:8768', 'CORS header for the exhibit');
const c = calls[0], lines = c.init.body.split('\n').map((l) => JSON.parse(l));
ok(c.url === 'https://huggingface.co/api/datasets/rmsreis/sem-view-alignment/commit/main', 'commits to the dataset');
ok(c.init.headers.authorization === 'Bearer test-token', 'uses the secret token');
ok(lines[1].value.path === `raw/sem-focus-stig/${JSON.parse(sample).session.id}.json`, 'raw/<scenario>/<id>.json');
const stored = JSON.parse(Buffer.from(lines[1].value.content, 'base64').toString());
ok(stored.session.started === '2026-10-20T21:00:00Z' && stored.session.screen[0] === 1400, 'time to the hour, coarse screen');
const bad = JSON.parse(sample); bad.session.consent = false;
ok((await post(JSON.stringify(bad))).status === 422, 'no consent rejected');
ok((await post('nope')).status === 422, 'garbage rejected');
ok((await post(sample, 'https://evil.example')).status === 403, 'foreign origin refused');
calls = [];
r = await post(sample, 'http://localhost:8768', { ...env, HF_TOKEN: '' });
ok((await r.json()).dry_run === true && calls.length === 0, 'dry run without a token stores nothing');
globalThis.fetch = async () => new Response('nope', { status: 403 });
ok((await post(sample)).status === 502, 'hub failure reported');
r = await worker.fetch(new Request('https://x.workers.dev/'), env);
ok((await r.json()).dry_run === false, 'status page');

// mailing list
const kv = new Map(), kvEnv = { ...env, SUBSCRIBERS: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v) } };
const sub = (body, e = kvEnv, origin = 'http://localhost:8768') => worker.fetch(new Request('https://x.workers.dev/subscribe', { method: 'POST', body: JSON.stringify(body), headers: { origin } }), e);
const who = { name: 'Ada Lovelace', institution: 'Example University', role: 'Faculty' };
r = await sub({ email: ' Ada@Example.org ', ...who, source: 'sem-view' });
const rec = JSON.parse(kv.get('email:ada@example.org') ?? '{}');
ok(r.status === 200 && rec.email === 'ada@example.org' && rec.name === 'Ada Lovelace' && rec.institution === 'Example University' && rec.role === 'faculty' && rec.source === 'sem-view', 'subscribe stores address, name, institution, role and source');
ok((await sub({ email: 'b@example.org', name: 'B', role: 'hobbyist' })).status === 200, 'institution is optional');
ok((await sub({ email: 'c@example.org', role: 'student' })).status === 422, 'name is required');
ok((await sub({ email: 'd@example.org', name: 'D', role: 'astronaut' })).status === 422, 'role must be one of the four');
ok((await (await sub({ email: 'ada@example.org', ...who })).json()).already === true, 'second subscribe is acknowledged, not duplicated');
ok((await sub({ email: 'not-an-email', ...who })).status === 422, 'bad address rejected');
r = await sub({ email: 'bot@example.org', ...who, website: 'http://spam' });
ok(r.status === 200 && !kv.has('email:bot@example.org'), 'honeypot: bots get ok but nothing is stored');
ok((await sub({ email: 'x@example.org' }, kvEnv, 'https://evil.example')).status === 403, 'subscribe from a foreign origin refused');
ok((await sub({ email: 'x@example.org' }, env)).status === 503, 'no KV binding: 503');
ok((await (await worker.fetch(new Request('https://x.workers.dev/'), kvEnv)).json()).mailing_list === true, 'status reports the mailing list');
