'use strict';
// Excel (.xlsx) yoki CSV fayldan savollarni import qilish — tashqi kutubxonasiz.
const zlib = require('zlib');
const { buildXlsx } = require('./xlsx-writer.js');

// ---------- .xlsx o'qish ----------
const dec = s => String(s).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
function unzip(buf) {
  let i = buf.length - 22;
  while (i >= 0 && buf.readUInt32LE(i) !== 0x06054b50) i--;
  if (i < 0) throw new Error('xlsx fayl emas');
  const count = buf.readUInt16LE(i + 10); let off = buf.readUInt32LE(i + 16);
  const files = {};
  for (let n = 0; n < count && off + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) break;
    const method = buf.readUInt16LE(off + 10), compSize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28), extraLen = buf.readUInt16LE(off + 30), commLen = buf.readUInt16LE(off + 32);
    const lho = buf.readUInt32LE(off + 42), name = buf.toString('utf8', off + 46, off + 46 + nameLen);
    const lnl = buf.readUInt16LE(lho + 26), lxl = buf.readUInt16LE(lho + 28), dstart = lho + 30 + lnl + lxl;
    const comp = buf.subarray(dstart, dstart + compSize);
    try { files[name] = method === 0 ? comp : zlib.inflateRawSync(comp); } catch (e) { }
    off += 46 + nameLen + extraLen + commLen;
  }
  return files;
}
function sharedStrings(xml) {
  if (!xml) return [];
  const out = []; let m; const re = /<si>([\s\S]*?)<\/si>/g;
  while ((m = re.exec(xml))) { let t = '', tm; const tre = /<t[^>]*>([\s\S]*?)<\/t>/g; while ((tm = tre.exec(m[1]))) t += tm[1]; out.push(dec(t)); }
  return out;
}
const colIndex = ref => { const s = ref.match(/^[A-Z]+/)[0]; let n = 0; for (const c of s) n = n * 26 + (c.charCodeAt(0) - 64); return n - 1; };
function parseSheet(xml, shared) {
  const rows = []; let rm; const rowRe = /<row[^>]*>([\s\S]*?)<\/row>/g;
  while ((rm = rowRe.exec(xml))) {
    const cells = []; let cm; const cre = /<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    while ((cm = cre.exec(rm[1]))) {
      const attrs = cm[1], body = cm[2] || '', ref = (attrs.match(/r="([A-Z]+\d+)"/) || [])[1], t = (attrs.match(/t="([^"]+)"/) || [])[1];
      let val = '';
      if (t === 'inlineStr') { let tm; const tre = /<t[^>]*>([\s\S]*?)<\/t>/g; while ((tm = tre.exec(body))) val += tm[1]; val = dec(val); }
      else { const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1] || ''; val = t === 's' ? (shared[+v] || '') : dec(v); }
      const col = ref ? colIndex(ref) : cells.length; cells[col] = val;
    }
    for (let k = 0; k < cells.length; k++) if (cells[k] === undefined) cells[k] = '';
    rows.push(cells);
  }
  return rows;
}
function readXlsx(buf) {
  const files = unzip(buf);
  const shared = sharedStrings(files['xl/sharedStrings.xml'] && files['xl/sharedStrings.xml'].toString('utf8'));
  let name = 'xl/worksheets/sheet1.xml';
  if (!files[name]) name = Object.keys(files).find(k => /^xl\/worksheets\/sheet\d+\.xml$/.test(k));
  if (!name) throw new Error('varaq topilmadi');
  return parseSheet(files[name].toString('utf8'), shared);
}

// ---------- CSV o'qish ----------
function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/)[0] || '';
  const delim = (first.split(';').length - 1) > (first.split(',').length - 1) ? ';' : ',';
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
function parseFile(buf) {
  return (buf.length > 1 && buf[0] === 0x50 && buf[1] === 0x4b) ? readXlsx(buf) : parseCsv(buf.toString('utf8'));
}

// ---------- savol turlari: ro'yxat va qat'iy aniqlash ----------
// Excel shablonidagi ochiladigan ro'yxat shu nomlardan iborat. [nom, guruh]
const TYPES = [['variantli', 'choice'], ["ko'p javobli", 'choice'], ["to'g'ri/noto'g'ri", 'tf'], ['yoz', 'blank'], ['formula', 'math'], ["so'rov", 'poll'],
  ["bo'sh joy", 'cloze'], ['sudrash', 'bankcloze'], ['gap tuzish', 'words'], ["xatoni to'g'irlash", 'fix'], ['xatoni topish', 'finderr'], ['masala', 'solve'],
  ['ochiq javob', 'open'], ['ochiq javob (ixtiyoriy)', 'open'], ['kod', 'code'], ["o'qish matni", 'passage'], ['tartib', 'order'],
  ['true/false/not given', 'tfng'], ['yes/no/not given', 'ynng'], ['word formation', 'wf'], ['choose two', 'each'], ['matching', 'dd'],
  ['summary', 'completion'], ['notes completion', 'completion'], ['sozlama', 'setting']];
const TFNG_RE = /not ?given|tfng|ynng|t\/f\/ng|y\/n\/ng|giv|\/ ?ng\b/;
function typeGroup(typ) { // rowsToItems dagi tartib bilan bir xil; null — tanilmagan tur
  if (!typ) return 'choice';
  if (/sozlama|setting/.test(typ)) return 'setting';
  if (/so'?z.*tartib|gap tuz|jumla tuz|reorder|words|unscramble/.test(typ)) return 'words';
  if (/sudra|drag|quti|box/.test(typ)) return 'bankcloze';
  if (/o'?qish|reading|passage/.test(typ)) return 'passage';
  if (TFNG_RE.test(typ)) return /yes|ynng|y\/n/.test(typ) ? 'ynng' : 'tfng';
  if (/word ?form|so'?z ?yasa/.test(typ)) return 'wf';
  if (/summary|completion|notes|xulosa/.test(typ)) return 'completion';
  if (/choose|har bir.*ball|each/.test(typ)) return 'each';
  if (/matching|heading|ro'?yxatdan|dropdown|select/.test(typ)) return 'dd';
  if (/bo'?sh joy|cloze|gap/.test(typ)) return 'cloze';
  if (/xato.*top|find.*(err|mist)/.test(typ)) return 'finderr';
  if (/xato|tuzat|correct|fix/.test(typ)) return 'fix';
  if (/masala|solve|problem/.test(typ)) return 'solve';
  if (/kod|code|dastur/.test(typ)) return 'code';
  if (/ochiq|insho|essay|writing|open/.test(typ)) return 'open';
  if (/no.*to'?g|to'?g.*no|true|false|t\/f/.test(typ)) return 'tf';
  if (/formula|matem|math/.test(typ)) return 'math';
  if (/yoz|qisqa|fill|blank/.test(typ)) return 'blank';
  if (/so'?rov|poll/.test(typ)) return 'poll';
  if (/tartib|reorder|order/.test(typ)) return 'order';
  if (/ko'?p|multi|checkbox|variant|choice|test/.test(typ)) return 'choice';
  return null;
}
function lev(a, b) { const d = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } } return d[b.length]; }
// imlo xatosi tufayli savol boshqa turga o'tib ketmasin: "true/false/not givn" — oddiy to'g'ri/noto'g'ri bo'lib qolmaydi, xato beriladi
function checkType(typ, rowNo) {
  const g = typeGroup(typ), bare = s => s.replace(/[^a-z0-9']/g, '');
  if (!typ) return g;
  let best = null; for (const [nm, grp] of TYPES) { const d = lev(bare(typ), bare(nm)); if (!best || d < best.d) best = { nm, grp, d }; }
  if (best.d === 0) return best.grp === 'ynng' || best.grp === 'tfng' ? best.grp : g;
  const near = best.d <= Math.max(2, Math.floor(bare(best.nm).length * 0.25));
  if (g === null) throw new Error(rowNo + `«${typ}» — noma'lum savol turi.` + (near ? ` «${best.nm}» demoqchimisiz?` : '') + " Turni shablondagi ro'yxatdan tanlang.");
  const same = best.grp === g || (best.grp === 'choice' && g === 'choice');
  if (near && !same) throw new Error(rowNo + `«${typ}» — savol turi noaniq: «${best.nm}» demoqchimisiz? Turni shablondagi ro'yxatdan tanlang.`);
  return g;
}
const TYPE_NAMES = { choice: 'variantli', tf: "to'g'ri/noto'g'ri", blank: 'yoz', math: 'formula', poll: "so'rov", cloze: "bo'sh joy", words: 'gap tuzish', fix: "xatoni to'g'irlash", finderr: 'xatoni topish', solve: 'masala', open: 'ochiq javob', code: 'kod', order: 'tartib', match: 'moslash',
  tfng: 'true/false/not given', ynng: 'yes/no/not given', wf: 'word formation', each: 'choose two', dd: 'matching', summary: 'summary', notes: 'notes completion', bankcloze: 'sudrash', passage: "o'qish matni" };
function itemGroup(it) { // yuklangan savol qaysi turda saqlandi (ustozga xulosa uchun)
  if (it.type === 'passage') return 'passage';
  const k = it.kind || 'choice';
  if (k === 'choice') return it.tfng ? (it.options[0] === 'YES' ? 'ynng' : 'tfng') : it.dd ? 'dd' : it.each ? 'each' : 'choice';
  if (k === 'blank' && it.root) return 'wf';
  if (k === 'cloze') return it.choices ? 'summary' : it.num ? 'notes' : it.bank ? 'bankcloze' : 'cloze';
  return k;
}
function typeSummary(items) { const c = new Map(); for (const it of items) { const g = itemGroup(it); c.set(g, (c.get(g) || 0) + 1); } return [...c].map(([g, n]) => `${n} ta ${TYPE_NAMES[g] || g}`).join(', '); }

// ---------- qatorlardan savollar ----------
const ptsOf = v => { const n = parseInt(v); return Number.isNaN(n) ? 100 : n; }; // bo'sh — 100, 0 — 0
function rowsToItems(rows) {
  rows = rows.map(r => r.map(c => String(c ?? '').trim())).filter(r => r.some(c => c !== ''));
  if (!rows.length) throw new Error("Fayl bo'sh");
  const norm = s => String(s || '').trim().toLowerCase();
  const head = rows[0].map(norm);
  const idxType = head.findIndex(h => /tur|type/.test(h)); // "Savol turi" oldin topiladi
  const idxQ = head.findIndex((h, i) => i !== idxType && /savol|question/.test(h));
  const idxA = head.findIndex(h => /javob|answer|correct/.test(h));
  const idxT = head.findIndex(h => /vaqt|time/.test(h));
  const idxP = head.findIndex(h => /ball|point/.test(h));
  const idxS = head.findIndex(h => /aralash|shuffle/.test(h));
  const idxN = head.findIndex(h => /savollar soni|qog'oz|count/.test(h)); // ixtiyoriy: element qog'ozdagi nechta savolga teng
  const idxH = head.findIndex(h => /sarlavha|ko'?rsatma|instruction|heading/.test(h)); // bo'lim ko'rsatmasi — savol ustida kichik shriftda // ixtiyoriy: "yo'q" — variantlar asl tartibda (a, b, c ...)
  const optCols = []; head.forEach((h, i) => { if (i !== idxA && (/variant|option/.test(h) || /^v\s*\d+$/.test(h))) optCols.push(i); });
  if (idxQ < 0) throw new Error("Birinchi qatorda sarlavhalar bo'lishi kerak (Savol, Variant 1, To'g'ri javob ...). Namuna shablondan foydalaning.");
  const items = [], settings = {};
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r], g = i => (i >= 0 ? String(row[i] ?? '').trim() : '');
    const text = g(idxQ);
    if (!text) continue;
    if (/^text of the question/i.test(text)) continue; // Wayground shablonidagi yo'riqnoma qatori
    const typ = norm(g(idxType)).replace(/[ʻʼ‘’`´]/g, "'"), opts = optCols.map(i => g(i)).filter(Boolean), ansRaw = g(idxA);
    const grp = checkType(typ, `${r + 1}-qator: `);
    if (/sozlama|setting/.test(typ)) { if (/tartib|order/.test(norm(text))) settings.keepOrder = true; continue; } // "savollar tartibi o'zgarmas"
    const hd = g(idxH), qnv = parseInt(g(idxN)), withHead = it => { if (hd) it.head = hd; if (!Number.isNaN(qnv)) it.qn = qnv; return it; };
    if (/so'?z.*tartib|gap tuz|jumla tuz|reorder|words|unscramble/.test(typ)) { // so'zlardan gap tuzish: To'g'ri javob — to'g'ri gap, Variant 1 — aralash so'zlar (a / b / c)
      items.push(withHead({ type: 'question', kind: 'words', text, sentence: ansRaw, tiles: g(optCols[0] ?? -1), time: parseInt(g(idxT)) || 90, points: ptsOf(g(idxP)) }));
      continue;
    }
    if (/sudra|drag|quti|box/.test(typ)) { // qutidagi so'zlarni bo'sh joylarga sudrash: Savol — [[javob]] li matn, Variant 1 — qutidagi so'zlar (; bilan)
      items.push(withHead({ type: 'question', kind: 'cloze', text: hd ? hd.split('\n')[0] : "So'zlarni bo'sh joylarga sudrab qo'ying.", cloze: text, bank: g(optCols[0] ?? -1).split(/\s*;\s*/).filter(Boolean), time: parseInt(g(idxT)) || 180, points: ptsOf(g(idxP)) }));
      continue;
    }
    if (/o'?qish|reading|passage/.test(typ)) { // o'qish matni: Variant 1 — sarlavha, To'g'ri javob — nechta keyingi savolga tegishli
      const it = { type: 'passage', title: opts[0] || '', text }; if (parseInt(ansRaw) > 0) it.count = parseInt(ansRaw);
      items.push(it); continue;
    }
    // ---- IELTS uslubidagi turlar (ingliz tili). Kalit qat'iy tekshiriladi: tushunilmagan javob — xato, jim o'tkazib yuborilmaydi
    const rowNo = `${r + 1}-qator: `, T0 = parseInt(g(idxT)), P0 = ptsOf(g(idxP));
    if (grp === 'tfng' || grp === 'ynng') { // TRUE / FALSE / NOT GIVEN yoki YES / NO / NOT GIVEN
      const a = norm(ansRaw).replace(/[\s/.]+/g, ''), yn = grp === 'ynng';
      const map = yn ? { yes: 0, y: 0, no: 1, n: 1, notgiven: 2, ng: 2 } : { true: 0, t: 0, false: 1, f: 1, notgiven: 2, ng: 2 };
      if (!(a in map)) throw new Error(rowNo + `"${ansRaw}" — javob ${yn ? 'YES, NO yoki NOT GIVEN' : 'TRUE, FALSE yoki NOT GIVEN'} bo'lishi kerak`);
      items.push(withHead({ type: 'question', kind: 'choice', text, options: yn ? ['YES', 'NO', 'NOT GIVEN'] : ['TRUE', 'FALSE', 'NOT GIVEN'], correct: [map[a]], tfng: true, fixed: true, time: T0 || 60, points: P0 }));
      continue;
    }
    if (/word ?form|so'?z ?yasa/.test(typ)) { // Word formation: Savol — gap (bo'sh joy ___), Variant 1 — o'zak so'z (HAPPY), To'g'ri javob — happiness (bir nechtasi ; bilan)
      let t = text, root = opts[0] || '';
      const m = /\(\s*([A-Za-z][A-Za-z' -]*?)\s*\)\s*$/.exec(t); if (m && (!root || m[1].toUpperCase() === root.toUpperCase())) { root = m[1]; t = t.slice(0, m.index).trim(); } // qavs gap oxirida — o'zak so'z
      const answers = ansRaw.split(/\s*[;|]\s*/).filter(Boolean);
      if (!root) throw new Error(rowNo + "o'zak so'z yozilmagan (Variant 1 ustuniga yoki gap oxiriga qavs ichida: (HAPPY))");
      if (!answers.length) throw new Error(rowNo + "to'g'ri javob yozilmagan");
      items.push(withHead({ type: 'question', kind: 'blank', text: t, root: root.toUpperCase(), answers, time: T0 || 60, points: P0 }));
      continue;
    }
    if (/summary|completion|notes|xulosa/.test(typ)) { // IELTS: Savol — matn, bo'sh joylar [[...]]; har bir bo'sh joy alohida raqamlanadi
      const it = { type: 'question', kind: 'cloze', text: hd ? hd.split('\n')[0] : 'Complete the text.', cloze: text, num: true, time: T0 || 300, points: P0 };
      if (opts.length) it.choices = opts; // so'zlar ro'yxati (A–G): bo'sh joyga [[E]] yoki [[heat balance]] yoziladi, o'quvchi ro'yxatdan tanlaydi
      items.push(withHead(it)); continue;
    }
    const dd = /matching|heading|ro'?yxatdan|dropdown|select/.test(typ), each = /choose|har bir.*ball|each/.test(typ);
    if (dd || each) { // ro'yxatdan tanlash (matching headings, sentence endings) yoki "Choose TWO letters"
      const toks = ansRaw.split(/[,;]/).map(x => x.trim()).filter(Boolean), correct = [];
      for (const tok of toks) {
        let j = opts.findIndex(o => o.toLowerCase() === tok.toLowerCase());
        if (j < 0 && /^\d+$/.test(tok) && +tok >= 1 && +tok <= opts.length) j = +tok - 1;
        if (j < 0 && /^[a-j]$/i.test(tok) && tok.toUpperCase().charCodeAt(0) - 65 < opts.length) j = tok.toUpperCase().charCodeAt(0) - 65;
        if (j < 0) j = opts.findIndex(o => new RegExp('^' + tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[).—–-]', 'i').test(o)); // "iii" -> "iii) ..." / "A — reflectivity"
        if (j < 0) throw new Error(rowNo + `"${tok}" — bu javob variantlar orasida topilmadi`);
        correct.push(j);
      }
      if (opts.length < 2) throw new Error(rowNo + 'kamida 2 ta variant kerak');
      if (!correct.length) throw new Error(rowNo + "to'g'ri javob yozilmagan");
      if (each && new Set(correct).size < 2) throw new Error(rowNo + "\"Choose TWO\" turida kamida 2 ta to'g'ri javob bo'lsin (masalan: B, D)");
      if (dd && !each && correct.length !== 1) throw new Error(rowNo + "ro'yxatdan tanlashda bitta to'g'ri javob bo'lsin");
      const it = { type: 'question', kind: 'choice', text, options: opts, correct: [...new Set(correct)].sort((a, b) => a - b), fixed: true, time: T0 || 60, points: P0 };
      if (dd && !each) it.dd = true; else it.each = true;
      items.push(withHead(it)); continue;
    }
    let kind = 'choice';
    // fanlarga mos turlar (avval tekshiriladi — "kod yozish" "yoz" deb, "xatoni to'g'irlash" "to'g'ri" deb olinib qolmasin)
    const special = /bo'?sh joy|cloze|gap/.test(typ) ? 'cloze' : /xato.*top|find.*(err|mist)/.test(typ) ? 'finderr' : /xato|tuzat|correct|fix/.test(typ) ? 'fix'
      : /masala|solve|problem/.test(typ) ? 'solve' : /kod|code|dastur/.test(typ) ? 'code' : /ochiq|insho|essay|writing|open/.test(typ) ? 'open' : null;
    if (special) {
      const T = parseInt(g(idxT)), P = ptsOf(g(idxP)), list = ansRaw.split(/\s*;\s*/).filter(Boolean);
      const it = { type: 'question', kind: special, points: P };
      if (special === 'cloze') Object.assign(it, { text: hd ? hd.split('\n')[0] : "Bo'sh joylarni to'ldiring.", cloze: text, time: T || 90 }); // sarlavha bo'lsa — savol matni o'rniga u ko'rinadi
      if (special === 'fix') Object.assign(it, { text: "Xatoni to'g'irlang.", wrong: text, answers: list, time: T || 75 });
      if (special === 'finderr') { // To'g'ri javob ustunida xato so'z(lar) yoziladi
        const toks = text.split(/\s+/).filter(Boolean), strip = w => norm(w).replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, ''), want = new Set(list.map(strip));
        Object.assign(it, { text: "Jumladagi xato so'zni toping.", sentence: text, errors: toks.map((w, i) => want.has(strip(w)) ? i : -1).filter(i => i >= 0), time: T || 45 });
      }
      if (special === 'solve') Object.assign(it, { text, answers: list, tol: Number(String(g(optCols[0] ?? -1)).replace(',', '.')) || 0, time: T || 180 });
      if (special === 'open') Object.assign(it, { text, sample: ansRaw, time: T || 600, ...(/ixtiyoriy|optional/.test(typ) ? { optional: true } : {}) }); // ixtiyoriy — bo'sh qoldirish mumkin
      if (special === 'code') Object.assign(it, { text, lang: norm(g(optCols[0] ?? -1)).replace(/[^a-z+#]/g, '').replace('c++', 'cpp').replace('c#', 'csharp') || 'python', sample: ansRaw, time: T || 900 });
      items.push(withHead(it));
      continue;
    }
    if (/no.*to'?g|to'?g.*no|true|false|t\/f/.test(typ)) kind = 'tf';
    else if (/formula|matem|math/.test(typ)) kind = 'math';
    else if (/yoz|qisqa|fill|blank/.test(typ)) kind = 'blank';
    else if (/so'?rov|poll/.test(typ)) kind = 'poll';
    else if (/tartib|reorder|order/.test(typ)) kind = 'order';
    else if (/ko'?p|multi|checkbox/.test(typ)) kind = 'choice';
    else if (!typ && !opts.length) kind = 'blank';
    const item = { type: 'question', kind, text, time: parseInt(g(idxT)) || 30, points: ptsOf(g(idxP)) };
    if (kind === 'tf') { // javob qat'iy: tushunilmasa — xato (jimgina "to'g'ri" deb olinmaydi)
      const a = norm(ansRaw).replace(/[ʻʼ‘’`´]/g, "'").replace(/[\s.]+/g, '');
      const T = ["to'g'ri", 'togri', 'true', 't', 'ha', 'yes', '1'], F = ["noto'g'ri", 'notogri', 'false', 'f', "yo'q", 'yoq', 'no', '2'];
      if (T.includes(a)) item.correct = [0]; else if (F.includes(a)) item.correct = [1];
      else throw new Error(rowNo + `"${ansRaw}" — to'g'ri/noto'g'ri savolida javob «to'g'ri» yoki «noto'g'ri» bo'lishi kerak`);
    }
    else if (kind === 'blank' || kind === 'math') item.answers = ansRaw.split(/[;|]/).map(s => s.trim()).filter(Boolean);
    else if (kind === 'order' || kind === 'poll') item.options = opts;
    else {
      item.options = opts; const correct = [];
      ansRaw.split(/[,;]/).map(s => s.trim()).filter(Boolean).forEach(tok => {
        const n = parseInt(tok);
        if (n >= 1 && n <= opts.length) correct.push(n - 1);
        else { const j = opts.findIndex(o => o.toLowerCase() === tok.toLowerCase()); if (j >= 0) correct.push(j); }
      });
      item.correct = [...new Set(correct)].sort((a, b) => a - b);
      if (kind === 'choice' && /^(yo'?q|no|false|0|aralashtirilmasin)$/.test(norm(g(idxS)).replace(/[ʻʼ‘’`]/g, "'"))) item.fixed = true;
    }
    items.push(withHead(item));
  }
  if (!items.length) throw new Error('Hech qanday savol topilmadi (Savol ustuni bo\'sh)');
  if (settings.keepOrder) items.settings = settings;
  return items;
}

// ---------- namuna shablon ----------
function buildTemplate() {
  const savollar = [
    ['Savol turi', 'Savol', 'Variant 1', 'Variant 2', 'Variant 3', 'Variant 4', "To'g'ri javob", 'Vaqt (s)', 'Ball'],
    ['variantli', 'print() nima qiladi?', 'Ekranga chiqaradi', 'Qiymat kiritadi', 'Faylni ochadi', "O'chiradi", '1', 30, 100],
    ["ko'p javobli", 'Qaysilari juft son?', '2', '3', '4', '6', '1,3,4', 30, 100],
    ["to'g'ri/noto'g'ri", "Python'da o'zgaruvchi raqam bilan boshlanadimi?", '', '', '', '', "noto'g'ri", 20, 100],
    ['yoz', "O'zbekiston poytaxti?", '', '', '', '', 'Toshkent', 30, 100],
    ['formula', 'Yarmini kasr ko\'rinishida yozing', '', '', '', '', '\\frac{1}{2};0.5', 30, 100],
    ["so'rov", 'Dars yoqdimi?', 'Ha', "Yo'q", '', '', '', 20, 0],
    ["bo'sh joy", 'She [[goes]] to school. They [[*are|is|am]] friends.', '', '', '', '', '', 90, 100],
    ["xatoni to'g'irlash", 'He go to school every day.', '', '', '', '', 'He goes to school every day.', 60, 100],
    ['xatoni topish', "Men kecha kitob o'qiyman.", '', '', '', '', "o'qiyman", 45, 100],
    ['masala', 'Doira radiusi 2 sm. Yuzini toping (π≈3.14).', '0.05', '', '', '', '12.56', 180, 100],
    ['ochiq javob', 'Write 5 sentences about your weekend.', '', '', '', '', 'Past Simple, 5 ta jumla, imlo xatosiz', 600, 100],
    ['kod', "Ikki son yig'indisini qaytaruvchi add(a, b) funksiyasini yozing.", 'python', '', '', '', 'def add(a, b):\n    return a + b', 900, 100],
    ["o'qish matni", 'Antarctica is the coldest continent. No people have ever lived there permanently; only scientists stay for a few months. Its ice reflects most of the sunlight back into space.', 'Antarctica', '', '', '', '1', '', ''],
    ['true/false/not given', 'Antarctica has no native population.', '', '', '', '', 'TRUE', 60, 1],
    ['yes/no/not given', 'The writer believes judges are always rational.', '', '', '', '', 'NO', 60, 1],
    ['word formation', 'She was full of ______ after the news.', 'HAPPY', '', '', '', 'happiness', 60, 1],
    ['choose two', 'Which TWO things did Newton study?', 'Light', 'Chemistry of soil', 'Gravity', 'Music', 'A, C', 60, 2],
    ['matching', 'Paragraph B', 'i', 'ii', 'iii', 'iv', 'ii', 60, 1],
    ['summary', 'Antarctica regulates the climate through [[D]]. [[solar radiation]] is reflected by the ice.', 'reflectivity', 'ice melt', 'solar radiation', 'heat balance', '', 300, 2],
    ['notes completion', 'Newton built the first reflecting [[telescope]] and studied [[optics/light]].', '', '', '', '', '', 300, 2]
  ];
  const yoriq = [
    ['Ustun', 'Izoh'],
    ['Savol turi', "variantli / ko'p javobli / to'g'ri/noto'g'ri / yoz / formula / so'rov / bo'sh joy / xatoni to'g'irlash / xatoni topish / masala / ochiq javob / kod — bo'sh qoldirilsa, variantli deb olinadi"],
    ["bo'sh joy", "Savol ustuniga matn: bo'sh joylar [[javob]] ichida; bir nechta to'g'ri: [[is/'s]]; tanlovli: [[*to'g'ri|xato|xato]]"],
    ["xatoni to'g'irlash", "Savol — xato jumla (yoki kod); To'g'ri javob — to'g'rilangan variant (bir nechtasi ; bilan)"],
    ['xatoni topish', "Savol — xatosi bor jumla; To'g'ri javob — xato so'z(lar) (bir nechtasi ; bilan)"],
    ['masala', "Savol — masala sharti; To'g'ri javob — yakuniy javob; Variant 1 — aniqlik (masalan 0.05, ixtiyoriy)"],
    ['ochiq javob', "Savol — topshiriq; To'g'ri javob — namunaviy javob yoki baholash mezoni (ustoz yoki AI baholaydi)"],
    ['Savollar soni', "Ixtiyoriy ustun: element qog'oz testdagi nechta savolga teng (hisoblagich «Savol 1–5 / 25» uchun). Bo'sh — qutili matnda bo'sh joylar soni, boshqalarda 1"],
    ['Sarlavha', "Ixtiyoriy ustun: bo'lim ko'rsatmasi (masalan: Grammar. Read and circle the correct answer.). Savol ustida kichik shriftda chiqadi"],
    ['sudrash', "Qutidagi so'zlarni bo'sh joylarga sudrab qo'yish: Savol — bir nechta gapli matn, bo'sh joylar [[javob]]; Variant 1 — qutidagi so'zlar ; bilan (ortiqcha so'z ham). Ball — butun matn uchun, har bir bo'sh joy teng ulush"],
    ['gap tuzish', "So'zlardan gap tuzish (bloklarni sudrab joylashtirish): Savol — savol raqami/matni; To'g'ri javob — to'g'ri gap (oxiridagi . ! ? alohida ko'rsatiladi); Variant 1 — aralash so'zlar a / b / c (bo'sh — avtomatik aralashtiriladi). Bitta so'z joyi xato — yarim ball"],
    ['sozlama', "Savol ustuniga \"savollar tartibi o'zgarmas\" yozilsa — imtihonda savollar (bo'limlar) qog'oz testdagi tartibda chiqadi"],
    ['Aralashtirish', "Ixtiyoriy ustun (sarlavhasi \"Aralashtirish\"). Variantli savolda \"yo'q\" yozilsa, variantlar har o'quvchida asl tartibda, a) b) c) harflari bilan chiqadi. Bo'sh — aralashtiriladi (ko'chirishga qarshi)"],
    ["o'qish matni", "Reading matni: Savol — matnning o'zi; Variant 1 — sarlavha; To'g'ri javob — matn nechta keyingi savolga tegishli (masalan 5; bo'sh — keyingi slayd yoki matngacha). Savollar paytida matn ekranning chap tomonida turadi"],
    ['kod', "Savol — topshiriq; Variant 1 — til (python, javascript, cpp, java, pascal ...); To'g'ri javob — namunaviy yechim (ustoz yoki AI baholaydi)"],
    ['true/false/not given', "IELTS: Savol — gap; To'g'ri javob — TRUE, FALSE yoki NOT GIVEN (T, F, NG ham bo'ladi). «yes/no/not given» turida — YES, NO, NOT GIVEN. Variantlar o'zi qo'yiladi"],
    ['word formation', "So'z yasash: Savol — gap, bo'sh joy ______ bilan (gap ichida chiqadi); Variant 1 — o'zak so'z (HAPPY) yoki gap oxirida qavsda: (HAPPY); To'g'ri javob — happiness (bir nechta to'g'ri shakl ; bilan)"],
    ['choose two', "Bir nechta to'g'ri javob (Choose TWO letters): har bir to'g'ri harf alohida ball oladi, ortiqcha belgilab bo'lmaydi. To'g'ri javob — harflar (A, C) yoki variant raqamlari (1,3). Ball — jami (masalan 2)"],
    ['matching', "Ro'yxatdan tanlash (matching headings, sentence endings, summary): har bir savol alohida qator (Paragraph B, Paragraph C ...), variantlar — ro'yxat (i, ii, iii yoki A, B, C), o'quvchi ochiladigan ro'yxatdan tanlaydi. Ro'yxatning to'liq matnini «Sarlavha» ustuniga yozing"],
    ['summary', "Ro'yxatdan to'ldiriladigan matn (summary completion): Savol — matn, bo'sh joylarda kalit: [[D]] (harf) yoki [[heat balance]] (so'z); Variant 1, 2, 3 … — so'zlar ro'yxati (A, B, C … tartibida; 7 ta bo'lsa Variant 5–7 ustunlarini qo'shing). Har bir bo'sh joy alohida savol raqami va alohida ball ulushi"],
    ['notes completion', "Yozib to'ldiriladigan matn (notes / sentence / table completion): Savol — matn, bo'sh joylarda to'g'ri javob [[telescope]], bir nechta to'g'ri shakl [[optics/light]]. Har bir bo'sh joy alohida raqamlanadi"],
    ['Ingliz tili imtihoni', "Ingliz tili fanidagi test imtihonda IELTS uslubida ochiladi: matn chapda, savollar o'ngda, pastda savol raqamlari; o'quvchi savollar orasida erkin o'tadi, javobni vaqt tugaguncha o'zgartiradi va oxirida «Topshirish»ni bosadi. Savollar testdagi tartibda chiqadi"],
    ['Savol', 'Savol matni (majburiy). Formula uchun $ belgilari orasiga: $x^2$'],
    ['Variant 1..4', "Variantlar (variantli, ko'p javobli, so'rov uchun). Ustun qo'shsangiz Variant 5, 6 ham bo'ladi"],
    ["To'g'ri javob", "Variant raqami: 1 yoki bir nechta 1,3. To'g'ri/noto'g'ri uchun: to'g'ri yoki noto'g'ri. Yoz/formula uchun: javob (bir nechta javob ; bilan). So'rovda bo'sh"],
    ['Vaqt (s)', "Savolga beriladigan vaqt, sekundda (bo'sh bo'lsa 30)"],
    ['Ball', "Savol bali (bo'sh bo'lsa 100, so'rovda 0)"]
  ];
  return buildXlsx([{ name: 'Savollar', rows: savollar, cols: [24, 60, 18, 18, 18, 18, 22, 9, 7],
    lists: [{ sqref: 'A2:A2000', ref: 'Turlar!$A$1:$A$' + TYPES.length, title: "Savol turi", msg: "Savol turini ro'yxatdan tanlang (qo'lda yozilgan tur qabul qilinmaydi)." }] },
  { name: "Yo'riqnoma", rows: yoriq, cols: [24, 120] }, { name: 'Turlar', rows: TYPES.map(([n]) => [n]), cols: [28] }]);
}

module.exports = { parseFile, rowsToItems, buildTemplate, typeSummary, TYPES };
