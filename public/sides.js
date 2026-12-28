'use strict';
/* Groom's side and bride's side. Every guest and every room can belong to a side.
   team  = the side this person is working on (kept on their device); '' shows everyone
   mode {k:'share', sel} = picking rooms on the map, then giving them to a side together */
const TEAM = {a: '', b: ''}, NICK = {a: '', b: ''}, OF = {a: '', b: ''};
function nameSides(n) { for (const k of ['a', 'b']) { NICK[k] = n[k]; OF[k] = n[k] + '’s'; TEAM[k] = n[k] + '’s side'; } }
nameSides({a: 'Groom', b: 'Bride'});
/* "the groom’s side", but "Priya’s side" */
const the = t => /^(Groom|Bride)’/.test(t) ? 'the ' + t.toLowerCase() : t;
let team = store.get('team'); if (!TEAM[team]) team = '';
const sideOf = r => info(r).side || '';
const otherSide = t => t === 'a' ? 'b' : 'a';
const clash = (p, r) => !!(p.side && sideOf(r) && p.side !== sideOf(r));
const wrongIn = r => inRoom(r).filter(a => clash(party(a.party_id), r));
const mine = r => !team || !sideOf(r) || sideOf(r) === team;
const ours = p => !team || p.side === team;
const cls = s => s ? 'side' + s.toUpperCase() : '';
const tag = s => s ? `<i class="tag ${cls(s)}">${esc(NICK[s])}</i>` : '';
const sizeOf = l => l.reduce((s, p) => s + p.adults + p.children, 0);

/* ---- giving rooms to a side: quick taps are shown at once and saved together ---- */
const dirty = new Map(); let flushT = 0;
function giveRooms(list, isUndo) {
  const back = list.map(c => ({room: c.room, side: sideOf(c.room)}));
  for (const {room, side} of list) {
    const was = dirty.has(room) ? dirty.get(room).was : sideOf(room);
    info(room).side = side; was === side ? dirty.delete(room) : dirty.set(room, {was, to: side});
  }
  if (!isUndo) undos.push({sides: back});
  clearTimeout(flushT); flushT = setTimeout(flush, 1200); render();
}
function flush() {
  clearTimeout(flushT); if (!dirty.size) return;
  const changes = [...dirty].map(([room, d]) => ({room, side: d.to})); dirty.clear();
  return send({action: 'roomSides', changes});
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
const adopt0 = adopt; adopt = function (d) {
  if (S && d.version > S.version + 1) undos = undos.filter(u => u.sides || u.guest); /* someone else changed rooms too: old undo steps no longer fit */
  adopt0(d); for (const [r, x] of dirty) { x.was = sideOf(r); info(r).side = x.to; } };

function giveGuest(id, side, isUndo) {
  const p = party(id), was = p.side; if (was === side) return;
  p.side = side; if (!isUndo) undos.push({guest: id, side: was});
  toast(isUndo ? 'Undone' : `${p.name}: ${side ? the(TEAM[side]) : 'no side'}`, !isUndo); render();
  return send({action: 'upsertParty', id, side});
}

/* ---- the guard: a guest never lands in the other side's room without someone saying so ---- */
const change0 = change, undo0 = undo; let agreed = false;
change = function (ch, msg, isUndo) {
  if (ch.sides) { toast('Undone'); return giveRooms(ch.sides, true); }
  if (ch.guest) return giveGuest(ch.guest, ch.side, true);
  const bad = isUndo || agreed ? [] : ch.filter(c => c.count > countIn(c.party_id, c.room) && clash(party(c.party_id), c.room));
  agreed = false;
  if (bad.length) { mode = null; sheet = {k: 'clashall', ch, msg, bad}; return render(); }
  return change0(ch, msg, isUndo);
};
undo = function () { flush(); undo0(); };
const send1 = send; /* the screen has already asked, so tell the server this is on purpose */
send = (body, after) => send1(body.action === 'apply' ? {...body, cross: true} : body, after);

/* ---- suggestions and map colours follow the sides ---- */
const suggest0 = suggest;
suggest = function (p, need, skip) {
  const all = S.rooms; S.rooms = all.filter(r => !clash(p, r.room));
  if (p.side && S.rooms.some(r => sideOf(r.room) === p.side && free(r.room, p) > 0)) S.rooms = S.rooms.filter(r => sideOf(r.room) === p.side);
  try { return suggest0(p, need, skip); } finally { S.rooms = all; }
};
const paint0 = paintRooms;
paintRooms = function () {
  paint0();
  const p = mode?.k === 'place' ? party(mode.id) : null, open = p && S.rooms.filter(r => !clash(p, r.room) && r.room !== mode.from).map(r => free(r.room, p));
  const need = p ? Math.min(toPlace(), Math.max(0, ...open)) : 0;
  map.classList.toggle('sharing', mode?.k === 'share');
  for (const [r, el] of tiles) {
    el.removeAttribute('aria-pressed'); const s = sideOf(r), c = el.classList; if (s) c.add(cls(s)); if (wrongIn(r).length) c.add('wrong');
    if (p) { const f = free(r, p); c.toggle('fits', !clash(p, r) && r !== mode.from && f > 0 && f >= need); c.toggle('dim', clash(p, r) || f <= 0); }
    else if (mode?.k === 'share') { c.remove('dim'); c.toggle('picked', mode.sel.has(r)); el.setAttribute('aria-pressed', mode.sel.has(r)); } else if (!mine(r)) c.add('dim');
    el.setAttribute('aria-label', el.getAttribute('aria-label') + (s ? `, ${TEAM[s]}` : ', no side yet'));
  }
};
/* Dragging in from the edge must not scroll the map until the finger is well inside it. */
const edge0 = edge;
edge = function () {
  if (drag && !drag.inside) {
    const b = wrap.getBoundingClientRect(), {x, y} = drag, e = 44;
    if (x > b.left + e && x < b.right - e && y > b.top + e && y < b.bottom - e) drag.inside = true; else { raf = requestAnimationFrame(edge); return; }
  }
  edge0();
};
const moveDrag0 = moveDrag;
moveDrag = function (x, y) {
  moveDrag0(x, y); const {room} = roomAt(x, y); if (!room || room === drag.from) return;
  const who = drag.id ? [party(drag.id)] : inRoom(drag.from).map(a => party(a.party_id));
  if (who.some(p => clash(p, room))) $('#ghost small').textContent = `Room ${room} is ${the(TEAM[sideOf(room)])}`;
};

/* Dragging across rooms while sharing out draws a box and picks every room it touches.
   Starting on a picked room un-picks instead. A second finger cancels the box and moves the map. */

const toMap = (x, y) => { const b = wrap.getBoundingClientRect(); return [(x - b.left - V.x) / V.s, (y - b.top - V.y) / V.s]; };
function boxStart() {
  const [x, y] = toMap(pan.x, pan.y); pan.box = {x, y, base: new Set(mode.sel), off: !!pan.room && mode.sel.has(pan.room), cx: pan.x, cy: pan.y};
  $('#toast').hidden = true; requestAnimationFrame(boxEdge);
}
function boxMove(cx, cy) {
  const b = pan.box, [x, y] = toMap(cx, cy), l = Math.min(x, b.x), t = Math.min(y, b.y), r = Math.max(x, b.x), d = Math.max(y, b.y); b.cx = cx; b.cy = cy;
  if (mode?.k !== 'share') return;
  Object.assign($('#box').style, {left: l + 'px', top: t + 'px', width: r - l + 'px', height: d - t + 'px'}); $('#box').hidden = false;
  mode.sel = new Set(b.base);
  for (const [n, [X, Y, W, H]] of LAYOUT) if (X < r && X + W > l && Y < d && Y + H > t) b.off ? mode.sel.delete(n) : mode.sel.add(n);
  for (const [n, el] of tiles) el.classList.toggle('picked', mode.sel.has(n));
  drawDock();
}
function boxEnd(cancel) { $('#box').hidden = true; if (mode?.k === 'share') { if (cancel) mode.sel = pan.box.base; pan.box = null; render(); } }
function boxEdge() { /* the map follows when the finger reaches its edge */
  if (!pan?.box) return; const b = wrap.getBoundingClientRect(), {cx: x, cy: y} = pan.box, e = 30;
  if (x > b.left + e && x < b.right - e && y > b.top + e && y < b.bottom - e) pan.box.inside = true; /* not while still leaving an edge room */
  if (!pan.box.inside) return requestAnimationFrame(boxEdge);
  const dx = x < b.left + e ? 6 : x > b.right - e ? -6 : 0, dy = y < b.top + e ? 6 : y > b.bottom - e ? -6 : 0;
  if (dx || dy) { V.x += dx; V.y += dy; applyView(); boxMove(x, y); }
  requestAnimationFrame(boxEdge);
}
