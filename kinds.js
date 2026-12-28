'use strict';
// Fanlarga moslashgan savol turlari (matematika, informatika, ingliz tili, ona tili).
// Eski turlar (choice, tf, blank, math, order, match, poll) server.js da; bu yerda yangilari:
//   cloze   — matndagi bir nechta bo'sh joyni to'ldirish: "I [[went]] to [[school/the school]]", tanlovli: [[*went|go|goes]]
//   fix     — xatoni to'g'irlash (correct the mistake): xato jumla/kod beriladi, o'quvchi to'g'irlab yozadi
//   finderr — xatoni topish: jumladagi xato so'z(lar)ni bosib belgilash
//   solve   — masala yechish: yechim yo'li (ixtiyoriy/majburiy) + yakuniy javob (son bo'lsa aniqlik oralig'i bilan)
//   open    — ochiq javob (insho, tarjima, writing, isbot) — ustoz yoki AI baholaydi
//   code    — kod yozish — ustoz yoki AI baholaydi
//   words   — so'zlardan gap tuzish: so'z bloklarini sudrab to'g'ri tartibga qo'yish. 1 yoki 0: kalitga mos — to'liq ball;
//             boshqa tartib — AI grammatikasini tekshiradi (to'liq to'g'ri gap — to'liq ball, xato — 0)
// cloze + bank — qutidagi so'zlarni bo'sh joylarga sudrab tashlash (drag & drop)

const NEW_KINDS = ['cloze', 'fix', 'finderr', 'solve', 'open', 'code', 'words'];
const MANUAL = new Set(['open', 'code']); // avtomatik tekshirilmaydi
const LANGS = ['python', 'javascript', 'cpp', 'c', 'java', 'csharp', 'pascal', 'html', 'css', 'sql', 'php', 'boshqa'];
const SUBJECTS = ['matematika', 'informatika', 'ingliz', 'onatili', 'boshqa'];

const norm = v => String(v ?? '').trim().toLowerCase().replace(/[ʻʼ‘’`´]/g, "'").replace(/\s+/g, ' ');
// "xatoni to'g'irlash" uchun yumshoq solishtirish: katta-kichik harf, oxirgi tinish belgisi va tinish atrofidagi bo'shliqlar farq qilmaydi
const loose = v => norm(v).replace(/\s*([,.;:!?])\s*/g, '$1 ').replace(/[.!?;:,\s]+$/, '').trim();
const numOf = v => { const t = norm(v).replace(/\s/g, '').replace(',', '.'); return /^[-+]?\d*\.?\d+(e[-+]?\d+)?$/.test(t) ? Number(t) : null; };
const tokens = s => String(s || '').split(/\s+/).filter(Boolean);
// "She grows flowers." -> { words: ['She','grows','flowers'], end: '.' }
function splitSentence(s) { const t = String(s || '').trim(), m = /^(.*?)\s*([.!?]+)$/.exec(t); return m ? { words: tokens(m[1]), end: m[2] } : { words: tokens(t), end: '' }; }
const tileList = v => (Array.isArray(v) ? v : String(v || '').split('/')).map(x => String(x).trim()).filter(Boolean);
const sameBag = (a, b) => a.length === b.length && [...a].map(norm).sort().join('|') === [...b].map(norm).sort().join('|');
function lcs(a, b) { const d = Array(b.length + 1).fill(0); for (const x of a) { let prev = 0; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = norm(x) === norm(b[j - 1]) ? prev + 1 : Math.max(d[j], d[j - 1]); prev = t; } } return d[b.length]; }
// bitta so'z noto'g'ri joyda bo'lsa (qolganlari tartibda) — yarim ball; aks holda 0
const wordsScore = (sel, words) => sel.length === words.length && sel.every((w, i) => norm(w) === norm(words[i])) ? 1 : 0; // qisman ball yo'q

function parseCloze(src) { // -> { parts: [matn bo'laklari], gaps: [{answers, options?}] }
  const parts = [], gaps = []; const re = /\[\[([^\[\]]+?)\]\]/g; let m, last = 0;
  while ((m = re.exec(src))) {
    parts.push(src.slice(last, m.index));
    const body = m[1];
    if (body.includes('|')) { // tanlovli bo'sh joy: * to'g'ri variantni bildiradi (bo'lmasa — birinchisi)
      const raw = body.split('|').map(s => s.trim()).filter(Boolean);
      let ci = raw.findIndex(o => o.startsWith('*')); if (ci < 0) ci = 0;
      const options = raw.map(o => o.replace(/^\*/, '').trim());
      gaps.push({ options, answers: [options[ci]] });
    } else gaps.push({ answers: body.split('/').map(s => s.trim()).filter(Boolean) });
    last = re.lastIndex;
  }
  parts.push(src.slice(last));
  return { parts, gaps };
}
const gapOk = (g, v) => { const n = numOf(v); return g.answers.some(a => norm(a) === norm(v) || (n !== null && numOf(a) === n)); };
const clozeMarks = (it, sel) => { const { gaps } = parseCloze(it.cloze); return gaps.map((g, i) => !!(Array.isArray(sel) && sel[i] != null && String(sel[i]).trim() && gapOk(g, sel[i]))); };

// ---------- tozalash (saqlashdan oldin) ----------
function clean(it, base, where) {
  const k = base.kind, str = (v, n) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, n);
  const list = a => (Array.isArray(a) ? a : []).map(o => str(o, 500)).filter(Boolean);
  if (k === 'cloze') {
    let cloze = str(it.cloze, 5000), { gaps } = parseCloze(cloze);
    const num = it.num ? { num: true } : {}; // IELTS: har bir bo'sh joy — alohida savol raqami (22, 23 ...)
    const choices = list(it.choices).slice(0, 26);
    if (choices.length) { // summary completion: bo'sh joylar A–G ro'yxatidan tanlanadi; kalit — harf (E) yoki so'z (heat balance)
      if (choices.length < 2) throw new Error(where + "ro'yxatda kamida 2 ta so'z bo'lsin");
      if (gaps.some(g => g.options)) throw new Error(where + "ro'yxatli matnda [[a|b]] ishlatilmaydi — [[E]] yoki [[heat balance]] yozing");
      const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      cloze = cloze.replace(/\[\[([^\[\]]+?)\]\]/g, (m, b) => {
        const t = b.trim(), j = /^[A-Za-z]$/.test(t) && L.indexOf(t.toUpperCase()) < choices.length ? L.indexOf(t.toUpperCase()) : choices.findIndex(c => norm(c) === norm(t));
        if (j < 0) throw new Error(where + `[[${t}]] — bu javob ro'yxatda yo'q (A–${L[choices.length - 1]})`);
        return '[[' + choices[j] + ']]';
      });
      ({ gaps } = parseCloze(cloze));
    }
    if (!gaps.length) throw new Error(where + "matnda kamida bitta [[...]] bo'sh joy bo'lsin");
    if (gaps.some(g => !g.answers.length || !g.answers[0])) throw new Error(where + "har bir [[...]] ichida to'g'ri javob yozilsin");
    if (gaps.length > 30) throw new Error(where + "bo'sh joylar 30 tadan oshmasin");
    // quti (bank): o'quvchi so'zlarni bo'sh joylarga sudrab tashlaydi; har bir to'g'ri javob qutida bo'lishi shart
    const bank = list(it.bank).slice(0, 60);
    if (bank.length) {
      if (gaps.some(g => g.options)) throw new Error(where + "qutili matnda tanlovli [[a|b]] bo'sh joy ishlatilmaydi");
      const left = bank.map(norm);
      for (const g of gaps) { const j = left.indexOf(norm(g.answers[0])); if (j < 0) bank.push(g.answers[0]); else left[j] = null; } // qutida yo'q javob — qo'shib qo'yiladi
      return { ...base, cloze, bank, ...num };
    }
    return choices.length ? { ...base, cloze, choices, ...num } : { ...base, cloze, ...num };
  }
  if (k === 'fix') {
    const wrong = str(it.wrong, 3000), answers = list(it.answers);
    if (!wrong) throw new Error(where + 'xato jumla (yoki kod) yozilmagan');
    if (!answers.length) throw new Error(where + "to'g'ri varianti yozilmagan");
    return { ...base, wrong, answers };
  }
  if (k === 'finderr') {
    const sentence = str(it.sentence, 2000), n = tokens(sentence).length;
    const errors = [...new Set((Array.isArray(it.errors) ? it.errors : []).map(Number))].filter(i => Number.isInteger(i) && i >= 0 && i < n).sort((a, b) => a - b);
    if (!sentence) throw new Error(where + 'jumla yozilmagan');
    if (!errors.length) throw new Error(where + "xato so'z(lar) belgilanmagan — jumla ostidagi so'zlarni bosing");
    return { ...base, sentence, errors };
  }
  if (k === 'solve') {
    const answers = list(it.answers);
    if (!answers.length) throw new Error(where + 'yakuniy javob yozilmagan');
    return { ...base, answers, tol: Math.min(1e6, Math.max(0, Number(String(it.tol ?? '').replace(',', '.')) || 0)), work: !!it.work };
  }
  if (k === 'open') return { ...base, sample: str(it.sample, 5000) || undefined, ...(it.optional ? { optional: true } : {}) };
  if (k === 'words') {
    const { words, end } = splitSentence(it.sentence || (Array.isArray(it.words) ? it.words.join(' ') + (it.end || '') : ''));
    if (words.length < 2) throw new Error(where + "to'g'ri gap kamida 2 so'zdan iborat bo'lsin");
    if (words.length > 40) throw new Error(where + "gap 40 so'zdan oshmasin");
    let tiles = tileList(it.tiles);
    if (tiles.length && !sameBag(tiles, words)) throw new Error(where + "aralash so'zlar to'g'ri gapdagi so'zlar bilan bir xil bo'lsin (" + tiles.join(' / ') + ")");
    if (!tiles.length) { tiles = [...words]; let seed = words.join(' ').length * 7919 + words.length; for (let i = tiles.length - 1; i > 0; i--) { seed = (seed * 1664525 + 1013904223) >>> 0; const j = seed % (i + 1); [tiles[i], tiles[j]] = [tiles[j], tiles[i]]; } if (tiles.every((w, i) => w === words[i])) tiles.push(tiles.shift()); }
    return { ...base, words, end, tiles };
  }
  if (k === 'code') return { ...base, lang: LANGS.includes(it.lang) ? it.lang : 'python', starter: str(it.starter, 5000) || undefined, sample: str(it.sample, 8000) || undefined };
  return null;
}

// ---------- tekshirish ----------
// -> { sel, correct, score (0..1), pending } yoki null (javob formati noto'g'ri)
function grade(it, raw) {
  const k = it.kind;
  if (k === 'cloze') {
    const { gaps } = parseCloze(it.cloze);
    if (!Array.isArray(raw) || raw.length !== gaps.length) return null;
    const sel = raw.map(v => String(v ?? '').trim().slice(0, 100));
    if (sel.some(v => !v)) return null;
    const right = gaps.filter((g, i) => gapOk(g, sel[i])).length;
    return { sel, correct: right === gaps.length, score: right / gaps.length };
  }
  if (k === 'fix') {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    const sel = raw.replace(/\r\n/g, '\n').trim().slice(0, 3000), ok = it.answers.some(a => loose(a) === loose(sel));
    return { sel, correct: ok, score: ok ? 1 : 0 };
  }
  if (k === 'finderr') {
    const n = tokens(it.sentence).length;
    if (!Array.isArray(raw)) return null;
    const sel = [...new Set(raw.map(Number))].sort((a, b) => a - b);
    if (!sel.length || sel.some(i => !Number.isInteger(i) || i < 0 || i >= n)) return null;
    const err = new Set(it.errors), right = sel.filter(i => err.has(i)).length, extra = sel.length - right;
    return { sel, correct: right === err.size && !extra, score: Math.max(0, (right - extra) / err.size) };
  }
  if (k === 'solve') {
    if (!raw || typeof raw !== 'object') return null;
    const answer = String(raw.answer ?? '').trim().slice(0, 100), work = String(raw.work ?? '').replace(/\r\n/g, '\n').trim().slice(0, 5000);
    if (!answer || (it.work && !work)) return null;
    const n = numOf(answer), tol = Number(it.tol) || 0;
    const ok = it.answers.some(a => norm(a) === norm(answer) || (n !== null && numOf(a) !== null && Math.abs(numOf(a) - n) <= tol + 1e-9));
    return { sel: work ? { answer, work } : { answer }, correct: ok, score: ok ? 1 : 0 };
  }
  if (k === 'words') { // raw — bloklar (tiles) indekslari, o'quvchi qo'ygan tartibda
    if (!Array.isArray(raw) || raw.length !== it.tiles.length) return null;
    const ix = raw.map(Number);
    if (ix.some(i => !Number.isInteger(i) || i < 0 || i >= it.tiles.length) || new Set(ix).size !== ix.length) return null;
    const sel = ix.map(i => it.tiles[i]), score = wordsScore(sel, it.words);
    return score === 1 ? { sel, correct: true, score } : { sel, correct: false, score: 0, pending: true }; // kalitdan farqli tartib — grammatikasi tekshiriladi
  }
  if (k === 'open' || k === 'code') {
    if (typeof raw !== 'string') return null;
    if (!raw.trim()) return it.optional ? { sel: '', correct: false, score: 0 } : null; // ixtiyoriy javob bo'sh qoldirildi — baholanmaydi
    const tf = k === 'open' && /^\s*(True|False)\b/i.exec(String(it.sample || '')), only = tf && /^\s*(true|false)\s*\.?\s*$/i.exec(raw);
    if (only) { // True/False savoli, faqat so'zning o'zi yozilgan: True to'g'ri bo'lsa — to'liq ball; False to'g'ri, lekin to'g'ri gap yozilmagan — ballning yarmi
      const key = tf[1].toLowerCase(), ans = only[1].toLowerCase(), sel = only[1][0].toUpperCase() + ans.slice(1);
      if (ans !== key) return { sel, correct: false, score: 0 };
      return key === 'true' ? { sel, correct: true, score: 1 } : { sel, correct: false, score: 0.5 };
    }
    // 0 ballli savol (masalan, "False bo'lsa, to'g'ri gapni yozing" — gap aslida True) ustoz baholashini kutmaydi
    return { sel: raw.replace(/\r\n/g, '\n').replace(/\s+$/, '').slice(0, k === 'code' ? 20000 : 8000), correct: false, score: 0, pending: (it.points ?? 1) > 0 };
  }
  return null;
}

// ---------- o'quvchiga yuboriladigan qism (to'g'ri javobsiz) ----------
function client(it, o) {
  const k = it.kind;
  if (k === 'cloze') { const { parts, gaps } = parseCloze(it.cloze); o.parts = parts; o.gaps = gaps.map(g => (g.options ? { options: g.options } : {})); if (it.bank) o.bank = it.bank; if (it.choices) o.choices = it.choices; if (it.num) o.num = true; }
  else if (k === 'words') { o.tiles = it.tiles; o.end = it.end || ''; }
  else if (k === 'fix') o.wrong = it.wrong;
  else if (k === 'finderr') o.tokens = tokens(it.sentence);
  else if (k === 'solve') o.work = !!it.work;
  else if (k === 'code') { o.lang = it.lang; if (it.starter) o.starter = it.starter; }
  else if (k === 'open' && it.optional) o.optional = true;
  return o;
}
// javoblar ochilganda o'quvchiga ko'rsatiladigan to'g'ri javob
function reveal(it, a) {
  const k = it.kind;
  if (k === 'cloze') return { gaps: parseCloze(it.cloze).gaps.map(g => g.answers[0]), marks: a ? clozeMarks(it, a.selected) : null };
  if (k === 'fix' || k === 'solve') return { answer: it.answers[0] };
  if (k === 'finderr') return { errors: it.errors };
  if (k === 'words') return { answer: it.words.join(' ') + (it.end || ''), pending: !!a && a.status === 'pending' };
  if (MANUAL.has(k)) return { pending: !!a && a.status !== 'teacher' && a.status !== 'ai' };
  return {};
}
// hisobot va Excel uchun javob matni
function answerText(it, sel) {
  const k = it.kind;
  if (sel == null) return '';
  if (k === 'cloze') return Array.isArray(sel) ? sel.join(' | ') : '';
  if (k === 'words') return Array.isArray(sel) ? sel.join(' ') + (it.end || '') : '';
  if (k === 'finderr') { const t = tokens(it.sentence); return Array.isArray(sel) ? sel.map(i => t[i]).join(', ') : ''; }
  if (k === 'solve') return typeof sel === 'object' ? String(sel.answer || '') + (sel.work ? ` (yechim: ${String(sel.work).replace(/\s+/g, ' ').slice(0, 300)})` : '') : String(sel);
  return String(sel);
}
const correctText = it => {
  const k = it.kind;
  if (k === 'cloze') return parseCloze(it.cloze).gaps.map(g => g.answers.join('/')).join(' | ');
  if (k === 'fix' || k === 'solve') return it.answers.join(' / ') + (k === 'solve' && it.tol ? ` (±${it.tol})` : '');
  if (k === 'finderr') { const t = tokens(it.sentence); return it.errors.map(i => t[i]).join(', '); }
  if (k === 'words') return it.words.join(' ') + (it.end || '');
  return it.sample || '';
};

module.exports = { NEW_KINDS, MANUAL, LANGS, SUBJECTS, parseCloze, clozeMarks, tokens, splitSentence, wordsScore, clean, grade, client, reveal, answerText, correctText, norm, loose, numOf };
