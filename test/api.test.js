import test from 'node:test';
import assert from 'node:assert/strict';
import app, {csv, verifyAccess} from '../src/worker.js';
import {fakeD1} from './d1.js';

const U = 'https://rooms.example';
const box = (room, x, more = {}) => ({room, type: 'Garden', sleeps: 3, extra: 0, x, y: 10, w: 40, h: 40, ...more});
const venue = (more = {}) => ({name: 'Test', sides: {a: 'Groom', b: 'Priya'}, cc: '91', w: 1000, h: 600, image: '', places: [{name: 'Pool', x: 0, y: 100, w: 50, h: 50}], rooms: [box('101', 0), box('102', 50), box('A-1', 100, {type: 'Suite', sleeps: 4, extra: 1})], ...more});
const blocks = [{id: 'g', name: 'Garden', rooms: ['101', '102']}];

function client(env, cookie = '') {
  let version = 0;
  const call = async (path, o = {}) => { const r = await app.fetch(new Request(U + path, {...o, headers: {cookie, ...(typeof o.body === 'string' ? {'content-type': 'application/json'} : {}), ...o.headers}}), env); return {status: r.status, headers: r.headers, d: await r.clone().json().catch(() => null), r}; };
  return {call, setCookie: c => { cookie = c; }, version: () => version,
    login: async (passcode, name = 'Asha') => { const r = await call('/api/login', {method: 'POST', body: JSON.stringify({passcode, name})}); if (r.status === 200) cookie = r.headers.get('set-cookie').split(';')[0]; return r; },
    act: async (b, status = 200) => { const r = await call('/api/action', {method: 'POST', body: JSON.stringify({base_version: version, ...b})}); assert.equal(r.status, status, JSON.stringify(b).slice(0, 200) + ' ' + JSON.stringify(r.d?.error)); if (status === 200) version = r.d.version; return r.d; }};
}
const fresh = (more = {}) => ({DB: fakeD1(), PASSCODE: 'correct horse', ...more});

test('nothing is readable without signing in', async () => {
  const c = client(fresh());
  for (const p of ['/api/state', '/api/export.csv', '/api/plan?v=x']) assert.equal((await c.call(p)).status, 401);
  assert.equal((await c.call('/api/action', {method: 'POST', body: '{}'})).status, 401);
  c.setCookie('session=abc.def'); assert.equal((await c.call('/api/state')).status, 401);
});
test('a missing, short or example passcode locks the app', async () => {
  for (const PASSCODE of [undefined, 'short', 'change-me']) { const c = client(fresh({PASSCODE})); assert.equal((await c.call('/api/state')).status, 503); assert.notEqual((await c.login(PASSCODE)).status, 200); }
});
test('signing in, wrong passcodes, and changing the passcode', async () => {
  const env = fresh(), c = client(env); assert.equal((await c.login('nope nope')).status, 403);
  assert.equal((await c.login('correct horse')).status, 200); assert.equal((await c.call('/api/state')).status, 200);
  env.PASSCODE = 'another passcode'; assert.equal((await c.call('/api/state')).status, 401);
  for (let i = 0; i < 9; i++) await c.login('bad bad bad'); assert.equal((await c.login('another passcode')).status, 429);
});
test('a forged session does not work', async () => {
  const c = client(fresh()); const r = await c.login('correct horse'); const [p, s] = r.headers.get('set-cookie').split(';')[0].slice(8).split('.');
  c.setCookie(`session=${btoa(JSON.stringify({n: 'Eve', exp: 9e9})).replace(/=+$/, '')}.${s}`); assert.equal((await c.call('/api/state')).status, 401);
  c.setCookie(`session=${p}.`); assert.equal((await c.call('/api/state')).status, 401);
});
test('other sites cannot make changes', async () => {
  const c = client(fresh()); await c.login('correct horse');
  assert.equal((await c.call('/api/action', {method: 'POST', body: '{}', headers: {origin: 'https://evil.example'}})).status, 403);
});
test('the whole journey', async () => {
  const c = client(fresh()); await c.login('correct horse');
  assert.equal((await c.call('/api/state')).d.venue, null);
  await c.act({action: 'saveVenue', venue: venue({rooms: []}), blocks: []}, 400);
  await c.act({action: 'saveVenue', venue: venue({rooms: [box('101', 0), box('101', 50)]}), blocks: []}, 400);
  await c.act({action: 'saveVenue', venue: venue({rooms: [box('<b>', 0)]}), blocks: []}, 400);
  await c.act({action: 'saveVenue', venue: venue({rooms: [box('1', 990000)]}), blocks: []}, 400);
  let s = await c.act({action: 'saveVenue', venue: venue({name: '<img src=x>"hi"', sides: {a: 'Groom', b: '<i>"Priya"'}}), blocks});
  assert.equal(s.venue.name, '<img src=x>"hi"'); assert.equal(s.venue.sides.b, 'i Priya'); assert.equal(s.rooms.length, 3); assert.deepEqual(s.blocks[0].rooms, ['101', '102']);
  s = await c.act({action: 'importGuests', guests: [{name: "O'Neil \"Jo\"", side: 'a', category: 'Friends', adults: 2, children: 1}, {name: 'Leela', side: 'b', adults: 1, children: 0, phone: '+91 98 (0)'}, {name: 'Sam', side: '', adults: 1, children: 0}]});
  assert.equal(s.parties.length, 3); assert.equal(s.parties[0].name, "O'Neil \"Jo\""); assert.equal(s.parties[2].category, 'Uncategorised'); assert.equal(s.history[0].details, '3 families added from a list (5 people)');
  await c.act({action: 'importGuests', guests: [{name: 'X', adults: 'two', children: 0}]}, 400);
  s = await c.act({action: 'apply', changes: [{party_id: 1, room: '101', count: 2}, {party_id: 1, room: 'A-1', count: 1}]}); assert.match(s.history[0].details, /no room → Room 101 \(2\), A-1 \(1\)$/);
  await c.act({action: 'apply', changes: [{party_id: 1, room: '102', count: 1}]}, 400);
  s = await c.act({action: 'roomSides', changes: [{room: '101', side: 'a'}, {room: '102', side: 'b'}]}); assert.equal(s.history[0].details, 'Room 101 given to the groom’s side; Room 102 given to i Priya’s side');
  await c.act({action: 'saveVenue', venue: venue({rooms: [box('102', 0)]}), blocks: []}, 400);
  s = await c.act({action: 'plan', parties: [{id: 2, blocks: ['g'], mate: 'm1', status: 'waiting', since: 'x'}], rooms: [{room: '102', ready: true}], allocations: [], note: 'n'}); assert.deepEqual([s.plans[0].blocks, s.ready], [['g'], ['102']]);
  s = await c.act({action: 'plan', parties: [{id: 2, blocks: ['g'], mate: '', status: 'in', since: 'x'}], allocations: [{party_id: 2, room: '102', count: 1}], note: 'Leela checked in'}); assert.equal(s.history[0].details, 'Leela checked in. Leela: no room → Room 102'); assert.equal(s.history[0].editor, 'Asha');
  await c.act({action: 'plan', parties: [{id: 2, blocks: ['zz'], mate: '', status: ''}]}, 400);
  s = await c.act({action: 'upsertParty', id: 3, side: 'b'}); assert.equal(s.history[0].details, 'Sam edited (now i Priya’s side)');
  const out = csv({...s, parties: [{...s.parties[0], name: '=1+1'}]}); assert.match(out, /"'=1\+1"/); assert.match(csv(s), /"\+91 98 \(0\)"/);
  s = await c.act({action: 'deleteParty', id: 2}); assert.equal(s.plans.length, 0); assert.equal(s.allocations.length, 2);
  await c.act({action: 'deleteParty', id: 3, base_version: 1}, 409);
});
test('big lists use few database queries', async () => {
  const env = fresh(), c = client(env); await c.login('correct horse');
  const rooms = Array.from({length: 300}, (_, i) => box(String(100 + i), 0)); await c.act({action: 'saveVenue', venue: venue({rooms}), blocks: [{id: 'g', name: 'All', rooms: rooms.map(r => r.room)}]});
  let n = 0; const prep = env.DB.prepare; env.DB.prepare = s => { n++; return prep(s); };
  await c.act({action: 'roomSides', changes: rooms.map(r => ({room: r.room, side: 'a'}))}); assert.ok(n < 40, `${n} queries`);
});
test('plan pictures', async () => {
  const c = client(fresh()); await c.login('correct horse'); const body = new Uint8Array([1, 2, 255]);
  assert.equal((await c.call('/api/plan', {method: 'POST', body, headers: {'content-type': 'image/svg+xml'}})).status, 400);
  const {d} = await c.call('/api/plan', {method: 'POST', body, headers: {'content-type': 'image/png'}});
  await c.act({action: 'saveVenue', venue: venue({image: 'aaaaaaaaaaaa'}), blocks}, 400); await c.act({action: 'saveVenue', venue: venue({image: d.id}), blocks});
  const g = await c.call('/api/plan?v=' + d.id); assert.deepEqual(new Uint8Array(await g.r.arrayBuffer()), body); assert.equal(g.headers.get('content-type'), 'image/png');
});
test('Cloudflare Access tokens are checked', async () => {
  const kp = await crypto.subtle.generateKey({name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'}, true, ['sign', 'verify']), jwk = {...await crypto.subtle.exportKey('jwk', kp.publicKey), kid: 'k'};
  const env = {ACCESS_TEAM: 't.cloudflareaccess.com', ACCESS_AUD: 'aud'}, e = o => Buffer.from(JSON.stringify(o)).toString('base64url'), ok = {iss: 'https://t.cloudflareaccess.com', aud: ['aud'], email: 'a@b.c', exp: Date.now() / 1000 + 99};
  const make = async (c, h = {alg: 'RS256', kid: 'k'}) => { const m = e(h) + '.' + e({...ok, ...c}); return m + '.' + Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, Buffer.from(m))).toString('base64url'); }, K = async () => [jwk];
  assert.equal(await verifyAccess(await make({}), env, K), 'a@b.c');
  for (const c of [{exp: 1}, {aud: ['z']}, {iss: 'https://evil'}]) assert.equal(await verifyAccess(await make(c), env, K), null);
  assert.equal(await verifyAccess(await make({}, {alg: 'none', kid: 'k'}), env, K), null);
});
