/* Wedding Room Planner API. Everything under /api needs a sign-in; the files in /public hold no guest data. */
const json = (d, status = 200, headers = {}) => new Response(JSON.stringify(d), {status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers}});
class Bad extends Error { constructor(m, s = 400) { super(m); this.status = s; } }

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, type TEXT NOT NULL, body BLOB NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS parties(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, side TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT 'Uncategorised', adults INTEGER NOT NULL DEFAULT 1, children INTEGER NOT NULL DEFAULT 0, phone TEXT NOT NULL DEFAULT '', coming_from TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS allocations(party_id INTEGER NOT NULL REFERENCES parties(id) ON DELETE CASCADE, room TEXT NOT NULL, count INTEGER NOT NULL CHECK(count > 0), PRIMARY KEY(party_id, room))`,
  `CREATE TABLE IF NOT EXISTS room_sides(room TEXT PRIMARY KEY, side TEXT NOT NULL CHECK(side IN ('a','b')))`,
  `CREATE TABLE IF NOT EXISTS blocks(id TEXT PRIMARY KEY, name TEXT NOT NULL, rooms TEXT NOT NULL, pos INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS party_plan(party_id INTEGER PRIMARY KEY REFERENCES parties(id) ON DELETE CASCADE, blocks TEXT NOT NULL DEFAULT '[]', mate TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '', since TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS room_ready(room TEXT PRIMARY KEY)`,
  `CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY AUTOINCREMENT, editor TEXT NOT NULL, action TEXT NOT NULL, details TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS attempts(ip TEXT NOT NULL, at INTEGER NOT NULL)`
];
let made = null;
/* The tables are made on the first request, so there is no separate database step when deploying. */
export async function setup(db) {
  if (made === db) return;
  await db.batch([...SCHEMA.map(s => db.prepare(s)), db.prepare(`INSERT OR IGNORE INTO settings(key, value) VALUES('secret', ?)`).bind(hex(crypto.getRandomValues(new Uint8Array(32))))]);
  made = db;
}

/* ---- signing in ---- */
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const b64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const to64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const part = s => JSON.parse(new TextDecoder().decode(b64(s)));
const hmacKey = raw => crypto.subtle.importKey('raw', raw, {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify']);
const EXAMPLE = 'change-me';
const passcodeOK = env => typeof env.PASSCODE === 'string' && env.PASSCODE.length >= 8 && env.PASSCODE !== EXAMPLE;
/* The key depends on the passcode, so changing the passcode signs everyone out. */
async function sessionKey(db, env) {
  const {results: [r]} = await db.prepare(`SELECT value FROM settings WHERE key = 'secret'`).run();
  return hmacKey(await crypto.subtle.sign('HMAC', await hmacKey(enc.encode(r.value)), enc.encode(env.PASSCODE)));
}
async function same(a, b) { const k = await hmacKey(crypto.getRandomValues(new Uint8Array(32))); return crypto.subtle.verify('HMAC', k, await crypto.subtle.sign('HMAC', k, enc.encode(a)), enc.encode(b)); }
const cookie = (req, name) => (req.headers.get('cookie') || '').split(';').map(c => c.trim()).filter(c => c.startsWith(name + '=')).map(c => c.slice(name.length + 1));
const cleanName = s => String(s || '').replace(/[<>\p{Cc}]/gu, '').trim().slice(0, 40);

async function login(req, env) {
  const db = env.DB, ip = req.headers.get('cf-connecting-ip') || 'local', now = Math.floor(Date.now() / 1000), body = await req.json().catch(() => ({}));
  await db.prepare('DELETE FROM attempts WHERE at < ?').bind(now - 900).run();
  const {results: [n]} = await db.prepare('SELECT COUNT(*) c FROM attempts WHERE ip = ?').bind(ip).run();
  if (n.c >= 10) throw new Bad('Too many tries. Please wait 15 minutes.', 429);
  const name = cleanName(body.name); if (!name) throw new Bad('Please enter your name.');
  if (!await same(env.PASSCODE, String(body.passcode || ''))) { await db.prepare('INSERT INTO attempts(ip, at) VALUES(?, ?)').bind(ip, now).run(); throw new Bad('That passcode is not right.', 403); }
  const p = to64(enc.encode(JSON.stringify({n: name, exp: now + 60 * 86400}))), sig = to64(await crypto.subtle.sign('HMAC', await sessionKey(db, env), enc.encode(p)));
  return json({ok: true}, 200, {'set-cookie': `session=${p}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 86400}${new URL(req.url).protocol === 'https:' ? '; Secure' : ''}`});
}

/* Optional: Cloudflare Access instead of the passcode. Set ACCESS_TEAM and ACCESS_AUD to use it. */
let keys = null, keysAt = 0;
export async function verifyAccess(token, env, getKeys) {
  const [h, p, s] = String(token || '').split('.'); if (!s) return null;
  try {
    const head = part(h), c = part(p), now = Date.now() / 1000;
    if (head.alg !== 'RS256' || c.iss !== `https://${env.ACCESS_TEAM}` || !(c.exp > now) || (c.nbf && c.nbf > now + 60) || !c.email || ![].concat(c.aud).includes(env.ACCESS_AUD)) return null;
    const jwk = (await getKeys()).find(k => k.kid === head.kid); if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', {kty: jwk.kty, n: jwk.n, e: jwk.e}, {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64(s), enc.encode(h + '.' + p)) ? c.email : null;
  } catch { return null; }
}
async function who(req, env) {
  let base = null, email = '';
  if (env.ACCESS_AUD) {
    const certs = async () => { if (!keys || Date.now() - keysAt > 6e5) { const r = await fetch(`https://${env.ACCESS_TEAM}/cdn-cgi/access/certs`); if (!r.ok) throw new Bad('Sign-in check is not available. Try again.', 503); keys = (await r.json()).keys; keysAt = Date.now(); } return keys; };
    for (const t of [req.headers.get('cf-access-jwt-assertion'), ...cookie(req, 'CF_Authorization')]) if (!email) email = await verifyAccess(t, env, certs) || '';
    if (!email) return null; base = email.split('@')[0];
  } else {
    if (!passcodeOK(env)) throw new Bad('This planner has no passcode yet. In Cloudflare, open this Worker, then Settings, then Variables and Secrets, and set PASSCODE to at least 8 characters.', 503);
    for (const t of cookie(req, 'session')) {
      const [p, s] = t.split('.'); if (!s) continue;
      try { if (await crypto.subtle.verify('HMAC', await sessionKey(env.DB, env), b64(s), enc.encode(p))) { const c = part(p); if (c.exp > Date.now() / 1000) base = c.n; } } catch {}
    }
    if (!base) return null;
  }
  let n = req.headers.get('x-editor-name') || ''; try { n = decodeURIComponent(n); } catch {}
  n = cleanName(n) || base;
  return email ? `${n} <${email}>` : n;
}

/* ---- reading everything ---- */
const parse = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
export async function state(db) {
  const [st, p, a, s, h, v, b, pl, rd] = (await db.batch([`SELECT value FROM settings WHERE key = 'venue'`, 'SELECT * FROM parties ORDER BY id', 'SELECT party_id, room, count FROM allocations ORDER BY rowid', 'SELECT room, side FROM room_sides',
    'SELECT * FROM history ORDER BY id DESC LIMIT 500', 'SELECT COALESCE(MAX(id), 0) v FROM history', 'SELECT id, name, rooms FROM blocks ORDER BY pos', 'SELECT * FROM party_plan', 'SELECT room FROM room_ready'].map(q => db.prepare(q)))).map(r => r.results);
  const side = new Map(s.map(x => [x.room, x.side])), venue = st[0] ? parse(st[0].value, null) : null;
  return {version: v[0].v, venue, rooms: (venue?.rooms || []).map(r => ({room: r.room, type: r.type, capacity: r.sleeps, extra: r.extra, side: side.get(r.room) || ''})), parties: p, allocations: a, history: h,
    blocks: b.map(x => ({...x, rooms: parse(x.rooms, [])})), plans: pl.map(x => ({...x, blocks: parse(x.blocks, [])})), ready: rd.map(x => x.room)};
}

/* ---- checking what comes in ---- */
const int = (v, lo, hi, what) => { if (!Number.isInteger(v) || v < lo || v > hi) throw new Bad(`${what} is not valid.`); return v; };
const text = (v, n) => String(v ?? '').trim().slice(0, n);
const label = (v, n) => text(String(v ?? '').replace(/[<>&"'`\p{Cc}]/gu, ' ').replace(/\s+/g, ' '), n);
const arr = (v, n = 1000) => { if (v === undefined) return []; if (!Array.isArray(v) || v.length > n) throw new Bad('That change is not valid.'); return v; };
const people = n => n === 1 ? '1 person' : n + ' people';
const the = t => /^(Groom|Bride)’/.test(t) ? 'the ' + t.toLowerCase() : t;
const ROOM = /^[A-Za-z0-9][A-Za-z0-9-]{0,7}$/;

export function checkVenue(v, blocks) {
  if (!v || typeof v !== 'object') throw new Bad('That venue is not valid.');
  const num = (n, hi) => { n = Math.round(Number(n)); if (!Number.isFinite(n) || n < 0 || n > hi) throw new Bad('A box is outside the map.'); return n; };
  const w = num(v.w, 6000), h = num(v.h, 12000), rect = r => { const q = {x: num(r.x, w), y: num(r.y, h), w: num(r.w, w), h: num(r.h, h)}; if (q.w < 4 || q.h < 4) throw new Bad('A box is too small.'); return q; };
  const seen = new Set(), rooms = arr(v.rooms, 600).map(r => {
    const room = text(r.room, 20); if (!ROOM.test(room)) throw new Bad(`"${label(room, 20)}" cannot be a room number. Use up to 8 letters, digits or dashes.`);
    if (seen.has(room.toLowerCase())) throw new Bad(`Room ${room} is listed twice.`); seen.add(room.toLowerCase());
    return {room, type: label(r.type, 30) || 'Room', sleeps: int(r.sleeps, 1, 30, `How many Room ${room} sleeps`), extra: r.extra ? 1 : 0, ...rect(r)};
  });
  if (!rooms.length) throw new Bad('Add at least one room.');
  const has = new Set(rooms.map(r => r.room)), a = label(v.sides?.a, 20) || 'Groom', b = label(v.sides?.b, 20) || 'Bride';
  if (a === b) throw new Bad('The two sides need different names.');
  return {
    venue: {rev: hex(crypto.getRandomValues(new Uint8Array(6))), name: text(v.name, 50) || 'Wedding rooms', sides: {a, b}, cc: text(v.cc, 6).replace(/\D/g, ''), w, h, image: /^[0-9a-f]{12,40}$/.test(v.image || '') ? v.image : '', rooms,
      places: arr(v.places, 200).map(p => ({name: text(p.name, 40), kind: ['lawn', 'pool', 'park', 'label'].includes(p.kind) ? p.kind : '', ...rect(p)})).filter(p => p.name)},
    blocks: checkBlocks(blocks, r => { if (!has.has(r)) throw new Bad(`Room ${label(r, 10)} is in a block but not in the room list.`); return r; })
  };
}
function checkBlocks(list, room) {
  const seen = new Set(), l = arr(list, 100).map(b => ({id: text(b.id, 24), name: text(b.name, 40), rooms: arr(b.rooms, 300).map(room)}));
  for (const b of l) { if (!/^[\w-]+$/.test(b.id) || !b.name || !b.rooms.length) throw new Bad('A block needs a name and at least one room.'); for (const r of b.rooms) { if (seen.has(r)) throw new Bad(`Room ${r} is in two blocks.`); seen.add(r); } }
  if (new Set(l.map(b => b.id)).size !== l.length) throw new Bad('That change is not valid.');
  return l;
}
function checkGuest(g) {
  const n = {name: text(g.name, 120), side: ['a', 'b'].includes(g.side) ? g.side : '', category: text(g.category, 60) || 'Uncategorised', adults: int(g.adults, 0, 60, 'The number of adults'), children: int(g.children, 0, 60, 'The number of children'), phone: text(g.phone, 80), coming_from: text(g.coming_from, 80), notes: text(g.notes, 500)};
  if (!n.name) throw new Bad('Please enter a name.');
  if (n.adults + n.children < 1) throw new Bad(`${n.name} needs at least one person.`);
  return n;
}

/* ---- one change ---- */
const COLS = ['name', 'side', 'category', 'adults', 'children', 'phone', 'coming_from', 'notes'], pick = c => `json_extract(value, '$.${c}')`;
export async function act(db, body, editor) {
  const S = await state(db);
  if (body.base_version !== S.version) return {status: 409, d: {error: 'Someone else changed the rooms first.'}};
  const P = new Map(S.parties.map(p => [p.id, p])), R = new Set(S.rooms.map(r => r.room)), q = [], add = (sql, ...x) => q.push(db.prepare(sql).bind(...x));
  /* whole lists go in as one JSON value, so a big change is still a few queries (the free plan limits queries) */
  const each = (sql, list) => { if (list.length) add(sql, JSON.stringify(list)); };
  const party = id => { const p = P.get(id); if (!p) throw new Bad('That guest is no longer in the list.'); return p; };
  const room = r => { if (!R.has(r)) throw new Bad('That room does not exist.'); return r; };
  const names = S.venue?.sides || {a: 'Groom', b: 'Bride'}, side = s => s ? the(`${names[s]}’s side`) : 'no side', bare = s => side(s).replace(/^the /, '');
  let action, details;
  const saveBlocks = l => { add('DELETE FROM blocks'); each(`INSERT INTO blocks(id, name, rooms, pos) SELECT ${pick('id')}, ${pick('name')}, ${pick('rooms')}, key FROM json_each(?)`, l); };
  const allocate = list => {
    const now = new Map();
    for (const a of S.allocations) { if (!now.has(a.party_id)) now.set(a.party_id, new Map()); now.get(a.party_id).set(a.room, a.count); }
    const was = new Map([...now].map(([k, m]) => [k, new Map(m)])), touched = new Set(), last = new Map();
    for (const c of list) {
      party(c.party_id); room(c.room); int(c.count, 0, 60, 'The number of people');
      if (!now.has(c.party_id)) now.set(c.party_id, new Map());
      c.count ? now.get(c.party_id).set(c.room, c.count) : now.get(c.party_id).delete(c.room);
      touched.add(c.party_id); last.set(c.party_id + '|' + c.room, {party_id: c.party_id, room: c.room, count: c.count});
    }
    const l = [...last.values()];
    each(`DELETE FROM allocations WHERE (party_id, room) IN (SELECT ${pick('party_id')}, ${pick('room')} FROM json_each(?))`, l);
    each(`INSERT INTO allocations(party_id, room, count) SELECT ${pick('party_id')}, ${pick('room')}, ${pick('count')} FROM json_each(?)`, l.filter(c => c.count));
    const say = (id, m) => { const p = party(id), l = [...(m || [])]; return l.length ? 'Room ' + l.map(([r, n]) => r + (l.length > 1 || n < p.adults + p.children ? ` (${n})` : '')).join(', ') : 'no room'; };
    return [...touched].map(id => {
      const p = party(id), n = [...now.get(id).values()].reduce((a, b) => a + b, 0);
      if (n > p.adults + p.children) throw new Bad(`${p.name} has only ${people(p.adults + p.children)}.`);
      return `${p.name}: ${say(id, was.get(id))} → ${say(id, now.get(id))}`;
    }).join('; ');
  };
  if (body.action === 'apply') {
    const l = arr(body.changes); if (!l.length) return {status: 200, d: S};
    action = 'changed rooms'; details = (body.undo ? 'Undo. ' : '') + allocate(l);
  } else if (body.action === 'roomSides') {
    const l = arr(body.changes), by = {a: [], b: [], '': []}; if (!l.length) return {status: 200, d: S};
    for (const c of l) { room(c.room); if (!(c.side in by)) throw new Bad('That side is not valid.'); by[c.side].push(c.room); }
    each(`DELETE FROM room_sides WHERE room IN (SELECT ${pick('room')} FROM json_each(?))`, l);
    each(`INSERT OR REPLACE INTO room_sides(room, side) SELECT ${pick('room')}, ${pick('side')} FROM json_each(?)`, l.filter(c => c.side));
    action = 'gave rooms to a side';
    details = Object.entries(by).filter(([, r]) => r.length).map(([s, r]) => `Room${r.length > 1 ? 's' : ''} ${r.join(', ')} ${s ? `given to ${side(s)}` : 'set to no side'}`).join('; ');
  } else if (body.action === 'upsertParty') {
    const old = body.id ? party(body.id) : {name: '', side: '', category: '', adults: 1, children: 0, phone: '', coming_from: '', notes: ''}, n = checkGuest(Object.fromEntries(COLS.map(c => [c, body[c] ?? old[c]])));
    const placed = S.allocations.filter(a => a.party_id === body.id).reduce((s, a) => s + a.count, 0);
    if (n.adults + n.children < placed) throw new Bad(`${placed} of them already have rooms. Take someone out of a room first.`);
    if (body.id) add(`UPDATE parties SET ${COLS.map(c => c + ' = ?').join(', ')} WHERE id = ?`, ...COLS.map(c => n[c]), body.id);
    else add(`INSERT INTO parties(${COLS}) VALUES(${COLS.map(() => '?')})`, ...COLS.map(c => n[c]));
    action = 'saved a family';
    details = body.id ? `${n.name} edited${n.side !== old.side ? ` (now ${bare(n.side)})` : ''}` : `${n.name} added (${people(n.adults + n.children)}${n.side ? `, ${bare(n.side)}` : ''})`;
  } else if (body.action === 'importGuests') {
    const l = arr(body.guests, 1500).map(checkGuest); if (!l.length) throw new Bad('There are no guests to add.');
    each(`INSERT INTO parties(${COLS}) SELECT ${COLS.map(pick)} FROM json_each(?)`, l);
    action = 'imported guests'; details = `${l.length} ${l.length === 1 ? 'family' : 'families'} added from a list (${people(l.reduce((s, g) => s + g.adults + g.children, 0))})`;
  } else if (body.action === 'deleteParty') {
    const p = party(body.id);
    for (const t of ['allocations', 'party_plan']) add(`DELETE FROM ${t} WHERE party_id = ?`, p.id);
    add('DELETE FROM parties WHERE id = ?', p.id); action = 'deleted a family'; details = `${p.name} deleted`;
  } else if (body.action === 'saveVenue') {
    const {venue, blocks} = checkVenue(body.venue, body.blocks), has = new Set(venue.rooms.map(r => r.room));
    const lost = [...new Set(S.allocations.map(a => a.room))].filter(r => !has.has(r));
    if (lost.length) throw new Bad(`Room ${lost.join(', ')} still ${lost.length > 1 ? 'have' : 'has'} guests. Move them out before removing ${lost.length > 1 ? 'those rooms' : 'that room'}.`);
    if (venue.image && !(await db.prepare('SELECT id FROM files WHERE id = ?').bind(venue.image).run()).results.length) throw new Bad('Please choose the plan picture again.');
    add(`INSERT OR REPLACE INTO settings(key, value) VALUES('venue', ?)`, JSON.stringify(venue));
    add('DELETE FROM files WHERE id <> ?', venue.image);
    const l = JSON.stringify([...has]); for (const t of ['room_sides', 'room_ready']) add(`DELETE FROM ${t} WHERE room NOT IN (SELECT value FROM json_each(?))`, l);
    saveBlocks(blocks); action = 'saved the venue'; details = `Venue saved (${venue.rooms.length} rooms)`;
  } else if (body.action === 'plan') {
    /* room blocks, roommates, arrivals, and which rooms are ready: every value sent is the new value */
    const done = allocate(arr(body.allocations));
    let ids = new Set(S.blocks.map(b => b.id));
    if (body.blocks) { const l = checkBlocks(body.blocks, room); ids = new Set(l.map(b => b.id)); saveBlocks(l); }
    const plans = arr(body.parties).map(x => {
      party(x.id); const bl = arr(x.blocks, 100); for (const b of bl) if (!ids.has(b)) throw new Bad('That block no longer exists.');
      if (!['', 'waiting', 'in', 'left'].includes(x.status)) throw new Bad('That change is not valid.');
      return {id: x.id, blocks: [...new Set(bl)], mate: text(x.mate, 24), status: x.status, since: text(x.since, 30)};
    });
    each(`INSERT OR REPLACE INTO party_plan(party_id, blocks, mate, status, since) SELECT ${['id', 'blocks', 'mate', 'status', 'since'].map(pick)} FROM json_each(?)`, plans);
    const rooms = arr(body.rooms).map(x => ({room: room(x.room), ready: !!x.ready}));
    each('DELETE FROM room_ready WHERE room IN (SELECT value FROM json_each(?))', rooms.map(x => x.room));
    each('INSERT OR REPLACE INTO room_ready(room) SELECT value FROM json_each(?)', rooms.filter(x => x.ready).map(x => x.room));
    if (!q.length) return {status: 200, d: S};
    action = 'planned rooms'; details = [text(body.note, 400).replace(/\.$/, '') || 'Plan changed', done].filter(Boolean).join('. ');
  } else throw new Bad('That action is not known.');
  /* the id makes the whole batch fail if anyone else saved in between */
  q.unshift(db.prepare('INSERT INTO history(id, editor, action, details) VALUES(?, ?, ?, ?)').bind(S.version + 1, editor, action, details.slice(0, 1500)));
  try { await db.batch(q); } catch (e) { if ((await state(db)).version !== S.version) return {status: 409, d: {error: 'Someone else changed the rooms first.'}}; throw e; }
  return {status: 200, d: await state(db)};
}

export function csv(S) {
  /* a leading = + - @ would run as a formula in a spreadsheet; phone numbers are left alone */
  const c = v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v) && !/^\+?[\d\s()/+-]+$/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  const pl = new Map(S.plans.map(x => [x.party_id, x])), bn = new Map(S.blocks.map(b => [b.id, b.name])), st = {waiting: 'Waiting for a room', in: 'Checked in', left: 'Checked out'};
  const rows = S.parties.map(p => { const x = pl.get(p.id), a = S.allocations.filter(z => z.party_id === p.id);
    return [p.name, S.venue?.sides[p.side] || '', p.category === 'Uncategorised' ? '' : p.category, p.adults, p.children, p.phone, p.coming_from, p.notes, a.map(z => `${z.room} (${z.count})`).join(', '), (x?.blocks || []).map(b => bn.get(b) || '').join(', '), x?.mate ? S.parties.filter(o => o.id !== p.id && pl.get(o.id)?.mate === x.mate).map(o => o.name).join(', ') : '', st[x?.status] || '']; });
  return '\ufeff' + [['Name', 'Side', 'Group', 'Adults', 'Children', 'Phone', 'Coming from', 'Notes', 'Rooms', 'Room block', 'Shares with', 'Arrival'], ...rows].map(r => r.map(c).join(',')).join('\r\n');
}

const PICTURES = ['image/jpeg', 'image/png', 'image/webp'];
export default {
  async fetch(req, env) {
    const u = new URL(req.url), at = req.method + ' ' + u.pathname;
    if (!u.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      await setup(env.DB);
      const o = req.headers.get('origin'); if (req.method !== 'GET' && o && o !== u.origin) return json({error: 'Not allowed.'}, 403);
      const type = (req.headers.get('content-type') || '').split(';')[0];
      if (at === 'POST /api/login' && !env.ACCESS_AUD && passcodeOK(env) && type === 'application/json') return await login(req, env);
      if (at === 'POST /api/logout') return json({ok: true}, 200, {'set-cookie': 'session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'});
      const editor = await who(req, env);
      if (!editor) return json({error: 'Please sign in.', access: !!env.ACCESS_AUD}, 401);
      if (at === 'GET /api/state') return json(await state(env.DB));
      if (at === 'GET /api/export.csv') return new Response(csv(await state(env.DB)), {headers: {'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="wedding-rooms.csv"', 'cache-control': 'no-store'}});
      if (at === 'GET /api/plan') {
        const {results: [f]} = await env.DB.prepare('SELECT type, body FROM files WHERE id = ?').bind(u.searchParams.get('v') || '').run();
        return f ? new Response(new Uint8Array(f.body), {headers: {'content-type': f.type, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff'}}) : json({error: 'Not found.'}, 404);
      }
      if (at === 'POST /api/plan') {
        if (!PICTURES.includes(type)) throw new Bad('Please use a JPG, PNG or WebP picture.');
        const b = await req.arrayBuffer(); if (!b.byteLength || b.byteLength > 1.6e6) throw new Bad('That picture is too big.');
        const id = hex(crypto.getRandomValues(new Uint8Array(12)));
        /* a picture that was uploaded but never saved is cleared by the next upload */
        await env.DB.prepare(`DELETE FROM files WHERE id <> COALESCE((SELECT json_extract(value, '$.image') FROM settings WHERE key = 'venue'), '')`).run();
        await env.DB.prepare('INSERT INTO files(id, type, body) VALUES(?, ?, ?)').bind(id, type, b).run();
        return json({id});
      }
      if (at === 'POST /api/action' && type === 'application/json') {
        const body = await req.json().catch(() => null); if (!body || typeof body !== 'object') throw new Bad('That change is not valid.');
        const {status, d} = await act(env.DB, body, editor);
        return json(d, status);
      }
      return json({error: 'Not found.'}, 404);
    } catch (e) {
      if (e instanceof Bad) return json({error: e.message}, e.status);
      console.error(e); return json({error: 'Something went wrong. Please try again.'}, 500);
    }
  }
};
