'use strict';
/* Setting up: 1 names, 2 rooms, 3 map, 4 guests. The same screens are used later to change things.
   D is the draft. Each group of rooms g has a box on the map; its rooms fill that box in rows. */
let D = null, stepNow = 1, pickd = null, drawing = null, zoom = 1, table = null, cols = {}, headed = true, only = false, base = null, busy = false;
const setupEl = $('#setup'), uid = () => 'b' + Math.random().toString(36).slice(2, 9);
const STEP = ['', 'Names', 'Rooms', 'Map', 'Guests'];

function openSetup(d, at = 1) {
  if (D) return;
  base = d; const v = d.venue; pickd = drawing = table = null; stepNow = at; only = at === 4;
  if (!v) D = {name: '', sides: {a: 'Groom', b: 'Bride'}, cc: '', w: 1600, h: 1000, image: '', places: [], groups: [{id: uid(), name: '', rooms: '', type: '', sleeps: 2, extra: 0}], cells: new Map(), auto: true, fresh: true};
  else {
    const by = new Map(v.rooms.map(r => [r.room, r])), inBlock = new Set(d.blocks.flatMap(b => b.rooms)), rest = v.rooms.filter(r => !inBlock.has(r.room)).map(r => r.room);
    const g = (id, name, l) => { const r = l.map(x => by.get(x)).filter(Boolean); return {id, name, rooms: writeRooms(l), type: r[0].type, sleeps: r[0].sleeps, extra: r[0].extra, mixed: r.some(x => x.type !== r[0].type || x.sleeps !== r[0].sleeps || x.extra !== r[0].extra), rows: new Set(r.map(x => x.y)).size, box: hull(r)}; };
    D = {name: v.name, sides: {...v.sides}, cc: v.cc, w: v.w, h: v.h, image: v.image, places: v.places.map(p => ({...p})), old: by, cells: new Map(v.rooms.map(r => [r.room, {x: r.x, y: r.y, w: r.w, h: r.h}])),
      groups: [...d.blocks.map(b => g(b.id, b.name, b.rooms)), ...(rest.length ? [{...g(uid(), 'Other rooms', rest), loose: true}] : [])]};
  }
  $('#gate').hidden = true; $('#app').hidden = true; setupEl.hidden = false; drawSetup();
}
function closeSetup() { D = null; setupEl.hidden = true; setupEl.innerHTML = ''; $('#app').hidden = false; V.s = 0; load(); if (S) { applyView(); render(); } }
const hull = l => { const x = Math.min(...l.map(r => r.x)), y = Math.min(...l.map(r => r.y)); return {x, y, w: Math.max(...l.map(r => r.x + r.w)) - x, h: Math.max(...l.map(r => r.y + r.h)) - y}; };
const roomsIn = g => readRooms(g.rooms);

/* ---- laying rooms out ---- */
function fill(g) {
  const l = roomsIn(g), R = Math.min(l.length, Math.max(1, g.rows || 1)), C = Math.ceil(l.length / R), gap = Math.min(4, g.box.w / C / 8, g.box.h / R / 8), w = (g.box.w - gap * (C - 1)) / C, h = (g.box.h - gap * (R - 1)) / R;
  l.forEach((r, i) => { let c = g.down ? Math.floor(i / R) : i % C, k = g.down ? i % R : Math.floor(i / C); if (g.flipX) c = C - 1 - c; if (g.flipY) k = R - 1 - k; D.cells.set(r, {x: g.box.x + c * (w + gap), y: g.box.y + k * (h + gap), w, h}); });
}
/* with no picture: groups side by side, each under its name */
function arrange() {
  D.places = D.places.filter(p => p.kind !== 'label'); D.w = 1200; let x = 40, y = 40, row = 0;
  for (const g of D.groups) {
    const n = roomsIn(g).length; if (!n) continue; const C = Math.min(n, n > 12 ? 6 : 4); g.rows = Math.ceil(n / C); const w = C * 88 - 4, h = g.rows * 70 - 4;
    if (x > 40 && x + w > D.w - 40) { x = 40; y += row + 70; row = 0; }
    D.places.push({name: g.name || g.type || 'Rooms', kind: 'label', x, y, w: Math.max(w, 160), h: 28}); g.box = {x, y: y + 34, w, h}; fill(g); x += Math.max(w, 160) + 50; row = Math.max(row, h + 34);
  }
  D.h = Math.max(500, y + row + 40); D.auto = true;
}
/* ---- checking ---- */
function problem(upto) {
  if (upto >= 1) { if (!D.name.trim()) return [1, 'Give your planner a name.']; if (!D.sides.a.trim() || !D.sides.b.trim() || D.sides.a.trim() === D.sides.b.trim()) return [1, 'Give the two sides different names.']; }
  if (upto >= 2) {
    const seen = new Map(); if (!D.groups.length) return [2, 'Add at least one group of rooms.'];
    for (const g of D.groups) {
      const l = roomsIn(g), n = g.name.trim() || 'A group'; if (!g.name.trim()) return [2, 'Every group of rooms needs a name.']; if (!l.length) return [2, `${n} has no room numbers.`];
      for (const r of l) { if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,7}$/.test(r)) return [2, `"${r}" in ${n} cannot be a room number. Use up to 8 letters, digits or dashes.`]; const k = r.toLowerCase(); if (seen.has(k)) return [2, `Room ${r} is in both ${seen.get(k)} and ${n}.`]; seen.set(k, n); }
      if (!(g.sleeps >= 1 && g.sleeps <= 30)) return [2, `Say how many people a room in ${n} sleeps.`];
    }
    if (seen.size > 600) return [2, 'That is more than 600 rooms.'];
  }
  if (upto >= 3) for (const g of D.groups) if (roomsIn(g).some(r => !D.cells.has(r))) return [3, `Draw where ${g.name} goes on the map, or press Arrange for me.`];
  return null;
}
function goStep(n) {
  const p = n > stepNow ? problem(Math.min(n - 1, 2)) : null; if (p) { stepNow = p[0]; return drawSetup(p[1]); }
  if (n === 3) {
    /* new room numbers in a group that is already on the map: fill its box again */
    for (const g of D.groups) if (g.box && roomsIn(g).some(r => !D.cells.has(r))) fill(g);
    const has = new Set(D.groups.flatMap(roomsIn)); for (const r of [...D.cells.keys()]) if (!has.has(r)) D.cells.delete(r);
    if (!D.image && D.auto) arrange(); zoom = 0; pickd = drawing = null; const next = D.groups.findIndex(g => !g.box); if (next >= 0) pickGroup(next);
  }
  stepNow = n; drawSetup();
}
async function saveVenue(then) {
  const p = problem(3); if (p) { stepNow = p[0]; return drawSetup(p[1]); }
  const rooms = D.groups.flatMap(g => roomsIn(g).map(room => { const o = g.mixed && D.old?.get(room), c = D.cells.get(room); return {room, type: (o ? o.type : g.type.trim()) || 'Room', sleeps: o ? o.sleeps : +g.sleeps, extra: o ? o.extra : g.extra ? 1 : 0, ...c}; }));
  const venue = {name: D.name, sides: D.sides, cc: D.cc, w: D.w, h: D.h, image: D.image, places: D.places, rooms}, blocks = D.groups.filter(g => !g.loose).map(g => ({id: g.id, name: g.name.trim(), rooms: roomsIn(g)}));
  const d = await post({action: 'saveVenue', venue, blocks}); if (d) then(d);
}
async function post(body) {
  if (busy) return; busy = true;
  try { const {ok, status, d} = await api('/api/action', {...body, base_version: base.version}); if (ok) return base = d; if (status === 409) { const s = await api('/api/state'); if (s.ok) base = s.d; } drawSetup(status === 409 ? 'Someone else made a change at the same moment. Press save again.' : d.error || 'That was not saved. Please try again.'); }
  catch { drawSetup('That was not saved. Check your connection and try again.'); } finally { busy = false; }
}

/* ---- drawing the screens ---- */
const fld = (l, k, v, a = '') => `<label>${l}<input data-k="${k}" value="${esc(v)}" ${a}></label>`, sb = (t, s, x = '', c = '') => `<button type="button" class="btn ${c}" data-s="${s}" data-x="${esc(x)}">${t}</button>`;
function drawSetup(err = '') {
  const old = setupEl.querySelector('.sbody')?.scrollTop || 0, same = setupEl.dataset.step === String(stepNow); setupEl.dataset.step = stepNow;
  const body = [null, stepNames, stepRooms, stepMap, stepGuests][stepNow]();
  setupEl.innerHTML = `<div class="shead"><h1>${only ? 'Import guests' : D.fresh ? 'Set up your planner' : 'Venue, rooms and map'}</h1>${base.venue ? sb('Close', 'close') : ''}</div>${only ? '' : `<ol class="steps">${[1, 2, 3, ...(D.fresh ? [4] : [])].map(n => `<li><button data-s="step" data-x="${n}" ${n === 4 && !base.venue ? 'disabled' : ''} ${n === stepNow ? 'aria-current="step"' : ''}>${n}. ${STEP[n]}</button></li>`).join('')}</ol>`}<p class="serr" role="alert" ${err ? '' : 'hidden'}>${esc(err)}</p>${body}`;
  const b = setupEl.querySelector('.sbody'); if (b && same) b.scrollTop = old; if (stepNow === 3) drawPlan();
}
const stepNames = () => `<div class="sbody"><div class="scol">${fld('Name of this planner', 'name', D.name, 'placeholder="Priya and Sam’s wedding" maxlength="50"')}
  <h2>The two sides</h2><p>Guests and rooms can belong to one of two sides. Use Groom and Bride, or two names.</p><div class="row">${fld('Side 1', 'side.a', D.sides.a, 'maxlength="20"')}${fld('Side 2', 'side.b', D.sides.b, 'maxlength="20"')}</div>
  <h2>Phone numbers</h2>${fld('Country code for numbers saved without one', 'cc', D.cc, 'inputmode="numeric" placeholder="91 for India, 44 for the UK" maxlength="6"')}<p>This makes the WhatsApp button work.</p>
  </div></div><div class="sfoot">${sb('Next: rooms', 'step', 2, 'main')}</div>`;
const stepRooms = () => `<div class="sbody"><div class="scol"><p>Add one group for each set of similar rooms, such as a row or a floor. A guest can be promised a group, and get any room in it when they arrive.</p>
  ${D.groups.map((g, i) => `<fieldset class="grp"><legend>Group ${i + 1}</legend>${fld('Name', `g.${i}.name`, g.name, 'placeholder="Garden row" maxlength="40"')}${fld('Room numbers', `g.${i}.rooms`, g.rooms, 'placeholder="101-108, 110"')}<small class="cnt" id="cnt${i}">${countText(g)}</small><div class="row">${fld('Room type', `g.${i}.type`, g.type, 'placeholder="Deluxe" maxlength="30"')}${fld('Sleeps', `g.${i}.sleeps`, g.sleeps, 'type="number" inputmode="numeric" min="1" max="30"')}</div>
    <label class="chk"><input type="checkbox" data-k="g.${i}.extra" ${g.extra ? 'checked' : ''}> Fits one more if there is a child</label>${g.mixed ? '<p class="warn">These rooms are of different types. Changing the type, sleeps or child setting here sets it for all of them.</p>' : ''}${D.groups.length > 1 ? sb('Remove group', 'gdel', i, 'text') : ''}</fieldset>`).join('')}
  <div class="acts">${sb('Add another group', 'gadd')}<label class="btn">Use a spreadsheet<input type="file" id="rfile" accept=".csv,.tsv,.txt,.xlsx" hidden></label></div><p>The spreadsheet needs the headings Room, Type, Sleeps and Block, with one room on each line.</p></div></div>
  <div class="sfoot">${sb('Back', 'step', 1)}${sb('Next: map', 'step', 3, 'main')}</div>`;
const countText = g => { const l = roomsIn(g); return l.length ? `${l.length} ${l.length === 1 ? 'room' : 'rooms'}: ${esc(l.slice(0, 6).join(', '))}${l.length > 6 ? ' …' : ''}` : 'A dash makes a range, and commas separate rooms.'; };
function stepMap() {
  const g = pickd?.g, p = pickd?.p, chip = (gr, i) => `<button class="gchip ${roomsIn(gr).every(r => D.cells.has(r)) ? 'ok' : ''}" data-s="gpick" data-x="${i}" aria-pressed="${g === gr}">${esc(gr.name)}</button>`;
  const help = drawing ? (drawing.g ? `Drag a box over the map where <b>${esc(drawing.g.name)}</b> is.` : 'Drag a box where the label goes.') : g && pickd.room ? `Room <b>${esc(pickd.room)}</b>. Drag it to move it, or drag its corner.` : g ? `<b>${esc(g.name)}</b>. Drag to move it, or drag its corner.` : p ? `<b>${esc(p.name)}</b>. Drag to move it, or drag its corner.` : 'Tap a group below, or tap something on the map.';
  return `<div class="smap"><div class="mbar"><label class="btn">${D.image ? 'Change picture' : 'Add a picture of the map'}<input type="file" id="pfile" accept="image/*" hidden></label>${D.image ? sb('Remove picture', 'pdel') : sb('Arrange for me', 'auto')}${sb('Add a label', 'label')}${sb('−', 'zoom', .8)}${sb('+', 'zoom', 1.25)}</div>
  <div id="ed" class="${drawing ? 'draw' : ''}"><div id="edin"><div id="edmap"></div></div></div>
  <div class="mdock"><p>${help}</p><div class="acts">${drawing ? sb('Stop drawing', 'undraw') : g && pickd.room ? sb('Select the whole group', 'whole') : g ? `${sb('−', 'rows', -1)}<span class="rowsn">${g.rows || 1} ${(g.rows || 1) === 1 ? 'row' : 'rows'}</span>${sb('+', 'rows', 1)}${sb('Flip ↔', 'flip', 'flipX')}${sb('Flip ↕', 'flip', 'flipY')}${sb(g.down ? 'Number across' : 'Number down', 'flip', 'down')}${sb('Draw again', 'redraw')}` : p ? sb('Rename', 'lname') + sb('Remove', 'ldel', '', 'red') : ''}</div><div class="gchips">${D.groups.map(chip).join('')}</div></div></div>
  <div class="sfoot">${sb('Back', 'step', 2)}${sb(D.fresh ? 'Save and add guests' : 'Save', 'save', '', 'main')}</div>`;
}
function stepGuests() {
  const res = table && toGuests(headed ? table.slice(1) : table, cols, base.venue.sides, base.parties.map(p => p.name)), wide = table ? Math.max(...table.map(r => r.length)) : 0;
  return `<div class="sbody"><div class="scol">${table ? `<h2>Check the columns</h2><label class="chk"><input type="checkbox" id="headed" ${headed ? 'checked' : ''}> The first line is headings</label><div class="cmap">${FIELDS.map(([k, l]) => `<label>${l}<select data-c="${k}"><option value="-1">Not in the list</option>${Array.from({length: wide}, (_, i) => `<option value="${i}" ${cols[k] === i ? 'selected' : ''}>${esc((headed && table[0][i]) || `Column ${i + 1}`)}</option>`).join('')}</select></label>`).join('')}</div><p>Adults are 1 if the list does not say. Do not count children as adults.</p>
    <h2>${res.guests.length} ${res.guests.length === 1 ? 'family' : 'families'}, ${people(sizeOf(res.guests))}</h2>${res.skipped.length ? `<details class="skip"><summary>${res.skipped.length} left out</summary><ul>${res.skipped.slice(0, 100).map(s => `<li>${esc(s)}</li>`).join('')}</ul></details>` : ''}
    <div class="prev"><table><tr><th>Name<th>Side<th>Group<th>Adults<th>Children<th>Phone</tr>${res.guests.slice(0, 8).map(g => `<tr><td>${esc(g.name)}<td>${esc(g.side ? base.venue.sides[g.side] : '')}<td>${esc(g.category)}<td>${g.adults}<td>${g.children}<td>${esc(g.phone)}</tr>`).join('')}</table></div>${res.guests.length > 8 ? `<p>And ${res.guests.length - 8} more.</p>` : ''}`
    : `<p>Bring your guest list from a spreadsheet, or skip this and add families one by one later.</p><div class="acts"><label class="btn main">Choose a file<input type="file" id="gfile" accept=".csv,.tsv,.txt,.xlsx" hidden></label>${sb('Download a template', 'tpl')}</div><p>Excel (.xlsx) and .csv files work. From Google Sheets, use File, then Download.</p>
    <label>Or paste rows copied from a spreadsheet<textarea id="paste" rows="7" placeholder="Name, Side, Group, Adults, Children, Phone"></textarea></label><div class="acts">${sb('Use pasted rows', 'paste')}</div>`}</div></div>
  <div class="sfoot">${table ? sb('Choose another list', 'retable') + sb(`Add ${res.guests.length} ${res.guests.length === 1 ? 'family' : 'families'}`, 'import', '', 'main') : sb(only ? 'Cancel' : 'Skip for now', 'close')}</div>`;
}
function useTable(rows) {
  if (!rows.length) return drawSetup('There is nothing in that list.');
  cols = guessColumns(rows[0]); headed = cols.name !== undefined; if (!headed) cols = rows[0].length > 1 ? {name: 0} : {name: 0}; for (const [k] of FIELDS) cols[k] ??= -1; table = rows; drawSetup();
}
/* one room on each line: Room, Type, Sleeps, Block, and optionally Extra child */
function useRooms(rows) {
  const h = rows[0].map(c => c.toLowerCase()), col = re => h.findIndex(c => re.test(c)), r = col(/^room( ?(no|number|name)?\.?)?$/), t = col(/type|categor/), s = col(/sleep|capacity|beds|max/), b = col(/block|group|row|floor|area|wing/), x = col(/extra|child/);
  if (r < 0) return drawSetup('The first line needs a heading called Room.');
  const by = new Map(); for (const q of rows.slice(1)) { if (!q[r]) continue; const type = (t >= 0 && q[t]) || 'Room', sleeps = parseInt(q[s]) || 2, extra = x >= 0 && /^(y|1|true)/i.test(q[x] || '') ? 1 : 0, k = (b >= 0 && q[b]) || type; if (!by.has(k)) by.set(k, {id: uid(), name: k.slice(0, 40), type, sleeps, extra, l: [], old: []}); const g = by.get(k); g.l.push(q[r]); if (g.type !== type || g.sleeps !== sleeps || g.extra !== extra) g.odd = true; }
  if (!by.size) return drawSetup('There are no rooms in that list.');
  const odd = [...by.values()].filter(g => g.odd).map(g => g.name), was = new Map(D.groups.map(g => [g.name, g]));
  D.groups = [...by.values()].map(({l, odd, old, ...g}) => { const w = was.get(g.name), rooms = writeRooms(l); return {...g, rooms, ...(w ? {id: w.id, box: w.box, rows: w.rows} : {})}; });
  drawSetup(odd.length ? `Rooms in ${odd.join(', ')} differ in type or sleeps, so the first one was used for all of them. Split them into separate blocks if that is wrong.` : '');
}

/* ---- the map editor ---- */
function pickGroup(i) { const g = D.groups[i]; pickd = {g}; drawing = roomsIn(g).every(r => D.cells.has(r)) ? null : {g}; }
function frame() { return pickd?.room ? D.cells.get(pickd.room) : pickd?.g ? pickd.g.box : pickd?.p; }
function drawPlan() {
  const ed = $('#ed'), m = $('#edmap'); if (!m) return; const L = ed.dataset; if (!zoom) zoom = Math.min(1.5, (ed.clientWidth - 2) / D.w);
  $('#edin').style.cssText = `width:${D.w * zoom}px;height:${D.h * zoom}px`; m.style.cssText = `width:${D.w}px;height:${D.h}px;transform:scale(${zoom})`;
  const f = drawing ? null : frame(), types = [...new Set(D.groups.map(g => g.type))];
  m.innerHTML = (D.image ? `<img src="${D.preview || '/api/plan?v=' + D.image}" alt="" draggable="false">` : '') + D.places.map((p, i) => `<div class="poi ${p.kind}" data-p="${i}" style="${box([p.x, p.y, p.w, p.h])}">${esc(p.name)}</div>`).join('')
    + D.groups.map((g, i) => roomsIn(g).filter(r => D.cells.has(r)).map(r => { const c = D.cells.get(r), t = TYPECOL[types.indexOf(g.type) % TYPECOL.length]; return `<div class="er ${pickd?.g === g ? 'on' : ''}" data-g="${i}" data-r="${esc(r)}" style="${box([c.x, c.y, c.w, c.h])};--f:${t[0]};--p:${t[1]};font-size:${Math.min(c.w / Math.max(2, r.length) * 1.3, c.h * .6, 26)}px">${esc(r)}</div>`; }).join('')).join('')
    + (f ? `<div class="fr" style="${box([f.x, f.y, f.w, f.h])};--z:${1 / zoom}"><i></i></div>` : '') + '<div class="nb" hidden></div>';
}
let grab = null;
setupEl.addEventListener('pointerdown', e => {
  const ed = e.target.closest('#ed'); if (!ed || e.button) return;
  const at = q => { const b = $('#edmap').getBoundingClientRect(); return [Math.max(0, Math.min(D.w, (q.clientX - b.left) / zoom)), Math.max(0, Math.min(D.h, (q.clientY - b.top) / zoom))]; };
  const [x, y] = at(e), fr = e.target.closest('.fr');
  if (drawing) grab = {k: 'draw', x, y, at}; else if (fr) grab = {k: e.target.tagName === 'I' ? 'size' : 'move', x, y, at, was: {...frame()}, far: false}; else { grab = {k: 'tap', cx: e.clientX, cy: e.clientY, el: e.target}; return; }
  e.preventDefault(); ed.setPointerCapture(e.pointerId);
});
setupEl.addEventListener('pointermove', e => {
  if (!grab || grab.k === 'tap') return; const [x, y] = grab.at(e), nb = $('#edmap .nb');
  if (grab.k === 'draw') { grab.b = {x: Math.min(x, grab.x), y: Math.min(y, grab.y), w: Math.abs(x - grab.x), h: Math.abs(y - grab.y)}; nb.hidden = false; nb.style.cssText = box([grab.b.x, grab.b.y, grab.b.w, grab.b.h]); return; }
  const f = frame(), w = grab.was, dx = x - grab.x, dy = y - grab.y; if (Math.hypot(dx, dy) * zoom > 4) grab.far = true; if (!grab.far) return;
  if (grab.k === 'move') { f.x = Math.max(0, Math.min(D.w - w.w, w.x + dx)); f.y = Math.max(0, Math.min(D.h - w.h, w.y + dy)); } else { f.w = Math.max(14, Math.min(D.w - w.x, w.w + dx)); f.h = Math.max(14, Math.min(D.h - w.y, w.h + dy)); }
  if (pickd.g && !pickd.room) { if (grab.k === 'move' && !grab.cells) grab.cells = roomsIn(pickd.g).map(r => [r, {...D.cells.get(r)}]); /* moving keeps rooms that were placed by hand */
    if (grab.k === 'move') for (const [r, c] of grab.cells) D.cells.set(r, {...c, x: c.x + f.x - w.x, y: c.y + f.y - w.y}); else fill(pickd.g); }
  D.auto = false; drawPlan();
});
const letGo = e => {
  const g = grab; grab = null; if (!g || !D) return;
  if (g.k === 'draw') {
    if (!g.b || g.b.w < 14 || g.b.h < 14) return drawPlan(); D.auto = false;
    if (drawing.g) { const q = drawing.g, n = roomsIn(q).length; q.box = g.b; q.rows = Math.max(1, Math.min(n, Math.round(Math.sqrt(n * g.b.h / g.b.w * 1.3)))); fill(q); drawing = null; pickd = {g: q}; }
    else { const p = {name: drawing.name, kind: '', ...g.b}; D.places.push(p); drawing = null; pickd = {p}; }
    return drawSetup();
  }
  if (g.k === 'move' && !g.far && pickd.g) { /* a tap inside the selected group picks one room */
    const el = document.elementsFromPoint(e.clientX, e.clientY).find(n => n.dataset?.r); if (el) { pickd = {g: D.groups[+el.dataset.g], room: el.dataset.r}; return drawSetup(); } }
  if (g.k === 'tap' && e.type === 'pointerup' && Math.hypot(e.clientX - g.cx, e.clientY - g.cy) < 8) { const d = g.el.dataset; pickd = d.g !== undefined ? {g: D.groups[+d.g]} : d.p !== undefined ? {p: D.places[+d.p]} : null; return drawSetup(); }
  if (pickd?.room) pickd.g.box = hull(roomsIn(pickd.g).map(r => D.cells.get(r)));
};
setupEl.addEventListener('pointerup', letGo); setupEl.addEventListener('pointercancel', letGo);
/* a big photo is made smaller on this device before it is sent */
async function usePicture(file) {
  let bmp; try { bmp = await createImageBitmap(file); } catch { return drawSetup('That picture could not be opened. Use a JPG or PNG. If your map is a PDF, take a screenshot of it.'); }
  const c = document.createElement('canvas'); let blob, k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  for (let i = 0; i < 8; i++, k *= .85) { c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height); blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .85)); if (blob.size < 1.5e6) break; }
  try {
    const r = await fetch('/api/plan', {method: 'POST', headers: {'content-type': 'image/jpeg'}, body: blob}), d = await r.json(); if (!r.ok) return drawSetup(d.error);
    const H = Math.min(12000, Math.round(1600 * bmp.height / bmp.width)), first = !D.image, sx = 1600 / D.w, sy = H / D.h; if (D.preview) URL.revokeObjectURL(D.preview); D.preview = URL.createObjectURL(blob);
    if (first && D.auto) { D.cells.clear(); D.places = D.places.filter(p => p.kind !== 'label'); for (const g of D.groups) g.box = null; }
    else { const sc = b => { b.x *= sx; b.w *= sx; b.y *= sy; b.h *= sy; }; D.cells.forEach(sc); D.places.forEach(sc); for (const g of D.groups) if (g.box) sc(g.box); }
    D.image = d.id; D.w = 1600; D.h = H; D.auto = false; zoom = 0; pickd = drawing = null; const n = D.groups.findIndex(g => !g.box); if (n >= 0) pickGroup(n); drawSetup();
  } catch { drawSetup('The picture was not sent. Check your connection and try again.'); }
}

const B = {
  step: x => goStep(+x), close: closeSetup,
  gadd: () => { const l = D.groups[D.groups.length - 1]; D.groups.push({id: uid(), name: '', rooms: '', type: l?.type || '', sleeps: l?.sleeps || 2, extra: l?.extra || 0}); drawSetup(); setupEl.querySelector(`[data-k="g.${D.groups.length - 1}.name"]`).focus(); },
  gdel: x => { D.groups.splice(+x, 1); drawSetup(); },
  gpick: x => { pickGroup(+x); drawSetup(); const f = frame(); if (f) $('#ed').scrollTo({left: (f.x + f.w / 2) * zoom - $('#ed').clientWidth / 2, top: (f.y + f.h / 2) * zoom - $('#ed').clientHeight / 2}); },
  undraw: () => { drawing = null; if (pickd?.g && !pickd.g.box) pickd = null; drawSetup(); }, redraw: () => { drawing = {g: pickd.g}; drawSetup(); }, whole: () => { pickd = {g: pickd.g}; drawSetup(); },
  rows: x => { const g = pickd.g; g.rows = Math.max(1, Math.min(roomsIn(g).length, (g.rows || 1) + +x)); D.auto = false; fill(g); drawSetup(); }, flip: x => { pickd.g[x] = !pickd.g[x]; D.auto = false; fill(pickd.g); drawSetup(); },
  zoom: x => { const ed = $('#ed'), cx = (ed.scrollLeft + ed.clientWidth / 2) / zoom, cy = (ed.scrollTop + ed.clientHeight / 2) / zoom; zoom = Math.max(.15, Math.min(4, zoom * x)); drawPlan(); ed.scrollTo(cx * zoom - ed.clientWidth / 2, cy * zoom - ed.clientHeight / 2); },
  auto: () => { arrange(); zoom = 0; pickd = drawing = null; drawSetup(); }, pdel: () => { D.image = ''; if (D.preview) URL.revokeObjectURL(D.preview); D.preview = ''; drawSetup(); },
  label: () => { const n = prompt('What should the label say? For example: Pool'); if (n?.trim()) { pickd = null; drawing = {name: n.trim().slice(0, 40)}; drawSetup(); } },
  lname: () => { const n = prompt('What should the label say?', pickd.p.name); if (n?.trim()) { pickd.p.name = n.trim().slice(0, 40); drawSetup(); } }, ldel: () => { D.places = D.places.filter(p => p !== pickd.p); pickd = null; drawSetup(); },
  save: () => saveVenue(() => { if (D.fresh) { D.fresh = 2; stepNow = 4; only = true; drawSetup(); } else { closeSetup(); toast('Venue saved'); } }),
  paste: () => useTable(readTable($('#paste').value)), retable: () => { table = null; drawSetup(); },
  import: async () => { const {guests} = toGuests(headed ? table.slice(1) : table, cols, base.venue.sides, base.parties.map(p => p.name)); if (!guests.length) return drawSetup('There are no guests to add. Check which column holds the names.'); if (await post({action: 'importGuests', guests})) { closeSetup(); toast(`${guests.length} ${guests.length === 1 ? 'family' : 'families'} added`); } },
  tpl: () => { const {a, b} = base.venue.sides, u = URL.createObjectURL(new Blob([`\ufeffName,Side,Group,Adults,Children,Phone,Coming from,Notes\r\nRao family,${b},Family,2,1,+91 00000 00000,Chennai,\r\nSam Lee,${a},College friends,1,0,,London,Arrives late\r\n`], {type: 'text/csv'})), l = Object.assign(document.createElement('a'), {href: u, download: 'guest-list-template.csv'}); l.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
};
setupEl.addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b && !b.disabled && !busy) B[b.dataset.s](b.dataset.x); });
setupEl.addEventListener('input', e => {
  const k = e.target.dataset.k; if (!k) return; const v = e.target.type === 'checkbox' ? +e.target.checked : e.target.value, p = k.split('.');
  if (p[0] === 'g') { const g = D.groups[+p[1]]; g[p[2]] = p[2] === 'sleeps' ? parseInt(v) || 0 : v; if (p[2] === 'rooms') $('#cnt' + p[1]).innerHTML = countText(g); else if (p[2] !== 'name') g.mixed = false; } else if (p[0] === 'side') D.sides[p[1]] = v; else D[k] = v;
});
setupEl.addEventListener('change', async e => {
  const t = e.target, f = t.files?.[0]; if (t.id === 'headed') { headed = t.checked; return drawSetup(); } if (t.dataset.c) { cols[t.dataset.c] = +t.value; return drawSetup(); } if (!f) return;
  if (t.id === 'pfile') return usePicture(f);
  let rows; try { rows = await readFile(f); } catch { return drawSetup('That file could not be read. Save it as .csv and try again.'); } t.id === 'rfile' ? rows.length ? useRooms(rows) : drawSetup('There is nothing in that list.') : useTable(rows);
});
A.venue = () => { sheet = mode = null; openSetup(S); }; A.import = () => { sheet = mode = null; openSetup(S, 4); };
A.logout = async () => { sheet = null; await fetch('/api/logout', {method: 'POST'}).catch(() => {}); location.reload(); };
const load1 = load; load = quiet => D ? Promise.resolve() : load1(quiet);
load();
