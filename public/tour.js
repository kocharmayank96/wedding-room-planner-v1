'use strict';
/* First-visit tutorial. The person practises on made-up guests: while it runs, S is swapped
   for practice data, saving is switched off and the real rooms are put back at the end. */
let tour = null;
const desk = () => innerWidth >= 900;
document.head.insertAdjacentHTML('beforeend', `<style>
#tour{position:fixed;inset:0;z-index:50;pointer-events:none}#tour .spot{position:absolute;border-radius:10px;box-shadow:0 0 0 3px var(--gold),0 0 0 200vmax #0c1e24b3}
#tour .say{position:absolute;left:12px;right:12px;margin:auto;max-width:440px;background:#fff;border-radius:12px;padding:16px;pointer-events:auto;box-shadow:0 6px 24px #0008}
#tourh{outline:0}#tour h2{font-size:21px;line-height:1.25;margin:0 0 4px}#tour p{font-size:17px;line-height:1.4}#tour ul{margin:10px 0 0;padding-left:20px;font-size:17px;line-height:1.4}#tour li{margin-top:7px}
#tour .foot{display:flex;align-items:center;gap:8px;margin-top:12px}#tour .foot span{flex:1;color:var(--muted);font-size:15px}
#tour.page{background:#0c1e24b3;pointer-events:auto;display:grid;place-items:center;padding:16px;overflow:auto}#tour.page .say{position:static;width:100%;padding:22px}#tour.page .spot{display:none}#tour.page h2{font-size:25px}#tour.page .foot{flex-wrap:wrap;margin-top:18px}
body.touring #toast{display:none!important}body.touring header{background:#6b4300}</style>`);

const STEPS = [
  {card: true, h: 'Learn this in one minute', t: 'You will practise with made-up guests. Nothing you do here changes the real rooms.', go: 'Start', skip: 'Skip for now'},
  {h: 'Choose your side', t: 'Guests and rooms are split between the two sides. Tap Bride’s side to see only theirs.', at: () => '#teams [data-x=b]', set: () => { view = 'map'; mode = sheet = null; team = ''; }, done: () => team === 'b'},
  {h: 'Pick a family', t: () => desk() ? 'Press Place next to the Rao family.' : 'These families still need a room. Tap the Rao family.', at: () => desk() ? '#glist [data-a=place][data-x="1"]' : '.tray [data-x="1"]', set: () => { view = 'map'; mode = sheet = null; team = 'b'; undos = []; S.allocations = S.allocations.filter(a => a.party_id !== 1); index(); }, done: () => mode?.k === 'place'},
  {h: 'Choose a room', t: 'Rooms with a gold edge are for this side and have enough beds. Tap one, or tap a suggestion at the bottom.', at: () => '#wrap', also: '#dock .tray', top: true, set: () => { if (!desk()) show(ZONES.Villa, 1.1); }, done: () => left(party(1)) < size(party(1)), lost: () => !mode && !roomsOf(1).length},
  {h: 'Made a mistake?', t: 'The family is in the room. Now tap the Undo arrow to take that back.', at: () => '#undo', set: () => { mode = sheet = null; }, done: () => !roomsOf(1).length},
  {h: 'See who is in a room', t: 'Filled dots are taken beds. Empty dots are free beds. A round pink label is the bride’s side, a square blue one is the groom’s side. Tap Room 103.', at: () => '.rm[data-room="103"]', set: () => { mode = sheet = null; show(ZONES.Villa, 1.4); }, done: () => sheet?.k === 'room'},
  {h: 'Change a room', t: 'Here you can add guests, move them to another room, or take them out.', at: () => '#sheet', look: true, go: 'Next', lost: () => sheet?.k !== 'room'},
  {h: 'Find a guest', t: 'Tap Guests to see everyone.', at: () => '#nav [data-x=guests]', set: () => { mode = sheet = null; }, skipIf: desk, done: () => view === 'guests'},
  {h: 'The guest list', t: 'Search by name at the top. Tap a name to see the phone number, call, or edit details.', at: () => '#guests', look: true, set: () => { mode = sheet = null; if (!desk()) view = 'guests'; }, go: 'Next', low: true},
  {card: true, h: 'You are ready', t: 'Next you will see the real rooms. Every change there is saved straight away, and Undo works the same way.', tips: () => [desk() ? 'You can also drag a family from the list onto a room.' : 'You can also drag a family up onto a room.', 'Choose your side at the top, so you only see your own guests and rooms.', 'To move a whole room, press and hold it, then drag it to another room.', desk() ? 'Scroll on the map to zoom.' : 'Pinch the map to zoom. Names appear when you are close.', 'To change the map, the rooms or the blocks, open ⋯.', 'To see this again, open ⋯ and choose How this works.'], go: 'Go to the real rooms'},
];
const find = s => s && document.querySelector(s);

function startTour() {
  if (tour || pending || !S) return;
  epoch++; /* any refresh already on its way is ignored */
  if (dirty.size) return flush();
  tour = {n: 0, S, undos, side, team};
  const p = (id, name, category, adults, children, coming_from, side) => ({id, name, side, category, adults, children, phone: '', coming_from, notes: ''});
  S = {...S, version: -1, history: [], venue: SAMPLE.venue, rooms: SAMPLE.rooms, parties: [p(1, 'Rao family', 'Family', 3, 1, 'Chennai', 'b'), p(2, 'Mehta family', 'College friends', 2, 0, 'London', 'a'), p(3, 'Leela', 'School friends', 1, 0, 'Dublin', 'b'), p(4, 'Asha and Vikram', 'College friends', 2, 0, 'Bengaluru', 'a'), p(5, 'Iyer family', 'Family', 4, 1, 'Madurai', 'b')], allocations: [{party_id: 4, room: '51', count: 2}, {party_id: 5, room: '103', count: 5}]};
  undos = []; side = team = ''; mode = sheet = null; view = 'map'; index();
  document.body.classList.add('touring'); $('header h1').textContent = 'Practice, nothing is saved';
  document.body.insertAdjacentHTML('beforeend', '<div id="tour"><div class="spot"></div><div class="say" role="dialog" aria-labelledby="tourh"></div></div>');
  $('header h1').textContent = 'Practice, nothing is saved'; render(); step(0); follow();
}
function endTour() {
  const t = tour; tour = null; store.set('tourDone', '1'); $('#tour').remove();
  document.body.classList.remove('touring'); 
  S = t.S; undos = t.undos; side = t.side; team = t.team; store.set('team', team); mode = sheet = null; view = 'map'; q = $('#q').value = ''; gtab = 'need'; index();
  V.s = 0; render(); load(true);
}
function step(n) {
  while (STEPS[n]?.skipIf?.()) n++;
  if (!STEPS[n]) return endTour();
  tour.n = n; const s = STEPS[n], say = $('#tour .say'), all = STEPS.filter(x => !x.card && !x.skipIf?.());
  if (s.set) { s.set(); tour.quiet = true; render(); tour.quiet = false; }
  $('#tour').className = s.card ? 'page' : '';
  say.innerHTML = `<h2 id="tourh" tabindex="-1">${s.h}</h2><p>${typeof s.t === 'function' ? s.t() : s.t}</p>${s.tips ? `<ul>${s.tips().map(x => `<li>${x}</li>`).join('')}</ul>` : ''}<div class="foot">${s.card ? '' : `<span>${all.indexOf(s) + 1} of ${all.length}</span><button class="btn text" data-tour="end">Skip</button>`}${s.go ? `<button class="btn main" data-tour="next">${s.go}</button>` : ''}${s.skip ? `<button class="btn" data-tour="end">${s.skip}</button>` : ''}</div>`;
  $('#tourh').focus({preventScroll: true});
}
function check() {
  const s = STEPS[tour.n];
  if (s.done?.()) setTimeout(() => { if (tour && STEPS[tour.n] === s) step(tour.n + 1); }, 250);
  else if (s.lost?.()) step(tour.n - 1);
}
function follow() { /* keeps the highlight on its target while the map or panel moves */
  if (!tour) return;
  const s = STEPS[tour.n], el = !s.card && find(s.at());
  if (el) {
    const say = $('#tour .say'), sp = $('#tour .spot'), H = innerHeight, h = say.offsetHeight; let r = el.getBoundingClientRect(), {top, bottom, left: l, right} = r;
    const b = find(s.also)?.getBoundingClientRect(); if (b?.height) { bottom = Math.max(bottom, b.bottom); }
    l = Math.max(3, l - 4); right = Math.min(innerWidth - 3, right + 4); top = Math.max(3, top - 4); bottom = Math.min(H - 3, bottom + 4);
    Object.assign(sp.style, {left: l + 'px', top: top + 'px', width: right - l + 'px', height: bottom - top + 'px'});
    const y = s.top ? 8 : s.low ? H - h - 12 : bottom + h + 16 < H ? bottom + 12 : top - h - 12 > 0 ? top - h - 12 : 8;
    say.style.top = y + 'px';
  }
  requestAnimationFrame(follow);
}
/* Only the highlighted thing (and the tutorial itself) can be pressed. */
for (const type of ['pointerdown', 'click', 'keydown', 'wheel']) addEventListener(type, e => {
  if (!tour) return;
  const t = e.target.closest?.('[data-tour]');
  if (type === 'click' && t) { e.stopPropagation(); t.dataset.tour === 'end' ? endTour() : step(tour.n + 1); return; }
  if (type === 'keydown') { if (e.key === 'Escape') { e.stopPropagation(); endTour(); } return; }
  const s = STEPS[tour.n];
  if (e.target.closest?.('#tour') || !s.card && !s.look && e.target.closest?.([s.at(), s.also].filter(Boolean).join())) return;
  e.stopPropagation(); if (e.cancelable) e.preventDefault();
}, {capture: true, passive: false});

const render0 = render, load0 = load, send0 = send;
render = function () {
  render0();
  const m = sheet?.k === 'menu' && $('#sheet .menu'); if (m && !m.querySelector('[data-a=tour]')) m.insertAdjacentHTML('afterbegin', '<button data-a="tour">How this works</button>');
  if (tour) { if (!tour.quiet && $('#tour')) check(); } else if (S && !store.get('tourDone')) setTimeout(() => { if (!store.get('tourDone')) startTour(); }, 0);
};
load = quiet => tour ? Promise.resolve() : load0(quiet);
send = (body, after) => tour ? Promise.resolve() : send0(body, after);
A.tour = () => { sheet = null; startTour(); };
if (S) render();

/* ---- steps for room blocks and check-in ---- */
function patchTour() {
  const at = h => STEPS.findIndex(s => s.h === h), B = () => plan(1).blocks, home = () => { mode = sheet = null; };
  const give = () => { if (!B().length) S.plans.push({party_id: 1, blocks: ['b1'], mate: '', status: '', since: ''}); S.plans = S.plans.map(x => x.party_id === 1 ? {...x, status: ''} : x); S.allocations = S.allocations.filter(a => a.party_id !== 1); index(); };
  const readyAll = () => { S.ready = [...new Set([...S.ready, '101', '102', '104'])]; index(); };
  STEPS[at('Pick a family')].done = () => mode?.k === 'block';
  STEPS[at('Pick a family')].set = () => { view = 'map'; home(); team = 'b'; undos = []; S.plans = S.plans.filter(x => x.party_id !== 1); S.allocations = S.allocations.filter(a => a.party_id !== 1); index(); };
  Object.assign(STEPS[at('Choose a room')], {h: 'Choose a block', t: 'Each colour is a block of similar rooms. The family can get any room in it when they arrive. Tap Villas 101–104 below.', at: () => '#dock [data-a=toblock][data-x=b1]', also: null, set: () => { if (!desk()) show(ZONES.Villa, 1.1); setTimeout(() => $('#dock [data-x=b1]')?.scrollIntoView({inline: 'center', block: 'nearest'}), 60); }, done: () => B().length > 0, lost: () => !mode && !B().length});
  Object.assign(STEPS[at('Made a mistake?')], {t: 'The family now has a block. Tap the Undo arrow to take that back.', done: () => !B().length});
  const add = [
    {h: 'Or fix one exact room', t: 'For a grandparent, you may want one particular room. Tap Fixed room, and you could then tap that room.', at: () => '#dock [data-a=fixmode]', set: () => { view = 'map'; team = 'b'; sheet = null; mode = {k: 'block', ids: [3]}; }, done: () => mode?.k === 'place'},
    {h: 'On the day: open Check-in', t: 'Use this screen when guests start to arrive.', at: () => '#nav [data-x=checkin]', set: () => { home(); give(); ctab = 'guests'; }, done: () => view === 'checkin'},
    {h: 'Mark a room as ready', t: 'When the hotel says a room is vacated, tap it. Tap Room 101.', at: () => '#clist [data-x="101"]', set: () => { home(); view = 'checkin'; ctab = 'crooms'; S.ready = []; index(); }, done: () => ix.ready.has('101')},
    {h: 'A family arrives', t: 'Tap Arrived next to the Rao family.', at: () => '#clist [data-a=arrived][data-x="1"]', set: () => { home(); view = 'checkin'; ctab = 'guests'; cq = $('#cq').value = ''; give(); readyAll(); }, done: () => sheet?.k === 'arrive'},
    {h: 'Take the suggested room', t: 'The best ready room in their block is at the top. Tap it to check them in.', at: () => '#sheet .fit.best', done: () => isIn(party(1)), lost: () => sheet?.k !== 'arrive' && !isIn(party(1))},
    {h: 'Or choose any other room', t: 'Now Leela arrives. Tap Choose another room.', at: () => '#sheet [data-a=other]', set: () => { mode = null; view = 'checkin'; S.plans = S.plans.filter(x => x.party_id !== 3); S.plans.push({party_id: 3, blocks: ['b2'], mate: '', status: '', since: ''}); S.allocations = S.allocations.filter(a => a.party_id !== 3); S.ready = [...new Set([...S.ready, '201'])]; index(); sheet = {k: 'arrive', id: 3}; }, done: () => mode?.k === 'arrive', lost: () => !sheet && !mode},
    {h: 'You can always overrule it', t: 'Tap any room. If it is full, not ready or outside the block, the app warns you but still lets you go ahead. Undo works here too.', at: () => '#wrap', also: '#dock', top: true, look: true, go: 'Next'}
  ];
  STEPS.splice(at('Find a guest'), 0, ...add);
  STEPS[0].h = 'Learn this in two minutes';
  const end1 = endTour;
  endTour = function () { ctab = 'guests'; picks = null; end1(); $('#toast').hidden = true; };
  if (tour && tour.n === 0) step(0); else if (S) render();
}
patchTour();
