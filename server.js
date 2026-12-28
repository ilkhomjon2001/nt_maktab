'use strict';
// Interaktiv test platformasi — lokal server (tashqi kutubxonalarsiz, Node.js 22.13+)
process.removeAllListeners('warning');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const { buildXlsx, zip: buildZip } = require('./xlsx-writer.js');
const importer = require('./importer.js');
const ai = require('./ai.js');
const B = require('./bank.js'); // test bazasidan tanlash
const K = require('./kinds.js'); // fanlarga mos yangi savol turlari
const G = require('./games.js'); // jonli dars o'yin rejimlari

const ROOT = __dirname;
const cfgPath = path.join(ROOT, 'config.json');
if (!fs.existsSync(cfgPath)) fs.writeFileSync(cfgPath, JSON.stringify({ port: 3000, teacherPassword: 'ustoz123', maxStudents: 60, geminiApiKey: '', anthropicApiKey: '', aiModel: 'claude-opus-4-8' }, null, 2));
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const PORT = Number(process.env.PORT || cfg.port || 3000);
const MAX_STUDENTS = cfg.maxStudents || 60;

fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
const db = new DatabaseSync(path.join(ROOT, 'data', 'platform.db'));
db.exec(`
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS quizzes(id INTEGER PRIMARY KEY, title TEXT NOT NULL, items TEXT NOT NULL, updated_at INTEGER);
CREATE TABLE IF NOT EXISTS sessions(id INTEGER PRIMARY KEY, quiz_id INTEGER, title TEXT, items TEXT, code TEXT, started_at INTEGER, ended_at INTEGER);
CREATE TABLE IF NOT EXISTS participants(id INTEGER PRIMARY KEY, session_id INTEGER, name TEXT, token TEXT, blur INTEGER DEFAULT 0, joined_at INTEGER);
CREATE TABLE IF NOT EXISTS answers(id INTEGER PRIMARY KEY, session_id INTEGER, participant_id INTEGER, item_index INTEGER,
  selected TEXT, correct INTEGER, time_ms INTEGER, points INTEGER, UNIQUE(participant_id, item_index));
`);
// jonli sessiyani tiklash uchun qo'shimcha ustunlar (eski bazalarga ham)
for (const col of ['mode TEXT', 'duration INTEGER', 'idx INTEGER', 'status TEXT', 'phase_at INTEGER', 'closes_at INTEGER']) // closes_at — online topshiriq havolasining yopilish vaqti
  try { db.exec('ALTER TABLE sessions ADD COLUMN ' + col); } catch (e) { }
// qoidabuzarlik turlari bo'yicha hisob (JSON): blur — oynadan chiqish, fs — to'liq ekrandan chiqish, copy — nusxalash/qo'yish, keys — taqiqlangan tugmalar, ext — brauzer kengaytmasi
// "blur" ustuni esa barcha qoidabuzarliklar yig'indisi bo'lib qoladi (eski hisobotlar bilan moslik uchun)
try { db.exec("ALTER TABLE participants ADD COLUMN viol TEXT DEFAULT '{}'"); } catch (e) { }
const VIOL_TYPES = ['blur', 'fs', 'copy', 'keys', 'ext'];
// test sozlamalari (JSON): keepOrder — imtihonda savollar (bo'limlar) tartibi aralashtirilmaydi
// bank — test bazasi: grade — qaysi sinf uchun, draw — har bir o'quvchiga nechta savol tushadi
const GRADES = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'];
const parseSettings = v => {
  let o = v; if (typeof v === 'string') try { o = JSON.parse(v); } catch { o = null; } o = o && typeof o === 'object' ? o : {};
  const r = o.keepOrder ? { keepOrder: true } : {};
  if (o.free) r.free = true; // erkin tartib: savollar orasida o'tish, javobni vaqt tugaguncha o'zgartirish, oxirida bitta "Topshirish"
  if (/^20\d\d-(0[1-9]|1[0-2])$/.test(String(o.oy || ''))) r.oy = o.oy; // testning oyi: "2026-12" (testlar ro'yxatida oy bo'yicha ajratish)
  if (o.bank) { r.bank = true; r.grade = GRADES.includes(String(o.grade)) ? String(o.grade) : ''; r.draw = Math.min(200, Math.max(1, parseInt(o.draw) || 25)); }
  return r;
};
// testning oyi: sarlavhada oy nomi bo'lsa (December, Noyabr ...) — o'sha, bo'lmasa berilgan sana oyi (Toshkent vaqti)
const OY_RE = [/january|yanvar/i, /february|fevral/i, /\bmarch\b|\bmart\b/i, /\bapril\b|\baprel/i, /\bmay\b/i, /\bjune\b|\biyun/i, /\bjuly\b|\biyul/i, /august|avgust/i, /september|sentabr|sentyabr/i, /october|oktabr|oktyabr/i, /november|noyabr/i, /december|dekabr/i];
function testOy(title, ts) {
  const d = new Date((ts || Date.now()) + 5 * 3600e3), m0 = d.getUTCMonth(); let y = d.getUTCFullYear(), m = OY_RE.findIndex(re => re.test(title || ''));
  if (m < 0) m = m0; else if (m - m0 > 6) y--; else if (m0 - m > 6) y++;
  return y + '-' + String(m + 1).padStart(2, '0');
}
const parseViol = v => { try { const o = JSON.parse(v || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
// javob holati: NULL/auto — avtomatik tekshirilgan, pending — ustoz baholashi kutilmoqda, ai — AI baholagan, teacher — ustoz baholagan
for (const col of ['status TEXT', 'feedback TEXT']) try { db.exec('ALTER TABLE answers ADD COLUMN ' + col); } catch (e) { }
// o'zgartirilgan baholar jurnali: ustoz avtomatik/AI/boshqa ustoz qo'ygan bahoni o'zgartirsa — administratorga xabar
// hisobotni ulashish havolalari (kirishsiz, faqat ko'rish, muddatli; ustoz bekor qila oladi)
db.exec('CREATE TABLE IF NOT EXISTS report_shares(token TEXT PRIMARY KEY, session_id INTEGER, created_by INTEGER, created_at INTEGER, expires_at INTEGER, revoked INTEGER DEFAULT 0)');
const shareOf = tok => /^[a-f0-9]{40}$/.test(String(tok || '')) ? db.prepare('SELECT * FROM report_shares WHERE token=? AND revoked=0 AND expires_at>?').get(tok, Date.now()) || null : null;
db.exec('CREATE TABLE IF NOT EXISTS grade_log(id INTEGER PRIMARY KEY, session_id INTEGER, participant_id INTEGER, item_index INTEGER, old_points INTEGER, new_points INTEGER, old_status TEXT, teacher_id INTEGER, teacher_name TEXT, feedback TEXT, at INTEGER, seen INTEGER DEFAULT 0)');
try { db.exec('ALTER TABLE sessions ADD COLUMN kr_at INTEGER'); } catch (e) { } // kalit tekshiruvi oxirgi marta qachon o'tgan
try { db.exec("ALTER TABLE quizzes ADD COLUMN subject TEXT DEFAULT ''"); } catch (e) { } // fan: matematika, informatika, ingliz, onatili, boshqa
// o'yin rejimi (JSON: {type, teams}), o'quvchining jamoasi va tillasi (Xazina ovi)
for (const [tbl, col] of [['sessions', 'game TEXT'], ['participants', 'team INTEGER'], ['participants', 'gold INTEGER DEFAULT 0'], ['quizzes', 'settings TEXT'], ['sessions', 'settings TEXT']])
  try { db.exec(`ALTER TABLE ${tbl} ADD COLUMN ${col}`); } catch (e) { }
// ---------- ustozlar ----------
// Administrator: login "admin", paroli config.json dagi teacherPassword (bazada saqlanmaydi, id = 0).
// Boshqa ustozlarni administrator yaratadi; har bir ustoz faqat o'z testlari, sessiyalari va hisobotlarini ko'radi.
db.exec(`CREATE TABLE IF NOT EXISTS teachers(id INTEGER PRIMARY KEY, name TEXT NOT NULL, login TEXT NOT NULL UNIQUE COLLATE NOCASE, salt TEXT, hash TEXT, created_at INTEGER)`);
try { db.exec("ALTER TABLE teachers ADD COLUMN subject TEXT DEFAULT ''"); } catch (e) { } // fan (guruh): bir fandagi ustozlar bir-birining testlari va hisobotlarini ko'radi
for (const [tbl, col] of [['quizzes', 'owner_id INTEGER DEFAULT 0'], ['sessions', 'owner_id INTEGER DEFAULT 0'],
  ['sessions', 'davr TEXT'],      // davr (chorak): "Noyabr", "2-chorak" ...
  ['participants', 'qs TEXT'],    // test bazasi: shu o'quvchiga tushgan savollar (sahifalar, JSON: [[3],[17],[40,41]])
  ['participants', 'draft TEXT'], // erkin tartib (ingliz tili, IELTS uslubi): topshirilmagan javoblar {idx: {d, a}}
  ['participants', 'fin INTEGER']]) // erkin tartib: o'quvchi "Topshirish"ni bosdi yoki vaqti tugadi
  try { db.exec(`ALTER TABLE ${tbl} ADD COLUMN ${col}`); } catch (e) { }
for (const q of db.prepare("SELECT id,title,updated_at,settings,(SELECT MIN(started_at) FROM sessions WHERE quiz_id=quizzes.id) AS st FROM quizzes").all()) { // eski testlar: oyi bir marta aniqlab yoziladi (savollar, ballar va versiyaga tegilmaydi)
  const o = parseSettings(q.settings); if (o.oy || o.bank) continue;
  o.oy = testOy(q.title, Math.min(q.updated_at || Date.now(), q.st || Infinity)); db.prepare('UPDATE quizzes SET settings=? WHERE id=?').run(JSON.stringify(o), q.id);
}
db.exec('CREATE INDEX IF NOT EXISTS ix_part_sess ON participants(session_id); CREATE INDEX IF NOT EXISTS ix_ans_sess ON answers(session_id)');
// kalitdan farqli, lekin til jihatdan to'g'ri bo'lishi mumkin bo'lgan javoblar (AI metodist topadi, qarorni ustoz qabul qiladi)
db.exec(`CREATE TABLE IF NOT EXISTS key_audit(quiz_id INTEGER, h TEXT, state TEXT, note TEXT, sug TEXT, by_name TEXT, at INTEGER, PRIMARY KEY(quiz_id,h))`); // imtihondan oldingi kalit tekshiruvi (savol o'zgarsa — h ham o'zgaradi, qayta tekshiriladi)
db.exec(`CREATE TABLE IF NOT EXISTS key_review(id INTEGER PRIMARY KEY, session_id INTEGER, item_index INTEGER, gap INTEGER, answer TEXT, key_text TEXT, verdict TEXT, reason TEXT, state TEXT DEFAULT 'new', by_name TEXT, at INTEGER, UNIQUE(session_id,item_index,gap,answer))`);
const draftOf = v => { try { const o = JSON.parse(v || '{}'); return new Map(Object.entries(o && typeof o === 'object' ? o : {}).map(([k, x]) => [Number(k), x])); } catch { return new Map(); } };
const qsOf = v => { try { const a = JSON.parse(v || 'null'); return Array.isArray(a) ? a : null; } catch { return null; } };
const ADMIN = { id: 0, name: 'Administrator', login: 'admin', role: 'admin' };
const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');
function checkPw(row, pw) {
  const a = Buffer.from(hashPw(pw, row.salt), 'hex'), b = Buffer.from(row.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function teacherById(id) {
  if (id === 0) return ADMIN;
  const t = db.prepare('SELECT id,name,login,subject FROM teachers WHERE id=?').get(id);
  return t ? { ...t, subject: t.subject || '', role: 'teacher' } : null;
}
// ko'rish va birga ishlash: administrator — hammasi; ustoz — o'ziniki va o'z fan guruhidagi ustozlarniki
const groupStmt = db.prepare('SELECT subject FROM teachers WHERE id=?');
const groupOf = id => { if (!id) return ''; const r = groupStmt.get(id); return r ? r.subject || '' : ''; };
const canSee = (t, ownerId) => t.role === 'admin' || (ownerId || 0) === t.id || (!!t.subject && ownerId > 0 && groupOf(ownerId) === t.subject);
const canSeeS = (t, row) => canSee(t, row.owner_id) || (t.role === 'teacher' && !!t.subject && sessionSubject(row) === t.subject); // fan ustozi o'z fanidagi barcha hisobotlarni (administrator o'tkazganlarini ham) ko'radi va baholaydi
const canSeeQ = (t, q) => canSee(t, q.owner_id) || (t.role === 'teacher' && !!t.subject && q.subject === t.subject); // fan ustozi o'z fanidagi testlarni ham ko'radi
const canDelete = (t, ownerId) => t.role === 'admin' || (ownerId || 0) === t.id; // o'chirish — faqat egasi va administrator
const ownerNames = () => { const m = new Map([[0, ADMIN.name]]); for (const r of db.prepare('SELECT id,name FROM teachers').all()) m.set(r.id, r.name); return m; };

// ustoz kirish tokenlari bazada saqlanadi — server qayta yonganda qayta parol so'ralmaydi (30 kun amal qiladi)
db.exec('CREATE TABLE IF NOT EXISTS teacher_tokens(token TEXT PRIMARY KEY, created_at INTEGER)');
try { db.exec('ALTER TABLE teacher_tokens ADD COLUMN teacher_id INTEGER DEFAULT 0'); } catch (e) { }
// ---------- tadbirlar rejasi: maktab tadbirlari (sana, mas'ul, sinflar, holati) ----------
db.exec(`CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, sana TEXT NOT NULL, vaqt TEXT DEFAULT '', nomi TEXT NOT NULL,
  turi TEXT DEFAULT '', sinflar TEXT DEFAULT '', masul TEXT DEFAULT '', joy TEXT DEFAULT '', holat TEXT DEFAULT 'rejada',
  izoh TEXT DEFAULT '', owner_id INTEGER DEFAULT 0, owner_name TEXT DEFAULT '', created_at INTEGER, updated_at INTEGER)`);
db.exec('CREATE INDEX IF NOT EXISTS events_sana ON events(sana)');
// qo'shimcha ustunlar: chorak rejasi, kategoriya va o'tkazilgandan keyingi hisobot
for (const col of ['chorak TEXT', 'oy TEXT', 'hafta TEXT', "tur TEXT DEFAULT 'tadbir'",
  'hisobot TEXT', 'hisobot_at INTEGER', 'hisobot_by TEXT', 'qatnashdi INTEGER'])
  try { db.exec('ALTER TABLE events ADD COLUMN ' + col); } catch (e) { }

const TOKEN_TTL = 30 * 24 * 3600e3;
db.prepare('DELETE FROM teacher_tokens WHERE created_at < ?').run(Date.now() - TOKEN_TTL);

// ---------- jonli sessiyalar (xotirada) ----------
const live = new Map();      // code -> session
const byToken = new Map();   // o'quvchi tokeni -> {s, p}
const teacherTokens = new Map(db.prepare('SELECT token,teacher_id FROM teacher_tokens').all().map(r => [r.token, r.teacher_id || 0])); // token -> ustoz id

function order(pid, idx, n) { // har bir o'quvchi uchun variantlar tartibi alohida aralashtiriladi
  let seed = (pid * 7919 + idx * 104729 + 13) >>> 0;
  const a = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const kindOf = it => it.kind || 'choice';
const norm = v => String(v ?? '').trim().toLowerCase().replace(/[\u02bb\u02bc\u2018\u2019`\u00b4]/g, "'").replace(/\s+/g, ' ');
const numOf = v => { const t = norm(v).replace(',', '.'); return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
const hintOf = it => { const m = /\u2192\s*(\p{L})\s*_{2,}/u.exec(String(it.text || '')); return m ? m[1].toLowerCase() : ''; };
function grade(it, raw) { // javobni tekshiradi: {sel, correct, score?, pending?} yoki null (noto'g'ri format)
  const k = kindOf(it);
  if (K.NEW_KINDS.includes(k)) return K.grade(it, raw);
  if (k === 'blank') {
    const text = String(raw ?? '').trim().slice(0, 200);
    if (!text || typeof raw !== 'string') return null;
    const n = numOf(text);
    // katta-kichik harf, oxirgi nuqta va tinish belgilari atrofidagi bo'shliqlar farq qilmaydi ("Toshkent." = "toshkent")
    const ok = t => it.answers.some(a => K.loose(a) === K.loose(t) || (n !== null && numOf(a) === n));
    const h = hintOf(it); // "→ s ______": bosh harf berilgan — o'quvchi 2-harfdan yozib ketsa ham to'g'ri ("hower" = "shower")
    return { sel: text, correct: ok(text) || (!!h && !norm(text).startsWith(h) && ok(h + text)) };
  }
  if (k === 'math') {
    const text = String(raw ?? '').trim().slice(0, 500);
    if (!text || typeof raw !== 'string') return null;
    return { sel: text, correct: it.answers.some(a => mathEq(a, text)) };
  }
  if (!Array.isArray(raw)) return null;
  const sel = raw.map(Number), n = it.options.length;
  if (sel.some(i => !Number.isInteger(i) || i < 0 || i >= n)) return null;
  if (k === 'order' || k === 'match') {
    if (sel.length !== n || (k === 'order' && new Set(sel).size !== n)) return null;
    return { sel, correct: sel.every((v, i) => v === i) };
  }
  const u = [...new Set(sel)].sort((a, c) => a - c);
  if (!u.length) return null;
  if (k === 'poll') return u.length === 1 ? { sel: u, correct: false } : null;
  if (it.correct.length === 1 && u.length !== 1) return null;
  const right = [...it.correct].sort((a, c) => a - c);
  if (it.each && right.length > 1) { // "Choose TWO letters": har bir to'g'ri harf — alohida ball; ortiqcha belgilab bo'lmaydi
    if (u.length > right.length) return null;
    const hit = u.filter(v => right.includes(v)).length;
    return { sel: u, correct: hit === right.length && u.length === right.length, score: hit / right.length };
  }
  return { sel: u, correct: u.length === right.length && u.every((v, i) => v === right[i]) };
}
// Savolga tegishli o'qish matni (reading): undan oldingi eng yaqin "passage" elementi.
// Guruh slayd yoki keyingi matn bilan tugaydi; matnda "count" bo'lsa — faqat undan keyingi shuncha savolga tegishli.
// «Writing Task» topshirig'i o'qish matniga tegishli emas — o'zining alohida sahifasida chiqadi (matnga savollar soni aniq yozilgan bo'lsa — o'sha hisob).
const isWriting = it => !!it && kindOf(it) === 'open' && /^\W*writing task/i.test(it.head || '');
function passageFor(items, idx) {
  let q = 0; const wr = isWriting(items[idx]);
  for (let j = idx - 1; j >= 0; j--) {
    const x = items[j];
    if (x.type === 'passage') return (x.count ? q >= x.count : wr) ? null : x;
    if (x.type === 'slide') return null;
    if (x.type === 'question') q++;
  }
  return null;
}
function clientItem(it, pid, idx, items) { // o'quvchiga yuboriladigan savol (to'g'ri javobsiz)
  const k = kindOf(it), o = { type: 'question', kind: k, text: it.text }; if (it.image) o.image = it.image; if (it.head) o.head = it.head;
  if (k === 'open' && /^\s*(True|False)\b/.test(String(it.sample || ''))) o.tfc = true; // True/False + noto'g'ri bo'lsa to'g'risini yozish: o'quvchida tanlov tugmalari
  const ps = items && passageFor(items, idx);
  if (ps) o.passage = { title: ps.title, text: ps.text, image: ps.image };
  if (K.NEW_KINDS.includes(k)) return K.client(it, o);
  const sh = n => { const a = order(pid, idx, n); if (n > 1 && a.every((v, i) => v === i)) a.push(a.shift()); return a; };
  if (k === 'choice') {
    o.multi = it.correct.length > 1;
    const ids = it.fixed ? it.options.map((_, i) => i) : order(pid, idx, it.options.length); // "aralashtirmaslik" belgilangan bo'lsa — asl tartib
    o.options = ids.map(i => ({ id: i, text: it.options[i] }));
    if (it.fixed) o.letters = true; // a) b) c) harflari bilan ko'rsatiladi
    if (it.tfng) { o.tfng = true; delete o.letters; } // TRUE / FALSE / NOT GIVEN — bir qatorda
    if (it.dd) { o.dd = true; delete o.letters; } // ro'yxatdan tanlash (matching headings, sentence endings)
    if (it.each && it.correct.length > 1) o.pick = it.correct.length; // "Choose TWO letters"
  }
  else if (k === 'blank' && it.root) o.root = it.root; // word formation: qavsdagi o'zak so'z
  else if (k === 'tf' || k === 'poll') o.options = it.options.map((t, i) => ({ id: i, text: t }));
  else if (k === 'order') o.options = sh(it.options.length).map(i => ({ id: i, text: it.options[i] }));
  else if (k === 'match') { o.left = it.options; o.right = sh(it.rights.length).map(i => ({ id: i, text: it.rights[i] })); }
  return o;
}
function normLatex(x) { return String(x ?? '').replace(/\s+/g, '').replace(/\\left|\\right/g, '').replace(/\\dfrac|\\tfrac/g, '\\frac').replace(/\\cdot/g, '\\times').replace(/\^\{(\w)\}/g, '^$1').replace(/_\{(\w)\}/g, '_$1'); }
function latexNum(x) { // formulani songa aylantirishga urinadi (o'zgaruvchisiz ifodalar uchun)
  let t = String(x ?? '').replace(/\\left|\\right/g, '').replace(/\\dfrac|\\tfrac/g, '\\frac');
  for (let i = 0; i < 6; i++) t = t.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '(($1)/($2))');
  t = t.replace(/\\sqrt\{([^{}]*)\}/g, 'Math.sqrt($1)').replace(/\\pi/g, 'Math.PI').replace(/\\times/g, '*').replace(/\\cdot/g, '*').replace(/\\div/g, '/');
  t = t.replace(/\^\{([^{}]*)\}/g, '**($1)').replace(/\^(-?\d+(?:\.\d+)?)/g, '**($1)');
  t = t.replace(/[{}]/g, '').replace(/,/g, '.');
  if (t.replace(/Math\.sqrt|Math\.PI|\*\*|[-+*/(). \d]/g, '') !== '') return null;
  try { const v = Function('"use strict";return (' + t + ')')(); return typeof v === 'number' && isFinite(v) ? v : null; } catch { return null; }
}
function mathEq(a, b) { if (!a || !b) return false; if (normLatex(a) === normLatex(b)) return true; const na = latexNum(a), nb = latexNum(b); return na !== null && nb !== null && Math.abs(na - nb) < 1e-9; }
// savol "og'irligi": qutili bo'sh joyli matn (masalan 5 ta ta'rif) — bo'sh joylar soni bo'yicha savol hisoblanadi
// qn — ustoz ko'rsatgan son; bo'lmasa: qutili matn — bo'sh joylar soni, ixtiyoriy izoh — 0, qolganlari — 1
const qw = it => Number.isInteger(it.qn) ? it.qn : kindOf(it) === 'cloze' && (it.bank || it.num) ? K.parseCloze(it.cloze).gaps.length : it.each && kindOf(it) === 'choice' ? it.correct.length : it.optional ? 0 : 1;
function bankDraw(s) { // test bazasi: yangi o'quvchiga savollar to'plami (kam tushganlari birinchi)
  const used = new Map();
  for (const p of s.parts.values()) for (const i of p.order.flat()) used.set(i, (used.get(i) || 0) + 1);
  const pages = B.draw(s.items, examPages(s.items, 0, { keepOrder: true }), s.settings.draw, used);
  if (s.settings.free) return pages.sort((a, b) => a[0] - b[0]); // erkin tartib: bo'limlar testdagi tartibda (Questions 1–6, 7–8 ...)
  return s.settings.keepOrder ? pages : B.shuffle(pages);
}
// matching (6–10 ↔ a–f): ro'yxatdan tanlanadigan ketma-ket savollar (variantlari va ko'rsatmasi bir xil) — bitta sahifada, bitta moslashtirish bo'lib chiqadi
function ddJoin(items, i) {
  const a = items[i - 1], b = items[i], dd = x => x && x.type === 'question' && kindOf(x) === 'choice' && x.dd && x.correct.length === 1;
  return !!(dd(a) && dd(b) && !b.image && a.options.join('\n') === b.options.join('\n') && (!b.head || b.head === a.head) && passageFor(items, i - 1) === passageFor(items, i));
}
function examPages(items, pid, settings) { // [[idx], [idx, idx, ...] (reading guruhi), ...]
  const pages = []; let cur = null, curPs = null;
  items.forEach((it, i) => {
    if (it.type !== 'question' || kindOf(it) === 'poll') return;
    const ps = passageFor(items, i);
    if (cur && ((ps && ps === curPs) || ddJoin(items, i))) cur.push(i); else { cur = [i]; pages.push(cur); curPs = ps; }
  });
  return settings && (settings.keepOrder || settings.free) ? pages : order(pid, 9999, pages.length).map(k => pages[k]);
}
const pageDone = (s, p, pg) => pg.every(idx => s.answers.has(idx) && s.answers.get(idx).has(p.id));
const qDone = (s, p) => s.settings.free // erkin tartib: javob yozilgan savollar (topshirgach — baholangan javoblar)
  ? p.order.flat().reduce((t, i) => { const w = qw(s.items[i]); if (p.fin) return t + (s.answers.has(i) && s.answers.get(i).has(p.id) ? w : 0); const v = p.draft.get(i); if (!v) return t; return t + (Array.isArray(v.d) && v.d.length === w && w > 1 && kindOf(s.items[i]) === 'cloze' ? v.d.filter(x => x != null && String(x).trim() !== '').length : w); }, 0)
  : p.order.slice(0, p.pos).flat().reduce((t, i) => t + qw(s.items[i]), 0);
const qAll = (s, p) => p.order.flat().reduce((t, i) => t + qw(s.items[i]), 0);
const optDist = (it, am) => { const d = it.options.map(() => 0); for (const a of am.values()) a.selected.forEach(i => d[i]++); return d; };
const qNo = (s, idx) => s.items.slice(0, idx + 1).filter(i => i.type === 'question').length;
const qTotal = s => s.items.filter(i => i.type === 'question').length;
const board = s => [...s.parts.values()].sort((a, b) => b.score - a.score);

// online topshiriq (s.closesAt): har bir o'quvchining vaqti o'zi kirgan paytdan boshlanadi, havola yopilish vaqtidan oshmaydi
const partEnd = (s, p) => s.closesAt ? Math.min(p.joinedAt + s.duration * 60000, s.closesAt) : s.deadline;
const partDone = (s, p) => p.pos >= p.order.length || (!!s.closesAt && Date.now() > partEnd(s, p) + 500);
const allDone = s => !s.closesAt && !s.settings.waitLate && [...s.parts.values()].every(x => x.pos >= x.order.length); // topshiriq faqat muddat tugaganda yoki ustoz tugatganda yopiladi
function partTimer(s, p) { // shaxsiy vaqt tugaganda o'quvchi va ustoz ekranini yangilash
  if (!s.closesAt) return;
  const left = partEnd(s, p) - Date.now();
  if (left <= 0 && s.settings.free && s.status === 'exam') return finalize(s, p); // server o'chiq paytida vaqti tugagan
  if (left > 0 && left < 2 ** 31 - 1) setTimeout(() => { if (s.status !== 'ended') { if (s.settings.free && s.status === 'exam') finalize(s, p); pushStudent(s, p); pushTeachers(s); } }, left + 600).unref();
}
// ---------- erkin tartib (ingliz tili, IELTS uslubi) ----------
// javoblar topshirilguncha "draft" da turadi; "Topshirish" bosilganda yoki vaqt tugaganda baholanib, hisobotga yoziladi
function gradeLoose(it, a) { // chala javob: masalan 5 ta bo'sh joydan 3 tasi to'ldirilgan — to'ldirilganlari hisoblanadi
  const g = grade(it, a); if (g) return g;
  if (kindOf(it) === 'cloze' && Array.isArray(a)) {
    const n = K.parseCloze(it.cloze).gaps.length; if (a.length !== n) return null;
    const sel = a.map(v => String(v ?? '').trim().slice(0, 100)); if (!sel.some(Boolean)) return null;
    const r = K.clozeMarks(it, sel).filter(Boolean).length;
    return { sel, correct: false, score: r / n };
  }
  return null;
}
function applyDraft(s, p, list) {
  const mine = new Set(p.order.flat());
  for (const x of (Array.isArray(list) ? list : []).slice(0, 400)) {
    const i = Number(x && x.idx); if (!mine.has(i)) continue;
    if (x.d == null) { p.draft.delete(i); continue; }
    const v = { d: x.d, a: x.a }; if (JSON.stringify(v).length <= 40000) p.draft.set(i, v);
  }
  db.prepare('UPDATE participants SET draft=? WHERE id=?').run(JSON.stringify(Object.fromEntries(p.draft)), p.id);
}
function finalize(s, p) {
  if (!s.settings.free || p.fin) return;
  p.fin = true;
  const idxs = p.order.flat(), start = s.closesAt ? p.joinedAt : s.startedAt || p.joinedAt;
  const per = Math.max(0, Math.round((Math.min(Date.now(), partEnd(s, p)) - start) / Math.max(1, idxs.length)));
  for (const i of idxs) {
    const v = p.draft.get(i), it = s.items[i]; if (!v || !it) continue;
    const g = gradeLoose(it, v.a); if (!g) continue;
    const score = g.score ?? (g.correct ? 1 : 0), status = g.pending ? 'pending' : null, points = g.pending || !score ? 0 : Math.round(it.points * score);
    if (!s.answers.has(i)) s.answers.set(i, new Map());
    if (s.answers.get(i).has(p.id)) continue;
    s.answers.get(i).set(p.id, { selected: g.sel, correct: g.correct, timeMs: per, points, score, status });
    db.prepare('INSERT OR IGNORE INTO answers(session_id,participant_id,item_index,selected,correct,time_ms,points,status) VALUES(?,?,?,?,?,?,?,?)')
      .run(s.id, p.id, i, JSON.stringify(g.sel), g.correct ? 1 : 0, per, points, status);
  }
  p.pos = p.order.length;
  db.prepare('UPDATE participants SET fin=1 WHERE id=?').run(p.id);
}
function studentState(s, p) {
  const st = { status: s.status, title: s.title, name: p.name, score: p.score, qNo: qNo(s, s.index), qTotal: s.settings.bank && s.mode === 'exam' ? qAll(s, p) : qTotal(s) };
  if (s.status === 'exam') { // mustaqil rejim: har bir o'quvchi o'z savolida
    const done = partDone(s, p), d = qDone(s, p);
    st.qTotal = qAll(s, p); st.qNo = Math.min(d + 1, st.qTotal);
    st.exam = { remainingMs: Math.max(0, partEnd(s, p) - Date.now()), done };
    if (s.closesAt) st.exam.task = { closesAt: s.closesAt, timeUp: p.pos < p.order.length && Date.now() > partEnd(s, p), minutes: s.duration };
    if (!done && s.settings.free) { // erkin tartib: hamma savollar birdan, o'qish matnlari alohida (takrorlanmasin)
      const ps = [], pmap = new Map();
      st.free = true; st.pages = p.order;
      st.items = p.order.flat().map(idx => {
        const o = { ...clientItem(s.items[idx], p.id, idx, s.items), idx, qn: qw(s.items[idx]) }, src = passageFor(s.items, idx);
        if (o.passage) { if (!pmap.has(src)) { pmap.set(src, ps.length); ps.push(o.passage); } o.pi = pmap.get(src); delete o.passage; }
        return o;
      });
      st.passages = ps; st.item = st.items[0];
      st.draft = Object.fromEntries([...p.draft].map(([i, v]) => [i, v.d]));
      return st;
    }
    if (!done) { // sahifadagi barcha savollar (reading guruhi bo'lsa — bir nechta)
      const pg = p.order[p.pos];
      st.items = pg.map(idx => ({ ...clientItem(s.items[idx], p.id, idx, s.items), idx }));
      st.item = st.items[0];
      st.qTo = d + pg.reduce((t, i) => t + qw(s.items[i]), 0);
    }
    return st;
  }
  const it = s.items[s.index];
  if (it && ['question', 'reveal', 'slide'].includes(s.status)) {
    if (it.type === 'slide' || it.type === 'passage') st.item = { type: it.type, title: it.title, text: it.text, image: it.image };
    else {
      const am = s.answers.get(s.index) || new Map(), a = am.get(p.id), k = kindOf(it);
      st.item = { ...clientItem(it, p.id, s.index, s.items), time: it.time, remainingMs: Math.max(0, s.deadline - Date.now()) };
      st.answered = !!a; st.selected = a ? a.selected : null;
      if (s.status === 'reveal') {
        st.reveal = { ok: !!(a && a.correct), points: a ? a.points : 0 };
        if (it.explanation) st.reveal.explanation = it.explanation;
        if (k === 'choice' || k === 'tf') st.reveal.correct = it.correct;
        if (k === 'blank' || k === 'math') st.reveal.answer = it.answers[0];
        if (k === 'poll') st.reveal.dist = optDist(it, am);
        if (K.NEW_KINDS.includes(k)) Object.assign(st.reveal, K.reveal(it, a));
        if (a && a.score > 0 && a.score < 1) st.reveal.partial = true;
      }
    }
  }
  if (s.status === 'ended') {
    const b = board(s);
    st.rank = b.indexOf(p) + 1; st.count = b.length;
    st.top = b.slice(0, 5).map(x => ({ name: x.name, score: x.score }));
  }
  if (s.mode !== 'exam') st.game = G.studentGame(s, p);
  return st;
}
function teacherState(s) {
  const it = s.items[s.index], am = s.answers.get(s.index) || new Map();
  const st = {
    status: s.status, code: s.code, title: s.title, index: s.index, total: s.items.length, sessionId: s.id, closesAt: s.closesAt || 0, waitLate: !!s.settings.waitLate,
    qNo: qNo(s, s.index), qTotal: qTotal(s), bankDraw: s.mode === 'exam' && s.settings.bank ? Math.min(s.settings.draw, qTotal(s)) : 0, mode: s.mode, duration: s.duration,
    participants: board(s).map(p => ({ id: p.id, name: p.name, score: p.score, answered: am.has(p.id), blur: p.blur, viol: p.viol, online: p.res.size > 0, progress: s.mode === 'exam' ? qDone(s, p) : p.pos, qCount: s.mode === 'exam' ? qAll(s, p) : p.order.length, pagesDone: p.pos, pagesAll: p.order.length, done: s.mode === 'exam' && partDone(s, p), ...(s.settings.free ? { fin: !!p.fin } : {}), joinedAt: p.joinedAt, ...(s.mode !== 'exam' ? G.teacherPart(s, p) : {}) }))
  };
  if (s.mode !== 'exam') st.game = G.teacherGame(s);
  if (s.status === 'exam') st.remainingMs = Math.max(0, s.deadline - Date.now());
  if (it && s.status !== 'lobby' && s.status !== 'ended') {
    st.item = it;
    if (it.type === 'question') {
      const ps = passageFor(s.items, s.index); if (ps) st.passage = { title: ps.title, text: ps.text, image: ps.image }; // proyektorda matn chapda
      st.remainingMs = Math.max(0, s.deadline - Date.now());
      st.answeredCount = am.size;
      if (s.status === 'reveal') {
        const k = kindOf(it);
        st.okCount = [...am.values()].filter(a => a.correct).length;
        if (['choice', 'tf', 'poll'].includes(k)) st.dist = optDist(it, am);
        if (['blank', 'math', 'fix', 'solve', 'words'].includes(k)) { // eng ko'p uchragan javoblar
          const t = new Map();
          for (const a of am.values()) { const txt = k === 'solve' ? a.selected.answer : k === 'words' ? a.selected.join(' ') + (it.end || '') : a.selected, e = t.get(norm(txt)) || { text: txt, count: 0, correct: a.correct }; e.count++; t.set(norm(txt), e); }
          st.texts = [...t.values()].sort((x, y) => y.count - x.count).slice(0, 8);
        }
        if (k === 'cloze') { // har bir bo'sh joy bo'yicha nechta o'quvchi to'g'ri yozgan
          const n = K.parseCloze(it.cloze).gaps.length; st.gapOk = Array(n).fill(0);
          for (const a of am.values()) K.clozeMarks(it, a.selected).forEach((ok, i) => { if (ok) st.gapOk[i]++; });
        }
        if (k === 'finderr') { // har bir so'zni nechta o'quvchi xato deb belgilagan
          st.tokDist = K.tokens(it.sentence).map(() => 0);
          for (const a of am.values()) a.selected.forEach(i => st.tokDist[i]++);
        }
        if (K.MANUAL.has(k)) st.pendingCount = [...am.values()].filter(a => a.status === 'pending').length;
        st.partialCount = [...am.values()].filter(a => a.score > 0 && a.score < 1).length;
      }
    }
  }
  return st;
}
const sse = (res, obj) => { try { res.write('data: ' + JSON.stringify(obj) + '\n\n'); } catch {} };
const pushStudent = (s, p) => p.res.forEach(r => sse(r, studentState(s, p)));
const pushTeachers = s => { s.lastAct = Date.now(); const st = teacherState(s); s.teachers.forEach(r => sse(r, st)); };
const pushAll = s => { s.parts.forEach(p => pushStudent(s, p)); pushTeachers(s); };

const startedOf = s => { const r = db.prepare('SELECT started_at FROM sessions WHERE id=?').get(s.id); return r ? r.started_at : 0; };
// 3 soatdan beri o'quvchisiz turgan sessiyalar avtomatik yopiladi (unutilgan lobbi)
// Unutilgan dars: o'quvchilari bor, lekin 2 soat hech qanday harakat bo'lmagan (ustoz "Tugatish"ni bosmay chiqib ketgan) —
// sessiya o'zi tugatiladi: natijalar hisobotga tushadi va markazga yuboriladi. Imtihon vaqti tugaganda baribir o'zi yopiladi; online topshiriq — muddati bo'yicha.
const IDLE_END = (Number(process.env.IDLE_END_MIN) || 120) * 60e3; // sinov uchun IDLE_END_MIN bilan qisqartirish mumkin
setInterval(() => { for (const s of [...live.values()]) if (s.status !== 'ended' && s.parts.size && !s.closesAt && !(s.mode === 'exam' && s.status === 'exam') && Date.now() - (s.lastAct || 0) > IDLE_END) { console.log(`  [Sessiya] "${s.title}" (kod ${s.code}) — uzoq harakatsiz, avtomatik tugatildi (natijalar saqlandi)`); endSession(s); } }, Math.min(5 * 60e3, IDLE_END)).unref();
setInterval(() => { for (const s of [...live.values()]) if (s.status !== 'ended' && !s.parts.size && !s.closesAt && Date.now() - startedOf(s) > 3 * 3600e3) { console.log(`  [Sessiya] "${s.title}" (kod ${s.code}) — 3 soat o'quvchisiz, yopildi`); discardSession(s); } }, 10 * 60e3).unref();
const persistLive = s => { try { db.prepare('UPDATE sessions SET mode=?,duration=?,idx=?,status=?,phase_at=? WHERE id=?').run(s.mode, s.duration, s.index, s.status, s.startedAt || 0, s.id); } catch (e) { } };
function reveal(s) {
  if (s.status !== 'question') return;
  clearTimeout(s.timer);
  s.status = 'reveal';
  const am = s.answers.get(s.index) || new Map();
  G.beforeReveal(s); // o'rinlar o'zgarishini (▲▼) ko'rsatish uchun
  for (const [pid, a] of am) s.parts.get(pid).score += a.points; // ball faqat javoblar ochilganda qo'shiladi
  G.afterReveal(s, s.items[s.index], am);
  persistLive(s);
  pushAll(s);
}
const saveGold = s => { if (s.game && s.game.type === 'treasure') for (const p of s.parts.values()) db.prepare('UPDATE participants SET gold=? WHERE id=?').run(p.gold || 0, p.id); };
function settleChests(s) { if (s.game && s.game.type === 'treasure' && G.resolveChests(s).length) saveGold(s); }
// o'quvchi qo'shilmagan sessiya — bo'sh hisobot qoldirmasdan o'chiriladi
function discardSession(s) {
  clearTimeout(s.timer); s.status = 'ended';
  s.teachers.forEach(r => { sse(r, { status: 'invalid' }); try { r.end(); } catch (e) { } });
  live.delete(s.code);
  db.prepare('DELETE FROM sessions WHERE id=?').run(s.id);
  try { db.prepare('DELETE FROM sync_queue WHERE session_id=?').run(s.id); } catch (e) { }
}
function endSession(s) {
  if (s.status === 'ended') return;
  if (!s.parts.size) return discardSession(s);
  if (s.status === 'question') reveal(s);
  settleChests(s);
  clearTimeout(s.timer);
  if (s.mode === 'exam' && s.settings.free) s.parts.forEach(p => finalize(s, p)); // topshirmaganlarning saqlangan javoblari ham hisobga olinadi
  if (s.mode === 'exam') for (const am of s.answers.values()) for (const [pid, a] of am) s.parts.get(pid).score += a.points;
  s.status = 'ended';
  db.prepare('UPDATE sessions SET ended_at=?, status=? WHERE id=?').run(Date.now(), 'ended', s.id);
  if (SY.linked) { SY.enqueue(s.id); setTimeout(() => SY.syncNow().catch(() => { }), 1500).unref(); } // natija markazga (internet bo'lmasa — navbatda kutadi)
  else { autoAiGrade(s.id); autoReview(s.id); } // ochiq javoblarni AI o'zi baholaydi (yoqilgan bo'lsa)
  pushAll(s);
  setTimeout(() => { s.parts.forEach(p => byToken.delete(p.token)); live.delete(s.code); }, 3600e3).unref();
  backupDb();
}
function next(s) {
  if (s.status === 'ended') return;
  if (s.mode === 'exam') {
    if (s.status !== 'lobby') return;
    s.status = 'exam'; s.startedAt = Date.now(); s.deadline = s.startedAt + s.duration * 60000;
    s.parts.forEach(p => { p.shownAt = s.startedAt; });
    s.timer = setTimeout(() => endSession(s), s.duration * 60000 + 400);
    persistLive(s);
    return pushAll(s);
  }
  if (s.status === 'question') return reveal(s);
  settleChests(s);
  s.parts.forEach(p => { p.chest = null; });
  s.index++;
  if (s.index >= s.items.length) return endSession(s);
  const it = s.items[s.index];
  if (it.type !== 'question') { s.status = 'slide'; s.startedAt = Date.now(); } // slayd yoki o'qish matni (passage)
  else {
    s.status = 'question'; s.startedAt = Date.now(); s.deadline = s.startedAt + it.time * 1000;
    s.answers.set(s.index, new Map());
    s.timer = setTimeout(() => reveal(s), it.time * 1000 + 400);
  }
  persistLive(s);
  pushAll(s);
}
// O'quvchini sessiyadan chiqarish: javoblari ham o'chiriladi (hisobotga kirmaydi), shu ism bilan qayta kira olmaydi
function kick(s, pid) {
  const p = s.parts.get(pid);
  if (!p) return false;
  p.res.forEach(r => { sse(r, { status: 'kicked' }); try { r.end(); } catch (e) { } });
  s.parts.delete(pid); byToken.delete(p.token);
  s.banned.add(p.name.toLowerCase().replace(/ \(\d+\)$/, ''));
  for (const am of s.answers.values()) am.delete(pid);
  db.prepare('DELETE FROM answers WHERE participant_id=?').run(pid);
  db.prepare('DELETE FROM participants WHERE id=?').run(pid);
  // qolganlarning hammasi javob bergan bo'lsa, odatdagidek davom etadi
  if (s.status === 'question' && s.parts.size && (s.answers.get(s.index) || new Map()).size >= s.parts.size) reveal(s);
  else if (s.status === 'exam' && s.parts.size && allDone(s)) endSession(s);
  else pushAll(s);
  return true;
}
// Server qayta ishga tushganda tugamagan sessiyalarni tiklash
function restoreSessions() {
  const rows = db.prepare('SELECT * FROM sessions WHERE ended_at IS NULL').all();
  for (const row of rows) {
    if (!row.status || row.status === 'ended') { db.prepare('UPDATE sessions SET ended_at=? WHERE id=?').run(Date.now(), row.id); continue; }
    const items = JSON.parse(row.items);
        const s = { id: row.id, code: row.code, title: row.title, items, mode: row.mode || 'live', duration: row.duration || 20,
      status: row.status, index: row.idx == null ? -1 : row.idx, startedAt: row.phase_at || 0, deadline: 0, timer: null, closesAt: row.closes_at || 0, lastAct: row.phase_at || row.started_at || Date.now(),
      parts: new Map(), answers: new Map(), teachers: new Set(), owner: row.owner_id || 0, banned: new Set(), settings: parseSettings(row.settings), game: G.parse(row.mode === 'exam' ? null : row.game), feed: [] };
    for (const p of db.prepare('SELECT id,name,token,blur,viol,team,gold,joined_at,qs,draft,fin FROM participants WHERE session_id=? ORDER BY id').all(row.id)) {
      const part = { id: p.id, name: p.name, token: p.token, joinedAt: p.joined_at || Date.now(), score: 0, team: p.team, gold: p.gold || 0, streak: 0, blur: p.blur || 0, viol: parseViol(p.viol), res: new Set(), pos: 0, shownAt: Date.now(), order: qsOf(p.qs) || examPages(items, p.id, s.settings), draft: draftOf(p.draft), fin: !!p.fin };
      s.parts.set(p.id, part); byToken.set(p.token, { s, p: part });
    }
    for (const a of db.prepare('SELECT participant_id AS pid,item_index AS idx,selected,correct,time_ms,points,status FROM answers WHERE session_id=?').all(row.id)) {
      if (!s.answers.has(a.idx)) s.answers.set(a.idx, new Map());
      const it = items[a.idx] || {}, mx = it.points || 0;
      s.answers.get(a.idx).set(a.pid, { selected: JSON.parse(a.selected), correct: !!a.correct, timeMs: a.time_ms, points: a.points, status: a.status, score: a.correct ? 1 : mx ? a.points / mx : 0 });
    }
    if (s.mode !== 'exam') { // ballni ochilgan savollardan tiklash
      const revealed = i => i < s.index || (i === s.index && s.status === 'reveal');
      for (const [pid, part] of s.parts) { let sc = 0; for (const [idx, am] of s.answers) if (revealed(idx)) { const a = am.get(pid); if (a) sc += a.points; } part.score = sc; }
      G.rebuildStreaks(s, revealed);
    }
    live.set(row.code, s);
    if (s.mode === 'exam' && s.status === 'exam') {
      s.deadline = s.closesAt || s.startedAt + s.duration * 60000;
      for (const part of s.parts.values()) { const k = part.order.findIndex(pg => !pageDone(s, part, pg)); part.pos = s.settings.free ? (part.fin ? part.order.length : 0) : k < 0 ? part.order.length : k; partTimer(s, part); }
      const left = s.deadline - Date.now();
      if (left <= 0 || (s.parts.size && allDone(s))) endSession(s);
      else s.timer = setTimeout(() => endSession(s), left + 400);
    } else if (s.status === 'question') {
      s.deadline = s.startedAt + s.items[s.index].time * 1000;
      const left = s.deadline - Date.now();
      if (left <= 0) reveal(s); else s.timer = setTimeout(() => reveal(s), left + 400);
    }
  }
  if (rows.length) console.log(`  (${live.size} ta tugamagan sessiya tiklandi)`);
}

// ---------- yordamchi funksiyalar ----------
const send = (res, code, obj, headers) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }); res.end(JSON.stringify(obj)); };
const fail = (res, code, msg) => send(res, code, { error: msg });
function readRaw(req) {
  return new Promise((ok, bad) => {
    const c = []; let n = 0;
    req.on('data', d => { n += d.length; if (n > 8e6) { bad(new Error('big')); req.destroy(); } else c.push(d); });
    req.on('end', () => ok(Buffer.concat(c)));
    req.on('error', bad);
  });
}
function readBody(req) {
  return new Promise((ok, bad) => {
    let d = '', n = 0;
    req.on('data', c => { n += c.length; if (n > 2e6) { bad(new Error('big')); req.destroy(); } else d += c; });
    req.on('end', () => { try { ok(d ? JSON.parse(d) : {}); } catch (e) { bad(e); } });
    req.on('error', bad);
  });
}
const tokenOf = req => { const m = /(?:^|;\s*)tk=([a-f0-9]+)/.exec(req.headers.cookie || ''); return m ? m[1] : null; };
// markaziy server bilan sinxronlash (sync.js): rejim config.json dan — central / centralUrl+deviceKey / mustaqil
const UP = require('./updater.js')(ROOT); // dastur yangilanishi (markaz beradi, sinfxona kompyuteri oladi)
const SY = require('./sync.js')(db, cfg, { send, fail, readBody, updater: UP, uploadsDir: path.join(ROOT, 'data', 'uploads'), imgExt, liveCount: () => { for (const s of [...live.values()]) if (s.status !== 'ended' && !s.parts.size && !s.closesAt) discardSession(s); return [...live.values()].filter(s => s.status !== 'ended').length; }, onResults: sid => { regradeHint(sid); regradeWords(sid); autoAiGrade(sid); autoReview(sid); }, aiConfigured: () => !!ai.pickProvider(cfg) });
const readOnlyQuiz = q => SY.linked && q && q.origin === 'central'; // lokal serverda markazdan olingan test — faqat o'qish uchun
const CENTRAL_ONLY = "Bu amal markaziy serverda bajariladi (lokal server markazga ulangan)";
// login urinishlari: bitta IP dan 10 daqiqada 10 ta xato — 10 daqiqa kutish (server internetda turganda muhim)
const loginFails = new Map();
function currentTeacher(req) { // kirgan ustoz yoki null (o'chirilgan ustozning tokeni yaroqsiz)
  const tk = tokenOf(req); if (!tk || !teacherTokens.has(tk)) return null;
  const t = teacherById(teacherTokens.get(tk));
  if (!t) { teacherTokens.delete(tk); return null; }
  return t;
}
function dropTokens(tid) { for (const [tk, id] of teacherTokens) if (id === tid) teacherTokens.delete(tk); db.prepare('DELETE FROM teacher_tokens WHERE teacher_id=?').run(tid); }
function openSSE(req, res) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write(': ok\n\n');
}
setInterval(() => live.forEach(s => { s.teachers.forEach(r => r.write(': ping\n\n')); s.parts.forEach(p => p.res.forEach(r => r.write(': ping\n\n'))); }), 20000).unref();

// markaziy serverning internetdagi manzili (HTTPS proksi orqali): config.json dagi publicUrl yoki so'rov manzili
const publicUrl = req => String(cfg.publicUrl || `${String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || 'https'}://${req.headers['x-forwarded-host'] || req.headers.host}`).replace(/\/+$/, '');
// lokal kompyuter: hisobot markazga yuborilganmi, navbatdami, xato bormi
function syncInfo(s) {
  if (s.synced_at) return { synced: true };
  const q = db.prepare('SELECT done_at,last_error,attempts FROM sync_queue WHERE session_id=?').get(s.id);
  return { synced: false, queued: !!(q && !q.done_at), syncErr: q && !q.done_at && q.last_error ? q.last_error : '' };
}
function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(`http://${a.address}:${PORT}`);
  return out;
}
const imgOk = v => (typeof v === 'string' && /^\/uploads\/[a-f0-9]{8,}\.(png|jpg|jpeg|gif|webp)$/.test(v)) ? v : undefined;
function cleanItems(items, allowEmpty) {
  if (allowEmpty && Array.isArray(items) && !items.length) return [];
  if (!Array.isArray(items) || !items.length) throw new Error("Kamida bitta savol yoki slayd qo'shing");
  return items.map((it, n) => {
    const where = `${n + 1}-element: `;
    if (it.type === 'slide' || it.type === 'passage') { // passage — o'qish matni (reading): keyingi savollar yonida ko'rinadi
      const title = String(it.title || '').trim().slice(0, 200), text = String(it.text || '').replace(/\r\n/g, '\n').trim().slice(0, 20000), sim = imgOk(it.image);
      if (!title && !text && !sim) throw new Error(where + (it.type === 'passage' ? "o'qish matni bo'sh" : "slayd bo'sh"));
      const sl = { type: it.type, title, text }; if (sim) sl.image = sim;
      if (it.type === 'passage' && parseInt(it.count) > 0) sl.count = Math.min(100, parseInt(it.count)); // nechta keyingi savolga tegishli
      return sl;
    }
    const text = String(it.text || '').replace(/\r\n/g, '\n').trim();
    if (!text) throw new Error(where + 'savol matni yozilmagan');
    const k = ['choice', 'tf', 'blank', 'math', 'order', 'match', 'poll', ...K.NEW_KINDS].includes(it.kind) ? it.kind : 'choice';
    const qim = imgOk(it.image), expl = String(it.explanation || '').trim().slice(0, 1000);
    const maxTime = K.MANUAL.has(k) || k === 'solve' ? 3600 : 600; // kod yozish va insho uchun 60 daqiqagacha
    const head = String(it.head || '').replace(/\r\n/g, '\n').trim().slice(0, 1000); // bo'lim ko'rsatmasi: savol ustida kichik shriftda
    const qn = parseInt(it.qn); // qog'oz testdagi nechta savolga teng (hisoblagich uchun, ixtiyoriy)
    const base = { type: 'question', kind: k, ...(head ? { head } : {}), ...(qn >= 0 && qn <= 50 ? { qn } : {}), text: text.slice(0, 10000), image: qim, explanation: expl || undefined, time: Math.min(maxTime, Math.max(5, parseInt(it.time) || 30)), points: Math.min(1000, Math.max(0, Number.isNaN(parseInt(it.points)) ? 100 : parseInt(it.points))) }; // 0 ball ham mumkin (masalan, ixtiyoriy izoh)
    if (K.NEW_KINDS.includes(k)) return K.clean(it, base, where);
    const list = a => (Array.isArray(a) ? a : []).map(o => String(o || '').trim());
    if (k === 'tf') return { ...base, options: ["To'g'ri", "Noto'g'ri"], correct: [(it.correct || [])[0] === 1 ? 1 : 0] };
    if (k === 'blank' || k === 'math') {
      const answers = list(it.answers).filter(Boolean);
      if (!answers.length) throw new Error(where + "to'g'ri javob yozilmagan");
      const root = k === 'blank' ? String(it.root || '').trim().slice(0, 60) : '';
      return root ? { ...base, answers, root } : { ...base, answers };
    }
    if (k === 'match') {
      const l = list(it.options), r = list(it.rights), options = [], rights = [];
      l.forEach((o, i) => { if (o && r[i]) { options.push(o); rights.push(r[i]); } });
      if (options.length < 2) throw new Error(where + "kamida 2 ta to'liq juftlik kerak");
      return { ...base, options, rights };
    }
    if (k === 'order' || k === 'poll') {
      const options = list(it.options).filter(Boolean);
      if (options.length < 2) throw new Error(where + (k === 'order' ? 'kamida 2 ta element kerak' : 'kamida 2 ta variant kerak'));
      return k === 'poll' ? { ...base, options, points: 0 } : { ...base, options };
    }
    const options = [], correct = [];
    (it.options || []).forEach((o, i) => { o = String(o || '').trim(); if (o) { if ((it.correct || []).includes(i)) correct.push(options.length); options.push(o); } });
    if (options.length < 2) throw new Error(where + 'kamida 2 ta variant kerak');
    if (!correct.length) throw new Error(where + "to'g'ri javob belgilanmagan");
    const extra = { ...(it.fixed || it.tfng || it.dd ? { fixed: true } : {}), ...(it.tfng ? { tfng: true } : {}), ...(it.dd ? { dd: true } : {}), ...(it.each && correct.length > 1 ? { each: true } : {}) };
    return { ...base, options, correct, ...extra }; // fixed — variantlar aralashtirilmaydi (a, b, c ...); tfng/dd — IELTS ko'rinishi; each — har bir to'g'ri variant alohida ball
  });
}
// bazaga savol qo'shish: ayni bir savol ikki marta kirmaydi (matni, variantlari va javobi bo'yicha)
const itemKey = it => JSON.stringify([it.type, kindOf(it), norm(it.text), it.cloze ? it.cloze.replace(/\[\[([^\[\]|]+?)\]\]/g, (m, b) => '[[' + b.split('/')[0].trim() + ']]') : 0, it.wrong, it.sentence, it.words, (it.options || []).map(norm).sort()]);
function mergeItems(old, add) {
  const seen = new Set(old.map(itemKey)), out = old.slice(); let added = 0, skipped = 0, open = false; // open — oxirida soni ko'rsatilmagan o'qish matni bor
  for (const it of old) if (it.type === 'passage') open = !it.count; else if (it.type === 'slide') open = false;
  for (let i = 0; i < add.length; i++) {
    const it = add[i];
    if (it.type === 'slide') continue; // bazada slayd kerak emas
    if (it.type === 'passage') { // matn o'z savollari bilan birga: soni aniq yoziladi (keyingi savollar matnga qo'shilib ketmasin)
      const qs = []; for (let j = i + 1; j < add.length && add[j].type === 'question' && (!it.count || qs.length < it.count); j++) qs.push(add[j]);
      if (!qs.length) continue;
      if (seen.has(itemKey(it))) { skipped += qs.length; i += qs.length; continue; }
      seen.add(itemKey(it)); out.push({ ...it, count: qs.length }, ...qs); added += qs.length; i += qs.length; continue;
    }
    if (kindOf(it) === 'poll' || seen.has(itemKey(it))) { skipped++; continue; }
    if (open) { closePassage(out); open = false; }
    seen.add(itemKey(it)); out.push(it); added++;
  }
  return { items: out, added, skipped };
}
function closePassage(items) { // oxirgi matnga tegishli savollar sonini yozib qo'yish
  let n = 0; for (let j = items.length - 1; j >= 0; j--) { if (items[j].type === 'question') n++; else { if (items[j].type === 'passage' && !items[j].count) items[j] = { ...items[j], count: n }; return; } }
}
// AI natijasi uchun: yaroqsiz savollar tashlab yuboriladi (bittasi xato bo'lsa, qolganlari yo'qolmasin)
function cleanItemsLoose(items) {
  const out = [];
  for (const it of Array.isArray(items) ? items : []) { try { out.push(cleanItems([it])[0]); } catch (e) { } }
  while (out.length && out[out.length - 1].type === 'passage') out.pop(); // oxirida savolsiz qolgan matn kerak emas
  if (!out.some(i => i.type === 'question')) throw new Error("AI yaroqli savol qaytarmadi. Qayta urinib ko'ring yoki mavzuni aniqroq yozing.");
  return out;
}
// Hisobot yo'nalishi (fan): testning fani → ustozning fani → sarlavha ("Ingliz tili · ...") → boshqa
const SUBJ_NAMES = { matematika: 'Matematika', informatika: 'Informatika', ingliz: 'Ingliz tili', onatili: 'Ona tili', boshqa: 'Boshqa' };
const SUBJ_TITLE = [['ingliz', /ingliz|english/i], ['informatika', /informatika|dasturlash|python/i], ['matematika', /matematika|algebra|geometriya/i], ['onatili', /ona[\s_-]*tili|adabiyot/i]]; // sarlavhaning istalgan joyida
function sessionSubject(row) {
  const q = row.quiz_id ? db.prepare('SELECT subject FROM quizzes WHERE id=?').get(row.quiz_id) : null;
  if (q && q.subject) return q.subject;
  const g = groupOf(row.owner_id || 0); if (g) return g;
  for (const [k, re] of SUBJ_TITLE) if (re.test(row.title || '')) return k;
  return 'boshqa';
}
function mastery(r) { // o'zlashtirish, % (ball bo'yicha; so'rovnoma hisobga olinmaydi)
  const qs = r.items.map((it, i) => ({ it, i })).filter(x => x.it.type === 'question' && kindOf(x.it) !== 'poll');
  const max = r.participants.reduce((t, p) => { const set = p.qs && new Set(p.qs); return t + qs.reduce((u, x) => u + (!set || set.has(x.i) ? x.it.points || 0 : 0), 0); }, 0);
  const got = r.answers.reduce((t, a) => t + (a.points || 0), 0);
  return max ? Math.round(got / max * 100) : 0;
}
const safeName = t => String(t || 'hisobot').replace(/[\u00b7·]/g, '-').replace(/[^\w .()'-]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 90);
function reportsZip(rows, label) {
  const names = ownerNames(), devs = SY.mode === 'central' ? SY.deviceNames() : null, d10 = t => new Date(t).toISOString().slice(0, 10);
  const files = [], sum = [['№', 'Test', 'Davr', 'Yo\'nalish', 'Ustoz', ...(devs ? ['Qayerdan'] : []), 'Sana', 'Qatnashchilar', "O'zlashtirish, %", 'Baholanmagan javoblar', 'Holati', 'Fayl']];
  rows.forEach((row, i) => {
    const sheets = reportSheets(row.id); if (!sheets) return;
    const r = reportData(row.id), file = `${d10(row.started_at)} ${safeName(row.title)} #${row.id}.xlsx`;
    files.push({ name: file, data: buildXlsx(sheets) });
    sum.push([i + 1, row.title, r.session.davr, SUBJ_NAMES[sessionSubject(row)] || '', names.get(row.owner_id || 0) || '—', ...(devs ? [row.device_id ? devs.get(row.device_id) || 'qurilma' : 'markaz'] : []), dstr(row.started_at), r.participants.length, mastery(r), r.answers.filter(a => a.status === 'pending').length, r.session.final === undefined ? '' : finalText(r.session), file]);
  });
  files.unshift({ name: '00 Umumiy jadval.xlsx', data: buildXlsx([{ name: 'Hisobotlar', rows: [[`${label} — ${rows.length} ta hisobot`], [], ...sum] }]) });
  return buildZip(files);
}
function reportData(id) {
  const s = db.prepare('SELECT id,title,items,started_at,ended_at,davr,settings FROM sessions WHERE id=?').get(id);
  if (!s) return null;
  const items = JSON.parse(s.items), acc = acceptedOf(id);
  return {
    session: { id: s.id, title: s.title, started_at: s.started_at, ended_at: s.ended_at, davr: s.davr || '', bank: !!parseSettings(s.settings).bank, ...finality(s.id) },
    items,
    participants: db.prepare('SELECT id,name,blur,viol,qs FROM participants WHERE session_id=? ORDER BY id').all(id).map(p => { const qs = qsOf(p.qs), o = { ...p, viol: parseViol(p.viol) }; delete o.qs; if (qs) o.qs = qs.flat(); return o; }), // qs — bazadan tushgan savollar
    answers: db.prepare('SELECT participant_id AS pid,item_index AS idx,selected,correct,time_ms,points,status,feedback FROM answers WHERE session_id=?').all(id)
      .map(a => {
        const o = { ...a, selected: JSON.parse(a.selected) }, it = items[a.idx];
        if (it && it.kind === 'cloze') o.marks = marksWith(it, o.selected, acc, a.idx); // har bir bo'sh joy to'g'rimi
        return o;
      }),
    changes: db.prepare('SELECT participant_id AS pid,item_index AS idx,old_points,new_points,old_status,teacher_name,at FROM grade_log WHERE session_id=? ORDER BY at').all(id),
  };
}
function reportCsv(r) {
  const qs = r.items.map((it, i) => ({ it, i })).filter(x => x.it.type === 'question' && kindOf(x.it) !== 'poll');
  const cell = v => /[";\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v;
  const rows = [["O'quvchi", 'Ball', "To'g'ri javoblar", 'Savollar soni', "O'rtacha vaqt (s)", 'Qoidabuzarlik (jami)', 'Oynadan chiqish', "To'liq ekrandan chiqish", 'Nusxalash/qo\'yish', 'Taqiqlangan tugmalar', 'Kengaytma', ...qs.map((q, n) => `S${n + 1}`)]];
  for (const p of r.participants) {
    const mine = r.answers.filter(a => a.pid === p.id), set = p.qs && new Set(p.qs), my = set ? qs.filter(q => set.has(q.i)).length : qs.length;
    const avg = mine.length ? (mine.reduce((t, a) => t + a.time_ms, 0) / mine.length / 1000).toFixed(1) : '';
    rows.push([p.name, mine.reduce((t, a) => t + a.points, 0), mine.filter(a => a.correct).length, my, avg, p.blur, ...VIOL_TYPES.map(t => p.viol[t] || 0),
      ...qs.map(q => { const a = mine.find(x => x.idx === q.i); return a ? (a.correct ? 1 : 0) : set && !set.has(q.i) ? '—' : ''; })]); // — : bu savol o'quvchiga tushmagan
  }
  return '﻿' + rows.map(r => r.map(cell).join(';')).join('\r\n');
}


// --- Wayground uslubidagi Excel hisobot (4 varaq) ---
const TYPE_LABEL = { choice: 'Multiple Choice', tf: 'True/False', blank: 'Fill-in-the-Blank', math: 'Math Response', order: 'Reorder', match: 'Match', poll: 'Poll',
  cloze: 'Cloze (Fill the gaps)', fix: 'Correct the Mistake', finderr: 'Find the Error', solve: 'Problem Solving', open: 'Open-ended', code: 'Coding' };
const pad2 = n => String(n).padStart(2, '0');
function hms(ms) { const t = Math.round(ms / 1000); return `${pad2(Math.floor(t / 3600))}:${pad2(Math.floor(t / 60) % 60)}:${pad2(t % 60)}`; }
const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '0%';
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function dstr(ms) { if (!ms) return ''; const d = new Date(ms); let h = d.getHours(); const ap = h < 12 ? 'AM' : 'PM'; h = h % 12 || 12; return `${DOW[d.getDay()]} ${pad2(d.getDate())} ${MON[d.getMonth()]} ${d.getFullYear()}, ${pad2(h)}:${pad2(d.getMinutes())} ${ap}`; }
function answerText(it, sel) {
  const k = kindOf(it);
  if (sel === null || sel === undefined) return '';
  if (K.NEW_KINDS.includes(k)) return K.answerText(it, sel);
  if (k === 'blank' || k === 'math') return String(sel);
  if (!Array.isArray(sel)) return '';
  if (k === 'order') return sel.map(i => it.options[i]).join(' > ');
  if (k === 'match') return sel.map((r, i) => `${it.options[i]} = ${r != null ? it.rights[r] : '—'}`).join(', ');
  return sel.map(i => it.options[i]).join(',');
}
function reportSheets(id) {
  const r = reportData(id);
  if (!r) return null;
  const P = r.participants, qs = r.items.map((it, i) => ({ it, i })).filter(x => x.it.type === 'question');
  const scored = qs.filter(x => kindOf(x.it) !== 'poll');
  const ansOf = (pid, idx) => r.answers.find(a => a.pid === pid && a.idx === idx);
  // test bazasi: har bir o'quvchiga o'z savollari — tushmagan savol "—", foizlar faqat tushganlar bo'yicha
  const sets = new Map(P.map(p => [p.id, p.qs ? new Set(p.qs) : null])), has = (pid, i) => !sets.get(pid) || sets.get(pid).has(i);
  const askedTo = i => P.filter(p => has(p.id, i)).length, myCount = pid => sets.get(pid) ? scored.filter(x => sets.get(pid).has(x.i)).length : scored.length;
  const slots = P.reduce((t, p) => t + myCount(p.id), 0);
  const perP = new Map(P.map(p => {
    const mine = r.answers.filter(a => a.pid === p.id);
    const scoredMine = mine.filter(a => scored.some(x => x.i === a.idx));
    return [p.id, { mine, scoredMine, correct: scoredMine.filter(a => a.correct).length, score: mine.reduce((t, a) => t + a.points, 0), timeMs: mine.reduce((t, a) => t + a.time_ms, 0) }];
  }));
  const ranked = [...P].sort((a, b) => perP.get(b.id).score - perP.get(a.id).score);
  const started = dstr(r.session.started_at);

  // 1) Overview
  const ov = [['#', 'Question', 'Question Type', 'Standards', 'Question Accuracy', 'Average Time per Question (hh:mm:ss)', 'Correct', 'Yet to be graded', 'Partially correct', 'Incorrect', 'Ungraded', 'Unattempted', ...ranked.map(p => p.name)]];
  qs.forEach((x, n) => {
    const k = kindOf(x.it), poll = k === 'poll', ans = r.answers.filter(a => a.idx === x.i), correct = ans.filter(a => a.correct).length;
    const pending = ans.filter(a => a.status === 'pending').length, partial = ans.filter(a => !a.correct && a.points > 0 && a.status !== 'pending').length;
    const avg = ans.length ? ans.reduce((t, a) => t + a.time_ms, 0) / ans.length : 0;
    ov.push([n + 1, x.it.text, TYPE_LABEL[k] || k, '', poll ? '' : pct(correct, askedTo(x.i)), hms(avg),
      poll ? '' : correct, pending, partial, poll ? '' : ans.length - correct - pending - partial, 0, askedTo(x.i) - ans.length,
      ...ranked.map(p => { const a = ansOf(p.id, x.i); return a ? answerText(x.it, a.selected) : has(p.id, x.i) ? '' : '—'; })]);
  });
  const totCorrect = scored.reduce((t, x) => t + r.answers.filter(a => a.idx === x.i && a.correct).length, 0);
  const totIncorrect = scored.reduce((t, x) => t + r.answers.filter(a => a.idx === x.i && !a.correct).length, 0);
  const avgTotTime = P.length ? [...perP.values()].reduce((t, v) => t + v.timeMs, 0) / P.length : 0;
  ov.push(['', '', '', '', pct(totCorrect, slots || 1), hms(avgTotTime), totCorrect, 0, 0, totIncorrect, 0,
    slots - totCorrect - totIncorrect, ...ranked.map(p => pct(perP.get(p.id).correct, myCount(p.id)))]);

  // 2) Participant Data
  const pd = [['Rank', 'First Name', 'Last Name', 'Player Name', 'Total Questions Attempted', 'Accuracy', 'Score', 'Correct', 'Yet to be graded', 'Partially correct', 'Incorrect', 'Ungraded', 'Unattempted', 'Total Time Taken', 'Started At', 'Info', 'Accommodations']];
  ranked.forEach((p, i) => {
    const v = perP.get(p.id), sp = p.name.trim().split(/\s+/), first = sp.shift() || p.name, last = sp.join(' ');
    const VL = { blur: 'oynadan chiqish', fs: "to'liq ekrandan chiqish", copy: "nusxalash/qo'yish", keys: 'taqiqlangan tugmalar', ext: 'kengaytma' };
    const info = VIOL_TYPES.filter(t => p.viol[t]).map(t => `${VL[t]}: ${p.viol[t]}${t === 'ext' && p.viol.extSigs ? ' (' + p.viol.extSigs.join(', ') + ')' : ''}`).join(', ') || (p.blur ? `oynadan chiqish: ${p.blur}` : '');
    pd.push([i + 1, first, last, p.name, v.scoredMine.length, pct(v.correct, myCount(p.id)), v.score, v.correct, 0, 0, v.scoredMine.length - v.correct, 0, myCount(p.id) - v.scoredMine.length, hms(v.timeMs), started, info, '']);
  });

  // 3) Time Data
  const td = [['#', 'Question', 'Question Type', 'Question Accuracy', 'Average Time per Question (hh:mm:ss)', ...ranked.map(p => p.name)]];
  qs.forEach((x, n) => {
    const k = kindOf(x.it), poll = k === 'poll', ans = r.answers.filter(a => a.idx === x.i), correct = ans.filter(a => a.correct).length;
    const avg = ans.length ? ans.reduce((t, a) => t + a.time_ms, 0) / ans.length : 0;
    td.push([n + 1, x.it.text, TYPE_LABEL[k] || k, poll ? '' : pct(correct, askedTo(x.i)), hms(avg),
      ...ranked.map(p => { const a = ansOf(p.id, x.i); return a ? hms(a.time_ms) : has(p.id, x.i) ? '' : '—'; })]);
  });
  td.push(['', '', '', pct(totCorrect, slots || 1), hms(avgTotTime), ...ranked.map(p => hms(perP.get(p.id).timeMs))]);

  // 4) Quiz Details
  const qd = [['Name', 'Value'], ['Game Started On', started], ['Quiz Name', r.session.title], ['Davr', r.session.davr], ...(r.session.final === undefined ? [] : [['Natija holati', finalText(r.session)]]),
    ['Participants', P.length], ['Total Attempts', P.length], ['Class Accuracy', pct(totCorrect, slots || 1)], ['Game Ended On', dstr(r.session.ended_at)]];

  return [{ name: 'Overview', rows: ov }, { name: 'Participant Data', rows: pd }, { name: 'Time Data', rows: td }, { name: 'Quiz Details', rows: qd }];
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
function imgExt(b) { if (b.length < 12) return null; if (b[0]===0x89&&b[1]===0x50) return 'png'; if (b[0]===0xff&&b[1]===0xd8) return 'jpg'; if (b[0]===0x47&&b[1]===0x49&&b[2]===0x46) return 'gif'; if (b[0]===0x52&&b[1]===0x49&&b[2]===0x46&&b[8]===0x57&&b[9]===0x45&&b[10]===0x42&&b[11]===0x50) return 'webp'; return null; }
function serveUpload(res, p) {
  const m = /^\/uploads\/([a-f0-9]{8,})\.(png|jpg|jpeg|gif|webp)$/.exec(p);
  if (!m) return fail(res, 404, 'Topilmadi');
  fs.readFile(path.join(ROOT, 'data', 'uploads', m[1] + '.' + m[2]), (err, data) => {
    if (err) return fail(res, 404, 'Topilmadi');
    res.writeHead(200, { 'Content-Type': MIME['.' + m[2]], 'Cache-Control': 'public, max-age=86400' });
    res.end(data);
  });
}
function serveStatic(res, p) {
  if (p === '/') p = '/index.html';
  if (p === '/boshlash') p = '/boshlash.html'; // bo'lim tanlash sahifasi
  if (p === '/test') p = '/index.html';        // o'quvchi: testga qo'shilish
  if (p === '/natijalar') p = '/natija.html';  // natijalar (kirish kodi bilan)
  if (p === '/tadbirlar') p = '/tadbirlar.html';
  if (p === '/marketplace') p = '/marketplace.html';
  if (p === '/teacher') p = '/teacher.html';
  const file = path.join(ROOT, 'public', path.normalize(p));
  if (!file.startsWith(path.join(ROOT, 'public') + path.sep)) return fail(res, 403, 'Taqiqlangan');
  fs.readFile(file, (err, data) => {
    if (err) return fail(res, 404, 'Topilmadi');
    // shriftlar va rasmlar o'zgarmaydi — brauzer keshlaydi; HTML/JS/CSS esa har doim yangisi (yangilanishlar darhol ko'rinsin)
    const ext = path.extname(file), cacheable = ['.woff2', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.svg'].includes(ext);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cacheable ? 'public, max-age=604800' : 'no-store' });
    res.end(data);
  });
}

// ---------- o'z fon musiqangiz: "music" papkasidagi mp3/ogg/m4a/wav fayllar ----------
const MUSIC_DIR = path.join(ROOT, 'music'), AUDIO = { '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.webm': 'audio/webm' };
const musicFiles = () => { try { return fs.readdirSync(MUSIC_DIR).filter(f => AUDIO[path.extname(f).toLowerCase()] && !f.startsWith('.')).sort().slice(0, 200); } catch { return []; } };
function serveMusic(req, res, p) {
  let name; try { name = decodeURIComponent(p.slice(7)); } catch { return fail(res, 400, 'Xato nom'); }
  if (!name || name.includes('/') || name.includes('\\') || name.includes('..') || !musicFiles().includes(name)) return fail(res, 404, 'Topilmadi');
  const file = path.join(MUSIC_DIR, name), size = fs.statSync(file).size, type = AUDIO[path.extname(name).toLowerCase()];
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || ''); // brauzer audio faylni qismlab so'raydi
  if (m) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start >= size || start > end) { res.writeHead(416, { 'Content-Range': 'bytes */' + size }); return res.end(); }
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes' });
  fs.createReadStream(file).pipe(res);
}

// ---------- so'rovlar ----------
const NT = require('./natija.js')(db, { send, fail, readBody, ROOT, SY, sessionSubject, finality, qsOf, kindOf, hashPw }); // natijalar sahifasi (dashboard)
async function handle(req, res) {
  const url = new URL(req.url, 'http://x'), p = url.pathname, m = req.method; let mt0;
  if (p.startsWith('/uploads/')) return serveUpload(res, p);
  if (p.startsWith('/music/')) return serveMusic(req, res, p);
  if (/^\/r\/[a-f0-9]{40}$/.test(p)) return serveStatic(res, '/teacher.html'); // ulashilgan hisobot
  // bosh sahifa — bo'lim tanlash. Sessiya havolasi (/?code=...) va ustoz ko'rigi (/?preview=...) to'g'ridan-to'g'ri testga kiradi
  if (p === '/' && !url.searchParams.has('code') && !url.searchParams.has('preview')) return serveStatic(res, '/boshlash.html');
  if (!p.startsWith('/api/')) return serveStatic(res, p);

  // --- o'quvchi ---
  if (p === '/api/join' && m === 'POST') {
    const b = await readBody(req);
    const s = live.get(String(b.code || '').trim());
    if (!s || s.status === 'ended') return fail(res, 404, "Bunday kodli faol sessiya yo'q");
    if (s.closesAt && Date.now() > s.closesAt - 60000) return fail(res, 400, 'Topshiriq muddati tugagan');
    const nm = cleanName(b.name).slice(0, 30).trim(), sinf = cleanSinf(b.sinf);
    if (nm.length < 2) return fail(res, 400, 'Ism-familiyangizni yozing');
    if (nm.split(' ').length < 2) return fail(res, 400, "Ism va familiyani to'liq yozing");
    if (!sinf) return fail(res, 400, "Sinfni yozing, masalan: 5-A");
    let name = nm + ' ' + sinf; // hisobotlar va natijalar sahifasi sinfni ismning oxiridan oladi
    if (s.parts.size >= MAX_STUDENTS) return fail(res, 400, "Sessiya to'lgan");
    if (s.banned.has(name.toLowerCase())) return fail(res, 403, 'Ustoz sizni bu sessiyadan chiqargan');
    const names = new Set([...s.parts.values()].map(x => x.name.toLowerCase()));
    if (names.has(name.toLowerCase())) { let k = 2; while (names.has(`${name} (${k})`.toLowerCase())) k++; name = `${name} (${k})`; }
    const token = crypto.randomBytes(16).toString('hex');
    const id = Number(db.prepare('INSERT INTO participants(session_id,name,token,joined_at) VALUES(?,?,?,?)').run(s.id, name, token, Date.now()).lastInsertRowid);
    const team = G.assignTeam(s);
    if (team != null) db.prepare('UPDATE participants SET team=? WHERE id=?').run(team, id);
    const exam = s.mode === 'exam';
    const part = { id, name, token, joinedAt: Date.now(), score: 0, team, gold: 0, streak: 0, blur: 0, viol: {}, res: new Set(), pos: 0, shownAt: Date.now(), order: exam && s.settings.bank ? bankDraw(s) : examPages(s.items, id, s.settings), draft: new Map(), fin: false };
    if (exam && s.settings.bank) db.prepare('UPDATE participants SET qs=? WHERE id=?').run(JSON.stringify(part.order), id);
    s.parts.set(id, part); byToken.set(token, { s, p: part }); partTimer(s, part);
    pushTeachers(s);
    return send(res, 200, { token, name, team });
  }
  if (p === '/api/events' && m === 'GET') {
    const e = byToken.get(url.searchParams.get('token'));
    openSSE(req, res);
    if (!e) { sse(res, { status: 'invalid' }); return res.end(); }
    e.p.res.add(res);
    req.on('close', () => { e.p.res.delete(res); pushTeachers(e.s); });
    sse(res, studentState(e.s, e.p)); pushTeachers(e.s);
    return;
  }
  if (p === '/api/answer' && m === 'POST') {
    const b = await readBody(req), e = byToken.get(b.token);
    if (!e) return fail(res, 401, 'Sessiya topilmadi');
    const { s, p: part } = e, now = Date.now(), exam = s.mode === 'exam';
    if ((exam ? s.status !== 'exam' : s.status !== 'question') || now > (exam ? partEnd(s, part) : s.deadline) + 500) return fail(res, 400, 'Vaqt tugadi');
    if (exam && part.pos >= part.order.length) return fail(res, 400, 'Barcha savollarga javob berilgan');
    if (exam && s.settings.free) return fail(res, 400, "Sahifani yangilang"); // erkin tartibda javoblar /api/draft va /api/finish orqali
    if (exam) { // sahifa: bitta savol yoki o'qish matniga tegishli bir nechta savol — hammasi birga tasdiqlanadi
      const pg = part.order[part.pos], list = Array.isArray(b.answers) ? b.answers : pg.length === 1 ? [{ idx: pg[0], selected: b.selected }] : null;
      if (!list || list.length !== pg.length || !pg.every(i => list.some(x => Number(x.idx) === i))) return fail(res, 400, "Sahifadagi barcha savollarga javob bering");
      const graded = [];
      for (const i of pg) {
        const g = grade(s.items[i], list.find(x => Number(x.idx) === i).selected);
        if (!g) return fail(res, 400, `${qNo(s, i)}-savolga javob noto'g'ri formatda`);
        graded.push([i, g]);
      }
      const per = Math.round((now - part.shownAt) / pg.length);
      for (const [i, g] of graded) {
        const it = s.items[i], score = g.score ?? (g.correct ? 1 : 0), status = g.pending ? 'pending' : null, points = g.pending || !score ? 0 : Math.round(it.points * score);
        if (!s.answers.has(i)) s.answers.set(i, new Map());
        if (s.answers.get(i).has(part.id)) continue;
        s.answers.get(i).set(part.id, { selected: g.sel, correct: g.correct, timeMs: per, points, score, status });
        db.prepare('INSERT OR IGNORE INTO answers(session_id,participant_id,item_index,selected,correct,time_ms,points,status) VALUES(?,?,?,?,?,?,?,?)')
          .run(s.id, part.id, i, JSON.stringify(g.sel), g.correct ? 1 : 0, per, points, status);
      }
      send(res, 200, { ok: true });
      part.pos++; part.shownAt = now;
      if (allDone(s)) endSession(s); else { pushStudent(s, part); pushTeachers(s); }
      return;
    }
    const idx = s.index, it = s.items[idx];
    if (!s.answers.has(idx)) s.answers.set(idx, new Map());
    const am = s.answers.get(idx);
    if (am.has(part.id)) return fail(res, 400, 'Javob allaqachon yuborilgan');
    const g = grade(it, b.selected);
    if (!g) return fail(res, 400, "Javob noto'g'ri formatda");
    const { sel, correct } = g, score = g.score ?? (correct ? 1 : 0), status = g.pending ? 'pending' : null;
    const timeMs = exam ? now - part.shownAt : Math.min(now - s.startedAt, it.time * 1000);
    // qisman to'g'ri javob (masalan, 5 ta bo'sh joydan 3 tasi) — ballning o'sha qismi; ochiq savol — ustoz baholaguncha 0
    const points = g.pending || !score ? 0 : exam ? Math.round(it.points * score) : Math.round(it.points * score * (0.5 + 0.5 * (1 - timeMs / (it.time * 1000))));
    am.set(part.id, { selected: sel, correct, timeMs, points, score, status });
    db.prepare('INSERT OR IGNORE INTO answers(session_id,participant_id,item_index,selected,correct,time_ms,points,status) VALUES(?,?,?,?,?,?,?,?)')
      .run(s.id, part.id, idx, JSON.stringify(sel), correct ? 1 : 0, timeMs, points, status);
    send(res, 200, { ok: true });
    if (exam) {
      part.pos++; part.shownAt = now;
      if (allDone(s)) endSession(s); else { pushStudent(s, part); pushTeachers(s); }
    } else if (am.size >= s.parts.size) reveal(s); else { pushStudent(s, part); pushTeachers(s); }
    return;
  }
  if ((p === '/api/draft' || p === '/api/finish') && m === 'POST') { // erkin tartib: javoblarni saqlash / topshirish
    const b = await readBody(req), e = byToken.get(b.token);
    if (!e) return fail(res, 401, 'Sessiya topilmadi');
    const { s, p: part } = e;
    if (!s.settings.free || s.status !== 'exam') return fail(res, 400, 'Imtihon ochiq emas');
    if (part.fin) return fail(res, 400, 'Javoblaringiz allaqachon topshirilgan');
    const late = Date.now() > partEnd(s, part) + 1500;
    if (!late && b.list) applyDraft(s, part, b.list);
    if (p === '/api/draft') { if (late) return fail(res, 400, 'Vaqt tugadi'); send(res, 200, { ok: true }); return pushTeachers(s); }
    finalize(s, part);
    send(res, 200, { ok: true });
    if (allDone(s)) endSession(s); else { pushStudent(s, part); pushTeachers(s); }
    return;
  }
  if (p === '/api/chest' && m === 'POST') { // Xazina ovi: to'g'ri javobdan keyin sandiq tanlash
    const b = await readBody(req), e = byToken.get(b.token);
    if (!e) return fail(res, 401, 'Sessiya topilmadi');
    const { s, p: part } = e;
    if (s.game.type !== 'treasure' || s.status !== 'reveal') return fail(res, 400, "Hozir sandiq ochib bo'lmaydi");
    const r = G.openChest(s, part, b.pick);
    if (!r) return fail(res, 400, 'Sandiq allaqachon ochilgan');
    db.prepare('UPDATE participants SET gold=? WHERE id=?').run(part.gold, part.id);
    if (r.targetId) { const t = s.parts.get(r.targetId); db.prepare('UPDATE participants SET gold=? WHERE id=?').run(t.gold, t.id); }
    send(res, 200, r);
    return pushAll(s); // o'rinlar hammada o'zgaradi
  }
  if (p === '/api/blur' && m === 'POST') {
    const b = await readBody(req), e = byToken.get(b.token);
    if (e && (e.s.status === 'question' || (e.s.status === 'exam' && !partDone(e.s, e.p)))) {
      const type = VIOL_TYPES.includes(b.type) ? b.type : 'blur';
      const now = Date.now(); e.p.lastViol = e.p.lastViol || {};
      if (now - (e.p.lastViol[type] || 0) > 1500) { // bir hodisa bir necha marta yuborilsa, bitta deb hisoblanadi
        e.p.lastViol[type] = now;
        e.p.blur++; e.p.viol[type] = (e.p.viol[type] || 0) + 1;
        if (type === 'ext' && b.detail) { // qaysi kengaytma belgisi topilgani (ko'pi bilan 5 ta)
          const sigs = new Set(e.p.viol.extSigs || []);
          String(b.detail).split(',').map(x => x.trim().slice(0, 60)).filter(Boolean).forEach(x => sigs.size < 5 && sigs.add(x));
          e.p.viol.extSigs = [...sigs];
        }
        db.prepare('UPDATE participants SET blur=?, viol=? WHERE id=?').run(e.p.blur, JSON.stringify(e.p.viol), e.p.id); pushTeachers(e.s);
      }
    }
    return send(res, 200, { ok: true });
  }

  // --- qurilma (lokal server) → markaziy server ---
  if (p.startsWith('/api/sync/') && req.headers['x-device-key']) return SY.handleDevice(req, res, p, m);
  if (p === '/api/pair' && m === 'POST') return SY.handlePair(req, res); // ulash kodi → qurilma kaliti
  // --- ustoz ---
  if (p === '/api/login' && m === 'POST') {
    const ip = req.socket.remoteAddress || '', lf = loginFails.get(ip);
    if (lf && lf.n >= 10 && Date.now() - lf.at < 10 * 60e3) return fail(res, 429, "Juda ko'p noto'g'ri urinish. 10 daqiqadan keyin qayta urinib ko'ring.");
    const b = await readBody(req), login = String(b.login || '').trim(), pw = String(b.password || '');
    let who = null;
    if (!login || login.toLowerCase() === 'admin') { if (pw === String(cfg.teacherPassword)) who = ADMIN; }
    else { const row = db.prepare('SELECT * FROM teachers WHERE login=?').get(login); if (row && checkPw(row, pw)) who = row; }
    if (!who) { const f = loginFails.get(ip); loginFails.set(ip, { n: f && Date.now() - f.at < 10 * 60e3 ? f.n + 1 : 1, at: Date.now() }); await new Promise(r => setTimeout(r, 800)); return fail(res, 403, "Login yoki parol noto'g'ri"); }
    loginFails.delete(ip);
    const t = crypto.randomBytes(24).toString('hex'); teacherTokens.set(t, who.id);
    db.prepare('INSERT OR IGNORE INTO teacher_tokens(token,created_at,teacher_id) VALUES(?,?,?)').run(t, Date.now(), who.id);
    return send(res, 200, { ok: true }, { 'Set-Cookie': `tk=${t}; Path=/; Max-Age=${TOKEN_TTL / 1000}; HttpOnly; SameSite=Strict` });
  }
  // --- zaxira: bazani boshqa kompyuterga yuklab olish (X-Backup-Key — faqat zaxira uchun kalit) ---
  if (p.startsWith('/api/backup/') && m === 'GET' && req.headers['x-backup-key']) {
    if (!backupKeyOk(req.headers['x-backup-key'])) { await new Promise(r => setTimeout(r, 800)); return fail(res, 401, "Zaxira kaliti noto'g'ri"); }
    if (p === '/api/backup/db') return sendDbSnapshot(res);
    if (p === '/api/backup/uploads') return send(res, 200, uploadNames());
    return fail(res, 404, 'Topilmadi');
  }
  if ((mt0 = /^\/api\/share\/([a-f0-9]{40})(\/info|\/xlsx)?$/.exec(p)) && m === 'GET') { // ulashilgan hisobot — kirishsiz, faqat ko'rish
    const sh = shareOf(mt0[1]);
    if (!sh) { await new Promise(r => setTimeout(r, 400)); return fail(res, 404, "Havola muddati tugagan yoki bekor qilingan"); }
    if (mt0[2] === '/info') { const row = db.prepare('SELECT title FROM sessions WHERE id=?').get(sh.session_id); return row ? send(res, 200, { id: sh.session_id, title: row.title, expiresAt: sh.expires_at, by: ownerNames().get(sh.created_by || 0) || '—' }) : fail(res, 404, 'Hisobot topilmadi'); }
    if (mt0[2] === '/xlsx') {
      const sheets = reportSheets(sh.session_id); if (!sheets) return fail(res, 404, 'Hisobot topilmadi');
      const buf = buildXlsx(sheets), title = db.prepare('SELECT title FROM sessions WHERE id=?').get(sh.session_id).title.replace(/[^\w .-]+/g, '_').slice(0, 40);
      res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${title || 'hisobot'}-${sh.session_id}.xlsx"` });
      return res.end(buf);
    }
    const r = reportData(sh.session_id); return r ? send(res, 200, r) : fail(res, 404, 'Hisobot topilmadi');
  }
  if (p === '/api/natija/ochish' && m === 'POST') return NT.open(req, res); // natijalar sahifasi: kirish kodi bilan
  if (p === '/api/natija/fayl' && m === 'POST') return NT.file(req, res);
  const T = currentTeacher(req);
  if (!T) return fail(res, 401, 'Avval tizimga kiring');
  if (p === '/api/natija' || p.startsWith('/api/natija/')) return NT.admin(req, res, p, m, T);

  // ---------- tadbirlar rejasi ----------
  // Ko'rish va qo'shish — kirgan har bir ustoz (admin). Hisobot — har kim o'zi o'tkazgan tadbirga.
  // Tahrirlash — qo'shgan ustoz yoki superadmin. O'chirish va chorak rejasini yuklash — faqat superadmin.
  if (p === '/api/tadbirlar' || p.startsWith('/api/tadbirlar/')) {
    const SUPER = T.role === 'admin'; // superadmin: config.json paroli bilan kiradigan Administrator
    const mt = /^\/api\/tadbirlar\/(\d+)(\/hisobot)?$/.exec(p);
    const evId = mt ? Number(mt[1]) : 0, hisobotYoli = !!(mt && mt[2]);
    const KATEGORIYA = ['Bayram va umummaktab kunlari', 'Kitob, fan va bilim', "IT va sun'iy intellekt",
      'Robototexnika', 'Tarbiya, sport va jamoa', 'Madaniy tashrif', 'Ishlab chiqarish tashrifi'];
    const clean = b => ({
      sana: String(b.sana || '').slice(0, 10),
      vaqt: String(b.vaqt || '').slice(0, 5),
      nomi: String(b.nomi || '').trim().replace(/\s+/g, ' ').slice(0, 200),
      turi: KATEGORIYA.includes(b.turi) ? b.turi : '',
      tur: b.tur === 'turizm' ? 'turizm' : 'tadbir',
      chorak: String(b.chorak || '').slice(0, 20),
      oy: String(b.oy || '').slice(0, 20),
      hafta: String(b.hafta || '').slice(0, 40),
      sinflar: String(b.sinflar || '').trim().slice(0, 120),
      masul: String(b.masul || '').trim().slice(0, 80),
      joy: String(b.joy || '').trim().slice(0, 80),
      holat: ['rejada', 'otkazildi', 'bekor'].includes(b.holat) ? b.holat : 'rejada',
      izoh: String(b.izoh || '').trim().slice(0, 2000)
    });
    const check = v => !/^\d{4}-\d{2}-\d{2}$/.test(v.sana) ? 'Sanani tanlang' : v.nomi.length < 3 ? 'Tadbir nomini yozing' : null;
    const KOL = 'sana,vaqt,nomi,turi,tur,chorak,oy,hafta,sinflar,masul,joy,holat,izoh';
    const QIY = v => [v.sana, v.vaqt, v.nomi, v.turi, v.tur, v.chorak, v.oy, v.hafta, v.sinflar, v.masul, v.joy, v.holat, v.izoh];

    // --- chorak rejasini fayldan yuklash (faqat superadmin, takrorlanmaydi) ---
    if (p === '/api/tadbirlar/import' && m === 'POST') {
      if (!SUPER) return fail(res, 403, 'Reja yuklashni faqat superadmin bajaradi');
      let reja;
      try { reja = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-seed', 'tadbirlar-reja.json'), 'utf8')); }
      catch (e) { return fail(res, 404, 'Reja fayli topilmadi (data-seed/tadbirlar-reja.json)'); }
      const bor = db.prepare('SELECT sana,nomi FROM events').all().map(r => r.sana + '|' + r.nomi);
      const set = new Set(bor);
      let n = 0, o = 0; const choraklar = {};
      const ins = db.prepare(`INSERT INTO events(${KOL},owner_id,owner_name,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
      for (const r of Array.isArray(reja) ? reja : []) {
        const v = clean({ ...r, turi: r.kategoriya, masul: '', joy: '', holat: 'rejada' });
        if (check(v)) { o++; continue; }
        if (set.has(v.sana + '|' + v.nomi)) { o++; continue; }
        set.add(v.sana + '|' + v.nomi);
        ins.run(...QIY(v), T.id, T.name, Date.now(), Date.now()); n++;
        choraklar[v.chorak || '—'] = (choraklar[v.chorak || '—'] || 0) + 1;
      }
      return send(res, 200, { qoshildi: n, otkazildi: o, choraklar });
    }

    if (!evId && m === 'GET') {
      const rows = db.prepare('SELECT * FROM events ORDER BY sana, vaqt, id').all();
      return send(res, 200, {
        men: { id: T.id, nom: T.name, super: SUPER },
        kategoriya: KATEGORIYA,
        tadbirlar: rows.map(r => ({ ...r, tahrir: SUPER || (r.owner_id || 0) === T.id, ochir: SUPER }))
      });
    }
    if (!evId && m === 'POST') {
      const v = clean(await readBody(req)), err = check(v);
      if (err) return fail(res, 400, err);
      const r = db.prepare(`INSERT INTO events(${KOL},owner_id,owner_name,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(...QIY(v), T.id, T.name, Date.now(), Date.now());
      return send(res, 200, { id: Number(r.lastInsertRowid) });
    }
    if (evId) {
      const row = db.prepare('SELECT * FROM events WHERE id=?').get(evId);
      if (!row) return fail(res, 404, 'Tadbir topilmadi');

      // hisobot: o'tkazilgandan keyin yoziladi, kirgan har bir ustoz yoza oladi
      if (hisobotYoli && m === 'POST') {
        const b = await readBody(req);
        const matn = String(b.hisobot || '').trim().slice(0, 5000);
        if (matn.length < 10) return fail(res, 400, 'Hisobotni to\'liqroq yozing (kamida 10 belgi)');
        const qatnashdi = Math.max(0, Math.min(100000, parseInt(b.qatnashdi) || 0));
        db.prepare("UPDATE events SET hisobot=?, qatnashdi=?, hisobot_at=?, hisobot_by=?, holat='otkazildi', updated_at=? WHERE id=?")
          .run(matn, qatnashdi, Date.now(), T.name, Date.now(), evId);
        return send(res, 200, { ok: true });
      }
      if (m === 'DELETE') {
        if (!SUPER) return fail(res, 403, "O'chirishni faqat superadmin bajaradi");
        db.prepare('DELETE FROM events WHERE id=?').run(evId);
        return send(res, 200, { ok: true });
      }
      if (m === 'POST' || m === 'PUT') {
        if (!SUPER && (row.owner_id || 0) !== T.id) return fail(res, 403, "Bu tadbirni faqat qo'shgan ustoz yoki superadmin o'zgartiradi");
        const v = clean(await readBody(req)), err = check(v);
        if (err) return fail(res, 400, err);
        db.prepare(`UPDATE events SET sana=?,vaqt=?,nomi=?,turi=?,tur=?,chorak=?,oy=?,hafta=?,sinflar=?,masul=?,joy=?,holat=?,izoh=?,updated_at=? WHERE id=?`)
          .run(...QIY(v), Date.now(), evId);
        return send(res, 200, { ok: true });
      }
    }
    return fail(res, 404, 'Topilmadi');
  }
  if (p.startsWith('/api/backup/')) { // administrator: zaxira kalitini yaratish yoki bazani hozir yuklab olish
    if (T.role !== 'admin') return fail(res, 403, 'Faqat administrator uchun');
    if (p === '/api/backup/key' && m === 'POST') { // yangi kalit (eskisi bekor bo'ladi); kalit faqat bir marta ko'rsatiladi
      const key = 'bk_' + crypto.randomBytes(24).toString('hex');
      db.prepare("INSERT INTO sync_state(key,value) VALUES('backup_key',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(sha256(key));
      return send(res, 200, { key });
    }
    if (p === '/api/backup/db' && m === 'GET') return sendDbSnapshot(res);
    if (p === '/api/backup/uploads' && m === 'GET') return send(res, 200, uploadNames());
    return fail(res, 404, 'Topilmadi');
  }

  if (p === '/api/logout' && m === 'POST') {
    const tk = tokenOf(req); teacherTokens.delete(tk); db.prepare('DELETE FROM teacher_tokens WHERE token=?').run(tk);
    return send(res, 200, { ok: true }, { 'Set-Cookie': 'tk=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict' });
  }
  if (p === '/api/me' && m === 'GET') return send(res, 200, { id: T.id, name: T.name, login: T.login, role: T.role, subject: T.subject || '', mode: SY.mode });
  if (p.startsWith('/api/sync/') || p.startsWith('/api/devices')) { const r = await SY.handleTeacher(req, res, p, m, T); if (r !== null) return; }
  if (p === '/api/me/password' && m === 'POST') {
    if (T.role === 'admin') return fail(res, 400, "Administrator paroli config.json faylida o'zgartiriladi");
    if (SY.linked) return fail(res, 400, "Parol markaziy serverda o'zgartiriladi");
    const b = await readBody(req), row = db.prepare('SELECT * FROM teachers WHERE id=?').get(T.id);
    if (!checkPw(row, b.old)) { await new Promise(r => setTimeout(r, 800)); return fail(res, 403, "Joriy parol noto'g'ri"); }
    const np = String(b.password || ''); if (np.length < 6) return fail(res, 400, "Yangi parol kamida 6 belgi bo'lsin");
    const salt = crypto.randomBytes(16).toString('hex');
    db.prepare('UPDATE teachers SET salt=?,hash=? WHERE id=?').run(salt, hashPw(np, salt), T.id);
    return send(res, 200, { ok: true });
  }

  // --- ustozlarni boshqarish (faqat administrator) ---
  if (p.startsWith('/api/teachers')) {
    if (T.role !== 'admin') return fail(res, 403, 'Faqat administrator uchun');
    if (SY.linked && m !== 'GET') return fail(res, 400, "Ustozlar markaziy serverda boshqariladi — bu yerga avtomatik olinadi");
    if (p === '/api/teachers' && m === 'GET')
      return send(res, 200, db.prepare(`SELECT t.id,t.name,t.login,t.created_at,COALESCE(t.subject,'') AS subject,(SELECT COUNT(*) FROM quizzes q WHERE q.owner_id=t.id) AS quizzes,
        (SELECT COUNT(*) FROM sessions s WHERE s.owner_id=t.id AND s.ended_at IS NOT NULL) AS sessions FROM teachers t ORDER BY t.name`).all());
    if (p === '/api/teachers' && m === 'POST') {
      const b = await readBody(req), name = String(b.name || '').trim().slice(0, 60), login = String(b.login || '').trim().toLowerCase(), pw = String(b.password || '');
      if (name.length < 2) return fail(res, 400, 'Ustoz ism-familiyasini yozing');
      if (!/^[a-z0-9._-]{3,30}$/.test(login)) return fail(res, 400, "Login 3–30 belgi: lotin harflari, raqam, nuqta, chiziqcha");
      if (login === 'admin') return fail(res, 400, "\"admin\" logini band");
      if (pw.length < 6) return fail(res, 400, "Parol kamida 6 belgi bo'lsin");
      if (db.prepare('SELECT 1 FROM teachers WHERE login=?').get(login)) return fail(res, 400, 'Bu login band');
      const salt = crypto.randomBytes(16).toString('hex');
      const sj = K.SUBJECTS.includes(b.subject) ? b.subject : '';
      const id = Number(db.prepare('INSERT INTO teachers(name,login,salt,hash,created_at,subject) VALUES(?,?,?,?,?,?)').run(name, login, salt, hashPw(pw, salt), Date.now(), sj).lastInsertRowid);
      return send(res, 200, { id });
    }
    let tm;
    if ((tm = /^\/api\/teachers\/(\d+)\/subject$/.exec(p)) && m === 'POST') { // ustozning fani (guruhi)
      const b = await readBody(req), sj = String(b.subject || '');
      if (sj && !K.SUBJECTS.includes(sj)) return fail(res, 400, "Noma'lum fan");
      return db.prepare('UPDATE teachers SET subject=? WHERE id=?').run(sj, tm[1]).changes ? send(res, 200, { ok: true }) : fail(res, 404, 'Ustoz topilmadi');
    }
    if ((tm = /^\/api\/teachers\/(\d+)\/password$/.exec(p)) && m === 'POST') {
      const b = await readBody(req), pw = String(b.password || '');
      if (pw.length < 6) return fail(res, 400, "Parol kamida 6 belgi bo'lsin");
      const salt = crypto.randomBytes(16).toString('hex');
      if (!db.prepare('UPDATE teachers SET salt=?,hash=? WHERE id=?').run(salt, hashPw(pw, salt), tm[1]).changes) return fail(res, 404, 'Ustoz topilmadi');
      dropTokens(Number(tm[1])); // eski parol bilan kirgan qurilmalardan chiqariladi
      return send(res, 200, { ok: true });
    }
    if ((tm = /^\/api\/teachers\/(\d+)$/.exec(p)) && m === 'DELETE') {
      const tid = Number(tm[1]);
      if (!db.prepare('SELECT 1 FROM teachers WHERE id=?').get(tid)) return fail(res, 404, 'Ustoz topilmadi');
      // testlar va hisobotlar yo'qolmaydi — administratorga o'tadi
      db.prepare('UPDATE quizzes SET owner_id=0 WHERE owner_id=?').run(tid);
      db.prepare('UPDATE sessions SET owner_id=0 WHERE owner_id=?').run(tid);
      for (const s of live.values()) if (s.owner === tid) s.owner = 0;
      db.prepare('DELETE FROM teachers WHERE id=?').run(tid);
      dropTokens(tid);
      return send(res, 200, { ok: true });
    }
    return fail(res, 404, 'Topilmadi');
  }

  const subj = v => K.SUBJECTS.includes(v) ? v : '';
  const withOy = (settings, title, ts) => { const st = parseSettings(settings); if (!st.bank && !st.oy) st.oy = testOy(title, ts); return st; };
  const newQuiz = (title, items, subject, settings) => Number(db.prepare('INSERT INTO quizzes(title,items,updated_at,owner_id,subject,settings,uid,rev) VALUES(?,?,?,?,?,?,?,1)').run(title, JSON.stringify(items), Date.now(), T.id, subj(subject) || subj(T.subject) || (SUBJ_TITLE.find(([, re]) => re.test(title)) || [''])[0], JSON.stringify(withOy(settings, title, Date.now())), SY.uid()).lastInsertRowid); // fan tanlanmagan bo'lsa — ustozning fani, u ham bo'lmasa sarlavhadan
  if (p === '/api/ai/status') { const prov = ai.pickProvider(cfg); return send(res, 200, { configured: !!prov, provider: prov }); }
  if (p === '/api/ai/topic' && m === 'POST') {
    const b = await readBody(req);
    let raw; try { raw = await ai.generateFromTopic(cfg, b); } catch (e) { return fail(res, 400, e.message); }
    let items; try { items = cleanItemsLoose(raw); } catch (e) { return fail(res, 400, e.message); }
    if (b.append) return send(res, 200, { items, count: items.length }); // tahrirlanayotgan testga qo'shish uchun — saqlanmaydi
    const title = (String(b.topic || 'AI test')).slice(0, 100).trim() || 'AI test';
    return send(res, 200, { id: newQuiz(title, items, b.subject), count: items.length });
  }
  if (p === '/api/ai/pdf' && m === 'POST') {
    const buf = await readRaw(req);
    if (!(buf.length > 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46)) return fail(res, 400, 'PDF fayl emas');
    const count = url.searchParams.get('count');
    let raw; try { raw = await ai.generateFromPdf(cfg, buf.toString('base64'), count, subj(url.searchParams.get('subject'))); } catch (e) { return fail(res, 400, e.message); }
    let items; try { items = cleanItemsLoose(raw); } catch (e) { return fail(res, 400, e.message); }
    const title = (url.searchParams.get('title') || 'AI test (PDF)').slice(0, 100).trim() || 'AI test (PDF)';
    return send(res, 200, { id: newQuiz(title, items, url.searchParams.get('subject')), count: items.length });
  }
  if (p === '/api/upload' && m === 'POST') {
    const buf = await readRaw(req), ext = imgExt(buf);
    if (!ext) return fail(res, 400, 'Faqat rasm (PNG, JPG, GIF, WEBP) yuklash mumkin');
    if (buf.length > 6e6) return fail(res, 400, "Rasm juda katta (6 MB dan kichik bo'lsin)");
    fs.mkdirSync(path.join(ROOT, 'data', 'uploads'), { recursive: true });
    const name = crypto.randomBytes(12).toString('hex') + '.' + ext;
    fs.writeFileSync(path.join(ROOT, 'data', 'uploads', name), buf);
    return send(res, 200, { url: '/uploads/' + name });
  }
  if (p === '/api/import/template') {
    res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="savollar-shablon.xlsx"' });
    return res.end(importer.buildTemplate());
  }
  if (p === '/api/import' && m === 'POST') {
    const buf = await readRaw(req);
    let rows;
    try { rows = importer.parseFile(buf); } catch (e) { return fail(res, 400, "Faylni o'qib bo'lmadi: " + e.message); }
    let raw; try { raw = importer.rowsToItems(rows); } catch (e) { return fail(res, 400, e.message); }
    let items; try { items = cleanItems(raw); } catch (e) { return fail(res, 400, 'Import xatosi — ' + e.message); }
    const title = (url.searchParams.get('title') || 'Import qilingan test').slice(0, 100).trim() || 'Import qilingan test';
    const into = Number(url.searchParams.get('bank')) || 0;
    if (into) { // mavjud bazaga qo'shish: bir xil savollar takrorlanmaydi
      const q = db.prepare('SELECT * FROM quizzes WHERE id=?').get(into), st = q && parseSettings(q.settings);
      if (!q || !canSeeQ(T, q) || !st.bank) return fail(res, 404, 'Test bazasi topilmadi');
      if (readOnlyQuiz(q)) return fail(res, 400, "Bu baza markaziy serverdan olingan — uni markazda to'ldiring");
      const old = JSON.parse(q.items), r = mergeItems(old, items);
      if (r.added) db.prepare('UPDATE quizzes SET items=?,updated_at=?,rev=COALESCE(rev,1)+1 WHERE id=?').run(JSON.stringify(r.items), Date.now(), into);
      return send(res, 200, { id: into, added: r.added, skipped: r.skipped, count: r.items.filter(i => i.type === 'question').length, types: importer.typeSummary(items) });
    }
    return send(res, 200, { id: newQuiz(title, items, raw.subject || url.searchParams.get('subject'), raw.settings), count: items.length, types: importer.typeSummary(items) });
  }
  if (p === '/api/banks' && m === 'POST') { // yangi test bazasi: fan + sinf; boshlang'ich savollar — tanlangan testlardan (ixtiyoriy)
    const b = await readBody(req), sj = subj(b.subject), grade = String(b.grade || '');
    if (!sj) return fail(res, 400, 'Fanni tanlang');
    if (!GRADES.includes(grade)) return fail(res, 400, 'Sinfni tanlang');
    const title = String(b.title || '').trim().slice(0, 100) || `${SUBJ_NAMES[sj]} · ${grade}-sinf · Test bazasi`;
    let items = [];
    for (const id of (Array.isArray(b.from) ? b.from : []).map(Number).slice(0, 50)) {
      const q = db.prepare('SELECT items,owner_id,subject FROM quizzes WHERE id=?').get(id);
      if (q && canSeeQ(T, q)) items = mergeItems(items, JSON.parse(q.items)).items;
    }
    return send(res, 200, { id: newQuiz(title, items, sj, { bank: true, grade, draw: b.draw }), count: items.filter(i => i.type === 'question').length });
  }
  if (p === '/api/davr' && m === 'POST') { // joriy davr (yangi sessiyalar shu nom bilan saqlanadi) — administrator, markazda
    if (T.role !== 'admin') return fail(res, 403, 'Faqat administrator uchun');
    if (SY.linked) return fail(res, 400, CENTRAL_ONLY);
    const b = await readBody(req), v = String(b.davr || '').trim().replace(/\s+/g, ' ').slice(0, 30);
    if (v.length < 2) return fail(res, 400, 'Davr nomini yozing (masalan: 3-chorak)');
    SY.setDavr(v); return send(res, 200, { ok: true, davr: v });
  }
  if (p === '/api/info') return send(res, 200, { addresses: SY.mode === 'central' ? [publicUrl(req)] : lanAddresses(), port: PORT, online: SY.mode === 'central', davr: SY.davr() });
  if (p === '/api/music') return send(res, 200, musicFiles());
  if (p === '/api/quizzes' && m === 'GET') {
    const names = ownerNames();
    return send(res, 200, db.prepare('SELECT id,title,items,updated_at,owner_id,subject,origin,settings FROM quizzes ORDER BY updated_at DESC').all().filter(q => canSeeQ(T, q)).map(q => {
      const it = JSON.parse(q.items), st = parseSettings(q.settings);
      return { id: q.id, title: q.title, ...(st.bank ? { bank: true, grade: st.grade, draw: st.draw } : { oy: st.oy || testOy(q.title, q.updated_at) }), subject: q.subject || '', central: readOnlyQuiz(q), updated_at: q.updated_at, owner: names.get(q.owner_id || 0) || '—', mine: (q.owner_id || 0) === T.id, questions: it.filter(i => i.type === 'question').length, ...(SY.linked ? {} : { audit: auditCount(q.id, it) }), slides: it.filter(i => i.type === 'slide').length };
    }));
  }
  if (p.startsWith('/api/grade-log')) { // o'zgartirilgan baholar (administrator)
    if (T.role !== 'admin') return fail(res, 403, 'Faqat administrator uchun');
    if (p === '/api/grade-log/seen' && m === 'POST') { db.prepare('UPDATE grade_log SET seen=1 WHERE seen=0').run(); return send(res, 200, { ok: true }); }
    const unseen = db.prepare('SELECT COUNT(*) n FROM grade_log WHERE seen=0').get().n;
    if (url.searchParams.get('count')) return send(res, 200, { unseen });
    const rows = db.prepare(`SELECT g.*, s.title, s.items, p.name AS student FROM grade_log g LEFT JOIN sessions s ON s.id=g.session_id LEFT JOIN participants p ON p.id=g.participant_id ORDER BY g.at DESC LIMIT 300`).all();
    return send(res, 200, { unseen, items: rows.map(r => { let it = null, items = []; try { items = JSON.parse(r.items || '[]'); it = items[r.item_index]; } catch { }
      return { id: r.id, sessionId: r.session_id, title: r.title || '—', student: r.student || '—', qNo: items.length ? qNo({ items }, r.item_index) : '?', question: it ? String(it.text || '').replace(/\s+/g, ' ').slice(0, 120) : '', kind: it ? kindOf(it) : '', max: it ? it.points : null,
        oldPoints: r.old_points, newPoints: r.new_points, oldStatus: r.old_status, teacher: r.teacher_name, feedback: r.feedback, at: r.at, seen: !!r.seen }; }) });
  }
  if (p === '/api/quizzes/assign' && m === 'POST') { // testlarni ustozga biriktirish (faqat administrator)
    if (T.role !== 'admin') return fail(res, 403, 'Faqat administrator testni biriktira oladi');
    const b = await readBody(req), tid = Number(b.teacherId);
    const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(Number).filter(Number.isInteger))].slice(0, 1000);
    if (!ids.length) return fail(res, 400, 'Biriktiriladigan test tanlanmagan');
    if (!(tid === 0 || db.prepare('SELECT 1 FROM teachers WHERE id=?').get(tid))) return fail(res, 404, 'Ustoz topilmadi');
    const rows = ids.map(id => db.prepare('SELECT id,origin FROM quizzes WHERE id=?').get(id)).filter(Boolean);
    if (rows.some(readOnlyQuiz)) return fail(res, 400, "Markazdan olingan testlar markaziy serverda biriktiriladi");
    const up = db.prepare('UPDATE quizzes SET owner_id=?, rev=COALESCE(rev,1)+1 WHERE id=?'); // versiya oshadi — sinfxona kompyuterlariga ham yetadi
    db.exec('BEGIN'); rows.forEach(r => up.run(tid, r.id)); db.exec('COMMIT');
    return send(res, 200, { ok: true, count: rows.length, owner: teacherById(tid).name });
  }
  if (p === '/api/quizzes' && m === 'POST') {
    const b = await readBody(req), title = String(b.title || '').trim();
    if (!title) return fail(res, 400, 'Test nomini yozing');
    let items; try { items = cleanItems(b.items, !!(b.settings && b.settings.bank)); } catch (e) { return fail(res, 400, e.message); }
    if (b.id) {
      const q = db.prepare('SELECT title,owner_id,origin,settings,updated_at,subject FROM quizzes WHERE id=?').get(b.id);
      if (!q || !canSeeQ(T, q)) return fail(res, 404, 'Test topilmadi');
      if (readOnlyQuiz(q)) return fail(res, 400, "Bu test markaziy serverdan olingan — uni markazda tahrirlang");
      db.prepare('UPDATE quizzes SET title=?,items=?,updated_at=?,subject=?,settings=?,rev=COALESCE(rev,1)+1 WHERE id=?').run(title, JSON.stringify(items), Date.now(), subj(b.subject), JSON.stringify(withOy({ ...(b.settings || {}), oy: (b.settings && b.settings.oy) || parseSettings(q.settings).oy }, q.title, q.updated_at)), b.id); return send(res, 200, { id: b.id });
    }
    return send(res, 200, { id: newQuiz(title, items, b.subject, b.settings) });
  }
  let mt;
  if ((mt = /^\/api\/quizzes\/(\d+)\/(preview|preview-check)$/.exec(p))) { // testni boshlamasdan ko'rish (o'quvchi ko'rinishida) — hech narsa saqlanmaydi
    const q = db.prepare('SELECT id,title,items,owner_id,subject FROM quizzes WHERE id=?').get(mt[1]);
    if (!q || !canSeeQ(T, q)) return fail(res, 404, 'Test topilmadi');
    const items = JSON.parse(q.items);
    if (mt[2] === 'preview') {
      const pages = []; let cur = null, curPs = null, n = 0;
      items.forEach((it, i) => {
        if (it.type === 'slide') { pages.push({ slide: { type: 'slide', title: it.title, text: it.text, image: it.image } }); cur = curPs = null; return; }
        if (it.type !== 'question') return;
        const ps = passageFor(items, i);
        if (cur && ((ps && ps === curPs) || ddJoin(items, i))) cur.idx.push(i); else { cur = { idx: [i] }; pages.push(cur); curPs = ps; }
      });
      for (const pg of pages) if (pg.idx) { pg.qNo = n + 1; n += pg.idx.reduce((t, i) => t + Math.max(1, qw(items[i])), 0); pg.qTo = n; pg.items = pg.idx.map(i => ({ ...clientItem(items[i], 1, i, items), idx: i, points: items[i].points })); delete pg.idx; }
      return send(res, 200, { id: q.id, title: q.title, qTotal: n, points: items.filter(i => i.type === 'question').reduce((t, i) => t + (i.points || 0), 0), pages });
    }
    if (m !== 'POST') return fail(res, 405, 'POST kerak');
    const b = await readBody(req), list = Array.isArray(b.answers) ? b.answers.slice(0, 50) : [];
    return send(res, 200, { results: list.map(x => {
      const idx = Number(x.idx), it = items[idx];
      if (!it || it.type !== 'question') return { idx, error: true };
      const k = kindOf(it), g = x.selected == null ? null : grade(it, x.selected);
      const score = g ? g.score ?? (g.correct ? 1 : 0) : 0, r = { idx, answered: !!g, sel: g ? g.sel : null, ok: !!(g && g.correct), max: it.points || 0, points: g && !g.pending ? Math.round((it.points || 0) * score) : 0 };
      if (g && score > 0 && score < 1) r.partial = true;
      if (k === 'poll') r.poll = true;
      if (k === 'choice' || k === 'tf') r.correct = it.correct;
      if (k === 'blank' || k === 'math') r.answer = it.answers[0];
      if (K.NEW_KINDS.includes(k)) Object.assign(r, K.reveal(it, g ? { selected: g.sel } : null));
      if (k === 'cloze' && !g && r.gaps) r.marks = r.gaps.map(() => false); // javobsiz ko'rilganda — barcha bo'sh joylarga to'g'ri javob
      if (K.MANUAL.has(k)) { r.pending = true; r.sample = K.correctText(it); }
      if (k === 'words' && g && g.pending) { r.pending = true; r.sample = "Kalit: " + K.correctText(it) + ". Boshqa tartib grammatik jihatdan to'liq to'g'ri bo'lsa — to'liq ball, aks holda 0 (AI tekshiradi)."; }
      if (it.explanation) r.explanation = it.explanation;
      return r;
    }) });
  }
  if ((mt = /^\/api\/quizzes\/(\d+)$/.exec(p))) {
    const q = db.prepare('SELECT * FROM quizzes WHERE id=?').get(mt[1]);
    if (!q || !canSeeQ(T, q)) return fail(res, 404, 'Test topilmadi');
    if (m === 'DELETE') { if (readOnlyQuiz(q)) return fail(res, 400, "Bu test markaziy serverdan olingan — uni markazda o'chiring"); if (!canDelete(T, q.owner_id)) return fail(res, 403, "Testni faqat uning egasi yoki administrator o'chira oladi"); db.prepare('DELETE FROM key_audit WHERE quiz_id=?').run(q.id); db.prepare('DELETE FROM quizzes WHERE id=?').run(mt[1]); return send(res, 200, { ok: true }); }
    return send(res, 200, { id: q.id, title: q.title, subject: q.subject || '', settings: parseSettings(q.settings), readonly: readOnlyQuiz(q), items: JSON.parse(q.items) });
  }
  if (p === '/api/live') {
    const names = ownerNames();
    return send(res, 200, [...live.values()].filter(s => s.status !== 'ended' && canSee(T, s.owner)).map(s => ({ code: s.code, title: s.title, count: s.parts.size, owner: names.get(s.owner) || '—', mine: s.owner === T.id, mode: s.mode, status: s.status, started: startedOf(s), closesAt: s.closesAt || 0, done: s.closesAt ? [...s.parts.values()].filter(p => partDone(s, p)).length : 0 })));
  }
  if (p === '/api/sync/send' && m === 'POST') { // natijalarni markazga qo'lda yuborish: bitta hisobot (id) yoki yuborilmaganlarning hammasi
    if (!SY.linked) return fail(res, 400, 'Bu kompyuter markaziy serverga ulanmagan');
    const b = await readBody(req), one = b.id != null ? Number(b.id) : null;
    const rows = db.prepare(`SELECT id,owner_id FROM sessions WHERE ended_at IS NOT NULL AND ${one != null ? 'id=?' : 'synced_at IS NULL'}`).all(...(one != null ? [one] : [])).filter(r => canSee(T, r.owner_id));
    if (one != null && !rows.length) return fail(res, 404, 'Hisobot topilmadi');
    for (const r of rows) SY.enqueue(r.id);
    let out; try { out = await SY.syncNow(); } catch (e) { return fail(res, 400, e.message); }
    const left = rows.map(r => ({ id: r.id, ...syncInfo(db.prepare('SELECT id,synced_at FROM sessions WHERE id=?').get(r.id)) })).filter(x => !x.synced);
    return send(res, 200, { asked: rows.length, sent: rows.length - left.length, left: left.length, error: (left.find(x => x.syncErr) || {}).syncErr || out.pushError || out.pullError || '' });
  }
  if (p === '/api/reports-zip' && m === 'GET') { // ?subject=ingliz&from=ms&to=ms — yo'nalish bo'yicha barcha hisobotlar bitta zip'da
    const subj = url.searchParams.get('subject') || '', from = Number(url.searchParams.get('from')) || 0, to = Number(url.searchParams.get('to')) || 9e15;
    if (subj && !SUBJ_NAMES[subj]) return fail(res, 400, "Noma'lum yo'nalish");
    const davr = url.searchParams.get('davr') || '';
    const rows = db.prepare('SELECT id,title,quiz_id,owner_id,device_id,started_at,davr FROM sessions WHERE ended_at IS NOT NULL AND started_at>=? AND started_at<=? ORDER BY started_at')
      .all(from, to).filter(r => canSeeS(T, r) && (!subj || sessionSubject(r) === subj) && (!davr || r.davr === davr));
    if (!rows.length) return fail(res, 404, "Tanlangan yo'nalish va sanalar bo'yicha hisobot yo'q");
    if (rows.length > 400) return fail(res, 400, "Hisobotlar juda ko'p (" + rows.length + ") — sanalar oralig'ini qisqartiring");
    const label = (subj ? SUBJ_NAMES[subj] : 'Barcha yo\'nalishlar') + (davr ? ' · ' + davr : ''), buf = reportsZip(rows, label), day = new Date().toISOString().slice(0, 10);
    const fname = `${label} hisobotlar ${day}.zip`;
    res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': buf.length, 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename="${safeName(fname.replace(/\.zip$/, '')).replace(/'/g, '')}.zip"; filename*=UTF-8''${encodeURIComponent(fname)}` });
    return res.end(buf);
  }
  if ((mt = /^\/api\/quizzes\/(\d+)\/audit$/.exec(p))) { // imtihondan oldin kalitni tekshirish
    const q = db.prepare('SELECT * FROM quizzes WHERE id=?').get(mt[1]); if (!q || !canSeeQ(T, q)) return fail(res, 404, 'Test topilmadi');
    if (SY.linked) return fail(res, 400, "Kalit markaziy serverda tekshiriladi");
    if (m === 'GET') return send(res, 200, auditState(q));
    if (m !== 'POST') return fail(res, 405, 'Ruxsat etilmagan');
    const b = await readBody(req);
    if (b.h) { const r = auditDecide(db.prepare('SELECT * FROM quizzes WHERE id=?').get(q.id), String(b.h), Array.isArray(b.add) ? b.add.slice(0, 60) : [], T); return r.error ? fail(res, 400, r.error) : send(res, 200, r); }
    if (!ai.pickProvider(cfg)) return fail(res, 400, "AI kaliti sozlanmagan: config.json faylida geminiApiKey ni to'ldiring");
    const cur = auditJobs.get(q.id); if (!(cur && cur.running)) startAudit(q);
    return send(res, 200, auditState(q));
  }
  if (p === '/api/sessions' && m === 'GET') {
    const names = ownerNames();
    const devs = SY.mode === 'central' ? SY.deviceNames() : null;
    return send(res, 200, db.prepare(`SELECT s.id,s.title,s.davr,s.started_at,s.ended_at,s.owner_id,s.device_id,s.synced_at,s.quiz_id,(SELECT COUNT(*) FROM participants p WHERE p.session_id=s.id) AS count,(SELECT COUNT(*) FROM answers a WHERE a.session_id=s.id AND a.status='pending') AS pending
      FROM sessions s WHERE s.ended_at IS NOT NULL ORDER BY s.id DESC LIMIT 2000`).all().filter(s => canSeeS(T, s)).slice(0, 1000)
      .map(s => ({ id: s.id, title: s.title, davr: s.davr || '', subject: sessionSubject(s), started_at: s.started_at, ended_at: s.ended_at, owner_id: s.owner_id, count: s.count, pending: s.pending, ...finality(s.id), aiRunning: !!(aiJobs.get(s.id) && aiJobs.get(s.id).running), aiQueued: autoQueue.includes(s.id), owner: names.get(s.owner_id || 0) || '—', mine: (s.owner_id || 0) === T.id,
        ...(devs ? { device: s.device_id ? devs.get(s.device_id) || 'qurilma' : null } : {}), ...(SY.linked ? syncInfo(s) : {}) })));
  }
  if (p === '/api/sessions' && m === 'POST') {
    const b = await readBody(req), q = db.prepare('SELECT * FROM quizzes WHERE id=?').get(b.quizId);
    if (!q || !canSeeQ(T, q)) return fail(res, 404, 'Test topilmadi');
    const task = b.mode === 'task'; // online topshiriq: havola muddatgacha ochiq, har kim o'z vaqtida topshiradi (faqat markazda)
    if (task && SY.mode !== 'central') return fail(res, 400, 'Online topshiriq faqat markaziy serverda yaratiladi');
    const closesAt = task ? Number(b.closesAt) : 0;
    if (task && !(closesAt > Date.now() + 10 * 60e3 && closesAt <= Date.now() + 14 * 24 * 3600e3)) return fail(res, 400, "Yopilish vaqti kamida 10 daqiqadan keyin va ko'pi bilan 14 kun ichida bo'lsin");
    const mode = b.mode === 'exam' || task ? 'exam' : 'live', duration = Math.min(300, Math.max(1, parseInt(b.duration) || 20));
    if (mode === 'exam' && !JSON.parse(q.items).some(i => i.type === 'question' && kindOf(i) !== 'poll')) return fail(res, 400, "Imtihon uchun testda kamida bitta savol bo'lishi kerak");
    let code; do code = String(crypto.randomInt(100000, 1000000)); while (live.has(code));
    const game = G.parse(mode === 'exam' ? null : b.game); // imtihonda o'yin yo'q
    const settings = parseSettings(q.settings);
    delete settings.oy; delete settings.free; if (mode === 'exam' && q.subject === 'ingliz') settings.free = true; // ingliz tili: IELTS uslubidagi erkin tartib
    if (settings.bank && mode === 'live') { // jonli dars: bazadan hamma uchun bitta tasodifiy to'plam
      const all = JSON.parse(q.items);
      q.items = JSON.stringify(B.drawItems(all, examPages(all, 0, { keepOrder: true }), settings.draw, i => passageFor(all, i)));
      delete settings.bank; delete settings.grade; delete settings.draw;
      if (!JSON.parse(q.items).length) return fail(res, 400, "Bazada savol yo'q");
    }
    const now = Date.now(), status = task ? 'exam' : 'lobby'; // topshiriq darhol ochiq — ustoz "Boshlash"ni bosmaydi
    const id = Number(db.prepare('INSERT INTO sessions(quiz_id,title,items,code,started_at,mode,duration,idx,status,phase_at,owner_id,game,settings,uid,closes_at,davr) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(q.id, q.title, q.items, code, now, mode, duration, -1, status, task ? now : 0, T.id, JSON.stringify(game), JSON.stringify(settings), SY.uid(), closesAt || null, SY.davr()).lastInsertRowid);
    const s = { id, code, title: q.title, items: JSON.parse(q.items), mode, duration, status, index: -1, startedAt: task ? now : 0, deadline: closesAt, closesAt, timer: null, parts: new Map(), answers: new Map(), teachers: new Set(), owner: T.id, banned: new Set(), game, feed: [], settings };
    live.set(code, s);
    if (task) s.timer = setTimeout(() => endSession(s), closesAt - now + 400);
    return send(res, 200, { code });
  }
  if ((mt = /^\/api\/sessions\/(\d+)$/.exec(p)) && m === 'DELETE') { // o'tkazilgan sessiya hisobotini o'chirish
    const row = db.prepare('SELECT id,owner_id,ended_at FROM sessions WHERE id=?').get(mt[1]);
    if (!row || !canSee(T, row.owner_id)) return fail(res, 404, 'Hisobot topilmadi');
    if (!canDelete(T, row.owner_id)) return fail(res, 403, "Hisobotni faqat uning egasi yoki administrator o'chira oladi");
    if (!row.ended_at) return fail(res, 400, "Davom etayotgan sessiyani o'chirib bo'lmaydi — avval tugating");
    db.prepare('DELETE FROM answers WHERE session_id=?').run(row.id);
    db.prepare('DELETE FROM participants WHERE session_id=?').run(row.id);
    db.prepare('DELETE FROM key_review WHERE session_id=?').run(row.id);
    db.prepare('DELETE FROM sessions WHERE id=?').run(row.id);
    try { db.prepare('DELETE FROM sync_queue WHERE session_id=?').run(row.id); } catch (e) { }
    for (const [code, s] of live) if (s.id === row.id) { s.parts.forEach(pp => byToken.delete(pp.token)); live.delete(code); }
    return send(res, 200, { ok: true });
  }
  if ((mt = /^\/api\/sessions\/(\d{6})\/wait$/.exec(p)) && m === 'POST') { // kech qolganlarni kutish: hamma topshirsa ham imtihon yopilmaydi
    const s = live.get(mt[1]); if (!s || !canSee(T, s.owner)) return fail(res, 404, 'Sessiya topilmadi');
    if (s.mode !== 'exam' || s.closesAt || s.status === 'ended') return fail(res, 400, "Bu faqat imtihon uchun");
    s.settings.waitLate = !!(await readBody(req)).on;
    db.prepare('UPDATE sessions SET settings=? WHERE id=?').run(JSON.stringify(s.settings), s.id);
    if (s.status === 'exam' && s.parts.size && allDone(s)) endSession(s); else pushTeachers(s);
    return send(res, 200, { ok: true, waitLate: s.settings.waitLate });
  }
  if ((mt = /^\/api\/sessions\/(\d{6})\/time$/.exec(p)) && m === 'POST') { // davom etayotgan imtihonga vaqt qo'shish (daqiqa)
    const s = live.get(mt[1]); if (!s || !canSee(T, s.owner)) return fail(res, 404, 'Sessiya topilmadi');
    if (s.mode !== 'exam' || s.status !== 'exam' || s.closesAt) return fail(res, 400, "Vaqtni faqat davom etayotgan imtihonga qo'shish mumkin");
    const add = parseInt((await readBody(req)).minutes); if (!(add >= 1 && add <= 120)) return fail(res, 400, "1 dan 120 daqiqagacha qo'shish mumkin");
    s.duration += add; s.deadline = s.startedAt + s.duration * 60000;
    clearTimeout(s.timer); s.timer = setTimeout(() => endSession(s), s.deadline - Date.now() + 400);
    persistLive(s); pushAll(s);
    return send(res, 200, { ok: true, duration: s.duration });
  }
  if ((mt = /^\/api\/sessions\/(\d{6})\/(next|end|kick)$/.exec(p)) && m === 'POST') {
    const s = live.get(mt[1]);
    if (!s || !canSee(T, s.owner)) return fail(res, 404, 'Sessiya topilmadi');
    if (mt[2] === 'kick') {
      if (s.status === 'ended') return fail(res, 400, 'Sessiya tugagan');
      const b = await readBody(req);
      return kick(s, Number(b.pid)) ? send(res, 200, { ok: true }) : fail(res, 404, "O'quvchi topilmadi");
    }
    mt[2] === 'next' ? next(s) : endSession(s);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/teacher/events') {
    const s = live.get(url.searchParams.get('code'));
    openSSE(req, res);
    if (!s || !canSee(T, s.owner)) { sse(res, { status: 'invalid' }); return res.end(); }
    s.teachers.add(res); req.on('close', () => s.teachers.delete(res));
    return sse(res, teacherState(s));
  }
  if ((mt = /^\/api\/reports\/(\d+)/.exec(p))) {
    const row = db.prepare('SELECT owner_id,quiz_id,title FROM sessions WHERE id=?').get(mt[1]);
    if (!row || !canSeeS(T, row)) return fail(res, 404, 'Hisobot topilmadi');
  }
  // --- javobni baholash: ochiq savol, kod (yoki ustoz istalgan javobga ball qo'yishi) ---
  if (SY.linked && /^\/api\/reports\/\d+\/(grade|ai-grade|ai-grade-all)$/.test(p) && m === 'POST') return fail(res, 400, "Baholash markaziy serverda bo'ladi: natijalar u yerga avtomatik yuboriladi");
  if ((mt = /^\/api\/reports\/(\d+)\/grade$/.exec(p)) && m === 'POST') {
    const b = await readBody(req), sid = Number(mt[1]);
    const r = applyGrade(sid, Number(b.pid), Number(b.idx), b.points, b.feedback, 'teacher', T);
    return r.error ? fail(res, 400, r.error) : send(res, 200, r);
  }
  if ((mt = /^\/api\/reports\/(\d+)\/ai-grade-all$/.exec(p))) { // hammasini birdan: boshlash (POST) yoki holat (GET)
    const sid = Number(mt[1]);
    if (m === 'GET') return send(res, 200, aiJobs.get(sid) || { running: false });
    if (m !== 'POST') return fail(res, 405, 'Ruxsat etilmagan');
    const cur = aiJobs.get(sid); if (cur && cur.running) return send(res, 200, cur);
    if (!ai.pickProvider(cfg)) return fail(res, 400, "AI kaliti sozlanmagan: config.json faylida geminiApiKey ni to'ldiring");
    const b = await readBody(req);
    const job = startAiGradeAll(sid, !!b.redo);
    return job.total ? send(res, 200, job) : send(res, 200, { ...job, running: false, done: true });
  }
  if ((mt = /^\/api\/reports\/(\d+)\/key-add$/.exec(p)) && m === 'POST') { // ustoz qisqa javobni o'zi to'g'ri deb belgilaydi: shu javobni yozganlarga ball + kalitga yangi variant
    if (SY.linked) return fail(res, 400, "Kalit markaziy serverda o'zgartiriladi");
    const sid = Number(mt[1]), b = await readBody(req), idx = Number(b.idx), row = db.prepare('SELECT items,davr FROM sessions WHERE id=?').get(sid);
    if (!row) return fail(res, 404, 'Hisobot topilmadi');
    if (row.davr === 'Noyabr') return fail(res, 400, "Noyabr natijalari o'zgartirilmaydi");
    const it = JSON.parse(row.items)[idx], ans = ansKey(String(b.text ?? '').slice(0, 200));
    if (!it || !['blank', 'fix'].includes(kindOf(it))) return fail(res, 400, "Bu savol turiga kalit variantini qo'shib bo'lmaydi");
    if (!ans) return fail(res, 400, "Javob bo'sh");
    const old = db.prepare('SELECT id,state FROM key_review WHERE session_id=? AND item_index=? AND gap=0 AND answer=?').get(sid, idx, ans);
    if (old && old.state === 'accepted') return fail(res, 400, 'Bu javob allaqachon qabul qilingan');
    const rid = old ? (db.prepare("UPDATE key_review SET state='new' WHERE id=?").run(old.id), old.id)
      : Number(db.prepare('INSERT INTO key_review(session_id,item_index,gap,answer,key_text,verdict,reason,state,at) VALUES(?,?,?,?,?,?,?,?,?)').run(sid, idx, 0, ans, it.answers.join(' / '), 'correct', "Ustoz to'g'ri deb belgiladi", 'new', Date.now()).lastInsertRowid);
    const r = acceptReview(sid, rid, T, true); return r.error ? fail(res, 400, r.error) : send(res, 200, r);
  }
  if ((mt = /^\/api\/reports\/(\d+)\/key-review(?:\/(\d+))?$/.exec(p))) { // kalitdan farqli, lekin to'g'ri bo'lishi mumkin bo'lgan javoblar
    const sid = Number(mt[1]);
    if (m === 'GET' && !mt[2]) return send(res, 200, reviewState(sid));
    if (m !== 'POST') return fail(res, 405, 'Ruxsat etilmagan');
    if (SY.linked) return fail(res, 400, "Tekshiruv markaziy serverda bo'ladi");
    if (mt[2]) {
      const b = await readBody(req);
      if (b.state === 'accepted') { const r = acceptReview(sid, Number(mt[2]), T, !!b.addKey); return r.error ? fail(res, 400, r.error) : send(res, 200, r); }
      if (b.state !== 'rejected') return fail(res, 400, "Holat noto'g'ri");
      return db.prepare("UPDATE key_review SET state='rejected', by_name=?, at=? WHERE id=? AND session_id=? AND state<>'accepted'").run(T.name, Date.now(), Number(mt[2]), sid).changes ? send(res, 200, { ok: true }) : fail(res, 404, 'Yozuv topilmadi yoki allaqachon qabul qilingan');
    }
    if (!ai.pickProvider(cfg)) return fail(res, 400, "AI kaliti sozlanmagan: config.json faylida geminiApiKey ni to'ldiring");
    const cur = reviewJobs.get(sid); if (!(cur && cur.running)) startReview(sid);
    return send(res, 200, reviewState(sid));
  }
  if ((mt = /^\/api\/reports\/(\d+)\/ai-grade$/.exec(p)) && m === 'POST') {
    const b = await readBody(req), sid = Number(mt[1]), idx = Number(b.idx);
    const srow = db.prepare('SELECT items FROM sessions WHERE id=?').get(sid), it = JSON.parse(srow.items)[idx];
    if (!it || it.type !== 'question') return fail(res, 404, 'Savol topilmadi');
    // faqat hali baholanmaganlar (yoki "all" bo'lsa — ustoz qo'ygan baholardan tashqari hammasi)
    const rows = db.prepare(`SELECT participant_id AS pid,selected,status FROM answers WHERE session_id=? AND item_index=? AND ${b.all ? (kindOf(it) === 'words' ? "status IN ('pending','ai')" : "COALESCE(status,'')<>'teacher'") : "status='pending'"}`).all(sid, idx);
    if (!rows.length) return send(res, 200, { graded: 0 });
    let out; try { out = await ai.gradeAnswers(cfg, { question: it, passage: passageFor(JSON.parse(srow.items), idx), answers: rows.map(x => ({ id: x.pid, text: answerText(it, JSON.parse(x.selected)) })) }); }
    catch (e) { return fail(res, 400, e.message); }
    let n = 0;
    for (const g of out) if (rows.some(x => x.pid === g.id)) { const r = applyGrade(sid, g.id, idx, g.points, g.feedback, 'ai'); if (!r.error) n++; }
    return send(res, 200, { graded: n, total: rows.length });
  }
  if ((mt = /^\/api\/reports\/(\d+)\/shares?(?:\/([a-f0-9]{40})\/revoke)?$/.exec(p))) {
    if (SY.linked) return fail(res, 400, "Hisobotni markaziy serverdan ulashing — u yerda internet orqali ochiladi");
    const sid = Number(mt[1]), base = SY.mode === 'central' ? publicUrl(req) : (lanAddresses()[0] || '');
    const list = () => db.prepare('SELECT token,created_at,expires_at,created_by FROM report_shares WHERE session_id=? AND revoked=0 AND expires_at>? ORDER BY created_at DESC').all(sid, Date.now())
      .map(x => ({ token: x.token, url: base + '/r/' + x.token, createdAt: x.created_at, expiresAt: x.expires_at, by: ownerNames().get(x.created_by || 0) || '—' }));
    if (mt[2] && m === 'POST') { db.prepare('UPDATE report_shares SET revoked=1 WHERE token=? AND session_id=?').run(mt[2], sid); return send(res, 200, { ok: true, shares: list() }); }
    if (p.endsWith('/share') && m === 'POST') {
      const b = await readBody(req), days = [1, 7, 30].includes(Number(b.days)) ? Number(b.days) : 7, tok = crypto.randomBytes(20).toString('hex');
      db.prepare('INSERT INTO report_shares(token,session_id,created_by,created_at,expires_at) VALUES(?,?,?,?,?)').run(tok, sid, T.id, Date.now(), Date.now() + days * 864e5);
      return send(res, 200, { url: base + '/r/' + tok, shares: list() });
    }
    if (p.endsWith('/shares') && m === 'GET') return send(res, 200, { shares: list() });
    return fail(res, 405, 'Ruxsat etilmagan');
  }
  if ((mt = /^\/api\/reports\/(\d+)\/xlsx$/.exec(p))) {
    const sheets = reportSheets(mt[1]);
    if (!sheets) return fail(res, 404, 'Hisobot topilmadi');
    const buf = buildXlsx(sheets), title = db.prepare('SELECT title FROM sessions WHERE id=?').get(mt[1]).title.replace(/[^\w .-]+/g, '_').slice(0, 40);
    res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${title || 'hisobot'}-${mt[1]}.xlsx"` });
    return res.end(buf);
  }
  if ((mt = /^\/api\/reports\/(\d+)(\/csv)?$/.exec(p))) {
    const r = reportData(mt[1]);
    if (!r) return fail(res, 404, 'Hisobot topilmadi');
    if (!mt[2]) return send(res, 200, r);
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="hisobot-${r.session.id}.csv"` });
    return res.end(reportCsv(r));
  }
  fail(res, 404, 'Topilmadi');
}

// ---------- AI bilan hammasini birdan baholash (fon vazifasi) ----------
const aiJobs = new Map(); // session id → holat
function startAiGradeAll(sid, redo) {
  const items = JSON.parse(db.prepare('SELECT items FROM sessions WHERE id=?').get(sid).items);
  const cond = redo ? "COALESCE(status,'') NOT IN ('teacher','')" : "status='pending'";
  const plan = items.map((it, idx) => ({ it, idx })).filter(x => x.it.type === 'question' && (K.MANUAL.has(kindOf(x.it)) || kindOf(x.it) === 'words') && (x.it.points || 0) > 0)
    .map(x => ({ ...x, rows: db.prepare(`SELECT participant_id AS pid,selected FROM answers WHERE session_id=? AND item_index=? AND ${kindOf(x.it) === 'words' ? (redo ? "status IN ('pending','ai')" : "status='pending'") : cond}`).all(sid, x.idx) }))
    .filter(x => x.rows.length);
  const job = { running: true, done: false, questions: plan.length, qDone: 0, total: plan.reduce((t, x) => t + x.rows.length, 0), graded: 0, failed: 0, errors: [], startedAt: Date.now() };
  aiJobs.set(sid, job);
  if (!job.total) { job.running = false; job.done = true; Object.defineProperty(job, 'finished', { value: Promise.resolve() }); return job; }
  Object.defineProperty(job, 'finished', { value: (async () => {
    for (const q of plan) {
      job.current = qNo({ items }, q.idx);
      for (let i = 0; i < q.rows.length; i += 15) { // katta savollar 15 tadan bo'lib yuboriladi
        const part = q.rows.slice(i, i + 15);
        let out = null;
        const WAIT = [5000, 20000, 45000]; // vaqtinchalik xato (limit, server band) — 4 martagacha urinish
        for (let attempt = 0; attempt <= WAIT.length && !out; attempt++) {
          try { out = await ai.gradeAnswers(cfg, { question: q.it, passage: passageFor(items, q.idx), answers: part.map(x => ({ id: x.pid, text: answerText(q.it, JSON.parse(x.selected)) })) }); }
          catch (e) { console.log(`  [AI baholash] hisobot #${sid}, ${job.current}-savol, ${attempt + 1}-urinish: ${e.message}`); if (attempt === WAIT.length) job.errors.push(`${job.current}-savol: ${e.message}`); else await new Promise(r => setTimeout(r, WAIT[attempt])); }
        }
        const got = new Set();
        if (out) for (const g of out) if (part.some(x => x.pid === g.id) && !got.has(g.id)) { const r = applyGrade(sid, g.id, q.idx, g.points, g.feedback, 'ai'); if (!r.error) { got.add(g.id); job.graded++; } }
        // AI javobida tushib qolgan o'quvchilar — har biri alohida so'rov bilan yana bir marta
        if (out) for (const x of part.filter(x => !got.has(x.pid))) {
          await new Promise(r => setTimeout(r, 3000));
          try {
            const one = await ai.gradeAnswers(cfg, { question: q.it, passage: passageFor(items, q.idx), answers: [{ id: x.pid, text: answerText(q.it, JSON.parse(x.selected)) }] });
            const g = (one || []).find(g => g.id === x.pid);
            if (g && !applyGrade(sid, g.id, q.idx, g.points, g.feedback, 'ai').error) { got.add(g.id); job.graded++; }
          } catch (e) { console.log(`  [AI baholash] hisobot #${sid}, ${job.current}-savol, alohida urinish: ${e.message}`); }
        }
        job.failed += part.length - got.size;
      }
      job.qDone++;
    }
    job.running = false; job.done = true; job.finishedAt = Date.now(); delete job.current;
    console.log(`  [AI baholash] hisobot #${sid}: ${job.graded}/${job.total} javob baholandi${job.failed ? `, ${job.failed} tasi baholanmadi` : ''}`);
    if (redo) setRedo(job.failed ? [...redoList(), sid] : redoList().filter(x => x !== sid)); // qayta baholash to'liq tugamasa — limit tiklangach davom etadi
    setTimeout(() => { if (aiJobs.get(sid) === job) aiJobs.delete(sid); }, 30 * 60e3).unref();
  })().catch(e => { job.running = false; job.done = true; job.errors.push(e.message); }) }); // finished — JSON ga kirmaydi
  return job;
}
// ---------- kalitni tekshirish (metodist): kalitdan farqli, lekin to'g'ri bo'lishi mumkin bo'lgan javoblar ----------
// AI faqat ro'yxat tuzadi; ball faqat ustoz "Qabul qilish"ni bosgandagina o'zgaradi (va jurnalga yoziladi)
const REVIEW_KINDS = new Set(['choice', 'blank', 'cloze', 'fix', 'words']);
// kirish: ismdagi qo'shtirnoq, raqam va maxsus belgilar olib tashlanadi; o'zbekcha tutuq belgisi (o', g') bitta ' ga keltiriladi
const cleanName = v => String(v || '').normalize('NFC').replace(/[\u2018\u2019\u02BB\u02BC`\u00B4]/g, "'").replace(/[^\p{L}\s'-]/gu, ' ')
  .replace(/'{2,}/g, "'").replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ').split(' ').map(w => w.replace(/^['-]+|['-]+$/g, '')).filter(Boolean).join(' ');
const CYR = { 'А': 'A', 'Б': 'B', 'В': 'V', 'Г': 'G', 'Д': 'D', 'Е': 'E', 'Ж': 'J', 'З': 'Z' };
const cleanSinf = v => { // "5a", "5 A", "5-а" → "5-A"; harfsiz "10" ham bo'ladi
  const m = /^\s*(\d{1,2})\s*[-\u2013\s.]?\s*(\p{L})?\s*$/u.exec(String(v || '')); if (!m || +m[1] < 1 || +m[1] > 11) return '';
  const l = m[2] ? (CYR[m[2].toUpperCase()] || m[2].toUpperCase()) : ''; return l && !/^[A-Z]$/.test(l) ? '' : m[1] + (l ? '-' + l : '');
};
const ansKey = v => K.loose(v).replace(/^[^\p{L}\p{N}'(+-]+|\\+$/gu, '').trim(); // boshidagi/oxiridagi tasodifiy belgilar hisobga olinmaydi
function acceptedOf(sid) { // ustoz qabul qilgan javoblar: "savol|bo'sh joy" → Set
  const m = new Map();
  for (const r of db.prepare("SELECT item_index,gap,answer FROM key_review WHERE session_id=? AND state='accepted'").all(sid)) { const k = r.item_index + '|' + r.gap; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(r.answer); }
  return m;
}
const marksWith = (it, sel, acc, idx) => K.clozeMarks(it, sel).map((ok, j) => ok || !!(acc.get(idx + '|' + j) && acc.get(idx + '|' + j).has(ansKey((sel || [])[j]))));
const fullAns = (it, sel) => kindOf(it) === 'words' ? sel.join(' ') : kindOf(it) === 'choice' ? sel.map(i => it.options[i]).join(', ') : String(sel);
function reviewCandidates(sid) { // noto'g'ri deb belgilangan har xil javoblar (bir xillari birlashtiriladi)
  const items = JSON.parse(db.prepare('SELECT items FROM sessions WHERE id=?').get(sid).items), out = new Map(), acc = acceptedOf(sid);
  const add = (idx, gap, raw, key, question, it) => {
    const answer = ansKey(raw); if (!answer) return;
    const k = idx + '|' + gap + '|' + answer; if (out.has(k)) { out.get(k).n++; return; }
    out.set(k, { idx, gap, answer, shown: String(raw).trim().slice(0, 300), key, question, task: [it.head, it.head && it.text === it.head.split('\n')[0] ? '' : kindOf(it) === 'cloze' ? it.text : ''].filter(Boolean).join(' — ').replace(/\s+/g, ' ').slice(0, 400) || ({ choice: 'Choose the correct option', blank: 'Write the answer', fix: 'Correct the mistake', words: 'Make a sentence from all the word blocks' })[kindOf(it)] || 'Fill in the gaps', n: 1 });
  };
  for (const a of db.prepare("SELECT item_index AS idx,selected,correct,status FROM answers WHERE session_id=? AND correct=0 AND COALESCE(status,'') NOT IN ('teacher','pending')").all(sid)) {
    const it = items[a.idx]; if (!it || it.type !== 'question' || !(it.points > 0) || !REVIEW_KINDS.has(kindOf(it))) continue;
    let sel; try { sel = JSON.parse(a.selected); } catch { continue; }
    const k = kindOf(it);
    if (k === 'cloze') {
      const { parts, gaps } = K.parseCloze(it.cloze); if (!Array.isArray(sel)) continue;
      marksWith(it, sel, acc, a.idx).forEach((ok, j) => {
        if (ok) return; // gapning faqat shu bo'sh joy turgan qatori
        const ctx = parts.map((p, i) => p + (i < gaps.length ? (i === j ? '____' : gaps[i].answers[0]) : '')).join(''), line = ctx.split('\n').find(l => l.includes('____')) || ctx;
        add(a.idx, j, sel[j], gaps[j].answers.join(' / ') + (it.bank ? ` (words in the box: ${it.bank.join('; ')})` : gaps[j].options ? ` (options: ${gaps[j].options.join('; ')})` : ''), line.trim().slice(0, 600), it);
      });
    } else if (k === 'choice') {
      if (it.correct.length !== 1 || passageFor(items, a.idx)) continue; // o'qish matni savollari — javobi matnda
      add(a.idx, 0, fullAns(it, sel), it.options[it.correct[0]] + ` (options: ${it.options.join('; ')})`, it.text.slice(0, 800), it);
    } else add(a.idx, 0, fullAns(it, sel), k === 'words' ? it.words.join(' ') + (it.end || '') : it.answers.join(' / '), (k === 'fix' ? it.wrong : it.text).slice(0, 800), it);
  }
  return [...out.values()];
}
const reviewJobs = new Map();
function startReview(sid) {
  const seen = new Set(db.prepare('SELECT item_index,gap,answer FROM key_review WHERE session_id=?').all(sid).map(r => r.item_index + '|' + r.gap + '|' + r.answer));
  const list = reviewCandidates(sid).filter(c => !seen.has(c.idx + '|' + c.gap + '|' + c.answer)).map((c, i) => ({ ...c, id: i + 1 }));
  const row = db.prepare('SELECT title,quiz_id,owner_id FROM sessions WHERE id=?').get(sid), job = { running: true, total: list.length, checked: 0, found: 0, error: '' };
  reviewJobs.set(sid, job);
  Object.defineProperty(job, 'finished', { value: (async () => {
    const ins = db.prepare('INSERT OR IGNORE INTO key_review(session_id,item_index,gap,answer,key_text,verdict,reason,state,at) VALUES(?,?,?,?,?,?,?,?,?)'), WAIT = [5000, 20000, 45000];
    for (let i = 0; i < list.length; i += 40) {
      const part = list.slice(i, i + 40); let out = null;
      for (let t = 0; t <= WAIT.length && !out; t++) {
        try { out = await ai.reviewKey(cfg, part.map(c => ({ ...c, answer: c.shown })), sessionSubject(row)); }
        catch (e) { console.log(`  [Kalit tekshiruvi] hisobot #${sid}, ${t + 1}-urinish: ${e.message}`); if (t === WAIT.length) throw e; await new Promise(r => setTimeout(r, WAIT[t])); }
      }
      for (const v of out) { const c = part.find(x => x.id === v.id); if (!c) continue;
        ins.run(sid, c.idx, c.gap, c.answer, c.key, v.verdict, v.reason, v.verdict === 'wrong' ? 'wrong' : 'new', Date.now()); job.checked++; if (v.verdict !== 'wrong') job.found++; }
    }
    if (job.checked < job.total) job.error = `${job.total - job.checked} ta javob tekshirilmay qoldi — qayta bosing`; else db.prepare('UPDATE sessions SET kr_at=? WHERE id=?').run(Date.now(), sid);
    console.log(`  [Kalit tekshiruvi] hisobot #${sid}: ${job.checked}/${job.total} javob ko'rildi, ${job.found} tasi ustozga`);
  })().catch(e => { job.error = e.message; }).finally(() => { job.running = false; setTimeout(() => { if (reviewJobs.get(sid) === job) reviewJobs.delete(sid); }, 10 * 60e3).unref(); }) });
  return job;
}
// natija yakuniymi: baholanmagan javob yo'q, kalit tekshiruvi o'tgan, shubhali javoblarning hammasiga ustoz qaror bergan
function finality(sid) {
  const s = db.prepare("SELECT davr,kr_at,(SELECT COUNT(*) FROM answers a WHERE a.session_id=s.id AND a.status='pending') AS pending,(SELECT COUNT(*) FROM key_review k WHERE k.session_id=s.id AND k.state='new') AS doubt FROM sessions s WHERE id=?").get(sid);
  if (!s || s.davr === 'Noyabr' || SY.linked) return {}; // noyabr — eski tartibda; sinfxona kompyuterida tekshiruv bo'lmaydi
  return { final: !s.pending && !!s.kr_at && !s.doubt, doubt: s.doubt, unchecked: !s.kr_at, ungraded: s.pending };
}
function reviewState(sid) {
  const items = JSON.parse(db.prepare('SELECT items FROM sessions WHERE id=?').get(sid).items), job = reviewJobs.get(sid), at = db.prepare('SELECT kr_at FROM sessions WHERE id=?').get(sid).kr_at;
  const rows = db.prepare("SELECT * FROM key_review WHERE session_id=? ORDER BY item_index,gap,id").all(sid), who = new Map();
  const names = new Map(db.prepare('SELECT id,name FROM participants WHERE session_id=?').all(sid).map(p => [p.id, p.name]));
  if (rows.length) for (const a of db.prepare('SELECT participant_id AS pid,item_index AS idx,selected FROM answers WHERE session_id=?').all(sid)) {
    const it = items[a.idx]; if (!it || !REVIEW_KINDS.has(kindOf(it))) continue;
    const sel = JSON.parse(a.selected); if (sel == null) continue;
    (kindOf(it) === 'cloze' ? sel : [fullAns(it, sel)]).forEach((v, j) => { const k = a.idx + '|' + j + '|' + ansKey(v); if (!who.has(k)) who.set(k, []); who.get(k).push(names.get(a.pid)); });
  }
  return { at: at || 0, running: !!(job && job.running), error: job ? job.error : '', total: job ? job.total : 0, checked: job ? job.checked : 0, ...finality(sid),
    items: rows.map(r => { const it = items[r.item_index]; let q = it.text;
      if (kindOf(it) === 'cloze') { const { parts, gaps } = K.parseCloze(it.cloze), ctx = parts.map((p, i) => p + (i < gaps.length ? (i === r.gap ? '____' : gaps[i].answers[0]) : '')).join(''); q = ctx.split('\n').find(l => l.includes('____')) || ctx; }
      return { id: r.id, idx: r.item_index, gap: r.gap, kind: kindOf(it), question: q.trim().slice(0, 600), answer: r.answer, key: r.key_text.replace(/ \((words in the box|options): .*\)$/, ''), verdict: r.verdict, reason: r.reason, state: r.state, by: r.by_name || '', students: who.get(r.item_index + '|' + r.gap + '|' + r.answer) || [] }; }) };
}
function acceptReview(sid, rid, T, addKey) { // qabul qilish: shu javobni yozgan barcha o'quvchilarga ball + (ixtiyoriy) testning kalitiga qo'shish
  const r = db.prepare('SELECT * FROM key_review WHERE id=? AND session_id=?').get(rid, sid); if (!r || r.state === 'accepted') return { error: 'Yozuv topilmadi yoki allaqachon qabul qilingan' };
  const row = db.prepare('SELECT items,mode,quiz_id FROM sessions WHERE id=?').get(sid), it = JSON.parse(row.items)[r.item_index], k = kindOf(it);
  db.prepare("UPDATE key_review SET state='accepted', by_name=?, at=? WHERE id=?").run(T.name, Date.now(), rid);
  const acc = acceptedOf(sid), idx = r.item_index; let changed = 0;
  for (const a of db.prepare("SELECT participant_id AS pid,selected,points,time_ms,status FROM answers WHERE session_id=? AND item_index=? AND COALESCE(status,'') NOT IN ('teacher','pending')").all(sid, idx)) {
    const sel = JSON.parse(a.selected); let score;
    if (k === 'cloze') { if (!Array.isArray(sel) || ansKey(sel[r.gap]) !== r.answer) continue; const m = marksWith(it, sel, acc, idx); score = m.filter(Boolean).length / m.length; }
    else { if (ansKey(fullAns(it, sel)) !== r.answer) continue; score = 1; }
    const points = Math.round(it.points * score * (row.mode === 'exam' ? 1 : 0.5 + 0.5 * (1 - Math.min(1, a.time_ms / (it.time * 1000)))));
    if (points <= a.points && score < 1) continue;
    const np = Math.max(points, a.points), status = k === 'words' ? 'teacher' : a.status;
    db.prepare('UPDATE answers SET points=?, correct=?, status=?, feedback=? WHERE session_id=? AND participant_id=? AND item_index=?').run(np, score === 1 ? 1 : 0, status, `Kalitdan farqli, lekin to'g'ri deb qabul qilindi (${T.name})${r.verdict === 'wrong' ? '' : ': ' + r.reason}`.slice(0, 1000), sid, a.pid, idx);
    if (np !== a.points) db.prepare('INSERT INTO grade_log(session_id,participant_id,item_index,old_points,new_points,old_status,teacher_id,teacher_name,feedback,at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(sid, a.pid, idx, a.points, np, a.status || 'auto', T.id, T.name, 'Kalitdan farqli, lekin to\'g\'ri', Date.now());
    for (const s of live.values()) if (s.id === sid) { const x = (s.answers.get(idx) || new Map()).get(a.pid), part = s.parts.get(a.pid); if (x) { if (part && s.status === 'ended') part.score += np - x.points; Object.assign(x, { points: np, correct: score === 1, score, status }); } }
    changed++;
  }
  return { ok: true, changed, keyAdded: addKey ? addToKey(row.quiz_id, it, r) : false };
}
const finalText = x => x.final ? 'Yakuniy' : 'DASTLABKI — ' + [x.ungraded && `${x.ungraded} ta javob baholanmagan`, x.unchecked && 'kalit tekshiruvi tugamagan', x.doubt && `${x.doubt} ta shubhali javob ustoz qarorini kutmoqda`].filter(Boolean).join(', ');
function addToKey(quizId, it, r) { // keyingi safar avtomatik qabul qilinsin: testdagi (bazadagi) o'sha savol kalitiga qo'shiladi
  const q = quizId && db.prepare('SELECT items FROM quizzes WHERE id=?').get(quizId); if (!q) return false;
  const items = JSON.parse(q.items), k = kindOf(it), j = items.findIndex(x => x.type === 'question' && itemKey(x) === itemKey(it)); if (j < 0) return false;
  const t = items[j];
  if (k === 'blank' || k === 'fix') { if (t.answers.some(a => ansKey(a) === r.answer)) return true; t.answers.push(r.answer); }
  else if (k === 'cloze' && !t.bank && !/[\[\]|/]/.test(r.answer)) {
    let n = -1; const c = t.cloze.replace(/\[\[([^\[\]]+?)\]\]/g, (m, body) => ++n === r.gap && !body.includes('|') ? `[[${body}/${r.answer}]]` : m); if (c === t.cloze) return false; t.cloze = c;
  } else return false;
  db.prepare('UPDATE quizzes SET items=?,updated_at=?,rev=COALESCE(rev,1)+1 WHERE id=?').run(JSON.stringify(items), Date.now(), quizId); return true;
}
// natijalar kelganda kalit tekshiruvi o'zi o'tadi (hamma fanda) (2-chorakdan boshlab; noyabr hisobotlarida — faqat ustoz tugmani bossa)
const reviewQueue = []; let reviewBusy = false;
function autoReview(sid) {
  if (SY.linked || !SY.autoAiOn() || !ai.pickProvider(cfg) || reviewQueue.includes(sid)) return;
  const row = db.prepare('SELECT title,quiz_id,owner_id,davr,kr_at FROM sessions WHERE id=? AND ended_at IS NOT NULL').get(sid);
  if (!row || row.kr_at || row.davr === 'Noyabr') return;
  reviewQueue.push(sid); if (!reviewBusy) runReviewQueue();
}
async function runReviewQueue() {
  reviewBusy = true;
  while (reviewQueue.length) {
    while (autoBusy) await new Promise(r => setTimeout(r, 3000)); // avval ochiq javoblar baholansin
    const sid = reviewQueue.shift(), cur = reviewJobs.get(sid);
    try { if (db.prepare('SELECT 1 FROM sessions WHERE id=?').get(sid)) await (cur && cur.running ? cur : startReview(sid)).finished; } catch (e) { console.log('  [Kalit tekshiruvi] xato:', e.message); }
  }
  reviewBusy = false;
}
// ---------- imtihondan oldin: testning (bazaning) kalitini tekshirish ----------
// AI savolni kalitsiz yechadi, dastur kalit bilan solishtiradi; farq chiqsa ikkinchi tekshiruv. Kalitni faqat ustoz o'zgartiradi.
const auditHash = (it, ps) => crypto.createHash('sha1').update(JSON.stringify([kindOf(it), it.text, it.head, it.image, it.options, it.correct, it.answers, it.cloze, it.bank, it.wrong, it.sentence, it.words, it.rights, it.errors, it.tol, it.sample, ps ? [ps.text, ps.image] : 0, ...(it.root ? [it.root] : []), ...(it.choices ? [it.choices] : [])])).digest('hex'); // root faqat bor bo'lsa — eski tekshiruvlar o'zgarmaydi
const sameAns = (a, b) => { const x = ansKey(a), y = ansKey(b); if (x && x === y) return true; const n = K.numOf(a), m = K.numOf(b); return (n !== null && n === m) || K.loose(a) === K.loose(b); };
function auditItems(items) { // savol → tekshiriladigan qismlar (har bo'sh joy alohida). parts bo'sh — AI tekshira olmaydi, ustoz o'zi ko'radi
  const out = [];
  items.forEach((it, idx) => {
    if (it.type !== 'question' || kindOf(it) === 'poll') return;
    const ps = passageFor(items, idx), k = kindOf(it), parts = [], base = { task: [it.head, k === 'cloze' ? it.text : ''].filter(Boolean).join(' — ').slice(0, 1500) || 'Answer the question', ...(ps ? { passage: String(ps.text || '').slice(0, 6000) } : {}) };
    if (!it.image && !(ps && ps.image)) {
      if (k === 'choice' || k === 'tf') parts.push({ ...base, gap: 0, question: it.text, options: it.options, right: it.correct });
      else if (k === 'cloze') { const { parts: p, gaps } = K.parseCloze(it.cloze);
        gaps.forEach((g, j) => parts.push({ ...base, gap: j, question: p.map((t, i) => t + (i < gaps.length ? (i === j ? '____' : gaps[i].answers[0]) : '')).join('').slice(0, 3000) + (it.bank ? `\n(choose from the box: ${it.bank.join('; ')})` : ''), keys: g.answers, ...(g.options ? { options: g.options, right: [g.options.indexOf(g.answers[0])] } : it.choices ? { options: it.choices, right: [it.choices.findIndex(c => K.norm(c) === K.norm(g.answers[0]))] } : {}), box: !!it.bank })); }
      else if (k === 'blank' || k === 'solve') parts.push({ ...base, gap: 0, question: it.text + (it.root ? `\n(Word formation: write the correct form of the word ${it.root})` : ''), keys: it.answers, tol: Number(it.tol) || 0 });
      else if (k === 'fix') parts.push({ ...base, gap: 0, task: base.task + ' (' + it.text + ')', question: 'Correct the mistake: ' + it.wrong, keys: it.answers });
      else if (k === 'words') parts.push({ ...base, gap: 0, question: 'Make one sentence from ALL the blocks: ' + (it.tiles || it.words).join(' / '), keys: [it.words.join(' ') + (it.end || '')], box: true });
    }
    out.push({ idx, it, h: auditHash(it, ps), parts });
  });
  return out;
}
const optIndex = (options, a) => { const t = options.findIndex(o => K.loose(o) === K.loose(String(a).replace(/^\(?[A-Za-z][).:]\s*/, ''))); if (t >= 0) return t; const m = /^\(?([A-Za-z])\)?(?:[).:\s]|$)/.exec(a), j = m ? m[1].toUpperCase().charCodeAt(0) - 65 : -1; return j < options.length ? j : -1; }; // "B", "B) matn" yoki "matn" → variant raqami
const auditRows = qid => new Map(db.prepare('SELECT * FROM key_audit WHERE quiz_id=?').all(qid).map(r => [r.h, r]));
const saveAudit = (qid, h, state, note, sug, by) => db.prepare('INSERT INTO key_audit(quiz_id,h,state,note,sug,by_name,at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(quiz_id,h) DO UPDATE SET state=excluded.state,note=excluded.note,sug=excluded.sug,by_name=excluded.by_name,at=excluded.at').run(qid, h, state, note || '', JSON.stringify(sug || []), by || null, Date.now());
function auditCount(qid, items) { // {total, ok, issue, left}
  const rows = auditRows(qid), c = { total: 0, ok: 0, issue: 0, left: 0 };
  for (const x of auditItems(items)) { const r = rows.get(x.h); c.total++; if (!r) c.left++; else if (r.state === 'ok') c.ok++; else c.issue++; }
  return c;
}
function auditState(q) {
  const items = JSON.parse(q.items), rows = auditRows(q.id), job = auditJobs.get(q.id); let no = 0;
  return { id: q.id, title: q.title, running: !!(job && job.running), error: job ? job.error : '', done: job ? job.done : 0, jobTotal: job ? job.total : 0, ...auditCount(q.id, items),
    items: auditItems(items).map(x => ({ ...x, no: ++no, r: rows.get(x.h) })).filter(x => x.r && x.r.state !== 'ok').map(x => ({ idx: x.idx, no: x.no, h: x.h, kind: kindOf(x.it), state: x.r.state, note: x.r.note, sug: JSON.parse(x.r.sug || '[]'), text: String(x.it.cloze ? x.it.cloze.replace(/\[\[[^\[\]]+?\]\]/g, '____') : x.it.wrong || x.it.text || '').slice(0, 700), options: x.it.options && ['choice', 'tf'].includes(kindOf(x.it)) ? x.it.options : null, key: ['choice', 'tf'].includes(kindOf(x.it)) ? x.it.correct.map(i => x.it.options[i]).join(', ') : kindOf(x.it) === 'order' ? x.it.options.join(' → ') : kindOf(x.it) === 'match' ? x.it.options.map((o, j) => `${o} = ${(x.it.rights || [])[j] ?? ''}`).join('; ') : K.NEW_KINDS.includes(kindOf(x.it)) ? K.correctText(x.it) : (x.it.answers || []).join(' / ') })) };
}
const auditJobs = new Map();
function startAudit(q) {
  const rows = auditRows(q.id), todo = auditItems(JSON.parse(q.items)).filter(x => !rows.has(x.h)), subject = q.subject || groupOf(q.owner_id || 0) || '', job = { running: true, total: todo.length, done: 0, error: '' };
  auditJobs.set(q.id, job);
  const retry = async fn => { for (let t = 0; ; t++) { try { return await fn(); } catch (e) { console.log(`  [Kalit auditi] test #${q.id}, ${t + 1}-urinish: ${e.message}`); if (t === 5) throw e; await new Promise(r => setTimeout(r, [5000, 20000, 45000, 60000, 90000][t])); } } };
  (async () => {
    for (const x of todo.filter(x => !x.parts.length)) { saveAudit(q.id, x.h, 'manual', x.it.image ? "Rasmli savol — AI ko'ra olmaydi, kalitni o'zingiz tekshiring" : "Bu turdagi savolni AI tekshira olmaydi — kalitni o'zingiz ko'rib tasdiqlang"); job.done++; }
    const psOf = x => x.parts[0].passage || '', list = todo.filter(x => x.parts.length).sort((a, b) => psOf(a) < psOf(b) ? -1 : psOf(a) > psOf(b) ? 1 : a.idx - b.idx); // matnli savollar alohida so'rovda: matndagi hikoya boshqa savollarga ta'sir qilmasin
    for (let i = 0; i < list.length;) {
      const group = []; let n = 0; while (i < list.length && (!group.length || (n + list[i].parts.length <= 14 && psOf(list[i]) === psOf(group[0])))) { n += list[i].parts.length; group.push(list[i++]); }
      const flat = group.flatMap(x => x.parts.map(p => ({ x, ...p }))).map((p, j) => ({ ...p, id: j + 1 })), solved = await retry(() => ai.solveBlind(cfg, flat, subject)), diff = [];
      const free = subject === 'ingliz' ? flat.filter(p => !p.box) : [], others = free.length ? await retry(() => ai.findOther(cfg, free)) : [];
      for (const p of flat) {
        const s = solved.find(v => v.id === p.id); const o2 = others.find(v => v.id === p.id); if (!s || (!s.answers.length && !s.problem) || (free.includes(p) && !o2)) { p.miss = true; continue; }
        if (p.options) {
          const pickOf = l => [...new Set(l.map(a => optIndex(p.options, a)))].filter(j => j >= 0).sort((a, b) => a - b), mine = pickOf(s.answers), name = j => `${String.fromCharCode(65 + j)}) ${p.options[j]}`;
          p.bad = mine.join() !== [...p.right].sort((a, b) => a - b).join(); p.alt = o2 ? pickOf(o2.answers).filter(j => !p.right.includes(j)) : []; p.other = [...new Set([...mine, ...p.alt])].map(name).join(', '); p.key = p.right.map(name).join(', ');
        } else {
          const near = (a, b) => sameAns(a, b) || (p.tol && K.numOf(a) !== null && K.numOf(b) !== null && Math.abs(K.numOf(a) - K.numOf(b)) <= p.tol + 1e-9);
          const all = [...s.answers, ...(o2 ? o2.answers : [])]; p.extra = all.filter((a, i) => !p.keys.some(k => near(k, a)) && all.findIndex(b => sameAns(a, b)) === i); p.bad = !s.answers.some(a => p.keys.some(k => near(k, a))); p.other = [...new Set(all)].join(' / '); p.key = p.keys.join(' / ');
        }
        p.problem = kindOf(p.x.it) === 'words' && !p.bad ? '' : s.problem; if (p.bad || p.problem || (p.alt && p.alt.length) || (!p.box && !p.options && p.extra.length)) diff.push(p);
      }
      const judged = diff.length ? await retry(() => ai.judgeKey(cfg, diff, subject)) : [];
      for (const x of group) {
        const ps = flat.filter(p => p.x === x), notes = [], sug = []; if (ps.some(p => p.miss)) continue; // AI javob bermagan — tekshirilmagan bo'lib qoladi
        let skip = false;
        for (const p of ps.filter(p => diff.includes(p))) {
          const v = judged.find(v => v.id === p.id); if (!v) { skip = true; continue; }
          const add = p.options || p.box ? [] : v.extra.filter(a => p.extra.some(e => sameAns(e, a))), where = ps.length > 1 ? `${p.gap + 1}-bo'sh joy: ` : '';
          if (!v.keyOk) notes.push(`${where}❗ kalit «${p.key}» noto'g'ri bo'lishi mumkin. AI javobi: «${p.other || '—'}». ${v.reason}`);
          else if (p.options && p.bad) notes.push(`${where}AI boshqa variantni tanladi: «${p.other || '—'}». ${v.reason}`);
          else if (p.options && p.alt.some(j => v.extra.some(a => optIndex(p.options, a) === j))) notes.push(`${where}yana bir variant ham to'g'ri bo'lishi mumkin: «${p.alt.filter(j => v.extra.some(a => optIndex(p.options, a) === j)).map(j => p.options[j]).join(', ')}». ${v.reason}`);
          else if (add.length) notes.push(`${where}kalitda yo'q, lekin to'g'ri javob(lar) bor. ${v.reason}`);
          else if (p.problem) notes.push(`${where}savolga izoh: ${p.problem}`);
          if (add.length) sug.push({ gap: p.gap, add });
        }
        if (skip) continue;
        saveAudit(q.id, x.h, notes.length ? 'issue' : 'ok', notes.join('\n').slice(0, 2000), sug); job.done++;
      }
    }
    if (job.done < job.total) job.error = `${job.total - job.done} ta savol tekshirilmay qoldi — qayta bosing`;
  })().catch(e => { job.error = e.message + (job.done < job.total ? ` (${job.total - job.done} ta savol tekshirilmadi — keyinroq qayta bosing)` : ''); }).finally(() => { job.running = false; });
  return job;
}
function auditDecide(q, h, add, T) { // ustoz qarori: kalit to'g'ri (add bo'sh) yoki tanlangan javoblarni kalitga qo'shish
  const items = JSON.parse(q.items), x = auditItems(items).find(v => v.h === h); if (!x) return { error: "Savol o'zgargan — sahifani yangilang" };
  const t = items[x.idx], k = kindOf(t);
  for (const a of add) {
    const gap = Number(a.gap) || 0, v = String(a.text || '').trim().slice(0, 300); if (!v) continue;
    if (k === 'cloze') {
      if (/[\[\]|/]/.test(v)) return { error: `«${v}» ni avtomatik qo'shib bo'lmaydi — testni tahrirlang` };
      let n = -1; t.cloze = t.cloze.replace(/\[\[([^\[\]]+?)\]\]/g, (m, body) => ++n === gap && !body.includes('|') ? `[[${body}/${v}]]` : m);
    } else if (['blank', 'fix', 'solve'].includes(k)) { if (!t.answers.some(o => K.loose(o) === K.loose(v))) t.answers.push(v); }
    else return { error: 'Bu turdagi savolni tahrirlash oynasida o\'zgartiring' };
  }
  if (add.length) db.prepare('UPDATE quizzes SET items=?,updated_at=?,rev=COALESCE(rev,1)+1 WHERE id=?').run(JSON.stringify(items), Date.now(), q.id);
  saveAudit(q.id, auditHash(t, passageFor(items, x.idx)), 'ok', add.length ? "Ustoz kalitni to'ldirdi" : 'Ustoz tasdiqladi', [], T.name);
  return { ok: true };
}
// Writing (so'z tartibi) — 1 yoki 0: kalitga mos — to'liq ball, boshqasi — AI tekshiradi (eski versiyadagi qisman ball bekor)
function regradeHint(sid) { // bosh harfli savollar: avtomatik «noto'g'ri» deb qo'yilgan javoblar yangi qoida bilan (ustoz qo'ygan ballarga tegilmaydi)
  const row = db.prepare("SELECT items,davr FROM sessions WHERE id=? AND ended_at IS NOT NULL").get(sid); if (!row || row.davr === 'Noyabr') return 0;
  const items = JSON.parse(row.items); if (!items.some(it => it.type === 'question' && kindOf(it) === 'blank' && hintOf(it))) return 0;
  const up = db.prepare('UPDATE answers SET points=?, correct=1 WHERE session_id=? AND participant_id=? AND item_index=?'); let n = 0;
  for (const a of db.prepare("SELECT participant_id AS pid,item_index AS idx,selected FROM answers WHERE session_id=? AND correct=0 AND status IS NULL").all(sid)) {
    const it = items[a.idx]; if (!it || it.type !== 'question' || kindOf(it) !== 'blank' || !hintOf(it)) continue;
    let sel; try { sel = JSON.parse(a.selected); } catch { continue; }
    const g = grade(it, sel); if (g && g.correct) { up.run(it.points || 0, sid, a.pid, a.idx); n++; }
  }
  return n;
}
function regradeWords(sid) {
  const row = db.prepare('SELECT items FROM sessions WHERE id=? AND ended_at IS NOT NULL').get(sid); if (!row) return 0;
  const items = JSON.parse(row.items); let n = 0;
  if (!items.some(it => it.type === 'question' && kindOf(it) === 'words')) return 0;
  const up = db.prepare('UPDATE answers SET points=?, correct=?, status=? WHERE session_id=? AND participant_id=? AND item_index=?');
  for (const a of db.prepare('SELECT participant_id AS pid,item_index AS idx,selected,points,correct FROM answers WHERE session_id=? AND status IS NULL').all(sid)) {
    const it = items[a.idx]; if (!it || it.type !== 'question' || kindOf(it) !== 'words') continue;
    let sel; try { sel = JSON.parse(a.selected); } catch { continue; }
    if (!Array.isArray(sel)) continue;
    if (K.wordsScore(sel, it.words) === 1) { if (a.points !== it.points || !a.correct) { up.run(it.points, 1, null, sid, a.pid, a.idx); n++; } }
    else { up.run(0, 0, 'pending', sid, a.pid, a.idx); n++; }
  }
  return n;
}
// Natijalar kelganda avtomatik baholash: navbat bilan, bittadan (AI limiti oshmasligi uchun)
const autoQueue = [], autoRetry = new Map(); let autoBusy = false;
const hasPending = sid => !!db.prepare("SELECT 1 FROM answers WHERE session_id=? AND status='pending' LIMIT 1").get(sid);
function autoAiGrade(sid) {
  if (SY.linked || !SY.autoAiOn() || !ai.pickProvider(cfg) || !hasPending(sid) || autoQueue.includes(sid)) return;
  autoQueue.push(sid); console.log(`  [AI baholash] hisobot #${sid} navbatga qo'shildi (avtomatik)`);
  if (!autoBusy) runAutoQueue();
}
async function runAutoQueue() {
  autoBusy = true;
  while (autoQueue.length) {
    const sid = autoQueue.shift();
    try {
      const cur = aiJobs.get(sid);
      if (cur && cur.running) { await cur.finished; continue; }
      if (!db.prepare('SELECT 1 FROM sessions WHERE id=? AND ended_at IS NOT NULL').get(sid) || !hasPending(sid)) continue;
      const job = startAiGradeAll(sid, false); await job.finished;
      if (job.failed && (autoRetry.get(sid) || 0) < 3) { autoRetry.set(sid, (autoRetry.get(sid) || 0) + 1); setTimeout(() => autoAiGrade(sid), 3 * 60e3).unref(); console.log(`  [AI baholash] hisobot #${sid}: ${job.failed} ta javob 3 daqiqadan keyin qayta baholanadi`); }
    } catch (e) { console.log('  [AI baholash] xato:', e.message); }
  }
  autoBusy = false;
}
// AI limiti tugaganda to'xtab qolmaslik: har 30 daqiqada — (1) oxirgi 7 kundagi baholanmagan javoblar, (2) tugallanmagan "qayta baholash"lar
const redoList = () => { try { return JSON.parse((db.prepare("SELECT value FROM sync_state WHERE key='ai_redo'").get() || {}).value || '[]'); } catch { return []; } };
const setRedo = l => db.prepare("INSERT INTO sync_state(key,value) VALUES('ai_redo',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify([...new Set(l)]));
let maintBusy = false;
async function aiMaintenance() {
  if (maintBusy || SY.linked || !SY.autoAiOn() || !ai.pickProvider(cfg)) return;
  maintBusy = true;
  try {
    for (const r of db.prepare("SELECT DISTINCT a.session_id AS id FROM answers a JOIN sessions s ON s.id=a.session_id WHERE a.status='pending' AND s.ended_at > ?").all(Date.now() - 7 * 24 * 3600e3)) { autoRetry.delete(r.id); autoAiGrade(r.id); }
    for (const r of db.prepare("SELECT id FROM sessions WHERE kr_at IS NULL AND davr<>'Noyabr' AND ended_at > ?").all(Date.now() - 7 * 24 * 3600e3)) autoReview(r.id);
    while (autoBusy) await new Promise(r => setTimeout(r, 5000));
    for (const sid of redoList()) {
      const cur = aiJobs.get(sid); if (cur && cur.running) continue;
      if (!db.prepare('SELECT 1 FROM sessions WHERE id=?').get(sid)) { setRedo(redoList().filter(x => x !== sid)); continue; }
      const job = startAiGradeAll(sid, true); await job.finished;
      if (job.failed && /limit/i.test(job.errors.join(' '))) break; // limit hali tiklanmagan — keyingi safar
    }
  } catch (e) { console.log('  [AI baholash] xizmat xatosi:', e.message); }
  maintBusy = false;
}
setInterval(() => aiMaintenance(), 30 * 60e3).unref();
// Javobga ball qo'yish (ustoz yoki AI). Sessiya hali xotirada bo'lsa, o'quvchi bali ham yangilanadi.
function applyGrade(sid, pid, idx, pointsRaw, feedbackRaw, status, by) {
  const srow = db.prepare('SELECT items FROM sessions WHERE id=?').get(sid);
  if (!srow) return { error: 'Sessiya topilmadi' };
  const it = JSON.parse(srow.items)[idx];
  if (!it || it.type !== 'question' || kindOf(it) === 'poll') return { error: 'Bu savolni baholab bo\'lmaydi' };
  const ans = db.prepare('SELECT points,status FROM answers WHERE session_id=? AND participant_id=? AND item_index=?').get(sid, pid, idx);
  if (!ans) return { error: 'Javob topilmadi' };
  const points = Math.round(Math.min(it.points, Math.max(0, Number(pointsRaw) || 0)) * 2) / 2; // 0,5 ballgacha (ingliz tili mezoni: 2,5 / 5)
  const correct = it.points ? points >= it.points * 0.5 : false; // yarmidan ko'pi — o'zlashtirgan deb hisoblanadi
  const feedback = String(feedbackRaw ?? '').trim().slice(0, 1000) || null;
  db.prepare('UPDATE answers SET points=?, correct=?, status=?, feedback=? WHERE session_id=? AND participant_id=? AND item_index=?')
    .run(points, correct ? 1 : 0, status, feedback, sid, pid, idx);
  // ustoz allaqachon qo'yilgan (avtomatik, AI yoki boshqa ustoz) ballni o'zgartirdi — jurnalga (birinchi marta baholash o'zgarish emas)
  if (by && ans.status !== 'pending' && ans.points !== points)
    db.prepare('INSERT INTO grade_log(session_id,participant_id,item_index,old_points,new_points,old_status,teacher_id,teacher_name,feedback,at) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(sid, pid, idx, ans.points, points, ans.status || 'auto', by.id, by.name, feedback, Date.now());
  for (const s of live.values()) if (s.id === sid) {
    const a = (s.answers.get(idx) || new Map()).get(pid), part = s.parts.get(pid);
    if (a) {
      const counted = s.mode === 'exam' ? s.status === 'ended' : idx < s.index || (idx === s.index && s.status !== 'question') || s.status === 'ended';
      if (counted && part) part.score += points - a.points;
      Object.assign(a, { points, correct, status, score: it.points ? points / it.points : 0 });
      pushTeachers(s);
    }
  }
  return { ok: true, points, correct, status };
}
// Zaxira: har 2 soatda nusxa (oxirgi 30 tasi ≈ 2,5 kun) + har kuni bitta kunlik nusxa (oxirgi 30 kun)
function backupDb() {
  try {
    const dir = path.join(ROOT, 'data', 'backups'); fs.mkdirSync(dir, { recursive: true });
    try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch (e) { }
    const d = new Date(), p2 = n => String(n).padStart(2, '0'), day = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}`;
    const name = `platform-${day}-${p2(d.getHours())}${p2(d.getMinutes())}.db`;
    fs.copyFileSync(path.join(ROOT, 'data', 'platform.db'), path.join(dir, name));
    const files = fs.readdirSync(dir).filter(f => /^platform-.*\.db$/.test(f)).sort();
    while (files.length > 30) fs.unlinkSync(path.join(dir, files.shift()));
    const daily = path.join(dir, `kunlik-${day}.db`);
    if (!fs.existsSync(daily)) fs.copyFileSync(path.join(dir, name), daily);
    const days = fs.readdirSync(dir).filter(f => /^kunlik-\d{8}\.db$/.test(f)).sort();
    while (days.length > 30) fs.unlinkSync(path.join(dir, days.shift()));
  } catch (e) { }
}
const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');
function backupKeyOk(key) {
  const h = (db.prepare("SELECT value FROM sync_state WHERE key='backup_key'").get() || {}).value, k = sha256(key);
  return !!h && h.length === k.length && crypto.timingSafeEqual(Buffer.from(h), Buffer.from(k));
}
// bazaning izchil nusxasi (ishlab turgan baza to'xtatilmaydi)
function sendDbSnapshot(res) {
  const tmp = path.join(os.tmpdir(), `interaktiv-zaxira-${process.pid}-${Date.now()}.db`);
  try {
    db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    const buf = fs.readFileSync(tmp), d = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': buf.length, 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename="platform-${d}.db"` });
    res.end(buf);
  } catch (e) { send(res, 500, { error: 'Zaxira olinmadi: ' + e.message }); }
  finally { try { fs.unlinkSync(tmp); } catch (e) { } }
}
const uploadNames = () => { try { return fs.readdirSync(path.join(ROOT, 'data', 'uploads')).filter(f => /^[a-f0-9]{8,}\.(png|jpg|jpeg|gif|webp)$/.test(f)); } catch (e) { return []; } };
// Hech bir test yoki hisobotda ishlatilmayotgan rasmlarni o'chirish.
// Faqat 1 kundan eski fayllar o'chiriladi — ustoz hozir tahrirlayotgan (hali saqlanmagan) testning rasmlari tegilmaydi.
function cleanUploads() {
  try {
    const dir = path.join(ROOT, 'data', 'uploads');
    if (!fs.existsSync(dir)) return;
    const used = new Set();
    for (const tbl of ['quizzes', 'sessions'])
      for (const r of db.prepare(`SELECT items FROM ${tbl}`).all())
        for (const m of String(r.items).matchAll(/\/uploads\/([a-f0-9]{8,}\.(?:png|jpg|jpeg|gif|webp))/g)) used.add(m[1]);
    let n = 0;
    for (const f of fs.readdirSync(dir)) {
      if (used.has(f)) continue;
      const fp = path.join(dir, f);
      if (Date.now() - fs.statSync(fp).mtimeMs > 24 * 3600e3) { fs.unlinkSync(fp); n++; }
    }
    if (n) console.log(`  (${n} ta ishlatilmagan rasm o'chirildi)`);
  } catch (e) { }
}
backupDb();
setInterval(backupDb, 2 * 3600e3).unref();
cleanUploads();
setInterval(cleanUploads, 24 * 3600e3).unref();
restoreSessions();
SY.start(); // lokal server: har 5 daqiqada markaz bilan sinxronlash
if (!SY.linked && db.prepare("SELECT value FROM sync_state WHERE key='hint_v1'").get() == null) { // bir martalik: bosh harfli savollar
  let n = 0; for (const r of db.prepare("SELECT id FROM sessions WHERE ended_at IS NOT NULL AND COALESCE(davr,'')<>'Noyabr'").all()) n += regradeHint(r.id);
  db.prepare("INSERT INTO sync_state(key,value) VALUES('hint_v1',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(Date.now()));
  if (n) console.log(`  [Bosh harf] ${n} ta javob to'g'ri deb qayta belgilandi`);
}
if (!SY.linked && db.prepare("SELECT value FROM sync_state WHERE key='words_binary_v1'").get() == null) { // bir martalik: eski natijalarga yangi Writing qoidasi
  let n = 0; const ids = db.prepare('SELECT id FROM sessions WHERE ended_at IS NOT NULL').all().map(r => r.id);
  for (const id of ids) n += regradeWords(id);
  db.prepare("INSERT INTO sync_state(key,value) VALUES('words_binary_v1',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(Date.now()));
  if (n) { console.log(`  [Writing] ${n} ta javob yangi qoida (1 yoki 0) bo'yicha qayta tekshirildi`); setTimeout(() => { for (const id of ids) autoAiGrade(id); }, 6000).unref(); }
}
setTimeout(() => { for (const r of db.prepare("SELECT DISTINCT a.session_id AS id FROM answers a JOIN sessions s ON s.id=a.session_id WHERE a.status='pending' AND s.ended_at > ?").all(Date.now() - 24 * 3600e3)) autoAiGrade(r.id); }, 5000).unref(); // qayta yonganda — oxirgi 24 soatdagi baholanmaganlar
http.createServer((req, res) => handle(req, res).catch(e => { if (!res.headersSent) fail(res, 400, "So'rovda xatolik"); else res.end(); }))
  .listen(PORT, process.env.HOST || cfg.host || '0.0.0.0', () => { // HOST — faqat shu manzilni tinglash (masalan, VPS da ichki docker tarmog'i)
    console.log('\n  Interaktiv test platformasi ishga tushdi\n');
    console.log(`  Ustoz paneli:      http://localhost:${PORT}/teacher`);
    const a = lanAddresses();
    console.log(a.length ? "  O'quvchilar uchun: " + a.join('   yoki   ') : "  Diqqat: tarmoq ulanishi topilmadi (LAN kabel yoki Wi-Fi'ni tekshiring)");
    if (SY.mode === 'central') console.log('  Rejim: MARKAZIY SERVER (lokal serverlar natijalarni shu yerga yuboradi)');
    if (SY.linked) console.log(`  Rejim: lokal server, markaz: ${SY.status().centralUrl}`);
    console.log("\n  To'xtatish: Ctrl+C\n");
    if (process.platform === 'win32' && !process.env.NO_OPEN && !cfg.central) require('child_process').exec(`start http://localhost:${PORT}/teacher`);
  });
