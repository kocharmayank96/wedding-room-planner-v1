'use strict';
/* State, saving and room maths. Phone numbers are only ever drawn in the guest sheet (ui.js). */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = {get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} }};
let S = null, ix = null, mode = null, sheet = null, view = 'map', side = '';
/* Each guest group keeps one colour, by its place in the A to Z list of groups. */
const PALETTE = ['#0b7d8f', '#7a5fc0', '#c94f78', '#d39b1f', '#e0702e', '#4a76c4', '#3d9a5f', '#6d8a96', '#9c4a2f', '#5d6b1e', '#a03fa0', '#2b8a78'];
const colour = c => c === 'Uncategorised' ? '#9aa0a6' : PALETTE[ix.cats.indexOf(c) % PALETTE.length] || '#9aa0a6';
const sideName = c => c === 'Uncategorised' ? 'No group' : c;
const byRoom = (a, b) => a.localeCompare(b, 'en', {numeric: true});
const people = n => n === 1 ? '1 person' : n + ' people';

function index() {
  if (S.venue.rev !== venueNow?.rev) useVenue(S.venue);
  ix = {cats: [...new Set(S.parties.map(p => p.category))].filter(c => c !== 'Uncategorised').sort(), p: new Map(S.parties.map(p => [p.id, p])), r: new Map(S.rooms.map(r => [r.room, r])), byP: new Map(), byR: new Map()};
  for (const a of S.allocations) {
    if (!ix.p.has(a.party_id)) continue;
    for (const [m, k] of [[ix.byP, a.party_id], [ix.byR, a.room]]) { if (!m.has(k)) m.set(k, []); m.get(k).push(a); }
  }
}
const party = id => ix.p.get(+id), info = r => ix.r.get(r);
const inRoom = r => ix.byR.get(r) || [], roomsOf = id => ix.byP.get(+id) || [];
const sum = l => l.reduce((s, a) => s + a.count, 0);
const size = p => p.adults + p.children, left = p => size(p) - sum(roomsOf(p.id));
const countIn = (id, r) => roomsOf(id).find(a => a.room === r)?.count || 0;
/* Some room types take one more when one of the guests is a child (extra: 1). */
const cap = (r, extra) => info(r).capacity + (info(r).extra && (extra?.children > 0 || inRoom(r).some(a => party(a.party_id).children > 0)) ? 1 : 0);
const free = (r, extra) => cap(r, extra) - sum(inRoom(r));
const first = p => p.name.trim().split(/\s+/)[0];

/* ---- saving: shown at once, sent in order, rolled back if the server says no ---- */
let chain = Promise.resolve(), pending = 0, epoch = 0, undos = [];
const headers = () => ({'content-type': 'application/json', ...(store.get('editorName') ? {'x-editor-name': encodeURI(store.get('editorName')).replace(/%20/g, ' ')} : {})});
/* the sign-in page: a passcode form, or a plain button when Cloudflare Access is used or something is wrong */
function showGate(msg, access) {
  $('#gate').hidden = false; $('#gform').hidden = !!msg || !!access; $('#gagain').hidden = !msg && !access;
  $('#gate p').textContent = msg || (access ? 'Your sign-in has ended. Reload to sign in again.' : 'Enter the passcode you were given to see and arrange the rooms.');
  if ($('#gform [name=name]').value === '') $('#gform [name=name]').value = store.get('editorName');
}
$('#gform').addEventListener('submit', async e => {
  e.preventDefault(); e.stopPropagation(); const f = Object.fromEntries(new FormData(e.target)); $('#gerr').textContent = '';
  try {
    const r = await fetch('/api/login', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(f)}), d = await r.json();
    if (!r.ok) return $('#gerr').textContent = d.error; store.set('editorName', f.name.trim()); e.target.reset(); load();
  } catch { $('#gerr').textContent = 'No connection. Please try again.'; }
});
async function api(path, body) {
  const r = await fetch(path, body ? {method: 'POST', headers: headers(), body: JSON.stringify(body)} : {headers: headers()});
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) { $('#app').hidden = true; showGate('', d.access); throw new Error('Please sign in again.'); }
  return {ok: r.ok, status: r.status, d};
}
function adopt(d) { S = d; index(); }
async function load(quiet) {
  if (pending) return;
  const e = epoch;
  try {
    const {ok, d} = await api('/api/state');
    if (!ok && !S) return showGate(d.error);
    if (!ok || pending || e !== epoch) return;
    if (!d.venue) return openSetup(d);
    const was = S?.version;
    if (was === d.version && S) return;
    adopt(d); $('#app').hidden = false; $('#gate').hidden = true;
    if (was !== undefined) { undos = []; const h = d.history[0]; if (h && quiet) toast(`${h.editor.replace(/ <.*/, '')} changed: ${h.details}`); }
    render();
  } catch (x) { if (S && !quiet) toast('No connection. Your last view is still shown.'); else if (!S && $('#gate').hidden) showGate('Could not load the rooms. Check your connection, then try again.'); }
}
function send(body, after) {
  const mine = epoch; pending++;
  chain = chain.then(async () => {
    if (mine !== epoch) return;
    let msg;
    try {
      const {ok, status, d} = await api('/api/action', {...body, base_version: S.version});
      if (ok) { pending === 1 ? adopt(d) : (S.version = d.version, S.history = d.history); after?.(); return; }
      msg = status === 409 ? 'Someone else changed the rooms first, so this was not saved. Here is the latest.' : d.error || 'That was not saved. Please try again.';
    } catch (x) { msg = 'That was not saved. Check your connection and try again.'; }
    epoch++; undos = []; mode = null;
    try { const {ok, d} = await api('/api/state'); if (ok) adopt(d); } catch {}
    toast(msg);
  }).finally(() => { pending--; render(); });
  return chain;
}
/* changes: [{party_id, room, count}] where count is the new number of that family in that room */
function change(changes, msg, isUndo) {
  const back = changes.map(c => ({...c, count: countIn(c.party_id, c.room)}));
  for (const c of changes) {
    const i = S.allocations.findIndex(a => a.party_id === c.party_id && a.room === c.room);
    if (i >= 0) c.count ? S.allocations[i] = {...S.allocations[i], count: c.count} : S.allocations.splice(i, 1);
    else if (c.count) S.allocations.push({...c});
  }
  index(); if (!isUndo) undos.push(back);
  toast(msg, !isUndo); render();
  return send({action: 'apply', changes, undo: !!isUndo});
}
function undo() { const b = undos.pop(); if (b) change(b, 'Undone', true); }

/* ---- which rooms suit a family ---- */
function suggest(p, need, skip) {
  const near = [...LAYOUT.keys()].filter(r => inRoom(r).some(a => a.party_id !== p.id && party(a.party_id).category === p.category));
  const mine = roomsOf(p.id).map(a => a.room), anchors = mine.length ? mine : near;
  const dist = r => anchors.length ? Math.min(...anchors.map(n => { const [a, b] = LAYOUT.get(r), [c, d] = LAYOUT.get(n); return Math.hypot(a - c, b - d); })) / 150 : 0;
  return S.rooms.map(({room}) => {
    const f = free(room, p), o = inRoom(room);
    if (f <= 0 || room === skip) return null;
    const same = o.every(a => party(a.party_id).category === p.category);
    let score = Math.min(dist(room), 6) + (f >= need ? (f - need) * 3 : 20 + (need - f) * 4);
    if (o.length) score += same && size(p) <= 2 ? 2 : 30;
    const who = o.map(a => first(party(a.party_id))).join(', ');
    return {room, score, why: `${o.length ? `With ${who}, ${f} free` : `Empty, sleeps ${cap(room, p)}`}${f < need ? `. Takes ${f} of ${need}` : ''}`};
  }).filter(Boolean).sort((a, b) => a.score - b.score).slice(0, 3);
}
