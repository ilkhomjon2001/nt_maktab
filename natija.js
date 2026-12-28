'use strict';
// Natijalar sahifasi (choraklik dashboard): sahifa va baholar faqat kirish kodi bilan beriladi.
// Ota sahifa (dashboard HTML) data/natija/dashboard.html da turadi — public/ ichida EMAS, kodsiz hech kim ola olmaydi.
// Ichidagi <script id="c2-royxat"> — o'quvchilar ro'yxati va davr nomi; platformadagi YAKUNIY imtihon natijalari shu ro'yxatga
// moslanib, <script id="c2-natija"> ichiga har ochilganda yangidan yoziladi. Moslanmagan ism hech kimga yozilmaydi — administratorga ko'rsatiladi.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');

const lev = (a, b) => {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0))); prev = cur; }
  return prev[b.length];
};
const nrm = w => w.toLowerCase().replace(/[ʻʼ'`’‘]/g, '').replace(/kh/g, 'x').replace(/dj/g, 'j').replace(/h/g, 'x').replace(/(.)\1+/g, '$1');
const words = s => (String(s).replace(/[ʻʼ'`’‘]/g, '').match(/\p{L}+/gu) || []);
const tok = (a, b) => {
  if (a === b) return 0;
  if (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a))) return 1;
  const d = lev(a, b); return d <= Math.max(1, Math.floor(Math.min(a.length, b.length) / 4)) ? d : null;
};
function score(name, st) { // imtihonda yozilgan ism ↔ ro'yxatdagi «Familiya Ism …»: qancha kichik — shuncha yaqin, null — boshqa odam
  const [S, N] = st.t; if (!N) return null;
  let E = words(name).filter(w => w.length >= 3 && !/^(sinf|sinfi)$/i.test(w)).map(nrm); E = E.concat(E.slice(0, -1).map((w, i) => w + E[i + 1]));
  let best = null;
  E.forEach((a, i) => E.forEach((b, j) => { if (i === j) return; const x = tok(a, S); if (x === null) return; const y = tok(b, N); if (y !== null && (best === null || x + y < best)) best = x + y; }));
  if (best === null && E.length === 1) { const d = Math.min(lev(E[0], S + N), lev(E[0], N + S)); if (d <= 2) best = d + 1; }
  return best;
}
function gradesOf(title) { // "… 8-9-sinf", "Grade_8-9_Senior" → [8, 9]
  const m = /(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?\s*-?\s*sinf/i.exec(title) || /grade[\s_]*(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?/i.exec(title);
  if (!m) return []; const a = +m[1], b = +(m[2] || m[1]); return a <= b && b <= 11 ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a];
}
function matcher(list, manual) {
  const S = list.map(r => ({ id: r[0], name: r[1], sinf: r[2], g: parseInt(r[2], 10), t: words(r[1]).slice(0, 2).map(nrm) })), byId = new Map(S.map(s => [s.id, s]));
  return (raw, grades) => {
    const name = String(raw).replace(/\s*\(\d+\)\s*$/, '').replace(/\s+/g, ' ').trim(), key = name.toLowerCase();
    if (key in manual) return byId.get(manual[key]) || null;
    const pool = grades.length ? S.filter(s => grades.includes(s.g)) : S;
    const c = pool.map(s => ({ s, d: s.name.toLowerCase() === key ? -1 : score(name, s) })).filter(x => x.d !== null).sort((a, b) => a.d - b.d);
    if (!c.length) return null;
    let top = c.filter(x => x.d === c[0].d);
    const k = /(?:^|\s)(\d{1,2})\s*-?\s*([a-g])\b/i.exec(name); if (top.length > 1 && k) top = top.filter(x => x.s.sinf === k[1] + '-' + k[2].toUpperCase());
    return top.length === 1 ? top[0].s : null; // ikki bola bir xil mos kelsa — taxmin qilinmaydi
  };
}

const COL = { ingliz: 'ingliz', matematika: 'matematika', informatika: 'informatika', onatili: 'ona_tili' };
const isAI = t => /sun[ʻʼ'`’‘]?iy intellekt|\bAI\b/i.test(t);

module.exports = function createNatija(db, h) { // h: {send, fail, readBody, ROOT, SY, sessionSubject, finality, qsOf, kindOf, hashPw}
  const FILE = path.join(h.ROOT, 'data', 'natija', 'dashboard.html');
  const get = (k, d) => { const r = db.prepare('SELECT value FROM sync_state WHERE key=?').get('natija_' + k); if (!r) return d; try { return JSON.parse(r.value); } catch { return d; } };
  const set = (k, v) => { db.prepare('INSERT INTO sync_state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('natija_' + k, JSON.stringify(v)); cache = null; };
  let cache = null, page = null;
  function load() { // {html, davr, list} yoki null
    let st; try { st = fs.statSync(FILE); } catch { return null; }
    if (page && page.at === st.mtimeMs) return page;
    const html = fs.readFileSync(FILE, 'utf8'), m = /<script type="application\/json" id="c2-royxat">([\s\S]*?)<\/script>/.exec(html);
    if (!m) return null;
    const j = JSON.parse(m[1]); cache = null; return page = { at: st.mtimeMs, html, davr: j.davr, list: j.list };
  }
  // ustoz hali qaror qilmagan savollarni vaqtincha chiqarish: faqat shu savollardagina tekshiruv qolgan bo'lsa natija chiqadi; ustoz tugatgach — to'liq ball
  function fin(sid, f, skip) {
    if (f.final || !skip.size || f.unchecked) return { ...f, skip: new Set() };
    const q = [...skip].map(Number).filter(Number.isInteger), ph = q.map(() => '?').join(',') || '-1';
    const left = db.prepare(`SELECT (SELECT COUNT(*) FROM key_review WHERE session_id=? AND state='new' AND item_index NOT IN (${ph})) + (SELECT COUNT(*) FROM answers WHERE session_id=? AND status='pending' AND item_index NOT IN (${ph})) AS n`).get(sid, ...q, sid, ...q).n;
    return left ? { ...f, skip: new Set() } : { ...f, final: true, skip: new Set(q), part: q.length };
  }
  function compute() {
    const pg = load(); if (!pg) return null;
    if (cache && Date.now() - cache.at < 20e3) return cache.v;
    const skipQ = get('chiqar', {}), over = get('sessiya', {}), fan = get('fan', {}), find = matcher(pg.list, get('ism', {})), rows = new Map(), sessions = [], unknown = [];
    for (const s of db.prepare("SELECT id,title,items,quiz_id,owner_id,started_at,mode FROM sessions WHERE ended_at IS NOT NULL AND davr=? ORDER BY id").all(pg.davr)) {
      const subject = fan[s.id] || h.sessionSubject(s), col = COL[subject], f = fin(s.id, h.finality(s.id), new Set(skipQ[s.id] || [])), skip = f.skip, items = JSON.parse(s.items), grades = gradesOf(s.title);
      const qs = items.map((it, i) => ({ it, i })).filter(x => x.it.type === 'question' && h.kindOf(x.it) !== 'poll' && !skip.has(x.i));
      const A = new Map(); for (const a of db.prepare('SELECT participant_id AS pid,item_index AS idx,points FROM answers WHERE session_id=?').all(s.id)) { if (skip.has(a.idx)) continue; const x = A.get(a.pid) || { n: 0, p: 0 }; x.n++; x.p += a.points || 0; A.set(a.pid, x); }
      const P = db.prepare('SELECT id,name,qs FROM participants WHERE session_id=? ORDER BY id').all(s.id).filter(p => A.has(p.id)).map(p => {
        const q = h.qsOf(p.qs), my = q ? new Set(q.flat()) : null, mine = my ? qs.filter(x => my.has(x.i)) : qs, max = mine.reduce((t, x) => t + (x.it.points || 0), 0), a = A.get(p.id);
        return { name: p.name, n: a.n, of: mine.length, pct: max ? Math.min(100, Math.round(a.p / max * 100)) : null };
      });
      const share = P.map(p => p.of ? p.n / p.of : 0).sort((a, b) => a - b), half = P.length && share[share.length >> 1] < 0.5;
      const why = !col ? "fani aniqlanmadi" : s.mode !== 'exam' ? 'jonli dars' : isAI(s.title) ? "AI fani — Informatikaga qo'shilmaydi" : !P.length ? "javob yo'q" : half ? "oxiriga yetmagan (ko'pchilik yarmiga ham javob bermagan)" : '';
      const on = over[s.id] === undefined ? !why : !!over[s.id] && !!col && !!P.length;
      const info = { id: s.id, title: s.title, subject, at: s.started_at, count: P.length, on, why, final: !!f.final, ungraded: f.ungraded || 0, doubt: f.doubt || 0, unchecked: !!f.unchecked, unknown: 0, chiqarilgan: f.part ? [...skip].map(i => i + 1) : [] };
      sessions.push(info); if (!on) continue;
      for (const p of P) {
        const st = find(p.name, grades);
        if (!st) { info.unknown++; unknown.push({ name: p.name.replace(/\s*\(\d+\)\s*$/, ''), test: s.title, pct: f.final ? p.pct : null, grades }); continue; }
        if (!f.final || p.pct === null) continue; // faqat yakuniy natija chiqadi
        const r = rows.get(st.id) || { id: st.id, oquvchi: st.name, sinf: st.sinf }; rows.set(st.id, r);
        if (col === 'informatika') { const t = r._t || (r._t = { s: 0, n: 0 }); t.s += p.pct; t.n++; r[col] = Math.round(t.s / t.n * 10) / 10; } // informatika: qayta topshirgan bo'lsa — urinishlar o'rtachasi
        else r[col] = Math.max(r[col] ?? 0, p.pct); // boshqa fanlar: qayta topshirgan bo'lsa — yaxshisi
      }
    }
    const tq = get('tashqi', {}), ids = new Map(pg.list.map(r => [r[0], r])); // platformadan tashqari (Excel) natijalar: faqat platformada shu fandan bahosi yo'q bo'lsa qo'yiladi
    for (const [col, m] of Object.entries(tq)) for (const [id, pct] of Object.entries(m)) {
      const st = ids.get(Number(id)); if (!st || pct === null) continue;
      const r = rows.get(st[0]) || { id: st[0], oquvchi: st[1], sinf: st[2] }; rows.set(st[0], r); if (r[col] == null) r[col] = pct;
    }
    const out = [...rows.values()].map(({ _t, ...r }) => {
      const o = { id: r.id, oquvchi: r.oquvchi, sinf: r.sinf, ingliz: null, matematika: null, informatika: null, ona_tili: null, ...r }, v = Object.values(COL).map(c => o[c]).filter(x => x !== null);
      return { ...o, ortacha: Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10, q: [] };
    }).sort((a, b) => a.id - b.id);
    const v = { davr: pg.davr, rows: out, sessions, unknown, tashqi: Object.keys(tq).filter(k => Object.keys(tq[k]).length) };
    cache = { at: Date.now(), v }; return v;
  }
  // --- kirish: kod → {html, kalit}; kalit 12 soat amal qiladi, kod almashsa — darhol bekor
  const sign = exp => { const k = get('kod'); return exp + '.' + crypto.createHmac('sha256', k.hash + k.salt).update(String(exp)).digest('hex'); };
  const keyOk = t => { const k = get('kod'), exp = Number(String(t).split('.')[0]); if (!k || !(exp > Date.now())) return false; const a = Buffer.from(sign(exp)), b = Buffer.from(String(t)); return a.length === b.length && crypto.timingSafeEqual(a, b); };
  const clean = c => String(c || '').trim();
  const codeOk = c => { const k = get('kod'); return !!k && crypto.timingSafeEqual(Buffer.from(h.hashPw(c, k.salt), 'hex'), Buffer.from(k.hash, 'hex')); };
  const fails = new Map(), CORS = { 'Access-Control-Allow-Origin': '*' };
  const ipOf = req => { const s = req.socket.remoteAddress || '', x = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim(); return x && /^(::1|(::ffff:)?(127|10|172|192\.168)\.)/.test(s) ? x : s; };
  function render() {
    const pg = load(), c = compute(), kut = c.sessions.filter(s => s.on && !s.final).map(s => s.title);
    const data = JSON.stringify({ rows: c.rows, kut, tashqi: c.tashqi, topilmadi: c.unknown.filter(u => u.pct !== null).length, at: Date.now() }).replace(/</g, '\\u003c');
    return pg.html.replace(/(<script type="application\/json" id="c2-natija">)[\s\S]*?(<\/script>)/, (m, a, b) => a + data + b);
  }
  async function open(req, res) {
    const bad = (code, msg) => h.send(res, code, { error: msg }, CORS), ip = ipOf(req), f = fails.get(ip), hot = f && Date.now() - f.at < 10 * 60e3;
    if (h.SY.linked || !load() || !get('kod')) return bad(404, 'Natijalar sahifasi hali sozlanmagan');
    const b = await h.readBody(req), code = clean(b.kod);
    if (!(b.kalit && keyOk(b.kalit))) {
      if (hot && f.n >= 20) return bad(429, "Juda ko'p noto'g'ri urinish. 10 daqiqadan keyin qayta urinib ko'ring.");
      if (!code || !codeOk(code)) {
        if (fails.size > 5000) fails.clear();
        if (code) fails.set(ip, { n: hot ? f.n + 1 : 1, at: Date.now() });
        await new Promise(r => setTimeout(r, 700)); return bad(403, code ? "Kod noto'g'ri" : 'Kodni qayta kiriting');
      }
      fails.delete(ip);
    }
    const body = Buffer.from(JSON.stringify({ kalit: sign(Date.now() + 12 * 3600e3), html: render() })), gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS, ...(gz ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}) });
    res.end(gz ? zlib.gzipSync(body) : body);
  }
  // tutorlar uchun PDF/Excel (data/natija/fayllar): faqat kirish kaliti bilan
  const DIR = path.join(h.ROOT, 'data', 'natija', 'fayllar'), okName = n => /^[a-z0-9][a-z0-9-]{0,60}\.(pdf|xlsx)$/.test(n);
  async function file(req, res) {
    const b = await h.readBody(req), nom = String(b.nom || ''), bad = (c, m) => h.send(res, c, { error: m }, CORS);
    if (h.SY.linked || !b.kalit || !keyOk(b.kalit)) return bad(403, "Kirish muddati tugagan. Sahifani yangilab, kodni qayta kiriting.");
    if (!okName(nom) || !fs.existsSync(path.join(DIR, nom))) return bad(404, 'Fayl topilmadi');
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', ...CORS }); res.end(fs.readFileSync(path.join(DIR, nom)));
  }
  async function readPage(req, raw) { const c = []; let n = 0; for await (const d of req) { n += d.length; if (n > 12e6) throw new Error('big'); c.push(d); } return raw ? Buffer.concat(c) : Buffer.concat(c).toString('utf8'); }
  async function admin(req, res, p, m, T) {
    if (T.role !== 'admin') return h.fail(res, 403, 'Faqat administrator uchun');
    if (h.SY.linked) return h.fail(res, 400, 'Natijalar sahifasi markaziy serverda boshqariladi');
    if (p === '/api/natija' && m === 'GET') {
      const pg = load(), c = compute(); return h.send(res, 200, { sahifa: pg ? pg.at : 0, kod: (get('kod') || {}).at || 0, fayllar: fs.existsSync(DIR) ? fs.readdirSync(DIR).filter(okName).length : 0, ...(c ? { davr: c.davr, count: c.rows.length, sessions: c.sessions, unknown: c.unknown, list: pg.list, ism: get('ism', {}) } : {}) });
    }
    if (p === '/api/natija/sahifa' && m === 'POST') {
      const html = await readPage(req), x = /<script type="application\/json" id="c2-royxat">([\s\S]*?)<\/script>/.exec(html);
      let ok = false; try { const j = JSON.parse(x[1]); ok = !!j.davr && Array.isArray(j.list) && j.list.length > 0 && html.includes('id="c2-natija"'); } catch { }
      if (!ok) return h.fail(res, 400, "Bu fayl natijalar sahifasi emas (chorak2.py yaratgan faylni tanlang)");
      fs.mkdirSync(path.dirname(FILE), { recursive: true }); if (fs.existsSync(FILE)) fs.copyFileSync(FILE, FILE + '.oldingi');
      fs.writeFileSync(FILE + '.tmp', html); fs.renameSync(FILE + '.tmp', FILE); page = cache = null;
      return h.send(res, 200, { ok: true });
    }
    if (p === '/api/natija/yuklash' && m === 'POST') {
      const nom = new URL(req.url, 'http://x').searchParams.get('nom') || '', d = await readPage(req, true);
      if (!okName(nom) || !(d.subarray(0, 4).toString() === '%PDF' || d.subarray(0, 2).toString() === 'PK')) return h.fail(res, 400, nom + ': faqat PDF yoki Excel fayl');
      fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, nom), d); return h.send(res, 200, { ok: true });
    }
    const b = await h.readBody(req);
    if (p === '/api/natija/kod' && m === 'POST') {
      const c = clean(b.kod); if (c.length < 8) return h.fail(res, 400, "Kod kamida 8 belgi bo'lsin");
      const salt = crypto.randomBytes(16).toString('hex'); set('kod', { salt, hash: h.hashPw(c, salt), at: Date.now() }); return h.send(res, 200, { ok: true });
    }
    if (p === '/api/natija/sessiya' && m === 'POST') { const o = get('sessiya', {}); o[Number(b.id)] = b.on ? 1 : 0; set('sessiya', o); return h.send(res, 200, { ok: true }); }
    if (p === '/api/natija/chiqar' && m === 'POST') { // {id, items: [savol indekslari, 0 dan]} — bo'sh ro'yxat bekor qiladi
      const o = get('chiqar', {}), q = Array.isArray(b.items) ? b.items.map(Number).filter(x => Number.isInteger(x) && x >= 0) : [];
      if (q.length) o[Number(b.id)] = q; else delete o[Number(b.id)]; set('chiqar', o); cache = null; return h.send(res, 200, { ok: true, items: q });
    }
    if (p === '/api/natija/fan' && m === 'POST') { // nomidan fani bilinmagan imtihon uchun
      if (!COL[b.fan]) return h.fail(res, 400, "Noma'lum fan"); const o = get('fan', {}); o[Number(b.id)] = b.fan; set('fan', o); return h.send(res, 200, { ok: true });
    }
    if (p === '/api/natija/tashqi' && m === 'POST') { // Excel'dan bir fan natijalari: {fan, rows: {oquvchi_id: foiz}} — shu fanning oldingi yuklamasi almashtiriladi
      const col = COL[b.fan], pg = load(), ok = new Set((pg ? pg.list : []).map(r => r[0])), o = get('tashqi', {}), m2 = {};
      if (!col || !b.rows || typeof b.rows !== 'object') return h.fail(res, 400, "Fan yoki natijalar noto'g'ri");
      for (const [id, v] of Object.entries(b.rows)) { const n = Number(v); if (ok.has(Number(id)) && Number.isFinite(n) && n >= 0 && n <= 100) m2[Number(id)] = Math.round(n * 10) / 10; }
      o[col] = m2; set('tashqi', o); return h.send(res, 200, { ok: true, count: Object.keys(m2).length });
    }
    if (p === '/api/natija/ism' && m === 'POST') { // qo'lda moslash: imtihondagi ism → ro'yxatdagi o'quvchi (id 0 — hech kim)
      const pg = load(), id = Number(b.id), key = String(b.name || '').replace(/\s+/g, ' ').trim().toLowerCase(), o = get('ism', {});
      if (!key || !pg || (id && !pg.list.some(r => r[0] === id))) return h.fail(res, 400, "O'quvchi ro'yxatda topilmadi");
      if (b.reset) delete o[key]; else o[key] = id; set('ism', o); return h.send(res, 200, { ok: true });
    }
    return h.fail(res, 404, 'Topilmadi');
  }
  return { open, file, admin, compute, load };
};
Object.assign(module.exports, { matcher, gradesOf });
