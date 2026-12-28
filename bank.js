'use strict';
// Test bazasi: 100 tacha savoldan har bir o'quvchiga tasodifiy to'plam (masalan, 25 ta) tanlash.
//  - har bir o'quvchiga savol turlari va ballari nisbati BIR XIL tushadi (20 ta variantli + 5 ta yozma kabi), faqat savollarning o'zi har xil
//  - sessiyada kam tushgan savollar birinchi navbatda beriladi: yonma-yon o'tirganlarda takror kam, barcha savollar bo'yicha statistika yig'iladi
//  - o'qish matni (reading) savollari bo'linmaydi: guruh butunligicha tushadi
const crypto = require('crypto');
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(0, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// pages: [[idx], [idx, idx], ...] — asl tartibda; used: Map(idx → shu sessiyada necha marta tushgan)
function draw(items, pages, n, used = new Map()) {
  const total = pages.reduce((t, p) => t + p.length, 0);
  if (!n || total <= n) return pages.slice();
  const strata = new Map();
  for (const pg of pages) {
    const key = pg.length > 1 ? 'matn|' + pg.length : `${items[pg[0]].kind || 'choice'}|${items[pg[0]].points}`;
    if (!strata.has(key)) strata.set(key, []);
    strata.get(key).push(pg);
  }
  const use = pg => pg.reduce((t, i) => t + (used.get(i) || 0), 0) / pg.length;
  const list = [...strata.values()].map(p => {
    const size = p[0].length, want = n * p.length * size / total / size; // shu guruhdan nechta sahifa kerak
    return { size, take: Math.floor(want), rest: want % 1, queue: shuffle(p.slice()).sort((a, b) => use(a) - use(b)) };
  });
  let left = n - list.reduce((t, s) => t + s.take * s.size, 0);
  for (const s of list.slice().sort((a, b) => b.rest - a.rest)) if (s.rest > 0 && s.size <= left && s.take < s.queue.length) { s.take++; left -= s.size; }
  for (let moved = true; left > 0 && moved;) { // yaxlitlashdan ortib qolgan joylar
    moved = false;
    for (const s of list) if (s.size <= left && s.take < s.queue.length) { s.take++; left -= s.size; moved = true; }
  }
  const pick = new Set(list.flatMap(s => s.queue.slice(0, s.take)));
  return pages.filter(p => pick.has(p));
}
// jonli dars: hamma bitta savolni ko'radi — bazadan bir marta tanlanadi (o'qish matni o'z savollari bilan birga)
function drawItems(items, pages, n, passageOf) {
  const out = []; let last = null;
  for (const pg of draw(items, pages, n)) {
    const ps = passageOf(pg[0]);
    if (ps && ps !== last) out.push({ ...ps, count: pg.length });
    last = ps; pg.forEach(i => out.push(items[i]));
  }
  return out;
}
module.exports = { draw, drawItems, shuffle };
