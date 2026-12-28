'use strict';
/* Room blocks and check-in. A guest is promised a block of similar rooms, and gets an exact room on arrival.
   Builds on ui.js and sides.js, and is followed by tour.js. */
const BCOL = ['#d1495b', '#2e6f95', '#e08e1b', '#5b8c3a', '#7b4fa3', '#009e8e', '#b0572a', '#4d5bd1', '#c23b8f', '#7a7a22', '#1b8fc4', '#8c5a5a', '#3f7d5a'];
document.head.insertAdjacentHTML('beforeend', `<style>
#checkin{grid-area:m;min-height:0;display:none;flex-direction:column}body[data-view=checkin] #checkin{display:flex}
#nav button{position:relative}#nav .dot{position:absolute;top:3px;right:calc(50% - 34px);background:var(--red);color:#fff;border-radius:10px;min-width:20px;font-size:13px;line-height:20px;padding:0 5px}
#map .rm.blk{border-color:var(--b);border-width:4px;box-shadow:0 0 0 calc(1.5px*var(--k)) var(--b)}#map .rm.go{box-shadow:0 0 0 calc(3px*var(--k)) var(--green);border-color:var(--green)}#map .rm.best{box-shadow:0 0 0 calc(4px*var(--k)) var(--gold);border-color:#c77f00}
.bl{border-left-color:var(--b)!important}.bl .over{color:var(--red);font-weight:700}.bl[aria-pressed=true]{background:#fff3d6}
.sw{display:inline-block;width:12px;height:12px;border-radius:3px;background:var(--b);margin-right:6px;vertical-align:-1px}
#selbar{position:sticky;bottom:0;background:var(--gold);color:var(--goldInk);padding:10px 12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}#selbar b{flex:1 0 100%}#selbar .btn{border-color:transparent;padding:6px 12px}#selbar .btn:disabled{opacity:.5}
.g.on{background:#fff3d6}.tick{width:26px;height:26px;border:2px solid #9fb1af;border-radius:6px;flex:none;text-align:center;line-height:21px;font-weight:800}.on .tick{background:var(--gold);border-color:var(--gold)}
.chips{display:grid;grid-template-columns:repeat(auto-fill,minmax(108px,1fr));gap:8px;padding:4px 12px 10px}.chip{min-height:60px;border:2px solid #9fb1af;border-radius:8px;background:#fff;text-align:left;padding:6px 9px;line-height:1.25}.chip b{display:block;font-size:18px}.chip small{font-size:13.5px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.chip.ready{border-color:var(--green);background:#e3f3e8}.chip.ready small{color:var(--green);font-weight:700}.chip.in{background:var(--ink);border-color:var(--ink);color:#fff}.chip.no{border-style:dashed;color:var(--muted)}
.wait{background:#fff3d6;border-bottom:1px solid #e6c56f;padding:10px 12px;display:flex;gap:10px;align-items:center}.wait p{flex:1;min-width:0;line-height:1.3}.wait small{display:block;font-size:14px}
.key{padding:10px 14px 2px;color:var(--muted);font-size:15px}.fit.best{border:2px solid #c77f00;background:#fff3d6}.fit.best span{color:var(--ink)}
@media(min-width:900px){#clist{padding:0 max(0px,calc(50% - 380px))}#nav .dot{right:0}}@media(max-width:899px){#nav button{padding-left:2px;padding-right:2px}}@media(max-width:380px){#nav button{font-size:14.5px}}</style>`);
$('#nav [data-x=rooms]').insertAdjacentHTML('beforebegin', '<button data-a="view" data-x="checkin">Check-in</button>');
$('#rooms').insertAdjacentHTML('beforebegin', '<section id="checkin" aria-label="Check-in"><div class="tools"><div class="seg" id="ctabs"></div><input id="cq" type="search" placeholder="Search who has arrived" aria-label="Search who has arrived"></div><div class="list" id="clist"></div></section>');
let ctab = 'guests', cq = '', picks = null;

/* ---- facts ---- */
const index1 = index;
index = function () {
  index1();
  if (S.version === -1 && !S.practice) { S.practice = true; S.plans = []; S.ready = []; S.blocks = SAMPLE.blocks; }
  S.blocks ||= []; S.plans ||= []; S.ready ||= [];
  ix.block = new Map(S.blocks.map((b, i) => [b.id, {...b, c: BCOL[i % BCOL.length]}])); ix.bOf = new Map([...ix.block.values()].flatMap(b => b.rooms.map(r => [r, b])));
  ix.plan = new Map(S.plans.map(x => [x.party_id, x])); ix.ready = new Set(S.ready);
};
const plan = id => { const x = ix.plan.get(+id) || {}; return {blocks: (x.blocks || []).filter(b => ix.block.has(b)), mate: x.mate || '', status: x.status || '', since: x.since || ''}; };
const isIn = p => plan(p.id).status === 'in' && roomsOf(p.id).length > 0, gone = p => plan(p.id).status === 'left';
const planned = p => plan(p.id).blocks.length > 0 || gone(p), todo = p => planned(p) ? 0 : Math.max(0, left(p));
const mates = p => { const m = plan(p.id).mate; return m ? S.parties.filter(o => o.id !== p.id && plan(o.id).mate === m) : []; };
const blockNames = p => plan(p.id).blocks.map(b => ix.block.get(b).name).join(' or ');
const used = r => inRoom(r).some(a => isIn(party(a.party_id))), rstat = r => used(r) ? 'in' : ix.ready.has(r) ? 'ready' : 'no';
const RS = {in: 'Occupied', ready: 'Ready', no: 'Not vacated'};
const names = l => l.map(p => p.name).join(', ');
const clock = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'}); };
const sleeps = (b, kid) => Math.min(...b.rooms.map(r => info(r).capacity + (kid && info(r).extra ? 1 : 0)));
/* rooms each block still has to give, and how many its guests will need */
function loads() {
  const L = new Map([...ix.block.values()].map(b => [b.id, {free: b.rooms.filter(r => !inRoom(r).length).length, need: 0}])), seen = new Set(), units = [];
  for (const p of S.parties) {
    if (seen.has(p.id) || gone(p) || left(p) <= 0 || !plan(p.id).blocks.length) continue;
    const g = [p, ...mates(p)].filter(o => !gone(o)); g.forEach(o => seen.add(o.id));
    const n = g.reduce((s, o) => s + Math.max(0, left(o)), 0);
    if (g.some(o => roomsOf(o.id).some(a => free(a.room) >= n))) continue;
    units.push({n, kid: g.some(o => o.children), b: plan(p.id).blocks});
  }
  units.sort((a, b) => a.b.length - b.b.length);
  for (const u of units) { const b = u.b.reduce((x, y) => L.get(y).free - L.get(y).need > L.get(x).free - L.get(x).need ? y : x); L.get(b).need += Math.ceil(u.n / sleeps(ix.block.get(b), u.kid)); }
  return L;
}
const loadText = l => l.need > l.free ? `<span class="over">${l.need} needed, only ${l.free} free</span>` : `${l.free} free, ${l.need} needed`;

/* ---- one way to save, one way to undo ---- */
function commit(c, msg, isUndo) {
  const back = {}, now = {...c};
  if (c.blocks) back.blocks = S.blocks;
  if (c.parties) { back.parties = c.parties.map(x => ({id: x.id, ...plan(x.id)})); now.parties = c.parties.map(x => ({...plan(x.id), ...x})); }
  if (c.rooms) back.rooms = c.rooms.map(x => ({room: x.room, ready: ix.ready.has(x.room)}));
  if (c.allocations) back.allocations = c.allocations.map(a => ({...a, count: countIn(a.party_id, a.room)}));
  if (c.blocks) S.blocks = c.blocks;
  for (const x of now.parties || []) { S.plans = S.plans.filter(y => y.party_id !== x.id); S.plans.push({party_id: x.id, blocks: x.blocks, mate: x.mate, status: x.status, since: x.since}); }
  for (const x of c.rooms || []) { S.ready = S.ready.filter(r => r !== x.room); if (x.ready) S.ready.push(x.room); }
  for (const a of c.allocations || []) { S.allocations = S.allocations.filter(z => z.party_id !== a.party_id || z.room !== a.room); if (a.count) S.allocations.push({...a}); }
  index(); if (!isUndo) undos.push({plan: back, msg});
  toast(isUndo ? 'Undone' : msg, !isUndo); render();
  return send({action: 'plan', ...now, note: isUndo ? 'Undo. ' + isUndo : msg});
}
const change2 = change; change = function (ch, msg, isUndo) { return ch.plan ? commit(ch.plan, '', ch.msg) : change2(ch, msg, isUndo); };

/* ---- giving a block ---- */
function toBlock(id, force) {
  const b = ix.block.get(id), l = mode.ids.map(party).filter(Boolean), s = new Set(l.map(p => p.side).filter(Boolean));
  const other = b.rooms.filter(r => sideOf(r) && [...s].some(x => x !== sideOf(r)));
  if (!force && other.length === b.rooms.length) { sheet = {k: 'bwarn', id}; return render(); }
  const add = mode.add; mode = sheet = null; picks = null;
  const all = new Map(l.flatMap(p => [p, ...mates(p)]).map(p => [p.id, p])); /* roommates move together */
  commit({parties: [...all.values()].map(p => ({id: p.id, blocks: add ? [...new Set([...plan(p.id).blocks, id])] : [id], ...(gone(p) ? {status: ''} : {})}))}, `${all.size > 2 ? all.size + ' guests' : names([...all.values()])}: any room in ${b.name}`);
}
/* a room given earlier becomes "any room in this block" */
const canLoosen = p => !isIn(p) && !gone(p) && roomsOf(p.id).length === 1 && ix.bOf.has(roomsOf(p.id)[0].room);
function loosen(l, r) {
  const b = ix.bOf.get(r), m = l.length > 1 ? 'm' + Date.now().toString(36) : '';
  sheet = null;
  commit({parties: l.map(p => ({id: p.id, blocks: [b.id], ...(m ? {mate: m} : {})})), allocations: l.map(p => ({party_id: p.id, room: r, count: 0}))}, `${l.length > 2 ? l.length + ' guests' : names(l)}: any room in ${b.name}${m ? ', sharing' : ''}`);
}

/* ---- arriving ---- */
function options(p) {
  const n = Math.max(1, left(p)), g = mates(p).filter(o => !gone(o)), all = n + g.reduce((s, o) => s + Math.max(0, left(o)), 0), kid = p.children ? p : g.find(o => o.children) || p;
  const bl = new Set([p, ...g].flatMap(o => plan(o.id).blocks)), out = [];
  for (const o of g) for (const a of roomsOf(o.id)) if (free(a.room, p) >= n && !out.some(x => x.r === a.room)) out.push({r: a.room, s: -100, ready: rstat(a.room) !== 'no', why: `With ${o.name}`});
  for (const b of bl) for (const r of ix.block.get(b).rooms) {
    if (inRoom(r).length || clash(p, r) || out.some(x => x.r === r)) continue;
    const c = cap(r, kid), ready = ix.ready.has(r);
    out.push({r, ready, s: (ready ? 0 : 50) + (c >= all ? c - all : 10 + all - c), why: `${info(r).type}, sleeps ${c}${c < n ? `. Takes ${c} of ${n}` : ''}`});
  }
  return out.sort((a, b) => a.s - b.s || byRoom(a.r, b.r));
}
function concerns(p, r) {
  const w = [], o = inRoom(r).filter(a => a.party_id !== p.id && !mates(p).some(m => m.id === a.party_id)), n = mode?.from ? countIn(p.id, mode.from) : Math.max(0, left(p));
  if (n > 0 && free(r, p) < n) w.push(free(r, p) <= 0 ? 'It is full.' : `It has only ${free(r, p)} free beds for ${n} people.`);
  if (o.length) w.push(`It is ${used(r) ? 'taken by' : 'set aside for'} ${names(o.map(a => party(a.party_id)))}.`);
  if (rstat(r) === 'no') w.push('It is not marked as vacated yet.');
  if (clash(p, r)) w.push(`It is for ${the(TEAM[sideOf(r)])}.`);
  const bl = plan(p.id).blocks; if (bl.length && !bl.some(b => ix.block.get(b).rooms.includes(r))) w.push(`It is outside ${blockNames(p)}${bl.some(b => info(ix.block.get(b).rooms[0]).type === info(r).type) ? '' : `, and is a ${info(r).type} room`}.`);
  return w;
}
function checkIn(id, r, force) {
  const p = party(id), from = mode?.k === 'arrive' ? mode.from : '', w = concerns(p, r);
  if (from === r) return toast(`${first(p)} is already in Room ${r}.`);
  if (w.length && !force) { sheet = {k: 'awarn', id: p.id, room: r, w}; return render(); }
  const n = from ? countIn(p.id, from) : Math.max(0, left(p)), f = free(r, p), t = f > 0 ? Math.min(n, f) : n, rest = n - t, al = [];
  if (t) al.push({party_id: p.id, room: r, count: countIn(p.id, r) + t});
  if (from) al.push({party_id: p.id, room: from, count: n - t});
  let space = f - t;
  if (!from) for (const m of mates(p)) { const k = left(m); if (k > 0 && k <= space && !roomsOf(m.id).length && !gone(m)) { al.push({party_id: m.id, room: r, count: k}); space -= k; } }
  mode = null; sheet = rest ? {k: 'arrive', id: p.id} : null;
  const now = new Date().toISOString();
  commit({parties: [{id: p.id, status: rest && !from ? 'waiting' : 'in', since: now}], allocations: al}, rest ? `${t} of ${first(p)}’s group in Room ${r}. ${rest} still need a room.` : `${p.name} ${from ? 'moved to' : 'checked in to'} Room ${r}`);
}
/* everyone's rooms were fixed beforehand */
function arriveFixed(p) { sheet = mode = null; commit({parties: [{id: p.id, status: 'in', since: new Date().toISOString()}]}, `${p.name} checked in to Room ${roomsOf(p.id).map(a => a.room).join(', ')}`); }
function leave(p) {
  const l = roomsOf(p.id).map(a => a.room), empty = l.filter(r => inRoom(r).every(a => a.party_id === p.id)); sheet = null;
  commit({parties: [{id: p.id, status: 'left', since: new Date().toISOString()}], allocations: l.map(room => ({party_id: p.id, room, count: 0})), rooms: empty.map(room => ({room, ready: false}))}, `${p.name} checked out of Room ${l.join(', ')}`);
}
const waitList = () => S.parties.filter(p => plan(p.id).status === 'waiting' && ours(p)).sort((a, b) => plan(a.id).since.localeCompare(plan(b.id).since));
const readyFor = p => left(p) > 0 ? options(p).find(o => o.ready) : roomsOf(p.id).every(a => rstat(a.room) !== 'no') ? {r: roomsOf(p.id)[0].room, fixed: true} : null;

/* ---- check-in screen ---- */
function drawCheckin() {
  const t = cq.trim().toLowerCase(), P = S.parties.filter(ours), hit = p => p.name.toLowerCase().includes(t) || roomsOf(p.id).some(a => a.room === t);
  const due = P.filter(p => !isIn(p) && !gone(p)), inn = P.filter(isIn), out = P.filter(gone);
  seg('#ctabs', 'ctab', ctab, [['guests', 'Guests'], ['crooms', 'Room status']]); $('#cq').hidden = ctab !== 'guests';
  let h = waitList().map(p => { const o = readyFor(p), s = clock(plan(p.id).since); return `<div class="wait"><p><b>${esc(p.name)}</b><small>Waiting${s ? ` since ${s}` : ''}. ${o ? `<b>Room ${o.r} is ready</b>` : 'No room ready yet'}</small></p>${btn(o ? 'Give room' : 'Open', 'arrived', p.id, o ? 'main' : '')}</div>`; }).join('');
  if (ctab === 'guests') {
    const row = (p, b) => { const w = where(p), x = plan(p.id); return `<div class="g" style="--c:${colour(p.category)}"><button class="t" data-a="guest" data-x="${p.id}"><b>${esc(p.name)}</b><small>${tag(p.side)} ${kids(p)}</small><small class="${isIn(p) ? 'ok' : ''}">${w ? `${isIn(p) ? 'In ' : x.blocks.length ? '' : 'Fixed: '}Room ${w}` : x.blocks.length ? `Any room in ${esc(blockNames(p))}` : gone(p) ? 'Checked out' : 'No room or block yet'}</small></button>${b}</div>`; };
    const list = (title, l, b) => { l = l.filter(hit).sort((a, b) => a.name.localeCompare(b.name)); return l.length ? `<h2>${title}<span>${l.length}</span></h2>${l.map(p => row(p, b(p))).join('')}` : ''; };
    h += list('Still to arrive', due.filter(p => t || plan(p.id).status !== 'waiting'), p => btn('Arrived', 'arrived', p.id)) + list('Checked in', inn, () => '') + list('Checked out', out, () => '');
    if (!h) h = '<p class="empty">No guest matches that search.</p>';
  } else {
    const chip = r => { const s = rstat(r), o = inRoom(r); return `<button class="chip ${s}" data-a="${s === 'in' ? 'peek' : 'flip'}" data-x="${r}"><b>${r}</b><small>${RS[s]}</small>${o.length ? `<small>${o.map(a => esc(first(party(a.party_id)))).join(', ')}</small>` : ''}</button>`; };
    const lone = S.rooms.map(r => r.room).filter(r => !ix.bOf.has(r) && mine(r));
    h += '<p class="key">Tap a room when it is vacated and ready. Tap again to change it back.</p>' + [...ix.block.values()].map(b => { const l = b.rooms.filter(mine); return l.length ? `<h2 style="--b:${b.c}"><b><i class="sw"></i>${esc(b.name)}</b><span>${l.filter(r => rstat(r) === 'ready').length} ready</span></h2><div class="chips">${l.map(chip).join('')}</div>` : ''; }).join('') + (lone.length ? `<h2>Not in a block</h2><div class="chips">${lone.map(chip).join('')}</div>` : '');
  }
  $('#clist').innerHTML = h;
}

/* ---- guest list: block shown on each row, and several guests at once ---- */
guestRow = function (p) {
  const l = left(p), w = where(p), x = plan(p.id), sel = picks?.has(p.id);
  const s = isIn(p) ? `<small class="ok">In Room ${w}</small>` : (w ? `<small class="${l ? '' : 'ok'}">Room ${w}${l > 0 && !planned(p) ? `, ${l} still to place` : ''}</small>` : '') + (l > 0 && x.blocks.length ? `<small class="ok">Any room in ${esc(blockNames(p))}</small>` : gone(p) ? '<small>Checked out</small>' : '');
  return `<div class="g ${sel ? 'on' : ''}" style="--c:${colour(p.category)}" data-drag="${!picks && todo(p) ? p.id : ''}">${picks ? `<span class="tick">${sel ? '✓' : ''}</span>` : ''}<button class="t" data-a="${picks ? 'tick' : 'guest'}" data-x="${p.id}" ${picks ? `aria-pressed="${sel}"` : ''}><b>${esc(p.name)}</b><small>${tag(p.side)} ${kids(p)}${p.coming_from ? `, from ${esc(p.coming_from)}` : ''}</small>${s}${mates(p).length ? `<small>Shares with ${esc(names(mates(p)))}</small>` : ''}</button>${picks ? '' : gtab === 'noside' && !q.trim() ? pair(p.id) : todo(p) ? btn('Place', 'place', p.id) : ''}</div>`;
};
drawGuests = function () {
  const t = q.trim().toLowerCase(), d = t.replace(/\D/g, '');
  const hit = p => !t || p.name.toLowerCase().includes(t) || (p.coming_from || '').toLowerCase().includes(t) || roomsOf(p.id).some(a => a.room === t) || (d.length >= 4 && (p.phone || '').replace(/\D/g, '').includes(d));
  const none = S.parties.filter(p => !p.side); if (!none.length && gtab === 'noside') gtab = 'need';
  const cur = t ? 'all' : gtab, tab = {need: p => todo(p) > 0, done: p => !todo(p), all: () => true, noside: p => !p.side};
  const base = S.parties.filter(p => (t || cur === 'noside' || ours(p)) && (!side || p.category === side) && hit(p)), us = base.filter(ours);
  seg('#gtabs', 'gtab', cur, [['need', `To place ${us.filter(tab.need).length}`], ['done', `Placed ${us.filter(tab.done).length}`], ['all', `All ${t ? base.length : us.length}`], ...(none.length ? [['noside', `No side ${none.length}`]] : [])]);
  const l = base.filter(tab[cur]).sort((a, b) => sort === 'size' ? size(b) - size(a) || a.name.localeCompare(b.name) : a.name.localeCompare(b.name));
  const rooms = t && !picks ? S.rooms.filter(r => r.room === t.replace('room', '').trim()).map(r => roomRow(r.room)).join('') : '';
  $('#glist').innerHTML = (l.length > 1 && !picks ? '<div style="padding:8px 12px"><button class="btn" data-a="several" style="width:100%">Select several guests</button></div>' : '') + rooms + (l.length ? l.map(guestRow).join('') : rooms ? '' : `<p class="empty">${t ? 'No guest or room matches that search.' : gtab === 'need' ? 'Everyone here has a room or a block.' : 'No guests here yet.'}</p>`)
    + (picks ? `<div id="selbar"><b>${picks.size ? `${picks.size} selected, ${people(sizeOf([...picks].map(party)))}` : 'Tap the guests you want'}</b>${btn('Choose block', 'blockfor', '', 'main').replace('<button', picks.size ? '<button' : '<button disabled')}${btn('Share a room', 'link').replace('<button', picks.size > 1 ? '<button' : '<button disabled')}${btn('Cancel', 'unselect')}</div>` : '');
};

/* ---- bottom panel ---- */
const drawDock0 = drawDock;
drawDock = function () {
  const el = $('#dock');
  if (mode?.k === 'block') {
    const l = mode.ids.map(party), L = loads(), n = sizeOf(l), s = new Set(l.map(p => p.side).filter(Boolean)), c = l[0].category, old = $('.tray .bl') ? $('.tray').scrollLeft : 0;
    const score = b => { const x = L.get(b.id), cs = sleeps(b, l.some(p => p.children)); return (b.rooms.some(r => sideOf(r) && s.size && !s.has(sideOf(r))) ? 60 : 0) + (x.free - x.need < 1 ? 30 : 0) + (l.length === 1 ? cs < n ? 12 : (cs - n) * 3 : 0) - (S.parties.some(p => p.category === c && !mode.ids.includes(p.id) && (plan(p.id).blocks.includes(b.id) || roomsOf(p.id).some(a => b.rooms.includes(a.room)))) ? 5 : 0); };
    el.innerHTML = `<div class="placing"><p><b>${esc(l.length > 1 ? l.length + ' guests' : l[0].name)}</b><br>${people(n)}. ${mode.add ? 'Add another block.' : 'Tap a block.'}</p>${l.length === 1 && left(l[0]) > 0 ? btn('Fixed room', 'fixmode', l[0].id) : ''}${btn('Cancel', 'cancel')}</div><div class="tray" style="display:flex">${[...ix.block.values()].sort((a, b) => score(a) - score(b)).map(b => `<button class="card bl" style="--b:${b.c}" data-a="toblock" data-x="${b.id}" aria-pressed="${l.every(p => plan(p.id).blocks.includes(b.id))}"><b>${esc(b.name)}</b><small>Sleeps ${sleeps(b)}. ${loadText(L.get(b.id))}</small></button>`).join('') || '<p class="empty">No blocks yet. Open ⋯ and choose Edit room blocks.</p>'}</div>`;
    $('.tray').scrollLeft = old; return;
  }
  if (mode?.k === 'arrive') { const p = party(mode.id); el.innerHTML = `<div class="placing"><p><b>${esc(p.name)}</b><br>Tap any room. Green rooms are ready.</p>${btn('Cancel', 'cancel')}</div>`; return; }
  if (mode?.k === 'share' && mode.blk !== undefined) {
    el.innerHTML = `<div class="share"><div class="top"><p><b>${mode.sel.size} ${mode.sel.size === 1 ? 'room' : 'rooms'} picked</b><br>Tap rooms, or drag across several.</p></div><input id="bname" placeholder="Name, for example Garden row" aria-label="Block name" maxlength="40" value="${esc(mode.name)}"><div class="acts" style="margin:0">${btn('Save block', 'bsave', '', 'main')}${mode.blk ? btn('Delete', 'bdel', '', 'red') : ''}${btn('Cancel', 'blocks')}</div></div>`; return;
  }
  if (mode) return drawDock0();
  const w = S.parties.filter(p => todo(p) && ours(p) && (!side || p.category === side)).sort((a, b) => left(b) - left(a) || a.name.localeCompare(b.name)), old = $('.tray')?.scrollLeft || 0;
  el.innerHTML = w.length ? `<div class="cap"><span>${people(w.reduce((s, p) => s + left(p), 0))} to place</span><span>Tap for a block, drag for one room</span></div><div class="tray" data-axis="x">${w.map(p => `<button class="card" style="--c:${colour(p.category)}" data-a="place" data-x="${p.id}" data-drag="${p.id}"><b>${esc(p.name)}</b><small>${people(left(p))}${left(p) < size(p) ? ' left' : ''}</small></button>`).join('')}</div>` : '<p class="empty" style="padding:14px">Everyone has a room or a block.</p>';
  if ($('.tray')) $('.tray').scrollLeft = old;
};
const fills0 = shareFills; shareFills = () => mode.blk !== undefined ? '' : fills0();

/* ---- panels ---- */
const MY = {
  arrive() {
    const p = party(sheet.id), n = left(p), g = mates(p), fixed = n <= 0 && roomsOf(p.id).length, o = n > 0 ? options(p) : [], ok = o.filter(x => x.ready), no = o.filter(x => !x.ready), w = plan(p.id).status === 'waiting';
    let h = `<h2>${esc(p.name)} has arrived</h2><p class="sub">${kids(p)}${plan(p.id).blocks.length ? `. Any room in ${esc(blockNames(p))}` : ''}${g.length ? `. Shares with ${esc(names(g))}` : ''}</p>`;
    if (fixed) { const bad = roomsOf(p.id).filter(a => rstat(a.room) === 'no').map(a => a.room); h += `<p>${plan(p.id).blocks.length ? '' : 'Fixed: '}<b>Room ${where(p)}</b>. ${bad.length ? `<span class="warn">${bad.length > 1 || roomsOf(p.id).length > 1 ? 'Room ' + bad.join(', ') + ' is' : 'It is'} not marked as vacated yet.</span>` : 'Ready.'}</p><div class="acts">${btn(bad.length ? 'Check in anyway' : 'Check in', 'arrfixed', p.id, bad.length ? '' : 'main')}${bad.length && !w ? btn('Add to waiting list', 'towait', p.id, 'main') : ''}${roomsOf(p.id).length === 1 ? btn('Choose another room', 'other', p.id) : ''}</div>`; return h; }
    if (ok.length) h += `<button class="fit best" data-a="checkin" data-x="${p.id}|${ok[0].r}"><b>Room ${ok[0].r}</b><span>Best fit. ${esc(ok[0].why)}</span></button>` + (ok.length > 1 ? `<h3>Also ready</h3>${ok.slice(1, 5).map(x => `<button class="fit" data-a="checkin" data-x="${p.id}|${x.r}"><b>Room ${x.r}</b><span>${esc(x.why)}</span></button>`).join('')}` : '');
    else h += `<p class="warn">${o.length ? `No room is ready in ${esc(blockNames(p) || 'this block')} yet.` : plan(p.id).blocks.length ? 'No room is left in this block.' : 'No block or room has been set for this guest.'}</p>${no.length ? `<p class="sub" style="margin-top:6px">Still to be vacated: ${no.slice(0, 8).map(x => x.r).join(', ')}</p>` : ''}`;
    return h + `<div class="acts">${!ok.length && !w ? btn('Add to waiting list', 'towait', p.id, 'main') : ''}${btn('Choose another room', 'other', p.id)}</div>`;
  },
  awarn() { const p = party(sheet.id), r = sheet.room; return `<h2>Give ${esc(p.name)} Room ${r}?</h2><p class="sub">${sheet.w.map(esc).join('<br>')}</p><div class="acts">${btn('Choose another room', 'other', p.id + (mode?.from ? '|' + mode.from : ''), 'main')}${btn('Give this room anyway', 'checkforce', p.id + '|' + r)}</div>`; },
  bwarn() { const b = ix.block.get(sheet.id), s = sideOf(b.rooms[0]); return `<h2>${esc(b.name)} is for ${the(TEAM[s])}</h2><p class="sub">${esc(names(mode.ids.map(party)))} ${mode.ids.length > 1 ? 'are' : 'is'} from the other side.</p><div class="acts">${btn('Choose another block', 'closefull', '', 'main')}${btn('Use it anyway', 'blockforce', b.id)}</div>`; },
  blocks() { const L = loads(); return `<h2>Room blocks</h2><p class="sub">Rooms in a block are treated as the same, so guests can get any of them.</p>${[...ix.block.values()].map(b => `<div class="o" style="--b:${b.c}"><button class="t" data-a="bedit" data-x="${b.id}"><b><i class="sw"></i>${esc(b.name)}</b><small>${b.rooms.length} rooms. ${loadText(L.get(b.id))}</small></button>${btn('Edit', 'bedit', b.id)}</div>`).join('')}<div class="acts">${btn('New block', 'bedit', '', 'main')}</div>`; }
};
const drawSheet0 = drawSheet;
drawSheet = function () {
  const el = $('#sheet'), k = sheet?.k;
  if (MY[k]) {
    if (sheet.id && k !== 'bwarn' && !party(sheet.id)) { sheet = null; el.hidden = true; return; }
    el.hidden = false; const top = el.scrollTop; el.innerHTML = '<button class="close" data-a="close" aria-label="Close">✕</button>' + MY[k](); el.scrollTop = top; return;
  }
  drawSheet0(); if (el.hidden || !sheet) return;
  if (k === 'room') {
    const r = sheet.room, b = ix.bOf.get(r), s = rstat(r), l = inRoom(r).map(a => party(a.party_id)).filter(canLoosen);
    $('#sheet .sub').insertAdjacentHTML('afterend', `${b ? `<p style="--b:${b.c};margin-bottom:8px"><i class="sw"></i>${esc(b.name)}</p>` : ''}${s === 'in' ? '<p class="sub"><b>Occupied</b></p>' : `<div class="seg" role="group" aria-label="Is this room ready?">${[['no', 'Not vacated'], ['ready', 'Ready']].map(([v, t]) => `<button data-a="${v === s ? 'same' : 'flip'}" data-x="${r}" aria-pressed="${v === s}">${t}</button>`).join('')}</div>`}`);
    if (b && l.length) $('#sheet .acts').insertAdjacentHTML('beforeend', btn(`Let ${l.length > 1 ? 'them share' : 'them have'} any room in ${esc(b.name)}`, 'loosenroom', r));
  }
  if (k === 'guest') {
    const p = party(sheet.id), x = plan(p.id), l = left(p), g = mates(p), one = roomsOf(p.id)[0]?.room;
    if (planned(p)) $$('#sheet h3,#sheet .fit').forEach(e => e.remove());
    const main = $('#sheet .acts [data-a=place]'); if (main) main.textContent = x.blocks.length ? 'Change block' : 'Choose a block';
    $('#sheet .sub').insertAdjacentHTML('afterend', (x.blocks.length && l > 0 ? `<p style="margin-bottom:8px"><b>Any room in ${esc(blockNames(p))}</b></p>` : '') + (isIn(p) ? `<p class="sub"><b>Checked in${clock(x.since) ? ` at ${clock(x.since)}` : ''}</b></p>` : gone(p) ? '<p class="sub"><b>Checked out</b></p>' : x.status === 'waiting' ? '<p class="warn" style="margin-bottom:8px">Has arrived and is waiting for a room</p>' : one ? '<p class="sub">Fixed room</p>' : '')
      + (g.length ? `<div class="o"><span class="t"><b>Shares a room with</b><small>${esc(names(g))}</small></span>${btn('Stop sharing', 'unlink', p.id)}</div>` : ''));
    if (isIn(p) && roomsOf(p.id).length === 1) $('#sheet [data-a=movefrom]')?.remove();
    const acts = [...$$('#sheet .acts')].pop();
    acts.insertAdjacentHTML('afterbegin', isIn(p) ? (roomsOf(p.id).length === 1 ? btn('Change room', 'other', p.id + '|' + one) : '') + btn('Checked out', 'leave', p.id) : gone(p) ? '' : btn('Has arrived', 'arrived', p.id));
    if (x.blocks.length && l > 0) acts.insertAdjacentHTML('beforeend', btn('Add another block', 'moreblock', p.id) + btn('Remove block', 'noblock', p.id));
    if (canLoosen(p)) acts.insertAdjacentHTML('beforeend', btn(`Any room in ${esc(ix.bOf.get(one).name)}`, 'loosen', p.id));
  }
  if (k === 'menu' && !$('#sheet [data-a=blocks]')) $('#sheet .menu').insertAdjacentHTML('beforeend', '<button data-a="blocks">Edit room blocks</button>');
};

/* ---- map ---- */
const tap0 = tapRoom;
tapRoom = function (r) {
  if (mode?.k === 'block') { if (!r) return; const b = ix.bOf.get(r); return b ? toBlock(b.id) : toast(`Room ${r} is not in a block. Use Fixed room to give this exact room.`); }
  if (mode?.k === 'arrive') return r ? checkIn(mode.id, r) : undefined;
  tap0(r);
};
const paint1 = paintRooms;
paintRooms = function () {
  paint1(); const k = mode?.k, b = k === 'block' || k === 'share' && mode.blk !== undefined, p = k === 'arrive' && party(mode.id), best = p && options(p).find(o => o.ready)?.r;
  for (const [r, el] of tiles) {
    const x = ix.bOf.get(r), c = el.classList;
    if (b && x) { c.add('blk'); el.style.setProperty('--b', x.c); }
    if (k === 'block') c.toggle('dim', !x);
    if (p) { c.toggle('go', rstat(r) === 'ready' && !inRoom(r).length); c.toggle('best', r === best); c.toggle('dim', used(r)); }
    el.setAttribute('aria-label', `${el.getAttribute('aria-label')}${x ? `, ${x.name}` : ''}, ${RS[rstat(r)]}`);
  }
};

/* ---- buttons ---- */
const two = x => String(x).split('|'), place0 = A.place, print0 = A.print, view0 = A.view, share0 = A.share;
Object.assign(A, {
  view: x => { picks = null; view0(x); },
  place: x => { go('map'); sheet = null; mode = {k: 'block', ids: [+x]}; },
  moreblock: x => { go('map'); sheet = null; mode = {k: 'block', ids: [+x], add: true}; },
  fixmode: x => place0(x),
  toblock: x => toBlock(x), blockforce: x => toBlock(x, true),
  noblock: x => { commit({parties: [{id: +x, blocks: []}]}, `${party(x).name}: no block`); },
  loosen: x => loosen([party(x)], roomsOf(x)[0].room), loosenroom: x => loosen(inRoom(x).map(a => party(a.party_id)).filter(canLoosen), x),
  several: () => { picks = new Set(); }, unselect: () => { picks = null; }, tick: x => { picks.has(+x) ? picks.delete(+x) : picks.add(+x); },
  blockfor: () => { go('map'); mode = {k: 'block', ids: [...picks]}; picks = null; },
  link: () => { const l = [...picks].map(party), m = 'm' + Date.now().toString(36), b = l.map(p => plan(p.id).blocks).find(z => z.length) || []; picks = null; commit({parties: l.map(p => ({id: p.id, mate: m, blocks: plan(p.id).blocks.length ? plan(p.id).blocks : b}))}, `${names(l)} will share a room`); },
  unlink: x => { const p = party(x), g = mates(p); commit({parties: [p, ...(g.length === 1 ? g : [])].map(o => ({id: o.id, mate: ''}))}, `${p.name} no longer shares`); },
  ctab: x => { ctab = x; }, same: () => {},
  flip: r => { const ready = !ix.ready.has(r); commit({rooms: [{room: r, ready}]}, `Room ${r} is ${ready ? 'ready' : 'not vacated'}`); },
  peek: r => { sheet = {k: 'room', room: r}; },
  arrived: x => { mode = null; sheet = {k: 'arrive', id: +x}; },
  checkin: x => checkIn(...two(x), true), checkforce: x => checkIn(...two(x), true), arrfixed: x => arriveFixed(party(x)),
  other: x => { const [id, from] = two(x), p = party(id); go('map'); sheet = null; mode = {k: 'arrive', id: +id, from: from || (left(p) <= 0 ? roomsOf(id)[0]?.room : '')}; render(); const b = ix.block.get(plan(id).blocks[0]); if (b) showRoom(b.rooms[0]); },
  towait: x => { sheet = null; commit({parties: [{id: +x, status: 'waiting', since: new Date().toISOString()}]}, `${party(x).name} is waiting for a room`); },
  leave: x => leave(party(x)),
  blocks: () => { mode = null; sheet = {k: 'blocks'}; },
  bedit: x => { const b = ix.block.get(x); share0(); mode.blk = x || ''; mode.name = b?.name || ''; mode.sel = new Set(b?.rooms || []); if (b) showRoom(b.rooms[0]); },
  bsave: () => {
    const name = mode.name.trim(), sel = [...mode.sel].sort(byRoom), id = mode.blk || 'b' + Date.now().toString(36);
    if (!name || !sel.length) { mode.said = null; $('#bname').focus(); return alert(!sel.length ? 'Pick at least one room first.' : 'Give the block a name first.'); }
    const l = S.blocks.map(b => b.id === id ? {id, name, rooms: sel} : {...b, rooms: b.rooms.filter(r => !mode.sel.has(r))}); if (!mode.blk) l.push({id, name, rooms: sel});
    keep(l.filter(b => b.rooms.length), `Block saved: ${name}`);
  },
  bdel: () => { const b = ix.block.get(mode.blk); keep(S.blocks.filter(x => x.id !== b.id), `Block deleted: ${b.name}`); },
  print: x => { print0(x); const L = [...ix.block.values()].map(b => [b, S.parties.filter(p => ours(p) && left(p) > 0 && plan(p.id).blocks.includes(b.id))]).filter(z => z[1].length); $('#print').insertAdjacentHTML('beforeend', L.length ? `<h2>Any room in a block</h2><table>${L.map(([b, l]) => `<tr><td><b>${esc(b.name)}</b></td><td>${l.map(p => `${esc(p.name)} (${size(p)})`).join(', ')}</td></tr>`).join('')}</table>` : ''); }
});
function keep(l, msg) { const ok = new Set(l.map(b => b.id)), hit = S.parties.filter(p => plan(p.id).blocks.some(b => !ok.has(b))); mode = null; sheet = {k: 'blocks'}; commit({blocks: l, parties: hit.map(p => ({id: p.id, blocks: plan(p.id).blocks.filter(b => ok.has(b))}))}, msg); }
document.addEventListener('input', e => { if (e.target.id === 'cq') { cq = e.target.value; drawCheckin(); } if (e.target.id === 'bname') mode.name = e.target.value; });

const render1 = render;
render = function () {
  if (!S) return; if (!ix.block) index();
  if (mode?.k === 'block' && !mode.ids.every(party) || mode?.k === 'arrive' && !party(mode.id)) mode = null;
  if (picks) for (const id of [...picks]) if (!party(id)) picks.delete(id);
  render1();
  const l = S.parties.filter(ours), all = sizeOf(l), done = all - l.reduce((s, p) => s + todo(p), 0);
  $('#count').textContent = `${done} of ${all} placed`; $('#bar').style.width = (all ? done / all * 100 : 0) + '%';
  if (view === 'checkin') drawCheckin();
  const n = waitList().filter(readyFor).length, b = $('#nav [data-x=checkin]'); b.innerHTML = 'Check-in' + (n ? `<span class="dot" aria-label="${n} waiting guests have a room ready">${n}</span>` : '');
};

if (S) { index(); render(); }

