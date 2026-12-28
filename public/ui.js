'use strict';
let q = '', gtab = 'need', sort = 'size', rtab = 'all', pick = '', toastT = 0, pushed = false;
const btn = (label, a, x = '', c = '') => `<button class="btn ${c}" data-a="${a}" data-x="${esc(x)}">${label}</button>`;
const kids = p => `${people(size(p))}${p.children ? `, ${p.children} ${p.children === 1 ? 'child' : 'children'}` : ''}`;
const where = p => roomsOf(p.id).map(a => a.room + (roomsOf(p.id).length > 1 ? ` (${a.count})` : '')).join(', ');
const toPlace = () => { const p = party(mode.id); return mode.from ? countIn(p.id, mode.from) : left(p); };
const squeeze = () => toPlace() > 2 ? 1 : toPlace();
const waiting = () => S.parties.filter(p => left(p) > 0 && ours(p) && (!side || p.category === side)).sort((a, b) => left(b) - left(a) || a.name.localeCompare(b.name));
function toast(msg, canUndo) {
  if (mode?.k === 'share' && (canUndo || msg === 'Undone')) { mode.said = {msg, canUndo}; return drawDock(); } /* in the panel, so it never covers the rooms */
  const t = $('#toast'); clearTimeout(toastT); t.hidden = false;
  t.innerHTML = `<span>${esc(msg)}</span>${canUndo ? '<button data-a="undo">Undo</button>' : ''}`; toastT = setTimeout(() => { t.hidden = true; }, canUndo ? 7000 : 5000);
}

/* ---- actions on rooms ---- */
function tapRoom(r) {
  if (!r && mode?.k !== 'share') { if (sheet && !mode) { sheet = null; render(); } return; }
  if (mode?.k === 'share') { if (r) { mode.said = null; mode.sel.has(r) ? mode.sel.delete(r) : mode.sel.add(r); render(); } return; }
  if (mode?.k === 'place') return placeIn(r);
  if (mode?.k === 'room') return r === mode.from ? undefined : moveRoom(mode.from, r);
  sheet = {k: 'room', room: r}; render(); showRoom(r);
}
function placeIn(r, force) {
  const p = party(mode.id), need = toPlace(), f = free(r, p);
  if (r === mode.from) return toast(`${first(p)} is already in Room ${r}.`);
  if (need <= 0) { mode = null; toast(`Everyone in ${p.name} already has a room. Open the guest to move them.`); return render(); }
  if (clash(p, r) && mode.cross !== r) { sheet = {k: 'clash', room: r}; return render(); }
  if (!p.side && sideOf(r) && mode.asked !== r) { sheet = {k: 'noside', room: r}; return render(); }
  if (f <= 0 && !force) { sheet = {k: 'full', room: r}; return render(); }
  const n = force ? squeeze() : Math.min(need, f), from = mode.from, ch = [{party_id: p.id, room: r, count: countIn(p.id, r) + n}];
  if (from) ch.push({party_id: p.id, room: from, count: countIn(p.id, from) - n});
  agreed = mode.cross === r; sheet = null; const rest = need - n; if (!rest) mode = null;
  change(ch, rest ? `${n} of ${first(p)}’s group in Room ${r}. ${rest} to go.` : `${p.name} ${from ? 'moved to' : 'in'} Room ${r}`);
}
function moveRoom(a, b, how) {
  const A = inRoom(a), B = inRoom(b);
  if (B.length && !how) { sheet = {k: 'swap', a, b}; return render(); }
  const ids = [...new Set([...A, ...B].map(x => x.party_id))]; mode = sheet = null;
  change(ids.flatMap(id => { const x = countIn(id, a), y = countIn(id, b); return how === 'swap' ? [{party_id: id, room: a, count: y}, {party_id: id, room: b, count: x}] : [{party_id: id, room: a, count: 0}, {party_id: id, room: b, count: x + y}]; }).filter(c => c.count !== countIn(c.party_id, c.room)),
    how === 'swap' ? `Rooms ${a} and ${b} swapped` : `Room ${a} moved to Room ${b}`);
}
function emptyRoom(r) { sheet = null; change(inRoom(r).map(a => ({party_id: a.party_id, room: r, count: 0})), `Room ${r} is empty`); }

/* ---- drawing ---- */
const seg = (el, a, cur, opts) => { $(el).innerHTML = opts.map(([v, t]) => `<button data-a="${a}" data-x="${v}" aria-pressed="${v === cur}">${t}</button>`).join(''); };
function guestRow(p) {
  const l = left(p), w = where(p);
  return `<div class="g" style="--c:${colour(p.category)}" data-drag="${l > 0 ? p.id : ''}"><button class="t" data-a="guest" data-x="${p.id}"><b>${esc(p.name)}</b><small>${tag(p.side)} ${kids(p)}${p.coming_from ? `, from ${esc(p.coming_from)}` : ''}</small>${w ? `<small class="${l ? '' : 'ok'}">Room ${w}${l > 0 ? `, ${l} still to place` : ''}</small>` : ''}</button>${gtab === 'noside' && !q.trim() ? pair(p.id) : l > 0 ? btn('Place', 'place', p.id) : ''}</div>`;
}
const pair = id => `<div class="pair">${btn(esc(OF.a), 'gside', id + '|a', 'sideA')}${btn(esc(OF.b), 'gside', id + '|b', 'sideB')}</div>`;
function roomRow(r) { const o = inRoom(r), n = sum(o), c = cap(r); return `<button class="r" data-a="room" data-x="${r}"><b class="${cls(sideOf(r))}">${r}</b><span class="${n ? '' : 'no'}">${n ? o.map(a => esc(party(a.party_id).name) + (a.count > 1 ? ` (${a.count})` : '')).join(', ') : 'Empty'}${n > c ? ` <span class="warn">${n - c} too many</span>` : ''}${wrongIn(r).length ? ' <span class="warn">Wrong side</span>' : ''}</span>${pips(n, c)}</button>`; }
function drawGuests() {
  const t = q.trim().toLowerCase(), d = t.replace(/\D/g, '');
  const hit = p => !t || p.name.toLowerCase().includes(t) || (p.coming_from || '').toLowerCase().includes(t) || roomsOf(p.id).some(a => a.room === t) || (d.length >= 4 && (p.phone || '').replace(/\D/g, '').includes(d));
  const none = S.parties.filter(p => !p.side); if (!none.length && gtab === 'noside') gtab = 'need';
  const cur = t ? 'all' : gtab, tab = {need: p => left(p) > 0, done: p => left(p) <= 0, all: () => true, noside: p => !p.side};
  const base = S.parties.filter(p => (t || cur === 'noside' || ours(p)) && (!side || p.category === side) && hit(p)), us = base.filter(ours);
  seg('#gtabs', 'gtab', cur, [['need', `To place ${us.filter(tab.need).length}`], ['done', `Placed ${us.filter(tab.done).length}`], ['all', `All ${t ? base.length : us.length}`], ...(none.length ? [['noside', `No side ${none.length}`]] : [])]);
  const l = base.filter(tab[cur]).sort((a, b) => sort === 'size' ? size(b) - size(a) || a.name.localeCompare(b.name) : a.name.localeCompare(b.name));
  const rooms = t ? S.rooms.filter(r => r.room === t.replace('room', '').trim()).map(r => roomRow(r.room)).join('') : '';
  $('#glist').innerHTML = rooms + (l.length ? l.map(guestRow).join('') : rooms ? '' : `<p class="empty">${t ? 'No guest or room matches that search.' : gtab === 'need' ? 'Everyone here has a room.' : 'No guests here yet.'}</p>`);
}
function drawDock() {
  const el = $('#dock');
  if (mode?.k === 'share') { el.innerHTML = shareDock(); return; }
  if (mode?.k === 'place') {
    const p = party(mode.id), n = toPlace(), s = suggest(p, n, mode.from);
    el.innerHTML = `<div class="placing"><p><b>${esc(p.name)}</b><br>${mode.from ? `Moving ${n} from Room ${mode.from}` : `${people(n)} to place`}. Tap a room.</p>${btn('Details', 'guest', p.id)}${btn('Cancel', 'cancel')}</div>` +
      (s.length ? `<div class="tray" style="display:flex">${s.map(x => `<button class="card" style="--c:var(--gold)" data-a="put" data-x="${x.room}"><b>Room ${x.room}</b><small>${esc(x.why)}</small></button>`).join('')}</div>` : `<p class="empty">${p.side ? `No beds left on ${the(TEAM[p.side])}.` : 'Every room is full.'}</p>`);
  } else if (mode?.k === 'room') el.innerHTML = `<div class="placing"><p><b>Moving everyone in Room ${mode.from}</b><br>Tap the new room.</p>${btn('Cancel', 'cancel')}</div>`;
  else {
    const w = waiting(), n = w.reduce((s, p) => s + left(p), 0), old = $('.tray')?.scrollLeft || 0;
    el.innerHTML = w.length ? `<div class="cap"><span>${people(n)} to place</span><span>Tap, or drag up onto a room</span></div><div class="tray" data-axis="x">${w.map(p => `<button class="card" style="--c:${colour(p.category)}" data-a="place" data-x="${p.id}" data-drag="${p.id}"><b>${esc(p.name)}</b><small>${people(left(p))}${left(p) < size(p) ? ' left' : ''}</small></button>`).join('')}</div>` : '<p class="empty" style="padding:14px">Everyone has a room.</p>';
    if ($('.tray')) $('.tray').scrollLeft = old;
  }
}
function drawSheet() {
  const el = $('#sheet'); el.hidden = !sheet || (mode && !['full', 'swap', 'guest', 'clash', 'noside'].includes(sheet.k)); if (el.hidden) return;
  if (sheet.k === 'edit' && el.querySelector('form')) return;
  const top = el.scrollTop, x = '<button class="close" data-a="close" aria-label="Close">✕</button>'; let h = '';
  if (sheet.k === 'room') {
    const r = sheet.room, o = inRoom(r), n = sum(o), c = cap(r), f = c - n;
    h = `<h2>Room ${r}</h2><p class="sub">${info(r).type}, sleeps ${info(r).extra ? `${info(r).capacity}, or ${info(r).capacity + 1} with a child` : c} ${pips(n, c)}</p><div class="seg" role="group" aria-label="Which side is this room for?">${[['', 'No side'], ['a', esc(OF.a)], ['b', esc(OF.b)]].map(([v, t]) => `<button data-a="roomside" data-x="${v}" class="${cls(v)}" aria-pressed="${v === sideOf(r)}">${t}</button>`).join('')}</div>${wrongIn(r).length ? `<p class="warn">${wrongIn(r).map(a => esc(party(a.party_id).name)).join(', ')} ${wrongIn(r).length > 1 ? 'are' : 'is'} from ${the(TEAM[otherSide(sideOf(r))])}.</p>` : ''}${f < 0 ? `<p class="warn">${-f} too many for this room.</p>` : ''}` +
      o.map(a => { const p = party(a.party_id); return `<div class="o ${size(p) > 1 ? 'two' : ''}"><button class="t" data-a="guest" data-x="${p.id}"><b>${esc(p.name)}</b><small>${a.count < size(p) ? `${a.count} of ${size(p)} here` : kids(p)}</small></button>${size(p) > 1 ? `<div class="step"><button data-a="less" data-x="${p.id}" aria-label="One fewer">−</button><span>${a.count}</span><button data-a="moreP" data-x="${p.id}" aria-label="One more" ${left(p) > 0 ? '' : 'disabled'}>+</button></div>` : ''}${btn('Move', 'move', p.id)}${btn('Take out', 'out', p.id)}</div>`; }).join('') +
      `<div class="acts">${btn('Add guests', 'add', r, 'main')}${o.length ? btn('Move everyone', 'moveroom', r) + (o.length > 1 ? btn('Empty room', 'empty', r) : '') : ''}</div>`;
  } else if (sheet.k === 'pick') {
    const r = sheet.room, sides = new Set(inRoom(r).map(a => party(a.party_id).category)), t = pick.toLowerCase();
    const l = S.parties.filter(p => left(p) > 0 && !clash(p, r) && (!p.side || ours(p)) && p.name.toLowerCase().includes(t)).sort((a, b) => { const k = p => (left(p) <= free(r, p) ? 0 : 10) + (sides.size && !sides.has(p.category) ? 5 : 0) + (p.side ? 0 : 3) - Math.min(left(p), 4); return k(a) - k(b) || a.name.localeCompare(b.name); });
    h = `<h2>Add to Room ${r}</h2><p class="sub">${Math.max(0, free(r))} of ${cap(r)} beds free. ${sideOf(r) ? `Only guests from ${the(TEAM[sideOf(r)])} are listed, plus any with no side yet.` : 'Best fits first.'}</p><input id="pick" type="search" placeholder="Search guests still to place" aria-label="Search guests still to place" value="${esc(pick)}">` +
      (l.map(p => `<div class="o"><button class="t" data-a="addto" data-x="${p.id}"><b>${esc(p.name)}</b><small>${tag(p.side)} ${people(left(p))}, ${esc(sideName(p.category))}</small></button>${btn('Add', 'addto', p.id)}</div>`).join('') || '<p class="empty">No guests left to place match.</p>');
  } else if (sheet.k === 'guest') {
    const p = party(sheet.id); if (!p) { sheet = null; el.hidden = true; return; }
    const l = left(p), tel = (p.phone || '').split('/').map(s => s.trim()).filter(Boolean);
    h = `<h2>${esc(p.name)}</h2><p class="sub">${tag(p.side)} ${kids(p)}. ${esc(sideName(p.category))}${p.coming_from ? `, from ${esc(p.coming_from)}` : ''}</p>${p.side ? '' : `<div class="ask"><p>Which side is this guest from?</p>${pair(p.id)}</div>`}` +
      (tel.map(t => { let d = t.replace(/\D/g, ''); if (!/^\s*(\+|00)/.test(t) && S.venue.cc) d = S.venue.cc + d.replace(/^0+/, ''); d = d.replace(/^00/, ''); return `<div class="acts" style="margin:0 0 10px"><a class="btn" href="tel:${esc(t.replace(/[^\d+]/g, ''))}">Call ${esc(t)}</a><a class="btn" target="_blank" rel="noopener" href="https://wa.me/${d}">WhatsApp</a></div>`; }).join('') || '<p class="sub">No phone number yet.</p>') + (p.notes ? `<p class="sub">Note: ${esc(p.notes)}</p>` : '') +
      roomsOf(p.id).map(a => `<div class="o"><button class="t" data-a="room" data-x="${a.room}"><b>Room ${a.room}</b><small>${people(a.count)}, show on map</small></button>${btn('Move', 'movefrom', p.id + '|' + a.room)}${btn('Take out', 'outfrom', p.id + '|' + a.room)}</div>`).join('') +
      (l > 0 ? `<h3>${people(l)} to place. Good fits:</h3>${suggest(p, l).map(s => `<button class="fit" data-a="putg" data-x="${s.room}"><b>Room ${s.room}</b><span>${esc(s.why)}</span></button>`).join('')}` : '') +
      `<div class="acts">${l > 0 ? btn('Choose on map', 'place', p.id, 'main') : ''}${btn('Edit details', 'edit', p.id)}</div>`;
  } else if (sheet.k === 'full') {
    const p = party(mode.id), r = sheet.room;
    h = `<h2>Room ${r} is full</h2><p class="sub">It already has ${sum(inRoom(r))} people and sleeps ${cap(r, p)}.</p><div class="acts">${btn('Choose another room', 'closefull', '', 'main')}${btn(`Add ${people(squeeze())} anyway`, 'force', r)}</div>`;
  } else if (sheet.k === 'clash') {
    const p = party(mode.id), r = sheet.room, s = sideOf(r), can = inRoom(r).every(a => party(a.party_id).side !== s);
    h = `<h2>Room ${r} is for ${the(TEAM[s])}</h2><p class="sub">${esc(p.name)} is from ${the(TEAM[p.side])}.</p><div class="acts">${btn('Choose another room', 'closefull', '', 'main')}${can ? btn(`Give Room ${r} to ${the(TEAM[p.side])}`, 'retake', r) : ''}${btn('Put them here anyway', 'cross', r)}</div>`;
  } else if (sheet.k === 'noside') {
    const p = party(mode.id), r = sheet.room, s = sideOf(r);
    h = `<h2>Which side is ${esc(p.name)} from?</h2><p class="sub">Room ${r} is for ${the(TEAM[s])}.</p><div class="acts">${['a', 'b'].map(x => btn(esc(TEAM[x]), 'answer', x, cls(x) + ' fill')).join('')}${btn('Not sure, place them here', 'unsure', r)}</div>`;
  } else if (sheet.k === 'clashall') {
    h = `<h2>That mixes the two sides</h2><p class="sub">${sheet.bad.map(c => `${esc(party(c.party_id).name)} (${esc(OF[party(c.party_id).side])}) would go into Room ${c.room} (${esc(OF[sideOf(c.room)])}).`).join('<br>')}</p><div class="acts">${btn('Leave as it was', 'close', '', 'main')}${btn('Do it anyway', 'agree')}</div>`;
  } else if (sheet.k === 'swap') {
    const {a, b} = sheet, names = r => inRoom(r).map(z => esc(first(party(z.party_id)))).join(', '), fits = sum(inRoom(a)) <= free(b);
    h = `<h2>Room ${b} already has guests</h2><p class="sub">Room ${a}: ${names(a)}<br>Room ${b}: ${names(b)}</p><div class="acts">${btn('Swap the two rooms', 'swap', '', 'main')}${fits ? btn(`Put everyone in Room ${b}`, 'merge') : ''}${btn('Cancel', 'cancel')}</div>`;
  } else if (sheet.k === 'menu') h = `<h2>More</h2><div class="menu" style="margin-top:10px"><button data-a="edit" data-x="">Add a family</button><button data-a="share">Share out rooms between the two sides</button><button data-a="full">${document.fullscreenElement ? 'Leave full screen' : 'Full screen'}</button><button data-a="print">Print room list</button><button data-a="csv">Download spreadsheet, with phone numbers</button><button data-a="venue">Venue, rooms and map</button><button data-a="import">Import guests from a list</button><button data-a="name">Change my name in the history</button><button data-a="logout">Sign out</button></div>`;
  else if (sheet.k === 'name') h = `<h2>Your name</h2><form id="nf"><label>Shown in the history next to your changes<input name="n" value="${esc(store.get('editorName'))}" maxlength="40" required></label><div class="acts"><button class="btn main">Save name</button></div></form>`;
  else if (sheet.k === 'edit') {
    const p = sheet.id ? party(sheet.id) : {name: '', side: team, category: side || 'Uncategorised', adults: 2, children: 0, phone: '', coming_from: '', notes: ''}, f = (l, n, v, a = '') => `<label>${l}<input name="${n}" value="${esc(v)}" ${a}></label>`;
    const cats = [...new Set(['Uncategorised', ...S.parties.map(z => z.category)])];
    h = `<h2>${sheet.id ? 'Edit details' : 'Add a family'}</h2><form id="ef">${f('Name', 'name', p.name, 'required')}<label>Side<select name="side" style="margin-top:4px">${[['', 'Not set yet'], ['a', esc(TEAM.a)], ['b', esc(TEAM.b)]].map(([v, t]) => `<option value="${v}" ${v === (p.side || '') ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label>Group, for example College friends<input name="category" list="cats" value="${p.category === 'Uncategorised' ? '' : esc(p.category)}" maxlength="60"><datalist id="cats">${cats.filter(c => c !== 'Uncategorised').map(c => `<option value="${esc(c)}">`).join('')}</datalist></label><div class="row">${f('Adults', 'adults', p.adults, 'type="number" inputmode="numeric" min="0" max="60"')}${f('Children', 'children', p.children, 'type="number" inputmode="numeric" min="0" max="60"')}</div>${f('Phone', 'phone', p.phone || '', 'type="tel" placeholder="+91 …"')}${f('Coming from', 'coming_from', p.coming_from || '')}${f('Notes', 'notes', p.notes || '')}<p class="warn" id="eerr"></p><div class="acts"><button class="btn main">Save</button>${sheet.id ? btn('Delete family', 'del', p.id, 'red') : ''}</div></form>`;
  } else if (sheet.k === 'del') { const p = party(sheet.id); h = `<h2>Delete ${esc(p.name)}?</h2><p class="sub">This removes ${people(size(p))} from the guest list and from any rooms. It cannot be undone.</p><div class="acts">${btn('Keep', 'guest', p.id, 'main')}${btn('Delete family', 'delyes', p.id, 'red')}</div>`; }
  el.innerHTML = x + h; el.scrollTop = top;
}
function drawRooms() {
  const bad = S.rooms.filter(r => mine(r.room) && sum(inRoom(r.room)) > cap(r.room)), f = {all: () => true, space: r => free(r) > 0, empty: r => !inRoom(r).length, over: r => sum(inRoom(r)) > cap(r)};
  seg('#rtabs', 'rtab', rtab, [['all', 'All'], ['space', 'Has space'], ['empty', 'Empty'], ['over', `Too full ${bad.length}`]]);
  $('#rlist').innerHTML = Object.keys(ZONES).map(t => { const l = S.rooms.filter(r => r.type === t && mine(r.room) && f[rtab](r.room)).map(r => r.room).sort(byRoom); return l.length ? `<h2>${t}<span>${l.reduce((s, r) => s + Math.max(0, free(r)), 0)} beds free</span></h2>${l.map(roomRow).join('')}` : ''; }).join('') || '<p class="empty">No rooms here.</p>';
}
/* Changes that ended where they began (done, then undone by the same person within half an hour) are folded away.
   Nothing is deleted. A line is only folded when every part of it was reversed by lines that are folded too. */
let showGone = false;
function undone(history) {
  const rows = [...history].reverse(), all = history.length < 500, now = {}, open = {}, mate = new Map(), hide = new Set();
  const who = h => h.editor.replace(/^.*</, ''), at = h => Date.parse(h.created_at.replace(' ', 'T') + 'Z');
  const parts = h => { /* [what changed, before, after] for each part of a line, or null if the line cannot be read */
    const l = h.details.replace(/^Undo\. /, '').split('; ').map(t => {
      let m = t.match(/^Rooms? ([\w, -]+?) (given to .+|set to no side)$/);
      if (m) return m[1].split(', ').map(r => { const k = 'room ' + r, was = k in now ? now[k] : all ? '' : null; now[k] = m[2] === 'set to no side' ? '' : m[2]; return [k, was, now[k]]; });
      m = t.match(/^(.+): (no room|Room .+|no side|.+’s side) → (no room|Room .+|no side|.+’s side)$/);
      if (m) return [[(/side$/.test(m[2]) ? 'side of ' : 'rooms of ') + m[1], m[2], m[3]]];
      m = t.match(/^(.+ ×\d+) → Room ([\w-]+)$/); if (m) return [[m[1] + ' in ' + m[2], 'out', 'in']];
      m = t.match(/^Room ([\w-]+) emptied \(([^,]+ ×\d+)\)$/); if (m) return [[m[2] + ' in ' + m[1], 'in', 'out']];
      return null;
    });
    return l.includes(null) ? null : l.flat();
  };
  for (const h of rows) for (const [i, [k, a, b]] of (parts(h) || []).entries()) {
    const s = open[k] ||= [], top = s[s.length - 1], me = {h, i, a, b}; if (!mate.has(h)) mate.set(h, []);
    if (top && a !== null && top.b === a && top.a === b && who(top.h) === who(h) && at(h) - at(top.h) < 18e5) { s.pop(); mate.get(h)[i] = top.h; mate.get(top.h)[top.i] = h; } else { s.push(me); mate.get(h)[i] = null; }
  }
  for (const [h, m] of mate) if (m.length && m.every(Boolean)) hide.add(h);
  for (let n = -1; n !== hide.size;) { n = hide.size; for (const h of [...hide]) if (!mate.get(h).every(x => hide.has(x))) hide.delete(h); }
  return new Set([...hide].map(h => h.id));
}
function drawHistory() {
  let day = ''; const D = h => new Date(h.created_at.replace(' ', 'T') + 'Z');
  const gone = undone(S.history), l = S.history.filter(h => showGone || !gone.has(h.id));
  $('#hlist').innerHTML = (gone.size ? `<button class="btn" data-a="gone">${showGone ? 'Hide' : 'Show'} ${gone.size} changes that were undone</button>` : '') + l.map(h => { const d = D(h), k = d.toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long'}), head = k !== day ? `<h2>${k}</h2>` : ''; day = k; return `${head}<div class="h ${gone.has(h.id) ? 'gone' : ''}">${esc(h.details)}<small>${esc(h.editor.replace(/ <.*/, ''))} at ${d.toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'})}</small></div>`; }).join('') || '<p class="empty">Changes will be listed here.</p>';
}
function render() {
  if (!S) return;
  if (mode?.k === 'place' && !party(mode.id) || mode?.k === 'room' && !inRoom(mode.from).length) mode = null;
  document.body.dataset.view = view; $$('#nav button').forEach(b => b.dataset.x === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (dirty.size && mode?.k !== 'share') flush();
  const who = S.parties.filter(ours), all = sizeOf(who), done = who.reduce((s, p) => s + size(p) - left(p), 0);
  $('#teams').innerHTML = [['', 'Everyone'], ...Object.entries(TEAM)].map(([v, t]) => `<button data-a="team" data-x="${v}" class="${cls(v)}" aria-pressed="${v === team}">${t}</button>`).join('');
  $('#count').textContent = `${done} of ${all} placed`; $('#bar').style.width = (all ? done / all * 100 : 0) + '%'; $('#undo').disabled = !undos.length && !dirty.size;
  const cats = [...new Set(S.parties.map(p => p.category))].sort(); $('#side').innerHTML = `<option value="">All groups</option>` + cats.map(c => `<option value="${esc(c)}" ${c === side ? 'selected' : ''}>${esc(sideName(c))}</option>`).join('');
  const over = S.rooms.filter(r => mine(r.room) && sum(inRoom(r.room)) > cap(r.room)), mixed = S.rooms.filter(r => mine(r.room) && wrongIn(r.room).length), none = S.parties.filter(p => !p.side).length, whole = '<button class="whole" data-a="fit">Whole map</button>';
  if (mode?.k === 'share') $('#zones').innerHTML = shareFills() + whole;
  else $('#zones').innerHTML = (S.rooms.some(r => !sideOf(r.room)) ? '<button class="do" data-a="share">Share out rooms</button>' : '') + (none ? `<button class="do" data-a="noside">Set side for ${none} ${none === 1 ? 'family' : 'families'}</button>` : '') + (mixed.length ? `<button class="warn" data-a="room" data-x="${mixed[0].room}">Wrong side in Room ${mixed[0].room}${mixed.length > 1 ? `, +${mixed.length - 1}` : ''}</button>` : '') + whole + (over.length ? `<button class="warn" data-a="room" data-x="${over[0].room}">Room ${over[0].room} too full${over.length > 1 ? `, +${over.length - 1}` : ''}</button>` : '') + Object.keys(ZONES).map(t => `<button style="--f:${TINT[t][0]}" data-a="zone" data-x="${esc(t)}">${esc(t)} ${S.rooms.filter(r => r.type === t && mine(r.room)).reduce((s, r) => s + Math.max(0, free(r.room)), 0)} free</button>`).join('');
  drawGuests(); drawDock(); drawSheet(); if (view === 'rooms') drawRooms(); if (view === 'history') drawHistory();
  applyView(); paintRooms();
  if ((sheet || mode) && !pushed) { pushed = true; history.pushState({}, ''); }
}
/* ---- sharing out rooms ---- */
const allRooms = f => S.rooms.filter(r => f(r.room, r)).map(r => r.room);
const matchable = () => allRooms(r => { const s = new Set(inRoom(r).map(a => party(a.party_id).side)); return !sideOf(r) && s.size === 1 && !s.has(''); });
/* the rooms of a type that still have no side, or every room of that type once all are shared out */
const ofType = z => { const l = allRooms((r, i) => i.type === z && !sideOf(r)); return l.length ? l : allRooms((r, i) => i.type === z); };
function shareFills() {
  const m = matchable().length;
  return (m ? `<button class="do" data-a="match">Match ${m} ${m === 1 ? 'room' : 'rooms'} to guests</button>` : '') + Object.keys(ZONES).map(z => { const l = ofType(z), all = allRooms((r, i) => i.type === z).length; return `<button class="kind" data-a="fill" data-x="${z}" aria-pressed="${l.every(r => mode.sel.has(r))}">${l.length === all ? 'All' : 'Other'} ${l.length} ${z}</button>`; }).join('');
}
const bedsIn = l => l.reduce((s, r) => s + info(r).capacity, 0);
function shareDock() {
  const sel = [...mode.sel], k = sel.length;
  const row = t => { const l = allRooms(r => sideOf(r) === t), beds = bedsIn(l), n = sizeOf(S.parties.filter(p => p.side === t)); return `${tag(t)}<span>${l.length} rooms, ${beds} beds, ${people(n)}</span><b class="${beds < n ? 'warn' : ''}">${beds < n ? `${n - beds} short` : `${beds - n} spare`}</b>`; };
  const un = allRooms(r => !sideOf(r)).length, ng = sizeOf(S.parties.filter(p => !p.side));
  return `<div class="share"><div class="top"><p>${k ? `<b>${k} ${k === 1 ? 'room' : 'rooms'}, ${bedsIn(sel)} beds picked</b><br>Now choose who gets ${k === 1 ? 'it' : 'them'}.` : mode.said ? `<b class="said">${esc(mode.said.msg)}</b>` : '<b>Pick rooms</b><br>Tap them, or drag across several.'}</p>${!k && mode.said?.canUndo ? btn('Undo', 'undo') : ''}${k ? btn('Clear', 'unpick') : btn('Done', 'cancel', '', 'main')}</div><div class="give">${Object.entries(TEAM).map(([v, t]) => `<button class="btn ${cls(v)} fill" data-a="give" data-x="${v}" ${k ? '' : 'disabled'}>${t}</button>`).join('')}<button class="btn" data-a="give" data-x="" ${sel.some(sideOf) ? '' : 'disabled'}>No side</button></div><div class="tally">${row('a')}${row('b')}</div>${un || ng ? `<p class="rest">${[un ? `${un} rooms with no side` : '', ng ? `${people(ng)} with no side` : ''].filter(Boolean).join(', ')}.</p>` : ''}</div>`;
}
addEventListener('popstate', () => { pushed = false; if (sheet || mode) { sheet = mode = null; render(); } });

/* ---- one handler for every button ---- */
const go = v => { view = v; };
const A = {
  view: x => { go(x); sheet = mode = null; }, search: () => { go('guests'); sheet = null; render(); $('#q').focus(); }, undo, menu: () => { sheet = {k: 'menu'}; mode = null; },
  signin: () => { location.reload(); },
  full: () => { sheet = null; document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.({navigationUI: 'hide'}).catch(() => {}); },
  team: x => { team = x; store.set('team', x); side = ''; if (mode?.k !== 'share') mode = null; if (sheet?.k !== 'edit') sheet = null; if (gtab === 'noside') gtab = 'need'; },
  share: () => { go('map'); sheet = null; mode = {k: 'share', sel: new Set()}; render(); if (innerWidth >= 900) show([0, 0, MW, MH]); else show(Object.values(ZONES)[0], .8); $('#zones').scrollLeft = 0; $('#toast').hidden = true; }, gone: () => { showGone = !showGone; }, unpick: () => { mode.sel.clear(); },
  give: x => {
    const l = [...mode.sel].filter(r => sideOf(r) !== x), n = l.length, odd = x ? l.filter(r => inRoom(r).some(a => party(a.party_id).side === otherSide(x))) : [];
    mode.sel.clear(); if (!n) return toast(`Already ${x ? `on ${the(TEAM[x])}` : 'with no side'}`);
    giveRooms(l.map(room => ({room, side: x})));
    toast(`${n === 1 ? `Room ${l[0]}` : `${n} rooms`} ${x ? `given to ${the(TEAM[x])}` : 'set to no side'}${odd.length ? `. ${odd.length === 1 ? `Room ${odd[0]} has` : `${odd.length} of them have`} ${OF[otherSide(x)]} guests.` : ''}`, true);
  }, noside: () => { go('guests'); sheet = mode = null; gtab = 'noside'; side = ''; q = $('#q').value = ''; },
  fill: x => { const l = ofType(x), off = l.every(r => mode.sel.has(r)); l.forEach(r => off ? mode.sel.delete(r) : mode.sel.add(r)); if (!off) show(ZONES[x], .8); }, match: () => { const l = matchable(); giveRooms(l.map(room => ({room, side: party(inRoom(room)[0].party_id).side}))); toast(`${l.length} rooms matched to their guests`, true); },
  roomside: x => { if (x !== sideOf(sheet.room)) { giveRooms([{room: sheet.room, side: x}]); toast(x ? `Room ${sheet.room} is for ${the(TEAM[x])}` : `Room ${sheet.room} has no side`, true); } },
  gside: x => { const [i, s] = x.split('|'); giveGuest(+i, s); }, cross: x => { mode.cross = x; placeIn(x); }, agree: () => { const {ch, msg} = sheet; sheet = null; agreed = true; change(ch, msg); },
  retake: x => { const s = party(mode.id).side; giveRooms([{room: x, side: s}]); placeIn(x); }, unsure: x => { mode.asked = x; placeIn(x); }, answer: s => { const r = sheet.room; giveGuest(mode.id, s); sheet = null; if (s === sideOf(r)) placeIn(r); else toast(`Room ${r} is for ${the(TEAM[sideOf(r)])}. Choose another room.`); },
  gtab: x => { gtab = x; q = $('#q').value = ''; }, rtab: x => { rtab = x; }, close: () => { sheet = null; }, closefull: () => { sheet = null; }, cancel: () => { sheet = mode = null; },
  guest: x => { sheet = {k: 'guest', id: +x}; }, room: x => { go('map'); mode = null; sheet = {k: 'room', room: x}; render(); showRoom(x); },
  place: x => { go('map'); sheet = null; mode = {k: 'place', id: +x}; }, put: x => placeIn(x), putg: x => { mode = {k: 'place', id: sheet.id}; if (left(party(sheet.id)) > free(x, party(sheet.id))) go('map'); placeIn(x); }, force: x => placeIn(x, true),
  add: x => { pick = ''; sheet = {k: 'pick', room: x}; }, addto: x => { const r = sheet.room; mode = {k: 'place', id: +x}; const f = free(r, party(x)); placeIn(r); if (f > 0 && !['clash', 'noside'].includes(sheet?.k)) { mode = null; sheet = {k: 'room', room: r}; } },
  less: x => { const r = sheet.room, n = countIn(x, r) - 1; change([{party_id: +x, room: r, count: n}], `${first(party(x))}: ${n} in Room ${r}`); }, moreP: x => { const r = sheet.room, n = countIn(x, r) + 1; change([{party_id: +x, room: r, count: n}], `${first(party(x))}: ${n} in Room ${r}`); },
  out: x => change([{party_id: +x, room: sheet.room, count: 0}], `${party(x).name} taken out of Room ${sheet.room}`), outfrom: x => { const [i, r] = x.split('|'); change([{party_id: +i, room: r, count: 0}], `${party(i).name} taken out of Room ${r}`); },
  move: x => { mode = {k: 'place', id: +x, from: sheet.room}; sheet = null; }, movefrom: x => { const [i, r] = x.split('|'); go('map'); mode = {k: 'place', id: +i, from: r}; sheet = null; },
  moveroom: x => { mode = {k: 'room', from: x}; sheet = null; }, empty: emptyRoom, swap: () => moveRoom(sheet.a, sheet.b, 'swap'), merge: () => moveRoom(sheet.a, sheet.b, 'merge'),
  edit: x => { sheet = {k: 'edit', id: +x || 0}; $('#sheet').innerHTML = ''; }, del: x => { sheet = {k: 'del', id: +x}; }, delyes: x => { const n = party(x).name; sheet = null; undos = []; send({action: 'deleteParty', id: +x}, () => toast(`${n} deleted`)); }, name: () => { sheet = {k: 'name'}; },
  csv: () => { sheet = null; location.href = '/api/export.csv'; },
  print: () => { sheet = null; $('#print').innerHTML = `<h1>${team ? TEAM[team] : 'Room list'}, ${new Date().toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric'})}</h1>` + Object.keys(ZONES).map(t => `<h2>${t}</h2><table>${S.rooms.filter(r => r.type === t && mine(r.room)).sort((a, b) => byRoom(a.room, b.room)).map(r => `<tr><td><b>${r.room}</b></td><td>${sideOf(r.room) ? TEAM[sideOf(r.room)] : 'No side'}</td><td>${inRoom(r.room).map(a => esc(party(a.party_id).name) + (a.count > 1 ? ` (${a.count})` : '')).join(', ') || 'Empty'}</td><td>${sum(inRoom(r.room))} of ${cap(r.room)}</td></tr>`).join('')}</table>`).join(''); render(); setTimeout(() => print(), 50); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || Date.now() < noClick && !e.target.closest('#sheet,#toast')) return; e.preventDefault(); A[b.dataset.a](b.dataset.x); render(); });
document.addEventListener('input', e => { if (e.target.id === 'q') { q = e.target.value; drawGuests(); } if (e.target.id === 'pick') { pick = e.target.value; const c = e.target.selectionStart; drawSheet(); $('#pick').focus(); try { $('#pick').setSelectionRange(c, c); } catch {} } });
$('#side').onchange = e => { side = e.target.value; render(); }; $('#sort').onchange = e => { sort = e.target.value; render(); };
document.addEventListener('submit', e => {
  if (!['nf', 'ef'].includes(e.target.id)) return;
  e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
  if (e.target.id === 'nf') { store.set('editorName', f.n.trim()); sheet = null; toast('Name saved'); return render(); }
  const id = sheet.id, p = id && party(id), n = +f.adults + +f.children;
  if (n < 1) return $('#eerr').textContent = 'A family needs at least one person.';
  if (p && n < sum(roomsOf(id))) return $('#eerr').textContent = `${sum(roomsOf(id))} of them already have rooms. Take someone out of a room first.`;
  sheet = id ? {k: 'guest', id} : null; undos = []; send({action: 'upsertParty', ...(id ? {id} : {}), ...f, adults: +f.adults, children: +f.children}, () => toast(`${f.name} saved`));
});
addEventListener('keydown', e => { if (e.key === 'Escape' && (sheet || mode)) { sheet = mode = null; render(); } if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.target.closest('input')) { e.preventDefault(); undo(); } });
setInterval(() => { if (!document.hidden && !drag && !pan) load(true); }, 8000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(true); });
