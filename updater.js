'use strict';
// Dasturni markaziy serverdan yangilash (sinfxona kompyuterlari uchun).
// Markaz o'z dastur fayllari ro'yxatini (manifest: fayl → SHA-256) beradi; lokal server farq qilgan fayllarni yuklab,
// tekshirib (SHA-256), eskisini zaxiralab, almashtiradi va qayta ishga tushadi (start.bat orqali).
// Hech qachon tegilmaydi: config.json, data/ (baza va natijalar), music/ (o'z musiqangiz), start.bat (ishlab turgan fayl).
const fs = require('fs'), path = require('path'), crypto = require('crypto');

module.exports = function createUpdater(ROOT) {
  const SKIP_DIR = new Set(['data', 'music', 'node_modules', '.git']);
  const SKIP_FILE = new Set(['config.json', 'start.bat']);
  const okExt = f => /\.(js|html|css|md|json|png|jpg|jpeg|gif|webp|svg|ico|woff2?|ttf|txt|map|mjs|wasm|bcmap|pfb)$/i.test(f);
  const sha = b => crypto.createHash('sha256').update(b).digest('hex');
  function list() { // yangilanadigan fayllar (nisbiy yo'l, "/" bilan)
    const out = [];
    for (const f of fs.readdirSync(ROOT)) {
      const p = path.join(ROOT, f), st = fs.statSync(p);
      if (st.isFile() && !SKIP_FILE.has(f) && /\.(js|md)$/i.test(f)) out.push(f);
    }
    (function walk(rel) {
      for (const f of fs.readdirSync(path.join(ROOT, rel))) {
        const r = rel + '/' + f, st = fs.statSync(path.join(ROOT, r));
        if (st.isDirectory()) walk(r); else if (okExt(f)) out.push(r);
      }
    })('public');
    return out.sort();
  }
  let cache = null;
  function manifest() { // fayllar o'zgarmagan bo'lsa, oldingi hisob ishlatiladi
    const files = list(), stamp = files.map(f => { const s = fs.statSync(path.join(ROOT, f)); return f + ':' + s.size + ':' + s.mtimeMs; }).join('|');
    if (cache && cache.stamp === stamp) return cache.m;
    const map = {}; for (const f of files) map[f] = sha(fs.readFileSync(path.join(ROOT, f)));
    const version = sha(Object.entries(map).map(([f, h]) => f + '=' + h).join('\n')).slice(0, 10);
    const latest = Math.max(...files.map(f => fs.statSync(path.join(ROOT, f)).mtimeMs));
    cache = { stamp, m: { version, date: latest, files: map } };
    return cache.m;
  }
  const safe = rel => typeof rel === 'string' && !rel.includes('..') && !path.isAbsolute(rel) && !rel.includes('\\') && (/^[^/]+\.(js|md)$/i.test(rel) && !SKIP_FILE.has(rel) || /^public\//.test(rel)) && okExt(rel);
  function readFile(rel) { // markaz: bitta faylni berish (faqat manifestdagi)
    if (!safe(rel) || !(rel in manifest().files)) return null;
    return fs.readFileSync(path.join(ROOT, rel)).toString('base64');
  }
  // lokal: farq qilgan fayllarni o'rnatish. getFile(rel) → base64
  async function apply(remote, getFile) {
    const mine = manifest().files, changed = Object.keys(remote.files).filter(f => safe(f) && remote.files[f] !== mine[f]);
    if (!changed.length) return { changed: 0 };
    const staged = [];
    for (const f of changed) { // avval hammasini yuklab tekshiramiz — bittasi xato bo'lsa, hech narsa o'zgarmaydi
      const b = Buffer.from(await getFile(f), 'base64');
      if (sha(b) !== remote.files[f]) throw new Error(`Fayl buzilgan holda keldi: ${f} — yangilanish bekor qilindi`);
      staged.push([f, b]);
    }
    const bk = path.join(ROOT, 'data', 'backups', 'dastur-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-'));
    for (const [f, b] of staged) {
      const dst = path.join(ROOT, f);
      if (fs.existsSync(dst)) { fs.mkdirSync(path.dirname(path.join(bk, f)), { recursive: true }); fs.copyFileSync(dst, path.join(bk, f)); }
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.writeFileSync(dst + '.yangi', b); fs.renameSync(dst + '.yangi', dst);
    }
    cache = null;
    return { changed: staged.length, files: changed, backup: path.relative(ROOT, bk) };
  }
  return { manifest, readFile, apply };
};
