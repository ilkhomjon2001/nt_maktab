'use strict';
// Markaziy server bilan sinxronlash.
//   config.json → "central": true            — markaziy server (VPS): testlar tuziladi, natijalar yig'iladi va baholanadi
//   config.json → "centralUrl" + "deviceKey" — lokal server (sinfxona): testlarni markazdan oladi, imtihon natijalarini markazga yuboradi
//   ikkalasi ham yo'q                         — mustaqil (oldingidek)
// Lokal serverni config.json siz ham ulash mumkin: ustoz panelida "Markaziy serverga ulash" → markazdagi ulash havolasi/kodi.
// Bunda manzil va kalit bazada (sync_state) saqlanadi.
// Lokal server internetsiz ham ishlaydi: natijalar navbatda kutadi va internet paydo bo'lganda yuboriladi.
const crypto = require('crypto'), fs = require('fs'), path = require('path');

module.exports = function createSync(db, cfg, h) {
  const uid = () => crypto.randomUUID();
  const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');

  // ---------- baza ----------
  for (const [tbl, col] of [['quizzes', 'uid TEXT'], ['quizzes', 'rev INTEGER DEFAULT 1'], ['quizzes', 'origin TEXT'], ['sessions', 'uid TEXT'], ['sessions', 'synced_at INTEGER'], ['sessions', 'device_id INTEGER'], ['teachers', 'central_id INTEGER']])
    try { db.exec(`ALTER TABLE ${tbl} ADD COLUMN ${col}`); } catch (e) { }
  db.exec(`CREATE TABLE IF NOT EXISTS devices(id INTEGER PRIMARY KEY, name TEXT NOT NULL, key_hash TEXT NOT NULL, created_at INTEGER, last_seen INTEGER, revoked INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS sync_queue(session_id INTEGER PRIMARY KEY, added_at INTEGER, attempts INTEGER DEFAULT 0, last_error TEXT, done_at INTEGER);
    CREATE TABLE IF NOT EXISTS sync_state(key TEXT PRIMARY KEY, value TEXT);`);
  // eski yozuvlarga UID (markaziy server shu bazadan nusxa olinsa, UID lar bir xil bo'ladi — testlar ikkilanmaydi)
  for (const r of db.prepare('SELECT id FROM quizzes WHERE uid IS NULL').all()) db.prepare('UPDATE quizzes SET uid=? WHERE id=?').run(uid(), r.id);
  for (const r of db.prepare('SELECT id FROM sessions WHERE uid IS NULL').all()) db.prepare('UPDATE sessions SET uid=? WHERE id=?').run(uid(), r.id);
  const state = {
    get: k => { const r = db.prepare('SELECT value FROM sync_state WHERE key=?').get(k); return r ? r.value : null; },
    set: (k, v) => db.prepare('INSERT INTO sync_state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, v == null ? null : String(v)),
  };
  // davr (chorak): joriy nom markazda belgilanadi; 2-chorakkacha bo'lgan barcha sessiyalar — "Noyabr"
  const Q2_START = new Date(2026, 11, 14).getTime();
  const davr = () => state.get('davr') || '2-chorak', setDavr = v => state.set('davr', v);
  const davrOf = (v, at) => String(v || '').trim().slice(0, 30) || (Number(at) < Q2_START ? 'Noyabr' : davr());
  for (const r of db.prepare('SELECT id,started_at FROM sessions WHERE davr IS NULL').all()) db.prepare('UPDATE sessions SET davr=? WHERE id=?').run(davrOf('', r.started_at), r.id);
  for (const col of ['pair_code TEXT', 'pair_key TEXT', 'pair_expires INTEGER']) try { db.exec('ALTER TABLE devices ADD COLUMN ' + col); } catch (e) { }
  // ulanish sozlamasi: avval config.json, bo'lmasa — ustoz panelidan ulanganda bazaga yozilgani
  const conn = () => cfg.centralUrl && cfg.deviceKey ? { url: String(cfg.centralUrl).replace(/\/+$/, ''), key: cfg.deviceKey, fromConfig: true }
    : state.get('central_url') && state.get('device_key') ? { url: state.get('central_url'), key: state.get('device_key'), fromConfig: false } : null;
  const getMode = () => cfg.central ? 'central' : conn() ? 'local' : 'standalone';

  // ================= MARKAZIY SERVER =================
  function deviceOf(req) {
    const key = req.headers['x-device-key']; if (!key) return null;
    const d = db.prepare('SELECT * FROM devices WHERE key_hash=? AND revoked=0').get(sha(key));
    if (d) db.prepare('UPDATE devices SET last_seen=? WHERE id=?').run(Date.now(), d.id);
    return d;
  }
  function importResults(dev, b) { // lokal serverdan kelgan natija paketi → markaziy baza (takror kelsa — yozilmaydi)
    const s = b && b.session;
    if (!s || typeof s.uid !== 'string' || !/^[\w-]{8,64}$/.test(s.uid)) throw new Error("Paket noto'g'ri: sessiya UID yo'q");
    const dup = db.prepare('SELECT id FROM sessions WHERE uid=?').get(s.uid);
    if (dup) return { ok: true, id: dup.id, duplicate: true };
    let items; try { items = typeof s.items === 'string' ? JSON.parse(s.items) : s.items; } catch { items = null; }
    if (!Array.isArray(items) || !items.length) throw new Error("Paket noto'g'ri: savollar yo'q");
    const owner = (s.owner_login && db.prepare('SELECT id FROM teachers WHERE login=?').get(String(s.owner_login))) || null;
    const quiz = s.quiz_uid ? db.prepare('SELECT id FROM quizzes WHERE uid=?').get(String(s.quiz_uid)) : null;
    const P = Array.isArray(b.participants) ? b.participants : [], A = Array.isArray(b.answers) ? b.answers : [];
    if (P.length > 500 || A.length > 50000) throw new Error('Paket juda katta');
    db.exec('BEGIN');
    try {
      const sid = Number(db.prepare(`INSERT INTO sessions(quiz_id,title,items,code,started_at,ended_at,mode,duration,idx,status,phase_at,owner_id,game,settings,uid,device_id,synced_at,davr)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(quiz ? quiz.id : null, String(s.title || 'Test').slice(0, 200), JSON.stringify(items), '', Number(s.started_at) || Date.now(), Number(s.ended_at) || Date.now(),
        s.mode === 'exam' ? 'exam' : 'live', Number(s.duration) || null, -1, 'ended', 0, owner ? owner.id : 0, s.game ? String(s.game).slice(0, 500) : null, s.settings ? String(s.settings).slice(0, 500) : null, s.uid, dev.id, Date.now(), davrOf(s.davr, s.started_at)).lastInsertRowid);
      const map = new Map();
      for (const p of P) {
        const id = Number(db.prepare('INSERT INTO participants(session_id,name,token,blur,joined_at,viol,team,gold,qs) VALUES(?,?,?,?,?,?,?,?,?)')
          .run(sid, String(p.name || '—').slice(0, 40), crypto.randomBytes(16).toString('hex'), Number(p.blur) || 0, Number(p.joined_at) || null, typeof p.viol === 'string' ? p.viol.slice(0, 2000) : '{}', p.team ?? null, Number(p.gold) || 0, typeof p.qs === 'string' && /^[\d,[\]\s]{2,5000}$/.test(p.qs) ? p.qs : null).lastInsertRowid);
        map.set(Number(p.id), id);
      }
      const ins = db.prepare('INSERT OR IGNORE INTO answers(session_id,participant_id,item_index,selected,correct,time_ms,points,status,feedback) VALUES(?,?,?,?,?,?,?,?,?)');
      for (const a of A) {
        const pid = map.get(Number(a.participant_id)), idx = Number(a.item_index);
        if (!pid || !Number.isInteger(idx) || !items[idx]) continue;
        ins.run(sid, pid, idx, typeof a.selected === 'string' ? a.selected.slice(0, 30000) : JSON.stringify(a.selected ?? null), a.correct ? 1 : 0, Number(a.time_ms) || 0, Number(a.points) || 0, a.status || null, a.feedback || null);
      }
      db.exec('COMMIT');
      return { ok: true, id: sid };
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  // qurilma (lokal server) so'rovlari: X-Device-Key sarlavhasi bilan
  async function handleDevice(req, res, p, m) {
    if (getMode() !== 'central') return h.fail(res, 404, 'Bu server markaziy emas');
    const dev = deviceOf(req);
    if (!dev) { await new Promise(r => setTimeout(r, 500)); return h.fail(res, 401, "Qurilma kaliti noto'g'ri yoki bekor qilingan"); }
    if (p === '/api/sync/hello') return h.send(res, 200, { ok: true, device: dev.name, time: Date.now(), davr: davr() });
    // dastur yangilanishi: fayllar ro'yxati (SHA-256) va bitta fayl
    if (p === '/api/sync/update-manifest' && m === 'GET' && h.updater) return h.send(res, 200, h.updater.manifest());
    if (p === '/api/sync/update-file' && m === 'GET' && h.updater) {
      const rel = new URL(req.url, 'http://x').searchParams.get('path'), data = h.updater.readFile(rel);
      return data == null ? h.fail(res, 404, 'Fayl topilmadi') : h.send(res, 200, { path: rel, data });
    }
    if (p === '/api/sync/teachers' && m === 'GET') return h.send(res, 200, db.prepare("SELECT id,name,login,salt,hash,COALESCE(subject,'') AS subject FROM teachers").all());
    if (p === '/api/sync/quizzes' && m === 'GET') {
      // test bazalari faqat ularni tushunadigan (yangilangan) kompyuterlarga beriladi — eski versiya 100 ta savolning hammasini berib yuborardi
      const banks = new URL(req.url, 'http://x').searchParams.get('banks') === '1', isBank = q => { try { return !!JSON.parse(q.settings || '{}').bank; } catch { return false; } };
      return h.send(res, 200, db.prepare('SELECT q.uid,q.rev,q.title,q.subject,q.settings,q.items,q.updated_at,t.login AS owner_login FROM quizzes q LEFT JOIN teachers t ON t.id=q.owner_id').all().filter(q => banks || !isBank(q)));
    }
    if (p === '/api/sync/results' && m === 'POST') {
      const b = await h.readBody(req, 20e6);
      try { const r = importResults(dev, b); h.send(res, 200, r); if (!r.duplicate && h.onResults) h.onResults(r.id); return; } catch (e) { return h.fail(res, 400, e.message); } // yangi natija → AI avtomatik baholash navbatiga
    }
    return h.fail(res, 404, 'Topilmadi');
  }

  // ulash kodi → qurilma kaliti (markazda; kod 30 daqiqa va bir marta amal qiladi)
  const pairFails = new Map();
  const newCode = () => { const n = crypto.randomInt(0, 1e8); const t = String(n).padStart(8, '0'); return t.slice(0, 4) + '-' + t.slice(4); };
  function issuePairing(id) { // yangi kalit va ulash kodi (eski kalit bekor bo'ladi)
    const key = 'dk_' + crypto.randomBytes(24).toString('hex'), code = newCode(), exp = Date.now() + 30 * 60e3;
    db.prepare('UPDATE devices SET key_hash=?, pair_code=?, pair_key=?, pair_expires=?, revoked=0 WHERE id=?').run(sha(key), code, key, exp, id);
    return { key, code, expires: exp };
  }
  async function handlePair(req, res) {
    if (getMode() !== 'central') return h.fail(res, 404, 'Bu server markaziy emas');
    const ip = req.socket.remoteAddress || '', f = pairFails.get(ip);
    if (f && f.n >= 10 && Date.now() - f.at < 10 * 60e3) return h.fail(res, 429, "Juda ko'p noto'g'ri urinish. 10 daqiqadan keyin qayta urinib ko'ring.");
    const b = await h.readBody(req), code = String(b.code || '').replace(/\D/g, '').replace(/^(\d{4})(\d{4})$/, '$1-$2');
    const d = /^\d{4}-\d{4}$/.test(code) ? db.prepare('SELECT * FROM devices WHERE pair_code=? AND revoked=0').get(code) : null;
    if (!d || !d.pair_key || d.pair_expires < Date.now()) {
      pairFails.set(ip, { n: f && Date.now() - f.at < 10 * 60e3 ? f.n + 1 : 1, at: Date.now() }); await new Promise(r => setTimeout(r, 600));
      return h.fail(res, 400, d && d.pair_expires < Date.now() ? "Ulash kodining muddati tugagan — markazda yangi kod oling" : "Ulash kodi noto'g'ri yoki allaqachon ishlatilgan");
    }
    db.prepare('UPDATE devices SET pair_code=NULL, pair_key=NULL, pair_expires=NULL, last_seen=? WHERE id=?').run(Date.now(), d.id);
    pairFails.delete(ip);
    return h.send(res, 200, { key: d.pair_key, name: d.name });
  }

  // ================= LOKAL SERVER =================
  async function call(path, body, override) {
    const c = override || conn(); if (!c) throw new Error('Markaziy serverga ulanmagan');
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 25000);
    try {
      const r = await fetch(c.url + path, { method: body ? 'POST' : 'GET', headers: { 'X-Device-Key': c.key || '', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: ac.signal });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error((j && j.error) || `Markaziy server javobi: ${r.status}`);
      return j;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('Markaziy server javob bermadi (vaqt tugadi)');
      if (/fetch failed|ENOTFOUND|ECONNREFUSED|EAI_AGAIN|ETIMEDOUT/i.test(String(e.message) + String(e.cause && e.cause.code))) throw new Error('Markaziy serverga ulanib bo\'lmadi (internetni tekshiring)');
      throw e;
    } finally { clearTimeout(t); }
  }
  async function pullImages() { // testlardagi rasmlar (diagramma va h.k.) — internetsiz imtihonda ham ko'rinishi uchun oldindan olib qo'yiladi
    const c = conn(), need = new Set(); let got = 0, failed = 0;
    for (const r of db.prepare("SELECT items FROM quizzes WHERE origin='central'").all()) for (const m of String(r.items).matchAll(/\/uploads\/([a-f0-9]{8,}\.(?:png|jpg|jpeg|gif|webp))/g)) need.add(m[1]);
    for (const f of need) {
      const fp = path.join(h.uploadsDir, f); if (fs.existsSync(fp)) continue;
      try {
        const r = await fetch(c.url + '/uploads/' + f, { signal: AbortSignal.timeout(25000) }); if (!r.ok) throw new Error('HTTP ' + r.status);
        const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > 6e6 || !h.imgExt(buf)) throw new Error('rasm emas');
        fs.mkdirSync(h.uploadsDir, { recursive: true }); fs.writeFileSync(fp + '.tmp', buf); fs.renameSync(fp + '.tmp', fp); got++;
      } catch (e) { failed++; console.log(`  [sinxron] rasm olinmadi (${f}): ${e.message}`); if (failed >= 3) break; } // keyingi sinxronlashda qayta urinadi
    }
    return got;
  }
  async function pull() { // markazdan: ustozlar va testlar
    const teachers = await call('/api/sync/teachers');
    const seen = new Set();
    for (const t of teachers) {
      seen.add(t.id);
      const ex = db.prepare('SELECT id FROM teachers WHERE central_id=?').get(t.id) || db.prepare('SELECT id FROM teachers WHERE login=?').get(t.login);
      if (ex) db.prepare('UPDATE teachers SET name=?,login=?,salt=?,hash=?,central_id=?,subject=? WHERE id=?').run(t.name, t.login, t.salt, t.hash, t.id, t.subject || '', ex.id);
      else db.prepare('INSERT INTO teachers(name,login,salt,hash,created_at,central_id,subject) VALUES(?,?,?,?,?,?,?)').run(t.name, t.login, t.salt, t.hash, Date.now(), t.id, t.subject || '');
    }
    for (const r of db.prepare('SELECT id,central_id FROM teachers WHERE central_id IS NOT NULL').all()) // markazda o'chirilgan ustoz
      if (!seen.has(r.central_id)) { db.prepare('UPDATE quizzes SET owner_id=0 WHERE owner_id=?').run(r.id); db.prepare('UPDATE sessions SET owner_id=0 WHERE owner_id=?').run(r.id); db.prepare('DELETE FROM teachers WHERE id=?').run(r.id); db.prepare('DELETE FROM teacher_tokens WHERE teacher_id=?').run(r.id); }
    const quizzes = await call('/api/sync/quizzes?banks=1');
    let added = 0, updated = 0, removed = 0; const uids = new Set();
    for (const q of quizzes) {
      uids.add(q.uid);
      const owner = q.owner_login ? db.prepare('SELECT id FROM teachers WHERE login=?').get(q.owner_login) : null;
      const ex = db.prepare('SELECT id,rev,origin,owner_id FROM quizzes WHERE uid=?').get(q.uid);
      if (!ex) { db.prepare("INSERT INTO quizzes(title,items,updated_at,owner_id,subject,settings,uid,rev,origin) VALUES(?,?,?,?,?,?,?,?,'central')").run(q.title, q.items, q.updated_at || Date.now(), owner ? owner.id : 0, q.subject || '', q.settings || '{}', q.uid, q.rev || 1); added++; }
      else if (ex.rev !== q.rev || ex.origin !== 'central' || ex.owner_id !== (owner ? owner.id : 0)) { db.prepare("UPDATE quizzes SET title=?,items=?,updated_at=?,owner_id=?,subject=?,settings=?,rev=?,origin='central' WHERE id=?").run(q.title, q.items, q.updated_at || Date.now(), owner ? owner.id : 0, q.subject || '', q.settings || '{}', q.rev || 1, ex.id); updated++; }
    }
    for (const r of db.prepare("SELECT id,uid FROM quizzes WHERE origin='central'").all()) if (!uids.has(r.uid)) { db.prepare('DELETE FROM quizzes WHERE id=?').run(r.id); removed++; } // markazda o'chirilgan
    const hello = await call('/api/sync/hello').catch(() => null); if (hello && hello.davr) setDavr(hello.davr);
    await pullImages();
    state.set('last_pull', Date.now());
    return { teachers: teachers.length, added, updated, removed };
  }
  function bundle(sid) {
    const s = db.prepare('SELECT * FROM sessions WHERE id=?').get(sid); if (!s) return null;
    const owner = s.owner_id ? db.prepare('SELECT login FROM teachers WHERE id=?').get(s.owner_id) : null;
    const quiz = s.quiz_id ? db.prepare('SELECT uid FROM quizzes WHERE id=?').get(s.quiz_id) : null;
    return {
      session: { uid: s.uid, title: s.title, items: s.items, mode: s.mode, duration: s.duration, started_at: s.started_at, ended_at: s.ended_at, game: s.game, settings: s.settings, davr: s.davr, owner_login: owner ? owner.login : null, quiz_uid: quiz ? quiz.uid : null },
      participants: db.prepare('SELECT id,name,blur,viol,joined_at,team,gold,qs FROM participants WHERE session_id=?').all(sid),
      answers: db.prepare('SELECT participant_id,item_index,selected,correct,time_ms,points,status,feedback FROM answers WHERE session_id=?').all(sid),
    };
  }
  // sessiya raqami qayta ishlatilgan bo'lishi mumkin (o'chirilgan hisobot) — eski 'yuborilgan' yozuv yangisini to'smasin
  function enqueue(sid) { if (conn()) db.prepare('INSERT INTO sync_queue(session_id,added_at) VALUES(?,?) ON CONFLICT(session_id) DO UPDATE SET added_at=excluded.added_at, attempts=0, last_error=NULL, done_at=NULL').run(sid, Date.now()); }
  async function push() { // navbatdagi natijalarni markazga yuborish
    let sent = 0, failed = 0;
    for (const q of db.prepare('SELECT * FROM sync_queue WHERE done_at IS NULL ORDER BY added_at').all()) {
      const b = bundle(q.session_id);
      if (!b) { db.prepare('DELETE FROM sync_queue WHERE session_id=?').run(q.session_id); continue; }
      try {
        await call('/api/sync/results', b);
        db.prepare('UPDATE sync_queue SET done_at=?, last_error=NULL WHERE session_id=?').run(Date.now(), q.session_id);
        db.prepare('UPDATE sessions SET synced_at=? WHERE id=?').run(Date.now(), q.session_id);
        sent++;
      } catch (e) {
        db.prepare('UPDATE sync_queue SET attempts=attempts+1, last_error=? WHERE session_id=?').run(String(e.message).slice(0, 300), q.session_id);
        failed++;
        if (/ulanib bo'lmadi|javob bermadi/.test(e.message)) break; // internet yo'q — qolganlarini keyinroq
      }
    }
    if (sent) state.set('last_push', Date.now());
    return { sent, failed };
  }
  let running = null;
  async function syncNow() { // bir vaqtda faqat bitta sinxronlash
    if (!conn()) throw new Error('Bu server markaziy serverga ulanmagan');
    if (running) return running;
    running = (async () => {
      const out = {};
      try { out.pull = await pull(); state.set('last_error', ''); }
      catch (e) { out.pullError = e.message; state.set('last_error', e.message); }
      try { out.push = await push(); } catch (e) { out.pushError = e.message; state.set('last_error', e.message); }
      if (h.updater && !out.pullError) try { const rm = await call('/api/sync/update-manifest'); state.set('remote_version', rm.version); state.set('remote_date', rm.date); } catch (e) { }
      state.set('last_try', Date.now());
      return out;
    })().finally(() => { running = null; });
    return running;
  }
  function status() {
    const q = db.prepare('SELECT COUNT(*) AS n FROM sync_queue WHERE done_at IS NULL').get().n;
    const err = db.prepare('SELECT last_error FROM sync_queue WHERE done_at IS NULL AND last_error IS NOT NULL ORDER BY added_at LIMIT 1').get();
    const c = conn(), ver = h.updater ? h.updater.manifest() : null, rv = state.get('remote_version');
    return { autoAi: autoAiOn(), aiConfigured: h.aiConfigured ? h.aiConfigured() : false, version: ver ? ver.version : null, versionDate: ver ? ver.date : null, remoteVersion: c ? rv : null, updateAvailable: !!(c && ver && rv && rv !== ver.version), canRestart: process.env.INTERAKTIV_LAUNCHER === '1',
      mode: getMode(), centralUrl: c ? c.url : null, fromConfig: c ? c.fromConfig : false, device: state.get('device_name') || '', queue: q, lastPull: Number(state.get('last_pull')) || null, lastPush: Number(state.get('last_push')) || null, lastTry: Number(state.get('last_try')) || null,
      lastError: state.get('last_error') || (err ? err.last_error : '') || '', running: !!running };
  }
  const autoAiOn = () => state.get('auto_ai_grade') !== '0'; // boshlang'ich holatda yoqilgan
  let timer = null;
  function start() {
    if (!conn() || timer) return;
    const tick = () => syncNow().then(r => { if (r.pull) console.log(`  [sinxron] markazdan: +${r.pull.added} yangi, ${r.pull.updated} yangilangan, ${r.pull.removed} o'chirilgan test; yuborildi: ${r.push ? r.push.sent : 0}`); else if (r.pullError) console.log('  [sinxron] ' + r.pullError); }).catch(() => { });
    setTimeout(tick, 3000).unref();
    timer = setInterval(tick, 5 * 60e3); timer.unref(); // har 5 daqiqada
  }
  // ustoz panelidan ulash: havola (https://markaz/ulash/1234-5678) yoki manzil + kod
  async function connect(input, urlField) {
    if (cfg.central) throw new Error('Bu server markaziy serverning o\'zi');
    if (conn() && conn().fromConfig) throw new Error('Ulanish config.json faylida sozlangan — o\'zgartirish uchun o\'sha faylni tahrirlang');
    const raw = String(input || '').trim();
    let url = String(urlField || '').trim(), code = raw;
    const m = /^(https?:\/\/[^\s/]+)(?:\/ulash)?\/(\d{4}-?\d{4})\/?$/i.exec(raw);
    if (m) { url = m[1]; code = m[2]; }
    url = url.replace(/\/+$/, '');
    if (!/^https?:\/\/[^\s/]+$/i.test(url)) throw new Error("Markaziy server manzili noto'g'ri. Markazdagi to'liq ulash havolasini kiriting (https://... bilan boshlanadi)");
    if (!/^\d{4}-?\d{4}$/.test(code)) throw new Error("Ulash kodi 8 ta raqamdan iborat bo'lishi kerak (masalan: 4829-1375)");
    const r = await call('/api/pair', { code }, { url, key: '' });
    state.set('central_url', url); state.set('device_key', r.key); state.set('device_name', r.name || '');
    start();
    const out = await syncNow();
    return { ...out, device: r.name, status: status() };
  }
  function disconnect() {
    const c = conn(); if (!c) throw new Error('Ulanmagan');
    if (c.fromConfig) throw new Error('Ulanish config.json faylida sozlangan — uzish uchun o\'sha fayldan centralUrl va deviceKey ni olib tashlang');
    if (db.prepare('SELECT COUNT(*) n FROM sync_queue WHERE done_at IS NULL').get().n) throw new Error("Navbatda markazga yuborilmagan natijalar bor — avval sinxronlang");
    state.set('central_url', null); state.set('device_key', null); state.set('device_name', null);
    if (timer) { clearInterval(timer); timer = null; }
    return { ok: true };
  }

  // ---------- ustoz/administrator so'rovlari ----------
  async function handleTeacher(req, res, p, m, T) {
    if (p === '/api/sync/status' && m === 'GET') return h.send(res, 200, status());
    if (p === '/api/sync/update' && m === 'POST') { // markazdan dastur yangilanishini o'rnatish
      if (T.role !== 'admin') return h.fail(res, 403, 'Faqat administrator yangilay oladi');
      if (!conn() || !h.updater) return h.fail(res, 400, 'Markaziy serverga ulanmagan');
      if (h.liveCount && h.liveCount() > 0) return h.fail(res, 400, "Hozir o'quvchilar qatnashayotgan dars yoki imtihon bor — u tugagandan keyin yangilang (bosh sahifadagi «Faol sessiya» → «Tugatish»)");
      try {
        const rm = await call('/api/sync/update-manifest');
        const r = await h.updater.apply(rm, async f => (await call('/api/sync/update-file?path=' + encodeURIComponent(f))).data);
        state.set('remote_version', rm.version);
        const restart = r.changed > 0 && process.env.INTERAKTIV_LAUNCHER === '1';
        h.send(res, 200, { ...r, version: rm.version, restart });
        if (restart) { console.log(`  [yangilanish] ${r.changed} ta fayl yangilandi — platforma qayta ishga tushirilmoqda...`); setTimeout(() => process.exit(42), 1200); }
        return;
      } catch (e) { return h.fail(res, 400, e.message); }
    }
    if (p === '/api/sync/auto-ai' && m === 'POST') { // natijalar kelganda AI o'zi baholasinmi (administrator)
      if (T.role !== 'admin') return h.fail(res, 403, 'Faqat administrator');
      const b = await h.readBody(req); state.set('auto_ai_grade', b.on ? '1' : '0'); return h.send(res, 200, { ok: true, autoAi: !!b.on });
    }
    if ((p === '/api/sync/connect' || p === '/api/sync/disconnect') && m === 'POST') {
      if (T.role !== 'admin') return h.fail(res, 403, 'Faqat administrator ulay oladi');
      try {
        if (p === '/api/sync/disconnect') return h.send(res, 200, disconnect());
        const b = await h.readBody(req); return h.send(res, 200, await connect(b.link, b.url));
      } catch (e) { return h.fail(res, 400, e.message); }
    }
    if (p === '/api/sync/now' && m === 'POST') {
      try { const r = await syncNow(); return h.send(res, 200, { ...r, status: status() }); } catch (e) { return h.fail(res, 400, e.message); }
    }
    if (p.startsWith('/api/devices')) { // markazda: qurilmalar (sinfxona kompyuterlari) — faqat administrator
      if (getMode() !== 'central') return h.fail(res, 400, 'Qurilmalar faqat markaziy serverda boshqariladi');
      if (T.role !== 'admin') return h.fail(res, 403, 'Faqat administrator uchun');
      if (p === '/api/devices' && m === 'GET')
        return h.send(res, 200, db.prepare('SELECT d.id,d.name,d.created_at,d.last_seen,d.revoked,d.pair_code,d.pair_expires,(SELECT COUNT(*) FROM sessions s WHERE s.device_id=d.id) AS sessions FROM devices d ORDER BY d.revoked, d.name').all()
          .map(d => ({ ...d, pair_code: d.pair_code && d.pair_expires > Date.now() ? d.pair_code : null })));
      if (p === '/api/devices' && m === 'POST') {
        const b = await h.readBody(req), name = String(b.name || '').trim().slice(0, 60);
        if (name.length < 2) return h.fail(res, 400, 'Qurilma nomini yozing (masalan: 12-xona kompyuteri)');
        const id = Number(db.prepare('INSERT INTO devices(name,key_hash,created_at) VALUES(?,?,?)').run(name, 'kutilmoqda', Date.now()).lastInsertRowid);
        return h.send(res, 200, { id, name, ...issuePairing(id) }); // ulash kodi va kalit faqat bir marta ko'rsatiladi
      }
      let mt;
      if ((mt = /^\/api\/devices\/(\d+)\/code$/.exec(p)) && m === 'POST') { // kompyuter almashtirildi yoki kod muddati tugadi — yangi kod (eski kalit bekor)
        const d = db.prepare('SELECT id,name FROM devices WHERE id=?').get(mt[1]); if (!d) return h.fail(res, 404, 'Qurilma topilmadi');
        return h.send(res, 200, { id: d.id, name: d.name, ...issuePairing(d.id) });
      }
      if ((mt = /^\/api\/devices\/(\d+)\/revoke$/.exec(p)) && m === 'POST') {
        return db.prepare('UPDATE devices SET revoked=1 WHERE id=?').run(mt[1]).changes ? h.send(res, 200, { ok: true }) : h.fail(res, 404, 'Qurilma topilmadi');
      }
      return h.fail(res, 404, 'Topilmadi');
    }
    return null;
  }
  const deviceNames = () => new Map(db.prepare('SELECT id,name FROM devices').all().map(d => [d.id, d.name]));
  return { get mode() { return getMode(); }, get linked() { return getMode() === 'local'; }, uid, davr, setDavr, handleDevice, handlePair, handleTeacher, autoAiOn, enqueue, syncNow, status, start, pull, push, deviceNames };
};
