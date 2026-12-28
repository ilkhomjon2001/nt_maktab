'use strict';
// Jonli dars uchun o'yin rejimlari (imtihonda ishlatilmaydi).
//  classic  — Klassik: tez va to'g'ri javob = ko'proq ball, reyting
//  teams    — Jamoalar bellashuvi: o'quvchilar 2–4 jamoaga bo'linadi, jamoa bali = a'zolarning o'rtacha bali (adolatli)
//  race     — Raketa poygasi: har bir o'quvchining raketasi ballga qarab marraga yaqinlashadi
//  treasure — Xazina ovi: to'g'ri javob bergan o'quvchi sandiq tanlaydi (tilla, x2, o'g'irlash, bo'sh...), g'olib — eng ko'p tilla
// Hisobotdagi ball (to'g'ri javoblar) o'yin turiga bog'liq emas — o'yin faqat sinfdagi bellashuv uchun.
const TYPES = ['classic', 'teams', 'race', 'treasure'];
const TEAMS = [{ name: 'Bordo', color: '#8c1d40' }, { name: 'Oltin', color: '#d4920f' }, { name: 'Moviy', color: '#2563eb' }, { name: 'Yashil', color: '#2e7d4f' }];

function parse(raw) {
  let g = raw;
  if (typeof raw === 'string') try { g = JSON.parse(raw); } catch { g = null; }
  if (!g || typeof g !== 'object') g = {};
  const type = TYPES.includes(g.type) ? g.type : 'classic';
  return { type, teams: type === 'teams' ? Math.min(4, Math.max(2, parseInt(g.teams) || 2)) : 0 };
}
function assignTeam(s) { // eng kam a'zoli jamoaga
  if (s.game.type !== 'teams') return null;
  const n = Array(s.game.teams).fill(0);
  for (const p of s.parts.values()) if (p.team != null && p.team < n.length) n[p.team]++;
  return n.indexOf(Math.min(...n));
}
const value = (s, p) => s.game.type === 'treasure' ? p.gold : p.score;
const ranking = s => [...s.parts.values()].sort((a, b) => value(s, b) - value(s, a) || a.id - b.id);
const maxScore = s => s.items.reduce((t, it) => t + (it.type === 'question' && (it.kind || 'choice') !== 'poll' ? it.points || 0 : 0), 0);
function teamStats(s) {
  if (s.game.type !== 'teams') return null;
  const t = TEAMS.slice(0, s.game.teams).map((x, i) => ({ i, name: x.name, color: x.color, members: 0, total: 0, prevTotal: 0 }));
  for (const p of s.parts.values()) { const e = t[p.team]; if (!e) continue; e.members++; e.total += p.score; e.prevTotal += p.prev ?? p.score; }
  for (const e of t) { e.avg = e.members ? Math.round(e.total / e.members) : 0; e.prevAvg = e.members ? Math.round(e.prevTotal / e.members) : 0; delete e.prevTotal; }
  return [...t].sort((a, b) => b.avg - a.avg || b.total - a.total);
}
// Ketma-ket to'g'ri javoblar: so'rov va ustoz baholashini kutayotgan javoblar seriyani buzmaydi
function streakStep(p, it, a) {
  if ((it.kind || 'choice') === 'poll' || (a && a.status === 'pending')) return;
  p.streak = a && a.correct ? (p.streak || 0) + 1 : 0;
}
function beforeReveal(s) {
  ranking(s).forEach((p, i) => { p.prevRank = i + 1; p.prev = value(s, p); });
}
function afterReveal(s, it, am) {
  s.feed = [];
  for (const p of s.parts.values()) {
    const a = am.get(p.id);
    streakStep(p, it, a);
    p.chest = null;
    if (s.game.type === 'treasure' && a && a.status !== 'pending' && (a.score ?? (a.correct ? 1 : 0)) >= 0.5) p.chest = { state: 'pick' };
  }
  ranking(s).forEach((p, i) => { p.delta = (p.prevRank || i + 1) - (i + 1); });
}

// ---------- Xazina ovi: sandiqlar ----------
const OUTCOMES = [
  { kind: 'gold', w: 30, amt: [10, 15, 20] }, { kind: 'gold', w: 22, amt: [25, 30, 40] }, { kind: 'double', w: 12 },
  { kind: 'steal', w: 13 }, { kind: 'jackpot', w: 5, amt: [75] }, { kind: 'empty', w: 9 }, { kind: 'lose', w: 9 },
];
const pickW = (arr, r) => { let x = r() * arr.reduce((t, o) => t + o.w, 0); for (const o of arr) if ((x -= o.w) < 0) return o; return arr[0]; };
function openChest(s, p, pick, r = Math.random) {
  if (!p.chest || p.chest.state !== 'pick') return null;
  const o = pickW(OUTCOMES, r), res = { state: 'open', pick: Math.max(0, Math.min(2, parseInt(pick) || 0)), kind: o.kind, amount: 0 };
  if (o.amt) { res.amount = o.amt[Math.floor(r() * o.amt.length)]; p.gold += res.amount; }
  else if (o.kind === 'double') { res.amount = Math.max(p.gold, 20); p.gold += res.amount; }
  else if (o.kind === 'lose') { res.amount = Math.round(p.gold * 0.25); if (!res.amount) res.kind = 'empty'; p.gold -= res.amount; }
  else if (o.kind === 'steal') {
    // eng boy uchtadan biri tanlanadi — yetakchilarga "xavf" bo'ladi
    const rich = [...s.parts.values()].filter(x => x !== p && x.gold > 0).sort((a, b) => b.gold - a.gold).slice(0, 3);
    if (!rich.length) { res.kind = 'gold'; res.amount = 20; p.gold += 20; }
    else { const t = rich[Math.floor(r() * rich.length)]; res.amount = Math.min(t.gold, Math.max(5, Math.round(t.gold * 0.25))); t.gold -= res.amount; p.gold += res.amount; res.target = t.name; res.targetId = t.id; }
  }
  p.chest = res;
  (s.feed = s.feed || []).unshift({ name: p.name, kind: res.kind, amount: res.amount, target: res.target || null });
  s.feed.length = Math.min(s.feed.length, 8);
  return res;
}
// keyingi savolga o'tilganda tanlanmay qolgan sandiqlar avtomatik ochiladi (o'quvchi tillasiz qolmasin)
function resolveChests(s) { const changed = []; for (const p of s.parts.values()) if (p.chest && p.chest.state === 'pick') { openChest(s, p, Math.floor(Math.random() * 3)); changed.push(p); } return changed; }

// ---------- holat (ustoz va o'quvchi ekrani uchun) ----------
function teacherGame(s) {
  const g = { type: s.game.type, teams: teamStats(s), maxScore: maxScore(s), feed: s.feed || [] };
  if (s.game.type === 'teams') g.teamDefs = TEAMS.slice(0, s.game.teams);
  return g;
}
function teacherPart(s, p) { return { team: p.team, gold: p.gold || 0, streak: p.streak || 0, prev: p.prev ?? value(s, p), delta: p.delta || 0, chest: p.chest ? p.chest.state : null }; }
function studentGame(s, p) {
  const g = { type: s.game.type, streak: p.streak || 0 }, rk = ranking(s);
  g.rank = rk.indexOf(p) + 1; g.count = rk.length; g.delta = p.delta || 0;
  if (s.game.type === 'teams' && TEAMS[p.team]) { g.team = { i: p.team, ...TEAMS[p.team] }; const ts = teamStats(s); g.teamRank = ts.findIndex(t => t.i === p.team) + 1; g.teams = ts; }
  if (s.game.type === 'race') { const mx = maxScore(s) || 1; g.progress = Math.min(1, p.score / mx); g.prevProgress = Math.min(1, (p.prev ?? p.score) / mx); }
  if (s.game.type === 'treasure') { g.gold = p.gold || 0; if (p.chest) g.chest = p.chest; }
  if (s.status === 'ended') g.top = rk.slice(0, 5).map(x => ({ name: x.name, value: value(s, x) }));
  return g;
}
// server qayta yonganda seriyalarni javoblardan qayta hisoblash
function rebuildStreaks(s, revealed) {
  for (const p of s.parts.values()) p.streak = 0;
  s.items.forEach((it, idx) => {
    if (it.type !== 'question' || !revealed(idx)) return;
    const am = s.answers.get(idx) || new Map();
    for (const p of s.parts.values()) streakStep(p, it, am.get(p.id));
  });
}
module.exports = { TYPES, TEAMS, parse, assignTeam, value, ranking, maxScore, teamStats, beforeReveal, afterReveal, openChest, resolveChests, teacherGame, teacherPart, studentGame, rebuildStreaks };
