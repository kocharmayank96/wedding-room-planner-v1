'use strict';
/* The plan comes from the venue settings: room boxes and labels in map units, over an optional picture. */
const LAYOUT = new Map(), ZONES = {}, TINT = {};
const TYPECOL = [['#0b5563', '#cfe3e7'], ['#4a7a52', '#d9ead4'], ['#80611c', '#f5e9c8'], ['#6b4c8a', '#e6dcf0'], ['#a14a2a', '#f6ddd2'], ['#2f5f9e', '#d8e4f4'], ['#8a2f55', '#f5dae5'], ['#4d5a5e', '#e0e6e8']];
let MW = 1600, MH = 1000, venueNow = null;
const box = ([x, y, w, h]) => `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
const bounds = l => { const b = l.map(r => LAYOUT.get(r)), x = Math.min(...b.map(q => q[0])), y = Math.min(...b.map(q => q[1])); return [x, y, Math.max(...b.map(q => q[0] + q[2])) - x, Math.max(...b.map(q => q[1] + q[3])) - y]; };
const V = {s: 0, x: 0, y: 0}, wrap = $('#wrap'), map = $('#map'), tiles = new Map();
function useVenue(v) {
  venueNow = v; MW = v.w; MH = v.h; V.s = 0; lastS = 0;
  LAYOUT.clear(); tiles.clear(); for (const o of [ZONES, TINT]) for (const k in o) delete o[k];
  for (const r of v.rooms) LAYOUT.set(r.room, [r.x, r.y, r.w, r.h]);
  [...new Set(v.rooms.map(r => r.type))].forEach((t, i) => { ZONES[t] = bounds(v.rooms.filter(r => r.type === t).map(r => r.room)); TINT[t] = TYPECOL[i % TYPECOL.length]; });
  nameSides(v.sides); document.title = $('header h1').textContent = v.name;
  map.style.width = MW + 'px'; map.style.height = MH + 'px';
  map.innerHTML = (v.image ? `<img class="plan" src="/api/plan?v=${encodeURIComponent(v.image)}" alt="" draggable="false">` : '') + v.places.map(p => `<div class="poi ${esc(p.kind || '')} ${p.h > p.w * 1.6 ? 'v' : ''}" style="${box([p.x, p.y, p.w, p.h])}">${esc(p.name)}</div>`).join('')
    + v.rooms.map(r => `<button class="rm" data-room="${r.room}" style="${box([r.x, r.y, r.w, r.h])};--f:${TINT[r.type][0]};--p:${TINT[r.type][1]}"></button>`).join('') + '<div id="box" hidden></div>';
  map.classList.toggle('photo', !!v.image);
  $$('.rm').forEach(el => tiles.set(el.dataset.room, el));
}
let lastS = 0;

const pips = (n, c) => `<span class="pips">${Array.from({length: Math.max(n, c)}, (_, i) => `<i class="${i >= c ? 'x' : i < n ? 'on' : ''}"></i>`).join('')}</span>`;
const matches = r => !side || inRoom(r).some(a => party(a.party_id).category === side);
function paintRooms() {
  const placing = mode?.k === 'place' ? party(mode.id) : null, moving = mode?.k === 'room' ? mode.from : null, need = placing ? Math.min(toPlace(), Math.max(...S.rooms.map(x => free(x.room, placing)))) : 0;
  for (const [r, el] of tiles) {
    const o = inRoom(r), n = sum(o), c = cap(r), f = free(r, placing), lines = Math.max(1, Math.floor((LAYOUT.get(r)[3] * V.s - 26) / 15.2));
    const shown = o.length > lines ? o.slice(0, lines - 1) : o;
    el.className = ['rm', n > c && 'over', n && n === c && 'full', sheet?.room === r && 'sel',
      placing ? (f > 0 && f >= need && r !== mode.from ? 'fits' : f <= 0 && 'dim') : moving ? (r === moving ? 'sel' : '') : !matches(r) && 'dim'].filter(Boolean).join(' ');
    el.innerHTML = `<b>${r}</b>${pips(n, c)}` + shown.map(a => { const p = party(a.party_id); return `<span class="nm" style="--c:${colour(p.category)}">${esc(first(p))}${a.count > 1 ? ' +' + (a.count - 1) : ''}</span>`; }).join('') + (o.length > shown.length ? `<span class="nm more">${shown.length ? `+${o.length - shown.length} more` : `${o.length} guests`}</span>` : '');
    el.setAttribute('aria-label', `Room ${r}, ${info(r).type}, ${n} of ${c} beds taken${o.length ? ': ' + o.map(a => party(a.party_id).name).join(', ') : ''}`);
  }
}
function applyView(fly) {
  const w = wrap.clientWidth, h = wrap.clientHeight; if (!w) return;
  const min = Math.min(w / MW, h / MH), m = 90;
  if (!V.s && w < 760) { const [x, y, a, b] = bounds([...LAYOUT.keys()]); V.s = Math.min(1, Math.max(min, 34 / Math.min(...[...LAYOUT.values()].map(q => q[2])))); V.x = w / 2 - (x + a / 2) * V.s; V.y = h / 2 - (y + b / 2) * V.s; }
  V.s = Math.min(3, Math.max(min, V.s || min));
  const sw = MW * V.s, sh = MH * V.s;
  V.x = sw <= w ? (w - sw) / 2 : Math.min(m, Math.max(w - sw - m, V.x)); V.y = sh <= h ? (h - sh) / 2 : Math.min(m, Math.max(h - sh - m, V.y));
  map.classList.toggle('fly', !!fly); map.style.transform = `translate(${V.x}px,${V.y}px) scale(${V.s})`;
  if (V.s !== lastS) {
    lastS = V.s; map.style.setProperty('--k', 1 / V.s);
    map.classList.toggle('l0', V.s < .56); map.classList.toggle('l1', V.s >= .56 && V.s < .92); map.classList.toggle('l2', V.s >= .92);
    if (S) paintRooms();
  }
}
function zoomAt(cx, cy, f, fly) { const o = V.s, min = Math.min(wrap.clientWidth / MW, wrap.clientHeight / MH), n = Math.min(3, Math.max(min, o * f)); V.x = cx - (cx - V.x) * n / o; V.y = cy - (cy - V.y) * n / o; V.s = n; applyView(fly); }
function show([x, y, w, h], maxS = 1.6, bottom = 0) {
  const W = wrap.clientWidth, H = wrap.clientHeight - bottom; if (!W) return;
  V.s = Math.min(maxS, W / (w + 30), H / (h + 30)); V.x = W / 2 - (x + w / 2) * V.s; V.y = H / 2 - (y + h / 2) * V.s; applyView(true);
}
function showRoom(r) {
  const [x, y, w, h] = LAYOUT.get(r), s = Math.max(V.s, 1), cover = innerWidth < 900 ? Math.max(0, wrap.getBoundingClientRect().bottom - innerHeight * .5) : 0;
  show([x + w / 2 - wrap.clientWidth / s / 2 + 15, y + h / 2 - 1, wrap.clientWidth / s - 30, 2], s, cover);
}

/* ---- touch and mouse: pan, pinch, tap a room, hold a room to drag it, drag a family in ---- */
const pts = new Map(); let pan = null, pinch = null, hold = 0, drag = null, start = null, raf = 0;
const roomAt = (x, y) => { const el = document.elementFromPoint(x, y); return {room: el?.closest('.rm')?.dataset.room, out: !!el?.closest('#dock,#guests')}; };
function beginDrag(what, x, y) { drag = {...what, x, y}; pan = null; clearTimeout(hold); $('#ghost').hidden = false; navigator.vibrate?.(15); moveDrag(x, y); if (!raf) raf = requestAnimationFrame(edge); }
function moveDrag(x, y) {
  Object.assign(drag, {x, y}); const {room, out} = roomAt(x, y), g = $('#ghost');
  $$('.rm.drop').forEach(e => e.classList.remove('drop'));
  let hint = 'Drop on a room';
  if (room && room !== drag.from) { tiles.get(room).classList.add('drop'); const p = drag.id && party(drag.id), f = free(room, p); hint = drag.from && inRoom(room).length ? `Swap with Room ${room}` : `Room ${room}, ${f > 0 ? f + ' free' : 'full'}`; }
  else if (out && drag.from) hint = 'Take everyone out';
  g.innerHTML = `${esc(drag.id ? party(drag.id).name : 'Room ' + drag.from)}<small>${hint}</small>`;
  g.style.left = Math.min(innerWidth - 90, Math.max(90, x)) + 'px'; g.style.top = Math.max(70, y) + 'px';
}
function edge() {
  raf = 0; if (!drag) return; const b = wrap.getBoundingClientRect(), {x, y} = drag, e = 36;
  if (x > b.left && x < b.right && y > b.top && y < b.bottom) {
    const dx = x < b.left + e ? 7 : x > b.right - e ? -7 : 0, dy = y < b.top + e ? 7 : y > b.bottom - e ? -7 : 0;
    if (dx || dy) { V.x += dx; V.y += dy; applyView(); moveDrag(x, y); }
  }
  raf = requestAnimationFrame(edge);
}
function endDrag(cancel) {
  const d = drag, {room, out} = roomAt(d.x, d.y); drag = null; $('#ghost').hidden = true; $$('.rm.drop').forEach(e => e.classList.remove('drop'));
  if (cancel) return;
  if (d.id && room) { mode = {k: 'place', id: d.id}; sheet = null; placeIn(room); }
  else if (d.from && room && room !== d.from) moveRoom(d.from, room);
  else if (d.from && out) emptyRoom(d.from);
}
let noClick = 0;
addEventListener('pointerdown', () => { noClick = 0; }, true); /* a fresh press always counts */
wrap.addEventListener('pointerdown', e => {
  if (e.button) return; map.classList.remove('fly');
  pts.set(e.pointerId, {x: e.clientX, y: e.clientY}); clearTimeout(hold);
  if (pts.size === 2) { if (pan?.box) boxEnd(true); const [a, b] = [...pts.values()]; pan = null; pinch = {d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}; return; }
  const room = e.target.closest('.rm')?.dataset.room;
  pan = {id: e.pointerId, x: e.clientX, y: e.clientY, vx: V.x, vy: V.y, room, moved: false};
  if (room && !mode && inRoom(room).length) hold = setTimeout(() => { if (pan && !pan.moved) beginDrag({from: room}, pan.x, pan.y); }, 380);
});
addEventListener('pointerdown', e => {
  const c = e.target.closest('[data-drag]'); if (!c || e.button) return;
  start = {id: +c.dataset.drag, x: e.clientX, y: e.clientY, p: e.pointerId, touch: e.pointerType !== 'mouse', axis: c.closest('[data-axis]')?.dataset.axis};
});
addEventListener('pointermove', e => {
  if (drag) { if (pts.size < 2) moveDrag(e.clientX, e.clientY); return; }
  if (start && e.pointerId === start.p) {
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (view === 'map' && (start.touch ? (start.axis === 'y' ? Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) : dy < -8 && -dy > Math.abs(dx)) : Math.hypot(dx, dy) > 6)) { noClick = Date.now() + 1e5; beginDrag({id: start.id}, e.clientX, e.clientY); }
    return;
  }
  if (!pts.has(e.pointerId)) return;
  pts.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (pinch && pts.size > 1) {
    const [a, b] = [...pts.values()], r = wrap.getBoundingClientRect(), d = Math.hypot(a.x - b.x, a.y - b.y), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    V.x += x - pinch.x; V.y += y - pinch.y; zoomAt(x - r.left, y - r.top, d / (pinch.d || d)); pinch = {d, x, y};
  } else if (pan) {
    const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
    if (!pan.moved && Math.hypot(dx, dy) > 8) { pan.moved = true; clearTimeout(hold); if (mode?.k === 'share' && (pan.room || e.pointerType === 'mouse' && MW * V.s <= wrap.clientWidth + 2 && MH * V.s <= wrap.clientHeight + 2)) boxStart(); }
    if (pan.box) boxMove(e.clientX, e.clientY);
    else if (pan.moved) { V.x = pan.vx + dx; V.y = pan.vy + dy; applyView(); }
  }
});
function up(e) {
  clearTimeout(hold); pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
  if (drag) { noClick = Date.now() + 350; start = pan = null; endDrag(e.type === 'pointercancel'); return; }
  start = null;
  if (pan && pan.id === e.pointerId) { const p = pan; if (p.box) boxEnd(e.type === 'pointercancel'); pan = null; if (!p.moved && e.type === 'pointerup') { noClick = Date.now() + 350; tapRoom(p.room); } }
}
addEventListener('pointerup', up); addEventListener('pointercancel', up);
wrap.addEventListener('click', e => { if (e.detail === 0) { const r = e.target.closest('.rm'); if (r) tapRoom(r.dataset.room); } }); /* keyboard */
wrap.addEventListener('contextmenu', e => e.preventDefault());
wrap.addEventListener('wheel', e => { e.preventDefault(); const r = wrap.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0015))); }, {passive: false});
new ResizeObserver(() => { applyView(); }).observe(wrap);
