'use strict';
/* The made-up venue used by the tutorial. */
const SAMPLE = (() => {
  const rooms = [], blocks = [];
  const add = (name, list, type, sleeps, extra, x, y, cols, w, h) => { const l = list.split(' '); blocks.push({id: 'b' + (blocks.length + 1), name, rooms: l}); l.forEach((room, i) => rooms.push({room, type, sleeps, extra, side: type === 'Villa' ? 'b' : 'a', x: x + (i % cols) * (w + 4), y: y + Math.floor(i / cols) * (h + 4), w, h})); };
  add('Villas 101–104', '101 102 103 104', 'Villa', 5, 0, 860, 660, 2, 92, 70);
  add('Villas 201–204', '201 202 203 204', 'Villa', 5, 0, 1080, 660, 2, 92, 70);
  add('Tower 301–308', '301 302 303 304 305 306 307 308', 'Deluxe', 4, 1, 480, 660, 4, 82, 70);
  add('Garden 51–56', '51 52 53 54 55 56', 'Garden', 3, 0, 860, 500, 3, 72, 56);
  add('Garden 61–68', '61 62 63 64 65 66 67 68', 'Garden', 3, 0, 1120, 380, 2, 72, 56);
  const place = (name, x, y, w, h, kind = '') => ({name, x, y, w, h, kind});
  return {blocks, rooms: rooms.map(r => ({room: r.room, type: r.type, capacity: r.sleeps, extra: r.extra, side: r.side})),
    venue: {rev: 'sample', name: 'Practice', sides: {a: 'Groom', b: 'Bride'}, cc: '', w: 1500, h: 960, image: '', rooms,
      places: [place('Main lawn', 60, 60, 460, 280, 'lawn'), place('Banquet hall', 60, 380, 340, 220), place('Reception', 560, 60, 260, 150), place('Pool', 560, 260, 240, 200, 'pool'), place('Restaurant', 860, 60, 260, 200), place('Car park', 60, 660, 360, 150, 'park'), place('Spa', 1160, 60, 200, 120), place('Sea view lawn', 60, 850, 1360, 80, 'lawn')]}};
})();
