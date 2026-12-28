const app = document.getElementById('app');
// uzun nomlar (bo'sh joysiz, masalan 6_Sinf_Canva_Savollar_...) "_" dan keyin qatorga bo'linadi
const wbr = t => esc(t).replace(/_/g, "_<wbr>");
const fmtDate = t => new Date(t).toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const sec = ms => (ms / 1000).toFixed(1) + ' s';
const kindOf = it => it.kind || 'choice';
const KINDS = { choice: 'Variantli', tf: "To'g'ri / Noto'g'ri", blank: 'Qisqa javob (yozish)', order: 'Tartiblash', match: 'Juftlash', poll: "So'rov (ballsiz)",
  solve: 'Masala yechish', math: 'Formula (matematika)', cloze: "Bo'sh joylarni to'ldirish", fix: "Xatoni to'g'irlash", finderr: 'Xatoni topish', open: 'Ochiq javob (insho, writing)', code: 'Kod yozish', words: "So'zlardan gap tuzish (bloklar)" };
const KIND_GROUPS = [['Umumiy', ['choice', 'tf', 'blank', 'order', 'match', 'poll']], ['Matematika', ['solve', 'math']],
  ['Til va matn (ingliz tili, ona tili, kod)', ['cloze', 'words', 'fix', 'finderr', 'open']], ['Informatika', ['code']]];
const SUBJECTS = { '': '— tanlang —', matematika: 'Matematika', informatika: 'Informatika', ingliz: 'Ingliz tili', onatili: 'Ona tili va adabiyot', boshqa: 'Boshqa' };
const SUBJ_SHORT = { matematika: 'Matematika', informatika: 'Informatika', ingliz: 'Ingliz tili', onatili: 'Ona tili', boshqa: 'Boshqa' };
const LANG_NAMES = { python: 'Python', javascript: 'JavaScript', cpp: 'C++', c: 'C', java: 'Java', csharp: 'C#', pascal: 'Pascal', html: 'HTML', css: 'CSS', sql: 'SQL', php: 'PHP', boshqa: 'Boshqa' };
const VIOL_LABEL = { blur: 'Oynadan chiqish', fs: "To'liq ekrandan chiqish", copy: "Nusxalash/qo'yish", keys: 'Taqiqlangan tugmalar', ext: 'Brauzer kengaytmasi' };
const VIOL_SHORT = { blur: 'oyna', fs: 'ekran', copy: 'nusxa', keys: 'tugma', ext: 'kengaytma' };
const violText = p => Object.keys(VIOL_LABEL).filter(k => p.viol && p.viol[k]).map(k => VIOL_LABEL[k] + ': ' + p.viol[k] + (k === 'ext' && p.viol.extSigs ? ' (' + p.viol.extSigs.join(', ') + ')' : '')).join(', ') || (p.blur ? 'Oynadan chiqish: ' + p.blur : '');
const violShort = p => Object.keys(VIOL_SHORT).filter(k => p.viol && p.viol[k]).map(k => VIOL_SHORT[k] + ' ' + p.viol[k]).join(' · ');
// qoidabuzarlik belgisi: jami soni + turlari (kengaytma aniqlansa qizil)
const vtag = p => p.blur ? `<span class="tag ${p.viol && p.viol.ext ? 'bad' : 'warn'}" title="${esc(violText(p))}">⚠ ${p.blur}</span>${violShort(p) ? ` <span class="mute" style="font-size:12px">${violShort(p)}</span>` : ''}` : '—';
const bar = (v, total, cls) => `<div class="bar ${cls || ''}"><i style="width:${total ? v / total * 100 : 0}%"></i></div>`;
let es = null, ed = null, edClean = '', liveState = null, liveEnd = 0, addresses = [], rep = null, me = null;

// Ulashilgan hisobot (/r/<token>): kirishsiz, faqat ko'rish — baholash, AI va boshqa sahifalar yo'q
const SHARE = (/^\/r\/([a-f0-9]{40})$/.exec(location.pathname) || [])[1] || null;
let shareInfo = null;
async function api(url, body, method) {
  if (SHARE) { if (/^\/api\/reports\/\d+$/.test(url)) url = '/api/share/' + SHARE; else throw new Error('share'); }
  const r = await fetch(url, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401 && !SHARE) { showLogin(); throw new Error('auth'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Xatolik yuz berdi');
  return j;
}
function closeES() {
  if (es) { es.close(); es = null; } liveState = null; document.body.classList.remove('auth');
  if (window.Music) Music.play('off');
  const mb = document.getElementById('musicbar'); if (mb) mb.remove();
}

// ---------- kirish ----------
function showLogin() {
  closeES();
  document.body.classList.add('auth'); // Najot Ta'lim uslubidagi kirish sahifasi
  app.innerHTML = `<div class="auth">
    <div class="auth-head"><div class="auth-kicker">NAJOT TA'LIM MAKTABI</div><h1>Interaktiv test platformasi</h1><p>Ustozlar uchun boshqaruv paneli</p></div>
    <div class="card auth-card"><img class="auth-logo" src="/najot-logo.png" alt="Najot Ta'lim maktabi">
      <h2>Ustoz paneli</h2><p class="lead">Login va parolingizni kiriting</p><div class="auth-rule"></div>
      <label for="lg">Login</label><input type="text" id="lg" autocomplete="username" placeholder="masalan: aliyev">
      <label for="pw">Parol</label><input type="password" id="pw" autocomplete="current-password">
      <div class="err" id="err"></div><button class="pri big" data-act="login">Kirish</button>
      <p class="auth-hint">Administrator: login <b>admin</b>, parol — config.json dagi parol.</p></div>
    <p class="auth-foot">Najot Ta'lim maktabi</p></div>`;
  for (const id of ['lg', 'pw']) document.getElementById(id).onkeydown = e => { if (e.key === 'Enter') actions.login(); };
  document.getElementById('lg').focus();
}
// sahifa tepasidagi ustoz paneli: kim kirgan, ustozlar, parol, chiqish
const userBar = () => `<div class="row userbar"><span class="mute">Kirgan:</span><b>${esc(me.name)}</b>${me.role === 'admin' ? '<span class="tag warn">Administrator</span>' : ''}${me.subject && SUBJ_SHORT[me.subject] ? `<span class="tag subj" title="Shu fandagi ustozlar testlar va hisobotlar bilan birga ishlaydi">👥 ${SUBJ_SHORT[me.subject]} guruhi</span>` : ''}<div class="grow"></div>
  ${me.role === 'admin' ? '<button data-act="teachers">👥 Ustozlar</button>' : '<button data-act="myPw">🔑 Parolni o\'zgartirish</button>'}<button data-act="logout">Chiqish</button></div>`;
const ownerTag = x => me && (me.role === 'admin' || me.subject) && !x.mine ? ` <span class="tag" title="Test egasi">${esc(x.owner)}</span>` : '';

// ---------- ustozlarni boshqarish (administrator) ----------
const subjOptions = cur => `<option value="">— guruhsiz —</option>${Object.entries(SUBJ_SHORT).map(([v, t]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${t}</option>`).join('')}`;
// ustozlar jadvalida fanni o'zgartirish — darhol saqlanadi
app.addEventListener('change', async e => {
  const s = e.target.closest && e.target.closest('[data-tsubj]'); if (!s) return;
  s.disabled = true;
  try { await api(`/api/teachers/${s.dataset.tsubj}/subject`, { subject: s.value }); s.classList.add('saved'); setTimeout(() => s.classList.remove('saved'), 1200); }
  catch (er) { alert(er.message); renderTeachers(); }
  finally { s.disabled = false; }
});
async function renderTeachers() {
  closeES(); ed = null;
  const list = await api('/api/teachers'), linked = me && me.mode === 'local';
  app.innerHTML = userBar() + `<div class="row"><button data-act="home">← Bosh sahifa</button><h1 class="grow" style="margin:0">Ustozlar</h1></div><div style="height:14px"></div>
    ${linked ? `<div class="card syncnote">🔗 Bu kompyuter markaziy serverga ulangan: ustozlar va ularning parollari <b>markazdan avtomatik olinadi</b>. Ustoz qo'shish, o'chirish va parolni tiklash markaziy serverda qilinadi.</div>` : ''}
    <div class="card" ${linked ? 'hidden' : ''}><h3>Yangi ustoz qo'shish</h3>
      <div class="row" style="align-items:flex-end">
        <div class="grow"><label>Ism-familiya</label><input type="text" id="tName" placeholder="Aliyev Vali"></div>
        <div class="grow"><label>Login</label><input type="text" id="tLogin" placeholder="aliyev" autocomplete="off"></div>
        <div class="grow"><label>Parol (kamida 6 belgi)</label><input type="text" id="tPw" autocomplete="off"></div>
        <div><label>Fan (guruh)</label><select id="tSubj">${subjOptions('')}</select></div>
        <button class="pri" data-act="addTeacher">Qo'shish</button></div>
      <div class="err" id="err"></div>
      <p class="mute">Login va parolni ustozga bering. U kirgach, parolni o'zi o'zgartirishi mumkin.</p></div>
    <div class="card">${list.length ? `<table><tr><th>Ism-familiya</th><th>Login</th><th>Fan (guruh)</th><th>Testlar</th><th>Hisobotlar</th><th></th></tr>
      ${list.map(t => `<tr><td><b>${esc(t.name)}</b></td><td>${esc(t.login)}</td><td>${linked ? (SUBJ_SHORT[t.subject] ? `<span class="tag subj">${SUBJ_SHORT[t.subject]}</span>` : '<span class="mute">—</span>') : `<select data-tsubj="${t.id}" title="Fan (guruh)">${subjOptions(t.subject)}</select>`}</td><td>${t.quizzes}</td><td>${t.sessions}</td>
        <td style="text-align:right" ${linked ? 'hidden' : ''}><button data-act="resetPw" data-id="${t.id}" data-name="${esc(t.name)}">Parolni tiklash</button>
        <button class="danger" data-act="delTeacher" data-id="${t.id}" data-name="${esc(t.name)}">O'chirish</button></td></tr>`).join('')}</table>`
      : '<span class="mute">Hali ustoz qo\'shilmagan. Hozircha faqat administrator kira oladi.</span>'}</div>
    <p class="mute"><b>Fan (guruh):</b> bir fandagi ustozlar bir-birining testlari, darslari va hisobotlarini ko'radi, imtihon o'tkazadi, ochiq javoblarni birga baholaydi va testlarni tahrirlaydi. Test va hisobotni o'chirish — faqat egasi va administrator. Fan tanlanmasa — ustoz faqat o'zinikini ko'radi.</p>
    <p class="mute">Ustoz o'chirilsa, uning testlari va hisobotlari yo'qolmaydi — administratorga o'tadi.</p>`;
}

// ---------- markaziy server bilan sinxronlash ----------
const ago = t => { if (!t) return 'hali bo\'lmagan'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'hozirgina' : m < 60 ? m + ' daqiqa oldin' : m < 1440 ? Math.round(m / 60) + ' soat oldin' : fmtDate(t); };
// natijalar kelganda AI o'zi baholashi (markaz va mustaqil server; administrator yoqadi/o'chiradi)
function autoAiCard(sy) {
  if (!sy || me.role !== 'admin') return '';
  return `<div class="card row aiallbox"><span>✨ <b>Avtomatik AI baholash:</b> natijalar kelganda ochiq javoblarni AI o'zi baholaydi va saqlaydi.${sy.aiConfigured ? '' : ' <span class="err">AI kaliti sozlanmagan (config.json → geminiApiKey).</span>'}</span><div class="grow"></div>
    <label class="inl" style="margin:0"><input type="checkbox" data-autoai ${sy.autoAi ? 'checked' : ''} ${sy.aiConfigured ? '' : 'disabled'}> ${sy.autoAi ? 'Yoqilgan' : "O'chirilgan"}</label></div>`;
}
app.addEventListener('change', async e => {
  const c = e.target.closest && e.target.closest('[data-autoai]'); if (!c) return;
  try { await api('/api/sync/auto-ai', { on: c.checked }); c.parentElement.lastChild.textContent = c.checked ? ' Yoqilgan' : " O'chirilgan"; } catch (er) { c.checked = !c.checked; alert(er.message); }
});
app.addEventListener('input', e => { // papka ichida qidiruv
  if (e.target.id !== 'qSearch') return; qSearch = e.target.value;
  const el = document.getElementById('qList'), fq = inFolder(lastQuizzes); if (el) el.innerHTML = quizCards(qSearch.trim() ? fq : inOy(fq)); syncSel(); // qidiruv — papkadagi hamma oylar bo'yicha
});
// lokal kompyuter: hisobotning markazga yuborilish holati va qo'lda yuborish tugmasi
// Yo'nalish bo'yicha hisobotlarni zip qilib yuklab olish
let lastSessions = [];
// davrlar (chorak): joriysi birinchi; tanlangan davr faqat shu sahifa ochiq turganda eslab qolinadi
let curDavr = '2-chorak', davrSel = null; // null — hali tanlanmagan (joriy davr), '' — hammasi
const davrList = () => [...new Set([curDavr, ...lastSessions.map(s => s.davr).filter(Boolean)])];
const finalWhy = s => [s.ungraded && `${s.ungraded} ta javob baholanmagan`, s.unchecked && 'kalit tekshiruvi tugamagan', s.doubt && `${s.doubt} ta shubhali javob ustoz qarorini kutmoqda`].filter(Boolean).join(', ');
const finalTag = s => s.final === undefined ? '' : s.final ? ' <span class="tag ok">✔ Yakuniy</span>' : ` <span class="tag warn" title="${esc(finalWhy(s))}">⏳ Dastlabki${s.doubt ? ` · ${s.doubt} ta qaror kerak` : ''}</span>`;
const davrTag = d => d ? `<span class="tag davr">🗓 ${esc(d)}</span>` : '';
// Natijalar sahifasi (dashboard): kirish kodi, qaysi imtihonlar chiqishi, ro'yxatda topilmagan ismlar
async function natijaModal() {
  let d = await api('/api/natija');
  const ov = document.createElement('div'); ov.className = 'modal-ov';
  const holat = s => !s.on ? `<span class="mute">Chiqmaydi${s.why ? ' — ' + esc(s.why) : ''}</span>` : s.final ? `<span class="tag ok">Chiqdi</span>`
    : `<span class="tag warn">Kutmoqda: ${[s.ungraded && s.ungraded + ' ta javob baholanmagan', s.unchecked && 'kalit tekshiruvi tugamagan', s.doubt && s.doubt + ' ta shubhali javobga ustoz qarori kerak'].filter(Boolean).join(', ')}</span>`;
  const nomi = r => `${r[1]} · ${r[2]}`;
  const draw = () => {
    const un = [...new Map((d.unknown || []).map(u => [u.name.toLowerCase(), u])).values()], old = Object.entries(d.ism || {});
    ov.innerHTML = `<div class="card modal natija" role="dialog"><h3>📊 Natijalar sahifasi</h3>
      <p class="mute">Yakuniy imtihon natijalari umumiy sahifaga o'zi chiqadi. Sahifa faqat kirish kodi bilan ochiladi.${d.sahifa ? ` Hozir sahifada: <b>${d.count} o'quvchi</b> (${esc(d.davr)}), ${d.fayllar} ta tutor fayli.` : ''}</p>
      <div class="row" style="gap:10px;align-items:end;flex-wrap:wrap"><div class="grow"><label>Kirish kodi ${d.kod ? `<span class="tag ok">o'rnatilgan · ${fmtDate(d.kod)}</span>` : '<span class="tag warn">hali yo\'q — sahifa yopiq</span>'}</label><input type="password" id="nKod" autocomplete="new-password" placeholder="${d.kod ? 'Yangi kod (eskisi bekor bo\'ladi)' : 'Kamida 8 belgi'}"></div><button class="pri" data-n="kod">Kodni saqlash</button>
        <button data-n="sahifa">${d.sahifa ? 'Sahifani yangilash' : 'Sahifani yuklash'}</button></div>
      <input type="file" id="nFile" accept=".html,.pdf,.xlsx" multiple hidden>
      <div class="err" id="nErr"></div>
      ${d.sessions ? `<h4>Imtihonlar</h4><div class="tablewrap" style="max-height:300px;overflow:auto"><table><tr><th>Ko'rsatish</th><th>Imtihon</th><th>Yozgan</th><th>Holati</th></tr>${d.sessions.map(s => `<tr><td><input type="checkbox" data-ses="${s.id}" ${s.on ? 'checked' : ''} aria-label="Ko'rsatish"></td><td>${wbr(s.title)}<div class="tmeta">${s.subject === 'boshqa' ? `<select data-fan="${s.id}" aria-label="Fani"><option value="">Fanini tanlang</option>${['informatika', 'ingliz', 'matematika', 'onatili'].map(k => `<option value="${k}">${esc(SUBJ_SHORT[k] || k)}</option>`).join('')}</select>` : esc(SUBJ_SHORT[s.subject] || s.subject)} · ${fmtDate(s.at)}</div></td><td>${s.count}</td><td>${holat(s)}${s.on && s.unknown ? `<div class="tmeta">${s.unknown} ta ism topilmadi</div>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="mute">Hali imtihon yo\'q</td></tr>'}</table></div>
      ${un.length ? `<h4>Ro'yxatda topilmagan ismlar (${un.length})</h4><p class="mute">Bu natijalar sahifaga chiqmaydi. Kimligini tanlang.</p><div style="max-height:300px;overflow:auto">${un.map((u, i) => `<div class="row" style="gap:8px;margin:6px 0"><div class="grow"><b>${esc(u.name)}</b><div class="tmeta">${esc(u.test)}</div></div><input list="nList${(u.grades || []).join('_')}" data-nm="${i}" placeholder="O'quvchini tanlang"><button data-n="ism" data-i="${i}">Saqlash</button></div>`).join('')}</div>
        ${[...new Set(un.map(u => (u.grades || []).join('_')))].map(g => `<datalist id="nList${g}">${d.list.filter(r => !g || g.split('_').includes(String(parseInt(r[2], 10)))).map(r => `<option value="${esc(nomi(r))}">`).join('')}</datalist>`).join('')}` : ''}
      ${old.length ? `<h4>Qo'lda moslangan ismlar</h4>${old.map(([k, id], i) => `<div class="row" style="gap:8px;margin:4px 0"><span class="grow">${esc(k)} → <b>${esc(((d.list || []).find(r => r[0] === id) || [0, 'hech kim'])[1])}</b></span><button data-n="qayt" data-i="${i}">Bekor qilish</button></div>`).join('')}` : ''}` : ''}
      <div class="row" style="margin-top:14px"><div class="grow"></div><button data-close>Yopish</button></div></div>`;
    ov._un = un; ov._old = old;
  };
  const go = async f => { const er = ov.querySelector('#nErr'); er.textContent = ''; try { await f(); d = await api('/api/natija'); draw(); } catch (e) { draw(); ov.querySelector('#nErr').textContent = e.message; } };
  draw(); document.body.appendChild(ov);
  ov.addEventListener('change', e => {
    const s = e.target.dataset.ses; if (s) return go(() => api('/api/natija/sessiya', { id: s, on: e.target.checked }));
    if (e.target.dataset.fan && e.target.value) return go(() => api('/api/natija/fan', { id: e.target.dataset.fan, fan: e.target.value }));
    if (e.target.id === 'nFile' && e.target.files.length) { const fs = [...e.target.files]; go(async () => { for (const f of fs) { const r = await fetch(/\.html$/i.test(f.name) ? '/api/natija/sahifa' : '/api/natija/yuklash?nom=' + encodeURIComponent(f.name), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: f }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Yuklanmadi'); } }); }
  });
  ov.addEventListener('click', e => {
    if (e.target === ov || e.target.closest('[data-close]')) return ov.remove();
    const b = e.target.closest('[data-n]'); if (!b) return; const n = b.dataset.n, i = Number(b.dataset.i);
    if (n === 'sahifa') return ov.querySelector('#nFile').click();
    if (n === 'kod') { const v = ov.querySelector('#nKod').value; return go(() => api('/api/natija/kod', { kod: v })); }
    if (n === 'qayt') return go(() => api('/api/natija/ism', { name: ov._old[i][0], reset: true }));
    if (n === 'ism') { const v = ov.querySelector(`[data-nm="${i}"]`).value.trim(), r = d.list.find(x => nomi(x) === v); return go(async () => { if (!r) throw new Error("O'quvchini ro'yxatdan tanlang"); await api('/api/natija/ism', { name: ov._un[i].name, id: r[0] }); }); }
  });
}
function zipModal() {
  const cnt = k => lastSessions.filter(x => !k || x.subject === k).length;
  const subs = [...new Set(lastSessions.map(x => x.subject).filter(Boolean))].sort((a, b) => cnt(b) - cnt(a)); // eng ko'p hisobotli yo'nalish birinchi
  const ov = document.createElement('div'); ov.className = 'modal-ov';
  ov.innerHTML = `<div class="card modal" role="dialog"><h3>📦 Hisobotlarni zip qilib yuklab olish</h3>
    <label>Yo'nalish</label><select id="zSub">${subs.map(k => `<option value="${k}">${FOLDER_ICON[k] || ''} ${SUBJ_SHORT[k] || k} (${cnt(k)})</option>`).join('')}<option value="">Barcha yo'nalishlar (${cnt('')})</option></select>
    <label>Davr</label><select id="zDavr">${davrList().map(d => `<option value="${esc(d)}" ${d === davrSel ? 'selected' : ''}>${esc(d)} (${lastSessions.filter(x => x.davr === d).length})</option>`).join('')}<option value="" ${davrSel ? '' : 'selected'}>Barcha davrlar</option></select>
    <div class="row" style="gap:12px"><div class="grow"><label>Sanadan (ixtiyoriy)</label><input type="date" id="zFrom"></div><div class="grow"><label>Sanagacha (ixtiyoriy)</label><input type="date" id="zTo"></div></div>
    <p class="mute">Zip ichida: har bir hisobot alohida Excel fayl va «00 Umumiy jadval» — barcha hisobotlar ro'yxati, o'zlashtirish foizlari bilan. Faqat sizga ko'rinadigan hisobotlar kiradi.</p>
    <div class="err" id="zErr"></div>
    <div class="row"><div class="grow"></div><button data-close>Bekor qilish</button><button class="pri" data-go>Yuklab olish</button></div></div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', async e => {
    if (e.target === ov || e.target.closest('[data-close]')) return ov.remove();
    const go = e.target.closest('[data-go]'); if (!go) return;
    const q = new URLSearchParams(), sub = ov.querySelector('#zSub').value, f = ov.querySelector('#zFrom').value, t = ov.querySelector('#zTo').value, err = ov.querySelector('#zErr');
    if (sub) q.set('subject', sub); if (ov.querySelector('#zDavr').value) q.set('davr', ov.querySelector('#zDavr').value); if (f) q.set('from', new Date(f + 'T00:00').getTime()); if (t) q.set('to', new Date(t + 'T23:59:59').getTime());
    go.disabled = true; go.textContent = 'Tayyorlanmoqda…'; err.textContent = '';
    try {
      const r = await fetch('/api/reports-zip?' + q);
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))).error) || 'Xato: ' + r.status);
      const blob = await r.blob(), cd = r.headers.get('Content-Disposition') || '', m = /filename\*=UTF-8''([^;]+)/.exec(cd);
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = m ? decodeURIComponent(m[1]) : 'hisobotlar.zip';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      ov.remove();
    } catch (er) { err.textContent = er.message; go.disabled = false; go.textContent = 'Yuklab olish'; }
  });
}
// Hisobotni ulashish: muddatli havola (kirishsiz, faqat ko'rish), faol havolalar ro'yxati va bekor qilish
async function shareModal(id) {
  const ov = document.createElement('div'); ov.className = 'modal-ov';
  const draw = (shares, fresh) => {
    ov.innerHTML = `<div class="card modal" role="dialog"><h3>🔗 Hisobotni ulashish</h3>
      <p class="mute">Havolani ochgan kishi (masalan direktor, metodist) hisobotni <b>kirishsiz</b>, faqat <b>ko'rish</b> uchun ochadi: baho o'zgartira olmaydi, boshqa hisobot va testlarni ko'rmaydi. Havola muddati tugagach yoki bekor qilinganda ishlamay qoladi.</p>
      ${fresh ? `<div class="link" id="shUrl">${esc(fresh)}</div><div class="row"><button class="pri" data-copy="${esc(fresh)}">Havolani nusxalash</button><span class="mute" id="shOk"></span></div>` : ''}
      <div class="row" style="margin-top:10px"><label class="inl" style="margin:0">Muddat:</label><select id="shDays" style="width:auto"><option value="1">1 kun</option><option value="7" selected>7 kun</option><option value="30">30 kun</option></select><button data-new>${fresh ? 'Yana havola yaratish' : 'Havola yaratish'}</button></div>
      ${shares.length ? `<h3 style="margin-top:16px">Faol havolalar (${shares.length})</h3><table>${shares.map(x => `<tr><td class="mute">${fmtDate(x.createdAt)} · ${esc(x.by)}</td><td>${fmtDate(x.expiresAt)} gacha</td><td style="text-align:right"><button class="sm" data-copy="${esc(x.url)}">Nusxalash</button><button class="sm danger" data-revoke="${x.token}">Bekor qilish</button></td></tr>`).join('')}</table>` : ''}
      <div class="err" id="shErr"></div><div class="row"><div class="grow"></div><button data-close>Yopish</button></div></div>`;
  };
  try { draw((await api(`/api/reports/${id}/shares`)).shares); } catch (e) { return alert(e.message); }
  document.body.appendChild(ov);
  ov.addEventListener('click', async e => {
    if (e.target === ov || e.target.closest('[data-close]')) return ov.remove();
    const c = e.target.closest('[data-copy]'), nw = e.target.closest('[data-new]'), rv = e.target.closest('[data-revoke]'), err = () => ov.querySelector('#shErr');
    try {
      if (c) { const l = c.dataset.copy; if (navigator.clipboard) await navigator.clipboard.writeText(l).catch(() => prompt('Havola:', l)); else prompt('Havola:', l); c.textContent = 'Nusxalandi ✔'; }
      if (nw) { const r = await api(`/api/reports/${id}/share`, { days: Number(ov.querySelector('#shDays').value) }); draw(r.shares, r.url); }
      if (rv) { const r = await api(`/api/reports/${id}/shares/${rv.dataset.revoke}/revoke`, {}); draw(r.shares); }
    } catch (er) { if (err()) err().textContent = er.message; }
  });
}
function syncCell(s) {
  if (s.synced) return '<span class="tag ok">✔ markazda</span>';
  const st = s.syncErr ? `<span class="tag bad" title="${esc(s.syncErr)}">⚠ yuborilmadi</span><div class="mute" style="font-size:12px;max-width:220px">${esc(s.syncErr.slice(0, 90))}</div>`
    : s.queued ? '<span class="tag warn">⏳ navbatda</span>' : '<span class="tag warn">yuborilmagan</span>';
  return st + ` <button class="sm" data-act="sendOne" data-id="${s.id}" title="Shu natijani hozir markazga yuborish">📤 Yuborish</button>`;
}
async function sendResults(id, b) {
  const old = b.textContent; b.disabled = true; b.textContent = 'Yuborilmoqda…';
  try {
    const r = await api('/api/sync/send', id != null ? { id } : {});
    if (r.left) alert(`${r.sent} ta yuborildi, ${r.left} tasi yuborilmadi.

Sabab: ${r.error || "noma'lum"}

Internet ulanishini tekshiring. Natijalar shu kompyuterda saqlanib turadi.`);
  } catch (e) { if (e.message !== 'auth') alert('Yuborilmadi: ' + e.message); }
  b.disabled = false; b.textContent = old; home();
}
function syncCard(sy) {
  if (me.mode === 'central') return `<div class="card row syncnote"><span>🌐 <b>Markaziy server.</b> Sinfxona kompyuterlari testlarni shu yerdan oladi va imtihon natijalarini shu yerga yuboradi.${sy && sy.version ? ` <span class="mute">Dastur versiyasi: <b>${esc(sy.version)}</b> — sinfxona kompyuterlari shu versiyaga yangilanadi.</span>` : ''}</span><div class="grow"></div>${me.role === 'admin' ? '<button data-act="devices">💻 Qurilmalar</button>' : ''}</div>` + autoAiCard(sy);
  if (me.mode === 'standalone') return autoAiCard(sy) + (me.role === 'admin' ? `<div class="card row syncnote"><span>🔗 Bu kompyuter markaziy serverga ulanmagan. Ulansa, testlar markazdan yuklab olinadi va imtihon natijalari markazga yuboriladi.</span><div class="grow"></div><button class="pri" data-act="connectCentral">Markaziy serverga ulash</button></div>` : '');
  if (me.mode !== 'local' || !sy) return '';
  const ok = !sy.lastError;
  return `<div class="card syncnote ${ok ? '' : 'bad'}" id="syncCard"><div class="row"><span>🔗 <b>Markaziy server:</b> ${esc(sy.centralUrl)}${sy.device ? ` · <b>${esc(sy.device)}</b>` : ''}</span><div class="grow"></div>${me.role === 'admin' && !sy.fromConfig ? '<button data-act="disconnectCentral" title="Markaziy serverdan uzish">Uzish</button>' : ''}<button data-act="syncNow" ${sy.running ? 'disabled' : ''}>🔄 Hozir sinxronlash</button></div>
    <div class="row mute" style="margin-top:6px;flex-wrap:wrap;gap:14px"><span>Testlar olindi: <b>${ago(sy.lastPull)}</b></span><span>Natijalar yuborildi: <b>${ago(sy.lastPush)}</b></span>
      <span>Navbatda: <b>${sy.queue}</b> ta natija</span></div>
    ${ok ? '' : `<div class="err" style="min-height:0">⚠ ${esc(sy.lastError)} — natijalar yo'qolmaydi, internet paydo bo'lganda avtomatik yuboriladi.</div>`}
    ${sy.updateAvailable ? `<div class="updbox row"><span>⬆ <b>Dasturning yangi versiyasi bor</b> (${esc(sy.version)} → ${esc(sy.remoteVersion)}).${me.role === 'admin' ? '' : ' Administrator yangilashi kerak.'}</span><div class="grow"></div>${me.role === 'admin' ? '<button class="pri" data-act="updateApp">Yangilash</button>' : ''}</div>` : `<div class="mute" style="font-size:12px;margin-top:6px">Dastur versiyasi: ${esc(sy.version || '—')} · eng so'nggi</div>`}</div>`;
}
async function renderDevices(newKey) {
  closeES(); ed = null;
  const list = await api('/api/devices'), base = location.origin;
  app.innerHTML = userBar() + `<div class="row"><button data-act="home">← Bosh sahifa</button><h1 class="grow" style="margin:0">Qurilmalar (sinfxona kompyuterlari)</h1></div><div style="height:14px"></div>
    ${newKey ? `<div class="card keybox"><h3>✔ "${esc(newKey.name)}" uchun ulash kodi</h3>
      <p>Maktab kompyuterida ustoz panelini <b>administrator</b> sifatida oching → <b>«Markaziy serverga ulash»</b> tugmasini bosing → shu havolani kiriting:</p>
      <div class="pairlink" id="pairLink">${esc(base)}/ulash/${esc(newKey.code)}</div>
      <div class="row" style="margin-top:8px"><button data-act="copyPair">Havolani nusxalash</button><span class="mute">Kod: <b class="paircode">${esc(newKey.code)}</b> · 30 daqiqa amal qiladi, bir marta ishlatiladi</span></div>
      <details style="margin-top:12px"><summary class="mute">Boshqa usul: config.json orqali (internetsiz sozlash)</summary>
        <p class="mute">Platforma papkasidagi config.json ga quyidagi ikki qatorni qo'shib, start.bat ni qayta ishga tushirish ham mumkin:</p>
        <pre class="codeblk"><code>"centralUrl": "${esc(base)}",\n"deviceKey": "${esc(newKey.key)}"</code></pre></details></div>` : ''}
    <div class="card"><h3>Yangi qurilma qo'shish</h3><div class="row" style="align-items:flex-end"><div class="grow"><label>Nomi</label><input type="text" id="dName" maxlength="60" placeholder="Masalan: 12-xona kompyuteri"></div><button class="pri" data-act="addDevice">Qo'shish</button></div>
      <div class="err" id="err"></div><p class="mute">Har bir sinfxona kompyuteri uchun alohida qurilma qo'shing. U testlarni shu serverdan oladi va natijalarni shu yerga yuboradi.</p></div>
    <div class="card">${list.length ? `<table><tr><th>Nomi</th><th>Qo'shilgan</th><th>Oxirgi ulanish</th><th>Natijalar</th><th></th></tr>${list.map(d => `<tr${d.revoked ? ' class="mute"' : ''}><td><b>${esc(d.name)}</b></td><td>${fmtDate(d.created_at)}</td><td>${d.last_seen ? ago(d.last_seen) : '—'}</td><td>${d.sessions}</td>
      <td style="text-align:right;white-space:nowrap">${d.pair_code ? `<span class="tag warn" title="Kompyuter hali ulanmagan">kod: ${esc(d.pair_code)}</span> ` : !d.last_seen && !d.revoked ? '<span class="tag warn">ulanmagan</span> ' : ''}
        <button data-act="pairCode" data-id="${d.id}" data-name="${esc(d.name)}" title="Yangi ulash kodi (kompyuter almashtirilganda)">Ulash kodi</button>
        ${d.revoked ? '<span class="tag bad">bekor qilingan</span>' : `<button class="danger" data-act="revokeDevice" data-id="${d.id}" data-name="${esc(d.name)}">Bekor qilish</button>`}</td></tr>`).join('')}</table>` : '<span class="mute">Hali qurilma qo\'shilmagan.</span>'}</div>`;
}

// ---------- AI bilan hammasini birdan baholash: jarayonni kuzatish ----------
let aiWatch = null;
async function watchAiAll(id) {
  if (aiWatch && aiWatch.id === id) return; aiWatch = { id };
  const me2 = aiWatch;
  for (;;) {
    let j; try { j = await api(`/api/reports/${id}/ai-grade-all`); } catch (e) { break; }
    if (aiWatch !== me2) return;
    const box = document.getElementById('aiAllProg'), btn = document.querySelector('[data-act=aiGradeAll]');
    if (!j.running && !j.done) break;
    if (box) box.innerHTML = `<div class="aiprog"><div class="bar"><i style="width:${j.total ? Math.round((j.graded + j.failed) / j.total * 100) : 0}%"></i></div>
      <span>${j.running ? `⏳ AI baholamoqda: <b>${j.qDone}/${j.questions}</b> savol${j.current ? ` (hozir ${j.current}-savol)` : ''}, <b>${j.graded}/${j.total}</b> javob saqlandi` : `✔ Tayyor: <b>${j.graded}/${j.total}</b> javob baholandi va saqlandi${j.failed ? ` · ${j.failed} tasi baholanmadi — qayta bosing yoki qo'lda baholang` : ''}`}</span>
      ${j.errors && j.errors.length ? `<div class="err" style="min-height:0">${j.errors.slice(-2).map(esc).join('<br>')}</div>` : ''}</div>`;
    if (btn) btn.disabled = !!j.running;
    document.querySelectorAll('[data-act=aiGrade]').forEach(b => { b.disabled = !!j.running; }); // bir vaqtda ikki marta baholanmasin
    if (!j.running) { aiWatch = null; if (rep && rep.id === id && document.getElementById('aiAllBox')) { await refreshReport(); const b2 = document.getElementById('aiAllProg'); if (b2) b2.innerHTML = `<div class="aiprog"><span>✔ <b>${j.graded}/${j.total}</b> javob AI tomonidan baholandi va saqlandi${j.failed ? ` · ${j.failed} tasi baholanmadi` : ''}.</span></div>`; } return; }
    await new Promise(r => setTimeout(r, 2000));
  }
  aiWatch = null;
}

// ---------- o'zgartirilgan baholar jurnali (administrator) ----------
async function renderGradeLog() {
  closeES(); ed = null;
  const r = await api('/api/grade-log');
  app.innerHTML = userBar() + `<div class="row"><button data-act="home">← Bosh sahifa</button><h1 class="grow" style="margin:0">O'zgartirilgan baholar</h1>${r.unseen ? `<button data-act="gradeLogSeen">✔ Hammasini ko'rildi deb belgilash (${r.unseen})</button>` : ''}</div><div style="height:14px"></div>
    <p class="mute">Ustoz avtomatik, AI yoki boshqa ustoz qo'ygan ballni o'zgartirganda shu yerga yoziladi. Birinchi marta baholash (ochiq javob) bu yerga kirmaydi.</p>
    <div class="card scroll">${r.items.length ? `<table><tr><th>Sana</th><th>Ustoz</th><th>Test</th><th>O'quvchi</th><th>Savol</th><th>Ball</th><th>Izoh</th><th></th></tr>
      ${r.items.map(x => `<tr class="${x.seen ? '' : 'newrow'}"><td style="white-space:nowrap">${fmtDate(x.at)}${x.seen ? '' : ' <span class="tag warn">yangi</span>'}</td><td>${esc(x.teacher)}</td><td>${esc(x.title)}</td><td>${esc(x.student)}</td>
        <td><b>${x.qNo}</b> <span class="mute">${esc(KINDS[x.kind] || '')}</span><div class="mute" style="font-size:13px">${esc(x.question)}</div></td>
        <td style="white-space:nowrap"><span class="mute">${CHG_FROM[x.oldStatus] || x.oldStatus}:</span> ${x.oldPoints} → <b>${x.newPoints}</b>${x.max != null ? ` <span class="mute">/ ${x.max}</span>` : ''}</td><td>${esc(x.feedback || '')}</td>
        <td><button data-act="report" data-id="${x.sessionId}">Hisobot</button></td></tr>`).join('')}</table>` : '<span class="mute">Hali o\'zgartirilgan baho yo\'q.</span>'}</div>`;
}

// ---------- testni ustozga biriktirish (administrator) ----------
function syncSel() { const n = document.querySelectorAll('.qsel:checked').length, bar = document.getElementById('assignBar'); if (bar) { bar.hidden = !n; document.getElementById('selCount').textContent = n; } }
app.addEventListener('change', e => { if (e.target.classList && e.target.classList.contains('qsel')) syncSel(); });
async function assignModal(ids) {
  let list; try { list = await api('/api/teachers'); } catch (e) { return alert(e.message); }
  const titles = ids.map(id => { const c = document.querySelector(`.qsel[data-id="${id}"]`); return c ? c.closest('.card').querySelector('h3').childNodes[0].textContent.trim() : ''; }).filter(Boolean);
  const ov = document.createElement('div'); ov.className = 'modal-ov';
  ov.innerHTML = `<div class="card modal" role="dialog"><h3>👤 Ustozga biriktirish</h3>
    <p class="mute">${ids.length === 1 ? `Test: <b>${esc(titles[0] || '')}</b>` : `<b>${ids.length} ta test</b> tanlandi${titles.length ? ':' : ''}`}</p>
    ${ids.length > 1 && titles.length ? `<div class="assignlist">${titles.map(t => `<div>• ${esc(t)}</div>`).join('')}</div>` : ''}
    <label>Ustoz</label><select id="asTeacher">${list.map(t => `<option value="${t.id}">${esc(t.name)} (${esc(t.login)})</option>`).join('')}<option value="0">Administrator</option></select>
    <p class="mute">Biriktirilgan ustoz testni o'z akkauntida ko'radi, tahrirlaydi va imtihon o'tkazadi; imtihon hisobotlari ham unda bo'ladi. Administrator hammasini ko'rib turadi.${me.mode === 'central' ? ' Sinfxona kompyuterlariga keyingi sinxronlashda yetib boradi.' : ''}</p>
    ${list.length ? '' : '<p class="err">Hali ustoz qo\'shilmagan — avval «Ustozlar» bo\'limida ustoz qo\'shing.</p>'}
    <div class="err" id="asErr"></div>
    <div class="row"><div class="grow"></div><button data-close>Bekor qilish</button><button class="pri" data-go ${list.length ? '' : 'disabled'}>Biriktirish</button></div></div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', async e => {
    if (e.target === ov || e.target.closest('[data-close]')) return ov.remove();
    const go = e.target.closest('[data-go]'); if (!go) return;
    go.disabled = true;
    try { await api('/api/quizzes/assign', { ids, teacherId: Number(ov.querySelector('#asTeacher').value) }); ov.remove(); home(); }
    catch (er) { ov.querySelector('#asErr').textContent = er.message; go.disabled = false; }
  });
}

// ---------- bosh sahifa ----------
// bosh sahifa: testlar fan papkalarida. folder: '' — papkalar ro'yxati, '_' — fani tanlanmaganlar, aks holda fan kodi (brauzerda eslab qolinadi)
let folder = (() => { try { return localStorage.getItem('qFolder') || ''; } catch (e) { return ''; } })(), qSearch = '';
const FOLDER_ICON = { matematika: '📐', informatika: '💻', ingliz: '🔤', onatili: '📖', boshqa: '📚', _: '🗂' };
const folderOf = q => SUBJ_SHORT[q.subject] ? q.subject : '_';
const folderName = f => f === '_' ? 'Fani tanlanmagan' : SUBJ_SHORT[f];
const inFolder = qz => qz.filter(q => folderOf(q) === folder);
// oylar: papka ichida testlar oy bo'yicha ajratiladi. oySel: null — hali tanlanmagan (eng yangi oy), '' — hammasi
const OY_NOM = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
const oyNom = o => /^\d{4}-\d\d$/.test(o || '') ? OY_NOM[Number(o.slice(5)) - 1] + ' ' + o.slice(0, 4) : '';
const hozirOy = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
let oySel = null, oyHome = ''; // oyHome — bosh sahifadagi (hamma papkalar uchun) oy
const oyList = qz => [...new Set(qz.map(q => q.oy).filter(Boolean))].sort().reverse();
const inOy = qz => oySel ? qz.filter(q => q.oy === oySel) : qz;
const oyTabs = (qz, sel = oySel) => { const l = oyList(qz); return l.length ? `<div class="davrtabs oytabs">${[...l, ''].map(o => `<button class="${o === sel ? 'on' : ''}" data-act="pickOy" data-o="${o}">${o ? oyNom(o) : 'Hammasi'} <span>${o ? qz.filter(q => q.oy === o).length : qz.length}</span></button>`).join('')}</div>` : ''; };
function oyOptions(cur) { // tahrirlashda: o'quv yili oylari + testning hozirgi oyi
  const h = hozirOy(), y = Number(h.slice(0, 4)) - (Number(h.slice(5)) < 8 ? 1 : 0), l = Array.from({ length: 12 }, (_, i) => { const m = 8 + i; return (y + Math.floor(m / 12)) + '-' + String(m % 12 + 1).padStart(2, '0'); });
  if (cur && !l.includes(cur)) l.unshift(cur);
  return l.map(o => `<option value="${o}" ${o === cur ? 'selected' : ''}>${oyNom(o)}</option>`).join('');
}
// asosiy fanlar papkasi test bo'lmasa ham ko'rinadi (administratorga — hammasi, ustozga — o'z fani)
const MAIN_SUBJ = ['matematika', 'informatika', 'ingliz', 'onatili'];
const folderList = qz => [...Object.keys(SUBJ_SHORT), '_'].filter(f => qz.some(q => folderOf(q) === f) || (me.role === 'admin' ? MAIN_SUBJ.includes(f) : me.subject === f));
const newSubj = () => (folder && folder !== '_' ? folder : '') || (me && me.subject) || ''; // yangi test ochiq turgan papka faniga tushadi
function folderGrid(qz) {
  const list = folderList(qz); if (oyHome) qz = qz.filter(q => q.oy === oyHome);
  return `<div class="folders">${list.map(f => `<button class="folder" data-act="openFolder" data-f="${f}"><span class="ficon">${FOLDER_ICON[f]}</span><b>${folderName(f)}</b><span class="mute">${qz.filter(q => folderOf(q) === f).length} ta test</span></button>`).join('')}</div>`;
}
const searchQ = qz => { const t = qSearch.trim().toLowerCase(); return t ? qz.filter(q => q.title.toLowerCase().includes(t)) : qz; };
function quizCards(list) {
  const admin = me.role === 'admin', canAssign = admin, l = searchQ(list);
  if (!l.length) return '<div class="card mute">' + (list.length ? "Qidiruv bo'yicha test topilmadi." : "Bu papkada test yo'q.") + '</div>';
  return l.map(q => `<div class="card row qcardrow">${canAssign && !q.central ? `<input type="checkbox" class="qsel" data-id="${q.id}" title="Belgilash (bir nechta testni birdan biriktirish uchun)">` : ''}<div class="grow"><h3>${wbr(q.title)}${ownerTag(q)}${q.subject && SUBJ_SHORT[q.subject] ? ` <span class="tag subj">${SUBJ_SHORT[q.subject]}</span>` : ''}${q.oy && (!oySel || qSearch.trim()) ? ` <span class="tag davr">🗓 ${oyNom(q.oy)}</span>` : ''}${q.central ? ' <span class="tag central" title="Markaziy serverdan olingan — markazda tahrirlanadi">🔗 Markazdan</span>' : ''}</h3><span class="mute">${q.questions} ta savol${q.slides ? ', ' + q.slides + ' ta slayd' : ''}</span> ${auditTag(q)}</div>
        <button class="pri" data-act="start" data-id="${q.id}">Jonli dars</button><button class="pri" data-act="startExam" data-id="${q.id}" ${q.questions ? '' : 'disabled'}>Imtihon</button>${me.mode === 'central' ? `<button class="pri online" data-act="startTask" data-id="${q.id}" ${q.questions ? '' : 'disabled'} title="Havola yaratish: o'quvchilar istalgan qurilmadan, o'zlariga qulay vaqtda topshiradi">🌐 Online</button>` : ''}
        <a class="btn" href="/?preview=${q.id}" target="_blank" rel="noopener" title="Testni boshlamasdan o'quvchi ko'rinishida ko'rish">👁 Ko'rish</a>
        ${q.central ? '' : `${auditBtn(q)}${canAssign ? `<button data-act="assignOne" data-id="${q.id}" title="Testni ustozga biriktirish">👤 Biriktirish</button>` : ''}<button data-act="edit" data-id="${q.id}">Tahrirlash</button>${q.mine || admin ? `<button class="danger" data-act="del" data-id="${q.id}">O'chirish</button>` : ''}`}</div>`).join('');
}
// ---------- imtihondan oldin: kalitni tekshirish ----------
const auditBad = a => a ? a.left + a.issue : 0;
const auditTag = q => !q.audit || !q.questions ? '' : q.audit.issue ? `<span class="tag warn">⚠ ${q.audit.issue} ta savol kalitini ko'ring</span>` : q.audit.left ? `<span class="tag">🛡 kalit tekshirilmagan: ${q.audit.left}/${q.audit.total}</span>` : '<span class="tag ok">🛡 Kalit tekshirilgan</span>';
const auditBtn = (q, c = '') => q.audit && q.questions ? `<button class="${c}" data-act="audit" data-id="${q.id}" title="Imtihondan oldin: AI savollarni kalitsiz yechib, kalit bilan solishtiradi">🛡 Kalitni tekshirish</button>` : '';
function auditWarn(id) { // tekshirilmagan kalit bilan imtihon ochilishidan oldin ogohlantirish
  const q = [...lastQuizzes, ...lastBanks].find(x => x.id === Number(id)), a = q && q.audit; if (!auditBad(a)) return true;
  return confirm(`⚠ Bu testning kaliti to'liq tasdiqlanmagan:\n${a.left ? `• ${a.left} ta savol tekshirilmagan\n` : ''}${a.issue ? `• ${a.issue} ta savol qaroringizni kutmoqda\n` : ''}\nAvval "🛡 Kalitni tekshirish" ni o'tkazish tavsiya etiladi. Baribir davom etilsinmi?`);
}
let auditId = 0;
async function renderAudit(id, quiet) {
  const a = await api(`/api/quizzes/${id}/audit`); if (quiet && (auditId !== id || !document.getElementById('auditBox'))) return; auditId = id; closeES();
  const y = window.scrollY, safe = a.ok === a.total;
  app.innerHTML = userBar() + `<div id="auditBox"><div class="row"><button data-act="home">← Orqaga</button><h1 class="grow" style="margin:0">🛡 Kalitni tekshirish</h1>${a.running ? '' : a.left ? `<button class="pri" data-act="auditRun" data-id="${id}">✨ ${a.left === a.total ? 'Tekshirishni boshlash' : `Qolgan ${a.left} tasini tekshirish`}</button>` : ''}</div>
    <div class="card"><b>${esc(a.title)}</b><p class="mute">AI har bir savolni kalitni ko'rmasdan yechadi, dastur natijani kalit bilan solishtiradi. Farq chiqqan savollar pastda turadi — kalitni faqat siz o'zgartirasiz.</p>
      <div class="row"><span class="tag ok">✔ tasdiqlangan: ${a.ok}</span>${a.issue ? `<span class="tag warn">⚠ qaror kerak: ${a.issue}</span>` : ''}${a.left ? `<span class="tag">tekshirilmagan: ${a.left}</span>` : ''}${a.running ? `<b>AI tekshirmoqda… ${a.done}/${a.jobTotal}</b>` : ''}</div>
      ${a.error ? `<div class="err">${esc(a.error)}</div>` : ''}${safe ? '<p>Hamma savolning kaliti tasdiqlangan — test imtihonga tayyor.</p>' : ''}</div>
    ${a.items.map(x => `<div class="card" data-h="${x.h}"><div class="row"><span class="tag">${x.no}-savol</span>${x.state === 'manual' ? '<span class="tag">qo\'lda tekshiriladi</span>' : '<span class="tag warn">farq bor</span>'}</div>
      <div class="krq">${esc(x.text)}</div>${x.options ? `<div class="mute">${x.options.map((o, j) => `${String.fromCharCode(65 + j)}) ${esc(o)}`).join(' &nbsp; ')}</div>` : ''}<div>Kalit: <b>${esc(x.key || '—')}</b></div>
      <div class="krq">${esc(x.note)}</div>${x.sug.flatMap(g => g.add.map(t => `<label class="inl"><input type="checkbox" class="sugc" data-gap="${g.gap}" value="${esc(t)}"> «${esc(t)}»${x.kind === 'cloze' ? ` <span class="mute">(${g.gap + 1}-bo'sh joy)</span>` : ''}</label>`)).join(' ')}
      <div class="row" style="margin-top:8px">${x.sug.length ? `<button class="pri sm" data-act="auditAdd" data-id="${id}" data-h="${x.h}">+ Belgilanganlarni kalitga qo'shish</button>` : ''}<button class="sm" data-act="auditOk" data-id="${id}" data-h="${x.h}">✔ Kalit to'g'ri, o'zgartirilmasin</button><button class="sm" data-act="edit" data-id="${id}">✎ Testni tahrirlash</button></div></div>`).join('')}</div>`;
  window.scrollTo(0, quiet ? y : 0);
  if (a.running) setTimeout(() => { if (auditId === id && document.getElementById('auditBox')) renderAudit(id, true).catch(() => { }); }, 3000);
}
// ---------- test bazasi: fan + sinf, 100 tacha savol, har bir o'quvchiga tasodifiy to'plam ----------
let lastQuizzes = [], lastBanks = [];
const BANK_GOAL = 100;
const gradeName = g => g ? g + '-sinf' : 'sinf tanlanmagan';
let bankSub = '', bankGr = ''; // test bazasi filtri: fan va sinf ('' — hammasi)
function bankTabs(all) {
  const subs = folderList(all), ofSub = all.filter(b => !bankSub || folderOf(b) === bankSub), grs = [...new Set(ofSub.map(b => b.grade || '-'))].sort((a, b) => (Number(a) || 99) - (Number(b) || 99));
  const tab = (k, v, cur, t, n) => `<button class="${v === cur ? 'on' : ''}" data-act="pickBank" data-k="${k}" data-v="${v}">${t} <span>${n}</span></button>`;
  return (!folder && subs.length > 1 ? `<div class="davrtabs banktabs">${tab('s', '', bankSub, 'Barcha fanlar', all.length)}${subs.map(f => tab('s', f, bankSub, FOLDER_ICON[f] + ' ' + folderName(f), all.filter(b => folderOf(b) === f).length)).join('')}</div>` : '')
    + (grs.length > 1 ? `<div class="davrtabs banktabs">${tab('g', '', bankGr, 'Barcha sinflar', ofSub.length)}${grs.map(g => tab('g', g, bankGr, g === '-' ? 'Sinfsiz' : g + '-sinf', ofSub.filter(b => (b.grade || '-') === g).length)).join('')}</div>` : '');
}
function bankSection(all) { // papka ichida — faqat shu fan bazalari
  if (folder) { all = all.filter(b => folderOf(b) === folder); bankSub = ''; if (folder === '_' && !all.length) return ''; }
  if (bankSub && !folderList(all).includes(bankSub)) bankSub = '';
  if (bankGr && !all.some(b => (b.grade || '-') === bankGr && (!bankSub || folderOf(b) === bankSub))) bankGr = '';
  const banks = all.filter(b => (!bankSub || folderOf(b) === bankSub) && (!bankGr || (b.grade || '-') === bankGr));
  const admin = me.role === 'admin', subs = [...Object.keys(SUBJ_SHORT), '_'].filter(f => banks.some(b => folderOf(b) === f));
  return `<div class="row" style="margin:4px 0 10px"><h2 class="grow" style="margin:0">📚 Test bazasi</h2><button data-act="newBank">+ Yangi baza</button></div>
    ${all.length ? bankTabs(all) : ''}${all.length && !banks.length ? '<div class="card mute">Bu fanda hali baza yo\'q.</div>' : ''}
    ${all.length ? '' : `<div class="card mute">Baza — bitta sinf va fan uchun ${BANK_GOAL} ta savol. Imtihon boshlanganda har bir o'quvchiga shu bazadan 25 ta tasodifiy savol tushadi. "+ Yangi baza" dan boshlang.</div>`}
    ${subs.map(f => `<div class="banksub">${FOLDER_ICON[f]} <b>${folderName(f)}</b></div><div class="tbanks">${banks.filter(b => folderOf(b) === f).sort((a, b) => (Number(a.grade) || 99) - (Number(b.grade) || 99)).map(b => `<div class="card tbank">
      <div class="row"><span class="bgrade">${esc(gradeName(b.grade))}</span><div class="grow"></div>${b.central ? '<span class="tag central" title="Markaziy serverdan olingan — markazda to\'ldiriladi">🔗 Markazdan</span>' : ''}</div>
      <div class="bname">${wbr(b.title)}${ownerTag(b)}</div>
      ${bar(Math.min(b.questions, BANK_GOAL), BANK_GOAL, b.questions >= BANK_GOAL ? 'ok' : '')}
      <div class="mute">Bazada <b>${b.questions}</b> ta savol${b.questions < BANK_GOAL ? ` (yana ${BANK_GOAL - b.questions} ta qo'shish mumkin)` : ''} · har bir o'quvchiga <b>${Math.min(b.draw, b.questions || b.draw)}</b> ta</div>
      ${b.questions && b.questions <= b.draw ? `<div class="warntxt">Savollar yetarli emas: hammaga bir xil ${b.questions} ta savol tushadi.</div>` : ''}
      <div>${auditTag(b)}</div>
      <div class="row bbtns"><button class="pri" data-act="startExam" data-id="${b.id}" data-draw="${Math.min(b.draw, b.questions)}" ${b.questions ? '' : 'disabled'}>Imtihon</button><button data-act="start" data-id="${b.id}" ${b.questions ? '' : 'disabled'} title="Jonli darsda hamma bir xil savolni ko'radi: bazadan ${b.draw} tasi tasodifiy tanlanadi">Jonli dars</button>${me.mode === 'central' ? `<button data-act="startTask" data-id="${b.id}" ${b.questions ? '' : 'disabled'}>🌐 Online</button>` : ''}</div>
      <div class="row bbtns small">${b.central ? '' : `${auditBtn(b, 'sm')}<button class="sm" data-act="bankImport" data-id="${b.id}">↑ Excel'dan savol qo'shish</button><button class="sm" data-act="edit" data-id="${b.id}">Tahrirlash</button>`}${b.questions ? `<a class="btn sm" href="/?preview=${b.id}" target="_blank" rel="noopener">👁 Ko'rish</a>` : ''}${!b.central && (b.mine || admin) ? `<button class="sm danger" data-act="del" data-id="${b.id}">O'chirish</button>` : ''}</div></div>`).join('')}</div>`).join('')}`;
}
function bankModal() {
  const ov = document.createElement('div'); ov.className = 'modal-ov'; const sj = bankSub && bankSub !== '_' ? bankSub : newSubj();
  const tests = () => lastQuizzes.filter(q => !ov.querySelector('#bSub').value || q.subject === ov.querySelector('#bSub').value || !q.subject);
  ov.innerHTML = `<div class="card modal" role="dialog"><h3>📚 Yangi test bazasi</h3>
    <div class="row" style="gap:12px;align-items:flex-start"><div class="grow"><label>Fan</label><select id="bSub"><option value="">— tanlang —</option>${Object.entries(SUBJ_SHORT).map(([v, t]) => `<option value="${v}" ${v === sj ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="grow"><label>Sinf</label><select id="bGr"><option value="">— tanlang —</option>${Array.from({ length: 11 }, (_, i) => `<option value="${i + 1}">${i + 1}-sinf</option>`).join('')}</select></div>
      <div class="grow"><label>Har bir o'quvchiga nechta</label><input type="number" id="bN" min="1" max="200" value="25"></div></div>
    <label>Nomi (ixtiyoriy — guruh yoki daraja uchun)</label><input type="text" id="bT" maxlength="100" placeholder="bo'sh qolsa: Informatika · 5-sinf · Test bazasi">
    <label>Excel / CSV fayllar (ixtiyoriy, bir nechta bo'lishi mumkin)</label><input type="file" id="bF" accept=".xlsx,.csv" multiple>
    <details style="margin-top:10px"><summary>Mavjud testlardagi savollarni ham qo'shish</summary><div id="bL" class="bpick"></div></details>
    <p class="mute">Bir xil savollar ikki marta kirmaydi. Savollarni keyin ham qo'shish, qo'lda yozish yoki AI bilan yaratish mumkin.</p>
    <div class="err" id="bE"></div><div class="row"><div class="grow"></div><button data-close>Bekor qilish</button><button class="pri" data-go>Yaratish</button></div></div>`;
  document.body.appendChild(ov);
  const fill = () => { ov.querySelector('#bL').innerHTML = tests().map(q => `<label class="inl"><input type="checkbox" value="${q.id}"> ${esc(q.title)} <span class="mute">(${q.questions})</span></label>`).join('') || '<span class="mute">Bu fanda test yo\'q.</span>'; };
  fill(); ov.querySelector('#bSub').onchange = fill;
  ov.addEventListener('click', async e => {
    if (e.target === ov || e.target.closest('[data-close]')) return ov.remove();
    const go = e.target.closest('[data-go]'); if (!go) return; const err = ov.querySelector('#bE'); go.disabled = true; err.textContent = '';
    try {
      const r = await api('/api/banks', { subject: ov.querySelector('#bSub').value, grade: ov.querySelector('#bGr').value, draw: ov.querySelector('#bN').value, title: ov.querySelector('#bT').value, from: [...ov.querySelectorAll('#bL input:checked')].map(c => Number(c.value)) });
      const files = [...ov.querySelector('#bF').files]; ov.remove();
      if (files.length) await bankAdd(r.id, files); home();
    } catch (er) { err.textContent = er.message; go.disabled = false; }
  });
}
async function bankAdd(id, files) { // bazaga Excel/CSV fayllardan savol qo'shish
  const lines = []; let count = 0;
  for (const f of files) {
    try { const r = await fetch('/api/import?bank=' + id, { method: 'POST', body: f }), j = await r.json(); if (!r.ok) throw new Error(j.error || 'Xatolik'); count = j.count; lines.push(`${f.name}: ${j.added} ta qo'shildi${j.skipped ? `, ${j.skipped} tasi takror — tashlab ketildi` : ''}${j.types ? ` (faylda: ${j.types})` : ''}`); }
    catch (e) { lines.push(`${f.name}: XATO — ${e.message}`); }
  }
  alert(lines.join('\n') + (count ? `\n\nBazada jami: ${count} ta savol` : ''));
}
const davrTabs = () => { const l = davrList(); return lastSessions.length ? `<div class="davrtabs">${[...l, ''].map(d => `<button class="${d === davrSel ? 'on' : ''}" data-act="pickDavr" data-d="${esc(d)}">${d ? esc(d) : 'Hammasi'} <span>${d ? lastSessions.filter(s => s.davr === d).length : lastSessions.length}</span></button>`).join('')}</div>` : ''; };
let fanSel = ''; // hisobotlar ro'yxati: fan bo'yicha filtr ('' — hammasi)
const fanTabs = () => { const ds = davrSel ? lastSessions.filter(s => s.davr === davrSel) : lastSessions, l = Object.keys(SUBJ_SHORT).filter(f => ds.some(s => (s.subject || 'boshqa') === f));
  return l.length > 1 || fanSel ? `<div class="davrtabs fantabs">${['', ...l].map(f => `<button class="${f === fanSel ? 'on' : ''}" data-act="pickFan" data-f="${f}">${f ? SUBJ_SHORT[f] : 'Barcha fanlar'} <span>${f ? ds.filter(s => (s.subject || 'boshqa') === f).length : ds.length}</span></button>`).join('')}</div>` : ''; };
async function home() {
  closeES();
  const [allQ, ss, info, lv, who] = await Promise.all([api('/api/quizzes'), api('/api/sessions'), api('/api/info'), api('/api/live'), api('/api/me')]);
  lastSessions = ss; curDavr = info.davr || curDavr; if (davrSel === null) davrSel = curDavr;
  addresses = info.addresses; me = who;
  document.body.classList.toggle('linked', me.mode === 'local');
  const sy = await api('/api/sync/status').catch(() => null);
  const gl = me.role === 'admin' && me.mode !== 'local' ? await api('/api/grade-log?count=1').catch(() => null) : null;
  const admin = me.role === 'admin', canAssign = admin, showOwner = admin || !!me.subject;
  const qz = allQ.filter(q => !q.bank), banks = allQ.filter(q => q.bank); lastQuizzes = qz; lastBanks = banks;
  if (folder && !folderList(qz).includes(folder)) folder = ''; // papka bo'shab qolgan
  if (oyHome && !qz.some(q => q.oy === oyHome)) oyHome = '';
  const fq = folder ? inFolder(qz) : []; if (oySel === null || (oySel && folder && !fq.some(q => q.oy === oySel))) oySel = folder ? oyList(fq)[0] || '' : null;
  const shown = (davrSel ? ss.filter(s => s.davr === davrSel) : ss).filter(s => !fanSel || (s.subject || 'boshqa') === fanSel);
  app.innerHTML = userBar() + `<div class="layout">
    <aside class="side">
      <button class="pri block" data-act="newQuiz">+ Yangi test</button>
      <button class="block" data-act="newBank">📚 Yangi test bazasi</button>
      <div class="side-label">AI bilan yaratish</div>
      <button class="block" data-act="aiTopic">✨ Mavzudan savol</button>
      <button class="block" data-act="aiPdfQ">✨ PDF'dan savol</button>
      <div class="side-label">Import</div>
      <button class="block" data-act="importPdf">📄 PDF'dan slayd</button>
      <button class="block" data-act="importFile">↑ Excel / CSV</button>
      <a class="block btn" href="/api/import/template">↓ Namuna shablon</a>
    </aside>
    <main class="main">
      <div class="err" id="err"></div>
      ${gl && gl.unseen ? `<div class="card row chgnote"><span>📝 <b>${gl.unseen} ta yangi o'zgartirilgan baho.</b> Ustozlar avtomatik yoki AI qo'ygan ballarni o'zgartirdi.</span><div class="grow"></div><button class="pri" data-act="gradeLog">Ko'rish</button></div>` : ''}
      ${syncCard(sy)}
      <div class="card"><span class="mute">O'quvchilar brauzerda shu manzilni ochadi:</span> <b>${addresses.length ? addresses.map(esc).join(' &nbsp;yoki&nbsp; ') : 'tarmoq ulanishi topilmadi'}</b></div>
      ${lv.map(l => `<div class="card row livecard"><span class="tag ok">${l.closesAt ? '🌐 Online topshiriq' : 'Faol ' + (l.mode === 'exam' ? 'imtihon' : 'dars')}</span><div class="grow"><b>${esc(l.title)}</b>${ownerTag(l)} \u2014 kod ${l.code}, ${l.count ? `<b>${l.count}</b> o'quvchi` : '<span class="warntxt">o\'quvchi qo\'shilmagan</span>'}${l.closesAt ? ` · yakunladi <b>${l.done}</b> <span class="mute">· ${fmtDate(l.closesAt)} gacha ochiq</span>` : l.started ? ` <span class="mute">· ${fmtDate(l.started)}</span>` : ''}</div><button class="pri" data-act="openLive" data-code="${l.code}">Davom etish</button>${l.mine || me.role === 'admin' ? `<button class="danger" data-act="endLive" data-code="${l.code}" data-n="${l.count}">⏹ Tugatish</button>` : ''}</div>`).join('')}
      ${folder ? '' : bankSection(banks)}
      ${!folder ? `<h2 style="margin:4px 0 10px">Testlar</h2>${qz.length || me.role === 'admin' || me.subject ? oyTabs(qz, oyHome) + folderGrid(qz) : `<div class="card mute">Hali test yo'q. Chapdagi "+ Yangi test" yoki "AI bilan yaratish" dan boshlang.</div>`}`
        : `<div class="row folderhead"><button data-act="openFolder" data-f="">← Papkalar</button><h2 style="margin:0" class="grow">${FOLDER_ICON[folder]} ${folderName(folder)} <span class="mute" style="font-size:16px;font-weight:500">· ${fq.length} ta test</span></h2>${fq.length > 5 ? `<input type="search" id="qSearch" placeholder="🔍 Qidirish (masalan: 7-sinf, Variant A)" value="${esc(qSearch)}" style="max-width:300px">` : ''}</div>`}
      ${folder ? bankSection(banks) + '<h2 style="margin:14px 0 10px">Testlar</h2>' : ''}
      ${folder && canAssign ? `<div class="assignbar row" id="assignBar" hidden><b id="selCount">0</b><span>ta test tanlandi</span><div class="grow"></div><button data-act="selAll">Hammasini tanlash</button><button data-act="selNone">Bekor qilish</button><button class="pri" data-act="assignSel">👤 Ustozga biriktirish</button></div>` : ''}
      ${folder ? oyTabs(fq) : ''}
      <div id="qList">${folder ? quizCards(qSearch.trim() ? fq : inOy(fq)) : ''}</div>
      <div class="row"><h2 class="grow">O'tkazilgan sessiyalar</h2>${admin && me.mode !== 'local' ? `<button data-act="setDavr" title="Yangi imtihonlar qaysi davr nomi bilan saqlanadi">🗓 Joriy davr: ${esc(curDavr)}</button><button data-act="natijaModal" title="Kod bilan ochiladigan umumiy natijalar sahifasi (dashboard)">📊 Natijalar sahifasi</button>` : ''}${ss.length ? '<button data-act="zipModal" title="Yo&#39;nalish bo&#39;yicha hisobotlarni bitta zip faylda yuklab olish">📦 Zip yuklab olish</button>' : ''}${me.mode === 'local' && ss.some(s => !s.synced) ? `<span class="warntxt">${ss.filter(s => !s.synced).length} ta natija markazga yetib bormagan</span><button class="pri" data-act="sendAll">📤 Hammasini markazga yuborish</button>` : ''}</div>
      ${davrTabs()}${fanTabs()}
      <div class="card tablewrap">${shown.length ? `<table class="sesstbl"><tr><th>Test${showOwner || me.mode === 'central' ? ' <span class="thsub">· ' + [showOwner ? 'ustoz' : '', me.mode === 'central' ? 'qayerdan' : ''].filter(Boolean).join(', ') + '</span>' : ''}</th><th class="cw-when">Sana</th><th class="c cw-n">O'quvchilar</th>${me.mode === 'local' ? '<th class="cw-sync">Markazga</th>' : ''}<th class="cw-act"></th></tr>${shown.map(s => `<tr><td class="sname">${wbr(s.title)} ${davrTag(s.davr)}${finalTag(s)}${s.aiRunning ? ' <span class="tag aitag">✨ AI baholamoqda</span>' : s.aiQueued ? ' <span class="tag aitag">✨ AI navbatda</span>' : s.pending && me.mode !== 'local' ? ` <span class="tag warn">⏳ ${s.pending} ta baholanmagan</span>` : ''}${showOwner || me.mode === 'central' ? `<div class="tmeta">${showOwner ? esc(s.owner) : ''}${showOwner && me.mode === 'central' ? ' · ' : ''}${me.mode === 'central' ? (s.device ? `<span class="tag">${esc(s.device)}</span>` : 'shu server') : ''}</div>` : ''}</td><td class="when">${fmtDate(s.started_at)}</td><td class="c">${s.count}</td>${me.mode === 'local' ? `<td>${syncCell(s)}</td>` : ''}
        <td style="text-align:right;white-space:nowrap"><button data-act="report" data-id="${s.id}">Hisobot</button> ${s.mine || admin ? `<button class="danger" data-act="delSession" data-id="${s.id}" data-title="${esc(s.title)}" title="Hisobotni o'chirish">O'chirish</button>` : ''}</td></tr>`).join('')}</table>` : `<span class="mute">${ss.length ? `«${esc(davrSel)}» bo'yicha hali sessiya o'tkazilmagan. Oldingi natijalar yuqoridagi davr tugmalarida.` : "Hali sessiya o'tkazilmagan."}</span>`}</div>
    </main>
  </div>`;
}
const newQ = () => setKind({ type: 'question', text: '', options: ['', '', '', ''], correct: [], time: 30, points: 100 }, 'choice');
const DEF_TIME = { words: 90, cloze: 90, fix: 75, finderr: 45, solve: 180, open: 600, code: 900 };
const DEF_TEXT = { words: "So'zlarni to'g'ri tartibda qo'yib, gap tuzing.", cloze: "Bo'sh joylarni to'ldiring.", fix: "Xatoni toping va to'g'irlang.", finderr: "Jumladagi xato so'zni toping.", code: '' };
function setKind(it, k) { // savol turini almashtiradi va kerakli maydonlarni tayyorlaydi
  const wasTf = it.kind === 'tf', prev = it.kind;
  it.kind = k;
  if (k === 'tf') { it.options = ["To'g'ri", "Noto'g'ri"]; it.correct = [(it.correct || [])[0] === 1 ? 1 : 0]; }
  else if (wasTf || !it.options) { it.options = ['', '', '', '']; it.correct = []; }
  it.correct = it.correct || [];
  it.answers = it.answers && it.answers.length ? it.answers : [''];
  it.rights = it.rights || [];
  while (it.rights.length < it.options.length) it.rights.push('');
  if (prev !== k && DEF_TIME[k] && (!it.time || it.time == 30 || DEF_TIME[prev] == it.time)) it.time = DEF_TIME[k]; // uzun topshiriqlarga ko'proq vaqt
  if (prev !== k && !DEF_TIME[k] && DEF_TIME[prev] == it.time) it.time = 30;
  if (prev !== k && DEF_TEXT[k] && !String(it.text || '').trim()) it.text = DEF_TEXT[k];
  if (k === 'cloze') { it.cloze = it.cloze || ''; if (it.bankText === undefined) it.bankText = (it.bank || []).join('; '); }
  if (k === 'words') { if (it.sentence === undefined || it.sentence === null) it.sentence = it.words ? it.words.join(' ') + (it.end || '') : ''; if (Array.isArray(it.tiles)) it.tiles = it.tiles.join(' / '); it.tiles = it.tiles || ''; }
  if (k === 'fix') it.wrong = it.wrong || '';
  if (k === 'finderr') { it.sentence = it.sentence || ''; it.errors = it.errors || []; }
  if (k === 'solve') { it.tol = it.tol ?? ''; it.work = !!it.work; }
  if (k === 'open') it.sample = it.sample || '';
  if (k === 'code') { it.lang = it.lang || 'python'; it.starter = it.starter || ''; it.sample = it.sample || ''; }
  return it;
}
const imgRow = (it, i) => `<div class="imgrow">${it.image ? `<img class="qimg thumb" src="${it.image}"><button data-act="rmImg" data-i="${i}">Rasmni o'chirish</button>` : `<button data-act="addImg" data-i="${i}">🖼 Rasm qo'shish</button>`}</div>`;
const clozeGaps = src => (String(src || '').match(/\[\[[^\[\]]+?\]\]/g) || []).length;
const toks = s => String(s || '').split(/\s+/).filter(Boolean);
function edFields(it, i) {
  const k = kindOf(it), n = it.options.length, at = `data-i="${i}"`;
  const rm = j => n > 2 ? `<button data-act="rmOpt" ${at} data-o="${j}">×</button>` : '';
  const opt = (o, j, ph) => `<input type="text" ${at} data-o="${j}" data-f="option" value="${esc(o)}" placeholder="${ph}">`;
  const ansList = (ph, multiline) => it.answers.map((a, j) => `<div class="opt">${multiline
    ? `<textarea ${at} data-o="${j}" data-f="answer" class="${looksCodeEd(a) ? 'codeed' : ''}" rows="${Math.max(2, String(a).split('\n').length)}" spellcheck="false" placeholder="${ph}">${esc(a)}</textarea>`
    : `<input type="text" ${at} data-o="${j}" data-f="answer" value="${esc(a)}" placeholder="${ph}">`}${it.answers.length > 1 ? `<button data-act="rmAns" ${at} data-o="${j}">×</button>` : ''}</div>`).join('');
  let body = '', add = '';
  if (k === 'choice') {
    body = `<label>Variantlar (to'g'ri javob(lar)ni belgilang)</label>` + it.options.map((o, j) => `<div class="opt"><input type="checkbox" ${at} data-o="${j}" data-f="correct" ${it.correct.includes(j) ? 'checked' : ''}>${opt(o, j, (j + 1) + '-variant')}${rm(j)}</div>`).join('');
    if (n < 6) add = `<button data-act="addOpt" ${at}>+ Variant</button>`;
    add += `<label class="inl" style="margin-left:12px"><input type="checkbox" ${at} data-f="fixed" ${it.fixed ? 'checked' : ''}> Variantlarni aralashtirmaslik (a, b, c …)</label>`;
    if (it.tfng) add += ` <span class="tag">IELTS: ${esc(it.options.join(' / '))}</span>`;
    else add += `<label class="inl" style="margin-left:12px"><input type="checkbox" ${at} data-f="dd" ${it.dd ? 'checked' : ''}> Ochiladigan ro'yxatdan tanlash (matching)</label>`;
    if (it.correct.length > 1) add += `<label class="inl" style="margin-left:12px"><input type="checkbox" ${at} data-f="each" ${it.each ? 'checked' : ''}> Har bir to'g'ri variant — alohida ball (Choose ${it.correct.length === 2 ? 'TWO' : it.correct.length})</label>`;
  } else if (k === 'tf') {
    body = `<label>To'g'ri javob</label><div class="row">${["To'g'ri", "Noto'g'ri"].map((t, j) => `<label class="inl"><input type="radio" name="tf${i}" ${at} data-f="tf" value="${j}" ${it.correct[0] === j ? 'checked' : ''}> ${t}</label>`).join('')}</div>`;
  } else if (k === 'blank') {
    body = `<label>To'g'ri javob (bir nechta variant yozish mumkin)</label>` + ansList("To'g'ri javob")
      + `<div class="row" style="margin-top:8px"><label class="inl" style="margin:0">O'zak so'z (word formation, ixtiyoriy)</label><input type="text" ${at} data-f="root" value="${esc(it.root || '')}" placeholder="HAPPY" style="width:180px"></div>`
      + `<p class="mute">Katta-kichik harf farq qilmaydi. Sonlarda 0,5 va 0.5 bir xil hisoblanadi. Informatika uchun: savol matniga kodni <code>\`\`\`</code> orasida yozib, "natijasi nima?" deb so'rang.</p>`;
    if (it.answers.length < 6) add = `<button data-act="addAns" ${at}>+ Yana bir to'g'ri variant</button>`;
  } else if (k === 'math') {
    body = `<label>To'g'ri javob (formula)</label>` + it.answers.map((a, j) => `<div class="opt"><div class="mprev-sm grow">${a ? mathHtml(a) : '<span class="mute">formula kiritilmagan</span>'}</div>
      <button data-act="padAns" ${at} data-o="${j}">⌨ ${a ? 'Tahrirlash' : 'Kiritish'}</button>${it.answers.length > 1 ? `<button data-act="rmAns" ${at} data-o="${j}">×</button>` : ''}</div>`).join('')
      + `<p class="mute">O'quvchi formulani maxsus klaviatura bilan kiritadi. Bir xil qiymatli javoblar (0,5 va 1/2) to'g'ri sanaladi; har xil yozilishi mumkin bo'lgan ifodalar uchun variantlarni alohida qo'shing.</p>`;
    if (it.answers.length < 6) add = `<button data-act="addAns" ${at}>+ Yana bir to'g'ri javob</button>`;
  } else if (k === 'solve') {
    body = `<label>Yakuniy javob (bir nechta to'g'ri ko'rinish yozish mumkin)</label>` + ansList('Masalan: 12.56')
      + `<div class="row" style="margin-top:8px"><label class="inl" style="margin:0">Aniqlik (±)</label><input type="text" ${at} data-f="tol" value="${esc(it.tol ?? '')}" placeholder="0" style="width:110px">
        <label class="inl" style="margin:0"><input type="checkbox" ${at} data-f="work" ${it.work ? 'checked' : ''}> Yechim yo'lini yozish majburiy</label></div>
        <p class="mute">Javob son bo'lsa, aniqlik oralig'idagi javoblar to'g'ri sanaladi (masalan, 12.56 ± 0.05 → 12.51–12.61). Yechim yo'li hisobotda ko'rinadi.</p>`;
    if (it.answers.length < 6) add = `<button data-act="addAns" ${at}>+ Yana bir to'g'ri javob</button>`;
  } else if (k === 'cloze') {
    const g = clozeGaps(it.cloze);
    body = `<label>Matn (bo'sh joylar [[ ]] ichida) — <span class="${g ? '' : 'err'}">${g} ta bo'sh joy</span></label>
      <textarea ${at} data-f="cloze" class="${looksCodeEd(it.cloze) ? 'codeed' : ''}" style="min-height:110px" spellcheck="false" placeholder="I [[went]] to school yesterday. She [[*is|are|am]] my sister.">${esc(it.cloze)}</textarea>
      <p class="mute"><b>[[went]]</b> — o'quvchi yozadi; <b>[[is/'s]]</b> — bir nechta to'g'ri javob; <b>[[*is|are|am]]</b> — ro'yxatdan tanlaydi (* — to'g'ri). Kod ham yozish mumkin: <code>for i in [[range]](10):</code>. Har bir bo'sh joy uchun ball ulushi beriladi.</p>
      <label>Quti (Box) — so'zlar ; bilan (ixtiyoriy)</label><input type="text" ${at} data-f="bankText" value="${esc(it.bankText || '')}" placeholder="plus sign; pot; farmer; stickers; make a swing; fancy">
      <p class="mute">Quti to'ldirilsa, o'quvchi so'zlarni bo'sh joylarga <b>sudrab qo'yadi</b> (yozmaydi). Ortiqcha so'z qo'shish mumkin; [[...]] dagi javob qutida bo'lmasa, o'zi qo'shiladi.</p>
      <label>IELTS summary: A–G ro'yxati — so'zlar ; bilan (ixtiyoriy)</label><input type="text" ${at} data-f="choicesText" value="${esc(it.choicesText ?? (it.choices || []).join('; '))}" placeholder="reflectivity; ice melt; solar radiation; heat balance">
      <p class="mute">To'ldirilsa, o'quvchi har bir bo'sh joyda «Select A–G» ro'yxatidan tanlaydi. Bo'sh joyga harf ([[D]]) yoki so'z ([[heat balance]]) yozing.</p>
      <label class="inl"><input type="checkbox" ${at} data-f="num" ${it.num ? 'checked' : ''}> Har bir bo'sh joy — alohida savol raqami (IELTS)</label>`;
  } else if (k === 'words') {
    body = `<label>To'g'ri gap</label><input type="text" ${at} data-f="sentence" value="${esc(it.sentence)}" placeholder="She grows flowers in her garden.">
      <label>Aralash so'zlar (/ bilan, ixtiyoriy — bo'sh qolsa avtomatik aralashtiriladi)</label><input type="text" ${at} data-f="tiles" value="${esc(it.tiles)}" placeholder="in / her / grows / She / garden / flowers">
      <p class="mute">O'quvchi so'z bloklarini sudrab gap tuzadi; oxiridagi . ! ? alohida ko'rsatiladi. To'g'ri gap — to'liq ball, bitta so'z joyi xato — yarim ball.</p>`;
  } else if (k === 'fix') {
    body = `<label>Xato jumla yoki kod (o'quvchiga shu ko'rsatiladi)</label>
      <textarea ${at} data-f="wrong" class="${looksCodeEd(it.wrong) ? 'codeed' : ''}" rows="${Math.max(2, String(it.wrong).split('\n').length + 1)}" spellcheck="false" placeholder="She go to school every day.">${esc(it.wrong)}</textarea>
      <label>To'g'rilangan variant(lar)</label>` + ansList('She goes to school every day.', true)
      + `<p class="mute">Katta-kichik harf, oxirgi nuqta va tinish belgisi atrofidagi bo'shliqlar farq qilmaydi.</p>`;
    if (it.answers.length < 6) add = `<button data-act="addAns" ${at}>+ Yana bir to'g'ri variant</button>`;
  } else if (k === 'finderr') {
    const t = toks(it.sentence), err = new Set(it.errors);
    body = `<label>Jumla (xatosi bilan)</label><textarea ${at} data-f="sentence" rows="2" placeholder="Men kecha maktabga bordim va kitob o'qiyman.">${esc(it.sentence)}</textarea>
      <label>Xato so'z(lar)ni bosib belgilang</label>
      <div class="toks">${t.map((w, j) => `<button class="tok ${err.has(j) ? 'right' : ''}" data-act="toggleErr" ${at} data-o="${j}">${esc(w)}</button>`).join('') || '<span class="mute">Avval jumlani yozing</span>'}</div>`;
  } else if (k === 'open') {
    body = `<label>Namunaviy javob yoki baholash mezoni (o'quvchiga ko'rinmaydi)</label>
      <textarea ${at} data-f="sample" style="min-height:70px" placeholder="Masalan: 3 ta jumla, Present Simple to'g'ri ishlatilgan, imlo xatosiz">${esc(it.sample)}</textarea>
      <label class="inl" style="margin-top:8px"><input type="checkbox" ${at} data-f="optional" ${it.optional ? 'checked' : ''}> Javob majburiy emas (bo'sh qoldirish mumkin)</label>
      <p class="mute">Bu javob avtomatik tekshirilmaydi — hisobotda o'zingiz ball qo'yasiz yoki "AI bilan baholash" tugmasini bosasiz (mezon AI'ga beriladi). Ball 0 bo'lsa, baholash kerak emas.</p>`;
  } else if (k === 'code') {
    body = `<label>Dasturlash tili</label><select ${at} data-f="lang">${Object.entries(LANG_NAMES).map(([v, t]) => `<option value="${v}" ${v === it.lang ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <label>Boshlang'ich kod (ixtiyoriy — o'quvchi muharririda tayyor turadi)</label>
      <textarea ${at} data-f="starter" class="codeed" rows="${Math.max(3, String(it.starter).split('\n').length + 1)}" spellcheck="false" placeholder="def solve(n):&#10;    ">${esc(it.starter)}</textarea>
      <label>Namunaviy yechim / baholash mezoni (o'quvchiga ko'rinmaydi)</label>
      <textarea ${at} data-f="sample" class="codeed" rows="${Math.max(4, String(it.sample).split('\n').length + 1)}" spellcheck="false">${esc(it.sample)}</textarea>
      <p class="mute">Kod avtomatik ishga tushirilmaydi (xavfsizlik uchun). Hisobotda o'zingiz baholaysiz yoki AI namunaviy yechimga solishtirib baholaydi.</p>`;
  } else if (k === 'order') {
    body = `<label>Elementlarni to'g'ri tartibda yozing — o'quvchiga aralashtirib beriladi</label>` + it.options.map((o, j) => `<div class="opt"><b style="width:22px">${j + 1}</b>${opt(o, j, (j + 1) + '-element')}${rm(j)}</div>`).join('');
    if (n < 8) add = `<button data-act="addOpt" ${at}>+ Element</button>`;
  } else if (k === 'match') {
    body = `<label>Juftliklar — o'ng ustun o'quvchiga aralashtirib beriladi</label>` + it.options.map((o, j) => `<div class="opt">${opt(o, j, 'Chap')}<span>↔</span><input type="text" ${at} data-o="${j}" data-f="right" value="${esc(it.rights[j])}" placeholder="O'ng">${rm(j)}</div>`).join('');
    if (n < 8) add = `<button data-act="addOpt" ${at}>+ Juftlik</button>`;
  } else {
    body = `<label>Variantlar (to'g'ri javob yo'q, ball berilmaydi)</label>` + it.options.map((o, j) => `<div class="opt">${opt(o, j, (j + 1) + '-variant')}${rm(j)}</div>`).join('');
    if (n < 6) add = `<button data-act="addOpt" ${at}>+ Variant</button>`;
  }
  const maxT = ['open', 'code', 'solve'].includes(k) ? 3600 : 600;
  return `<label>Savol turi</label><select ${at} data-f="kind">${KIND_GROUPS.map(([g, ks]) => `<optgroup label="${g}">${ks.map(v => `<option value="${v}" ${v === k ? 'selected' : ''}>${KINDS[v]}</option>`).join('')}</optgroup>`).join('')}</select>
    <label>Bo'lim sarlavhasi / ko'rsatma (ixtiyoriy — savol ustida kichik shriftda)</label><textarea ${at} data-f="head" style="min-height:42px" placeholder="Grammar. Read and circle the correct answer.">${esc(it.head || '')}</textarea>
    <label>${k === 'code' ? 'Topshiriq' : k === 'solve' ? 'Masala sharti' : 'Savol matni'}</label><textarea ${at} data-f="text">${esc(it.text)}</textarea><div style="margin:4px 0 2px"><button data-act="padText" ${at}>⌨ Matnga formula</button></div>${imgRow(it, i)}${body}<label>Izoh (javoblar ochilganda chiqadi)</label><textarea ${at} data-f="explanation" style="min-height:46px">${esc(it.explanation || "")}</textarea>
    <div class="row">${add}<div class="grow"></div><span class="mute">Vaqt (s)</span><input type="number" style="width:90px" min="5" max="${maxT}" ${at} data-f="time" value="${it.time}">
      ${k === 'poll' ? '' : `<span class="mute">Ball</span><input type="number" style="width:90px" min="0" max="1000" ${at} data-f="points" value="${it.points}">`}</div>`;
}
const looksCodeEd = t => /\n/.test(String(t || '')) && /[{};=<>]|^\s{2,}\S/m.test(String(t || ''));
function renderEd() {
  let qn = 0;
  const tag = it => it.type === 'slide' ? '<span class="tag warn">Slayd</span>' : it.type === 'passage' ? "<span class=\"tag ok\">📖 O'qish matni</span>" : `<span class="tag">Savol ${++qn}</span> <span class="mute" style="font-size:13px">${KINDS[kindOf(it)] || ''}</span>`;
  app.innerHTML = `<div class="row"><button data-act="home">← Orqaga</button><h1 class="grow" style="margin:0">${ed.settings && ed.settings.bank ? 'Test bazasini tahrirlash' : ed.id ? 'Testni tahrirlash' : 'Yangi test'}</h1><button class="pri" data-act="save">Saqlash</button></div>
    <div class="err" id="err"></div>
    <div class="card"><div class="row" style="align-items:flex-end"><div class="grow"><label>Test nomi</label><input type="text" data-f="title" value="${esc(ed.title)}" placeholder="Masalan: Kasrlar — 5-sinf"></div>
      <div><label>Fan</label><select data-f="subject">${Object.entries(SUBJECTS).map(([v, t]) => `<option value="${v}" ${v === (ed.subject || '') ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      ${ed.settings && ed.settings.bank ? '' : `<div><label>Oy</label><select data-f="oy">${oyOptions((ed.settings && ed.settings.oy) || hozirOy())}</select></div>`}</div>
      ${ed.settings && ed.settings.bank ? `<div class="row bankset"><b>📚 Test bazasi</b><label class="inl">Sinf <select data-f="bankGrade"><option value="">—</option>${Array.from({ length: 11 }, (_, i) => `<option ${String(i + 1) === ed.settings.grade ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label><label class="inl">Har bir o'quvchiga <input type="number" data-f="bankDraw" min="1" max="200" value="${esc(ed.settings.draw)}" style="width:90px"> ta savol</label><span class="mute">bazada: ${ed.items.filter(x => x.type === 'question').length} ta</span></div>` : ''}
      ${(() => { const ch = ed.items.filter(x => x.type === 'question' && kindOf(x) === 'choice'); return ch.length ? `<label class="inl" style="margin-top:10px"><input type="checkbox" data-f="allFixed" ${ch.every(x => x.fixed) ? 'checked' : ''}> Barcha variantli savollarda variantlarni aralashtirmaslik — asl tartibda, a) b) c) harflari bilan (qog'oz testdagidek)</label>` : ''; })()}
      <label class="inl" style="margin-top:10px"><input type="checkbox" data-f="keepOrder" ${ed.settings && ed.settings.keepOrder ? 'checked' : ''}> Imtihonda savollar tartibini aralashtirmaslik — qog'oz testdagi tartibda</label>
      <p class="mute">Formula: ikki $ orasida — <code>$\\frac{1}{2}$</code> kasr, <code>$x^2$</code> daraja, <code>$\\sqrt{9}$</code> ildiz. Kod bloki: <code>\`\`\`python</code> … <code>\`\`\`</code> orasida.</p></div>
    ${ed.items.map((it, i) => `<div class="card"><div class="row" style="margin-bottom:6px">${tag(it)}<div class="grow"></div>
      <button data-act="up" data-i="${i}" ${i ? '' : 'disabled'}>↑</button><button data-act="down" data-i="${i}" ${i < ed.items.length - 1 ? '' : 'disabled'}>↓</button><button class="danger" data-act="rm" data-i="${i}">O'chirish</button></div>
      ${it.type === 'slide'
        ? `<label>Sarlavha</label><input type="text" data-i="${i}" data-f="title" value="${esc(it.title)}"><label>Matn</label><textarea data-i="${i}" data-f="text" style="min-height:120px">${esc(it.text)}</textarea>${imgRow(it, i)}`
        : it.type === 'passage'
          ? `<label>Sarlavha</label><input type="text" data-i="${i}" data-f="title" value="${esc(it.title)}" placeholder="Masalan: My Family"><label>Matn (reading)</label><textarea data-i="${i}" data-f="text" style="min-height:180px" placeholder="O'quvchilar o'qiydigan matn…">${esc(it.text)}</textarea>${imgRow(it, i)}
            <label>Nechta keyingi savolga tegishli</label><input type="number" min="0" max="100" data-i="${i}" data-f="count" value="${esc(it.count || '')}" placeholder="bo'sh — keyingi slayd yoki matngacha" style="max-width:320px">
            <p class="mute">Bu matn savollar paytida ekranning chap tomonida ko'rinib turadi (o'quvchida ham, ustoz ekranida ham). Jonli darsda avval matnning o'zi ko'rsatiladi.</p>`
          : edFields(it, i)}
    </div>`).join('')}
    <div class="row"><div class="addq"><button data-act="addQMenu" aria-haspopup="true">+ Savol ▾</button>
        <div class="addq-menu" hidden><button data-act="addQ">✍ Qo'lda yozish<span class="mute">Bo'sh savol qo'shiladi</span></button>
          <button data-act="aiAddQ">✨ AI bilan yaratish<span class="mute">Mavzu bo'yicha bir nechta savol</span></button></div></div>
      <button data-act="addP">+ O'qish matni</button><button data-act="addS">+ Slayd</button><div class="grow"></div><button class="pri" data-act="save">Saqlash</button></div>`;
}
// "+ Savol" menyusi: tashqariga bosilsa yoki Esc bosilsa yopiladi
const closeAddMenu = () => document.querySelectorAll('.addq-menu').forEach(m => { m.hidden = true; });
document.addEventListener('click', e => { if (!e.target.closest('.addq')) closeAddMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeAddMenu(); const m = document.getElementById('aiModal'); if (m) m.remove(); } });

// AI oynasi — uch holat: 'append' (tahrirlanayotgan testga qo'shish), 'new' (mavzudan yangi test), 'pdf' (PDF'dan yangi test)
const lastSubject = () => { try { return localStorage.getItem('aiSubject') || ''; } catch (e) { return ''; } };
const AI_NO_KEY = "AI kaliti sozlanmagan: config.json faylida geminiApiKey ni to'ldiring (aistudio.google.com, bepul) va start.bat ni qayta ishga tushiring.";
function openAiModal(mode = 'append', file = null) {
  const append = mode === 'append', pdf = mode === 'pdf';
  const ov = document.createElement('div');
  ov.id = 'aiModal'; ov.className = 'modal-ov';
  const qCount = append ? ed.items.filter(i => i.type === 'question' && String(i.text || '').trim()).length : 0;
  // test nomi faqat test bo'sh bo'lsa va fayl nomiga o'xshamasa olinadi ("dars-35-36-slayd" kabi nomni AI noto'g'ri tushunadi)
  const title = append ? String(ed.title || '').trim() : '', fileLike = /[-_]\d|\d[-_]|[-_].*[-_]|slayd|\.pdf$/i.test(title);
  const preTopic = qCount || fileLike ? '' : title, subj0 = append && ed.subject ? ed.subject : newSubj() || lastSubject();
  ov.innerHTML = `<div class="card modal" role="dialog" aria-labelledby="aiTitle">
    <h3 id="aiTitle">✨ ${append ? "AI bilan savol qo'shish" : pdf ? "PDF'dan AI bilan test" : 'AI bilan yangi test'}</h3>
    ${pdf ? `<p class="mute">Fayl: <b>${esc(file.name)}</b></p>` : ''}
    <label>Fan</label><select id="aiSubj">${Object.entries(SUBJECTS).map(([v, t]) => `<option value="${v}" ${v === subj0 ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <p class="mute" id="aiSubjHint"></p>
    ${pdf ? '' : `<label>Mavzu${qCount ? ' (ixtiyoriy)' : ''}</label><input type="text" id="aiTopic" maxlength="200" placeholder="${qCount ? "Bo'sh qolsa — testdagi savollar mavzusida davom etadi" : 'Masalan: Present Simple, A2'}" value="${esc(preTopic)}">`}
    <div class="row" style="align-items:flex-end">
      <div class="grow"><label>Nechta savol</label><input type="number" id="aiCount" min="1" max="30" value="${append ? 5 : 10}"></div>
      ${pdf ? '' : '<div class="grow"><label>Sinf / daraja (ixtiyoriy)</label><input type="text" id="aiGrade" maxlength="40" placeholder="10-sinf yoki B1"></div>'}
    </div>
    ${qCount ? `<p class="mute">Testdagi ${qCount} ta savol AI'ga ko'rsatiladi — u ularni takrorlamaydi.</p>` : ''}
    <p class="mute">${append ? "Savollar testning oxiriga qo'shiladi." : 'Yangi test yaratiladi.'} Tekshirib, kerak bo'lsa tahrirlang va <b>Saqlash</b>ni bosing. Internet kerak.</p>
    <div class="err" id="aiErr"></div>
    <div class="row"><div class="grow"></div><button data-close>Bekor qilish</button><button class="pri" data-go>Yaratish</button></div></div>`;
  document.body.appendChild(ov);
  const SUBJ_HINT = { matematika: "Masalalar (son javob), variantli savollar, formulali bo'sh joylar.", informatika: "Kod natijasi, kodni to'ldirish, xatoli kodni tuzatish, kod yozish, nazariya.",
    ingliz: "Reading (matn + savollar), gaps, correct the mistake, find the error, vocabulary, writing.", onatili: "Imlo (bo'sh joy), xato so'zni topish, jumlani to'g'irlash, grammatika, matn tahlili.", boshqa: 'Variantli, to\'g\'ri/noto\'g\'ri, qisqa javob.' };
  const sel = ov.querySelector('#aiSubj'), hint = ov.querySelector('#aiSubjHint'), topic = ov.querySelector('#aiTopic');
  const upd = () => { hint.textContent = 'Savol turlari: ' + (SUBJ_HINT[sel.value] || SUBJ_HINT.boshqa); }; upd(); sel.onchange = upd;
  (topic || sel).focus(); if (topic) topic.select();
  ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('[data-close]')) ov.remove(); });
  ov.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') ov.querySelector('[data-go]').click(); });
  ov.querySelector('[data-go]').onclick = async () => {
    const err = ov.querySelector('#aiErr'), t = topic ? topic.value.trim() : '', subject = sel.value;
    if (!pdf && !t && !qCount) { err.textContent = 'Mavzuni yozing'; return topic.focus(); }
    const count = Math.min(30, Math.max(1, parseInt(ov.querySelector('#aiCount').value) || 5)), grade = pdf ? '' : ov.querySelector('#aiGrade').value.trim();
    const st = await api('/api/ai/status').catch(() => ({ configured: false }));
    if (!st.configured) { err.textContent = AI_NO_KEY; return; }
    try { localStorage.setItem('aiSubject', subject); } catch (e) { }
    ov.remove();
    try {
      progress(pdf ? `AI PDF'ni o'qib ${count} ta savol yaratmoqda… (20–60 soniya)` : `AI ${count} ta savol yaratmoqda… (10–40 soniya)`);
      let r;
      if (pdf) r = await fetch(`/api/ai/pdf?count=${count}&subject=${subject}&title=${encodeURIComponent(file.name.replace(/\.pdf$/i, ''))}`, { method: 'POST', body: file });
      else r = await fetch('/api/ai/topic', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(append
        ? { topic: t, count, grade, subject, avoid: ed.items.filter(i => i.type === 'question').map(i => String(i.text || '').trim()).filter(Boolean), append: true }
        : { topic: t, count, grade, subject }) });
      const j = await r.json(); progressDone();
      if (!r.ok) throw new Error(j.error || 'Xatolik');
      if (!append) return openGenerated(j);
      if (!Array.isArray(j.items)) {
        // Server yangilanmagan (start.bat qayta ishga tushirilmagan): u savollarni alohida test qilib saqlab yuboradi.
        // Savollarni o'sha testdan olamiz va keraksiz testni o'chiramiz.
        if (!j.id) throw new Error("Server kutilmagan javob qaytardi. start.bat ni qayta ishga tushiring.");
        const tmp = await api('/api/quizzes/' + j.id);
        j.items = tmp.items; j.count = j.items.filter(i => i.type === 'question').length;
        await api('/api/quizzes/' + j.id, null, 'DELETE').catch(() => { });
      }
      // oxirgi savol bo'sh bo'lsa (masalan, yangi testdagi bo'sh shablon), uning o'rniga qo'yiladi
      const last = ed.items[ed.items.length - 1];
      if (last && last.type === 'question' && !String(last.text || '').trim() && !(last.options || []).some(o => String(o).trim())) ed.items.pop();
      const first = ed.items.length;
      j.items.forEach(it => ed.items.push(it.type === 'question' ? setKind(it, kindOf(it)) : it));
      if (!ed.title && t) ed.title = t;
      if (!ed.subject) ed.subject = subject;
      renderEd();
      const qn = j.items.filter(i => i.type === 'question').length, pn = j.items.length - qn;
      const el = document.getElementById('err'); if (el) el.textContent = `${qn} ta savol${pn ? ` va ${pn} ta o'qish matni` : ''} AI tomonidan qo'shildi (pastda). Tekshiring, kerak bo'lsa tahrirlang va Saqlash'ni bosing.`;
      const cards = app.querySelectorAll('.card'); const target = cards[first + 1]; // 0-karta — test nomi
      if (target) { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); target.classList.add('flash'); }
    } catch (e) { progressDone(); alert('AI xatosi: ' + e.message); }
  };
}
// muharrirga kirish: savol turlarini normallashtirib, "toza" holatni eslab qoladi
function enterEditor() { ed.items.forEach(it => { if (it.type === 'question') setKind(it, kindOf(it)); }); edClean = JSON.stringify(ed); renderEd(); }
const isDirty = () => !!ed && JSON.stringify(ed) !== edClean; // saqlanmagan o'zgarish bormi
window.addEventListener('beforeunload', e => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });
app.addEventListener('input', e => {
  const d = e.target.dataset;
  if (!ed || !d.f) return;
  if (d.i === undefined) {
    if (d.f === 'bankGrade') { ed.settings.grade = e.target.value; return; }
    if (d.f === 'bankDraw') { ed.settings.draw = e.target.value; return; }
    if (d.f === 'oy') { ed.settings = { ...(ed.settings || {}), oy: e.target.value }; return; }
    if (d.f === 'keepOrder') { ed.settings = { ...(ed.settings || {}), keepOrder: e.target.checked }; return; }
    if (d.f === 'allFixed') { ed.items.forEach(x => { if (x.type === 'question' && kindOf(x) === 'choice') x.fixed = e.target.checked; }); return renderEd(); }
    if (d.f === 'subject') ed.subject = e.target.value; else ed.title = e.target.value; return;
  }
  const it = ed.items[d.i], k = Number(d.o), v = e.target.value;
  if (d.f === 'kind') { setKind(it, v); return renderEd(); }
  if (d.f === 'option') it.options[k] = v;
  else if (d.f === 'right') it.rights[k] = v;
  else if (d.f === 'answer') it.answers[k] = v;
  else if (d.f === 'tf') it.correct = [Number(v)];
  else if (d.f === 'correct') it.correct = e.target.checked ? [...new Set([...it.correct, k])] : it.correct.filter(x => x !== k);
  else if (d.f === 'work') it.work = e.target.checked;
  else if (d.f === 'fixed') { it.fixed = e.target.checked; return renderEd(); }
  else if (d.f === 'choicesText') { it.choicesText = v; it.choices = v.split(/\s*;\s*/).map(x => x.trim()).filter(Boolean); if (!it.choices.length) delete it.choices; }
  else if (d.f === 'num') { it.num = e.target.checked; return renderEd(); }
  else if (d.f === 'dd' || d.f === 'each') { it[d.f] = e.target.checked; if (it.dd) it.fixed = true; return renderEd(); }
  else if (d.f === 'optional') it.optional = e.target.checked;
  else if (d.f === 'bankText') { it.bankText = v; it.bank = v.split(/\s*;\s*/).map(x => x.trim()).filter(Boolean); }
  else it[d.f] = v;
});
// jumla yoki bo'sh joyli matn o'zgarsa (maydondan chiqqanda) — so'z belgilari va bo'sh joylar soni yangilanadi
app.addEventListener('change', e => {
  const d = e.target.dataset;
  if (!ed || d.i === undefined) return;
  const it = ed.items[d.i];
  if (d.f === 'sentence') { const n = toks(it.sentence).length; it.errors = (it.errors || []).filter(j => j < n); renderEd(); }
  else if (d.f === 'cloze') renderEd();
});


// ---------- jonli sessiya ----------
function openLive(code) {
  closeES(); ed = null; animKey = ''; lastJoin = -1;
  musicBar();
  es = new EventSource('/api/teacher/events?code=' + code);
  es.onmessage = e => {
    const st = JSON.parse(e.data);
    if (st.status === 'invalid') return home();
    liveState = st;
    if (st.remainingMs !== undefined) liveEnd = performance.now() + st.remainingMs;
    renderLive();
  };
}
// Bo'sh joyli matnni qismlarga ajratish (server bilan bir xil sintaksis): [[javob]], [[a/b]], [[*to'g'ri|xato]]
function parseCloze(src) {
  src = String(src || '');
  const parts = [], gaps = []; const re = /\[\[([^\[\]]+?)\]\]/g; let m, last = 0;
  while ((m = re.exec(src))) {
    parts.push(src.slice(last, m.index));
    const body = m[1];
    if (body.includes('|')) { const raw = body.split('|').map(x => x.trim()).filter(Boolean); let ci = raw.findIndex(o => o.startsWith('*')); if (ci < 0) ci = 0; const options = raw.map(o => o.replace(/^\*/, '').trim()); gaps.push({ options, answers: [options[ci]] }); }
    else gaps.push({ answers: body.split('/').map(x => x.trim()).filter(Boolean) });
    last = re.lastIndex;
  }
  parts.push(String(src || '').slice(last));
  return { parts, gaps };
}
// to'g'ri javoblari bilan to'ldirilgan matn; counts — har bir bo'sh joyni nechta o'quvchi to'g'ri yozgani
const clozeFilled = (it, counts, n) => { const { parts, gaps } = parseCloze(it.cloze); return `<div class="cloze${looksCodeEd(it.cloze) ? ' mono' : ''}">${parts.map((p, i) => fmt(p) + (i < gaps.length ? `<b class="gapans">${esc(gaps[i].answers.join('/'))}</b>${counts ? `<sup class="mute">${counts[i]}/${n}</sup> ` : ''}` : '')).join('')}</div>`; };
const finderrView = (it, dist, n) => `<div class="toks">${toks(it.sentence).map((w, j) => `<span class="tok ${it.errors.includes(j) ? 'right' : ''}">${esc(w)}${dist ? ` <sup>${dist[j]}</sup>` : ''}</span>`).join('')}</div>`;
const textsTable = (texts, n) => `<table>${(texts || []).map(t => `<tr><td style="width:28px">${t.correct ? '✔' : '✗'}</td><td>${esc(t.text)}</td><td style="width:40%">${bar(t.count, n, t.correct ? 'ok' : 'bad')}</td><td style="width:40px"><b>${t.count}</b></td></tr>`).join('')}</table>`;
function liveBody(it, s, n) { // ekran sinfga ko'rsatilishi mumkin, shuning uchun to'g'ri javob faqat javoblar ochilgach chiqadi
  const k = kindOf(it), rv = s.status === 'reveal';
  if (k === 'choice' || k === 'tf' || k === 'poll')
    return `<table>${it.options.map((o, j) => { const c = k !== 'poll' && it.correct.includes(j), v = rv ? s.dist[j] : 0;
      return `<tr><td style="width:28px">${rv && c ? '✔' : ''}</td><td>${k === 'choice' && it.fixed ? `<b>${'abcdefghij'[j]})</b> ` : ''}${fmt(o)}</td>${rv ? `<td style="width:40%">${bar(v, n, k === 'poll' ? '' : c ? 'ok' : 'bad')}</td><td style="width:40px"><b>${v}</b></td>` : ''}</tr>`; }).join('')}</table>`;
  if (k === 'fix') return `<div class="wrongbox${looksCodeEd(it.wrong) ? ' mono' : ''}">${esc(it.wrong)}</div>` + (rv ? `<p style="margin-top:10px">To'g'ri variant:</p><div class="wrongbox okbox${looksCodeEd(it.answers[0]) ? ' mono' : ''}">${esc(it.answers[0])}</div>${textsTable(s.texts, n)}` : '');
  if (k === 'words') return (it.tiles ? `<div class="bank">${it.tiles.map(w => `<span class="chip">${esc(w)}</span>`).join('')}</div>` : '') + (rv ? `<p style="margin-top:12px">To'g'ri gap: <b>${esc(it.words.join(' ') + (it.end || ''))}</b></p>${textsTable(s.texts, n)}` : '');
  if (k === 'cloze' && it.bank && !rv) return `<div class="bank">${it.bank.map(w => `<span class="chip">${esc(w)}</span>`).join('')}</div><p class="mute">O'quvchilar so'zlarni bo'sh joylarga sudrab qo'ymoqda.</p>`;
  if (k === 'finderr') return rv ? finderrView(it, s.tokDist, n) : `<div class="toks">${toks(it.sentence).map(w => `<span class="tok">${esc(w)}</span>`).join('')}</div>`;
  if (!rv) return `<p class="mute">${{ blank: "O'quvchilar javobni o'zi yozadi.", math: "O'quvchilar formula kiritadi.", order: "O'quvchilar elementlarni tartibga keltiradi.", match: "O'quvchilar juftliklarni topadi.",
    cloze: "O'quvchilar bo'sh joylarni to'ldirmoqda.", solve: "O'quvchilar masalani yechmoqda.", open: "O'quvchilar javob yozmoqda.", code: "O'quvchilar kod yozmoqda." }[k]} To'g'ri javob javoblar ochilganda ko'rsatiladi.</p>`;
  if (k === 'cloze') return clozeFilled(it, s.gapOk, n) + (s.partialCount ? `<p class="mute">Qisman to'g'ri: ${s.partialCount} kishi</p>` : '');
  if (k === 'solve') return `<p>To'g'ri javob: <b>${it.answers.map(fmt).join(' / ')}</b>${it.tol ? ` (±${esc(it.tol)})` : ''}</p>${textsTable(s.texts, n)}`;
  if (k === 'open' || k === 'code') return `<p><b>${s.answeredCount}</b> ta javob keldi. Ular avtomatik tekshirilmaydi — dars tugagach <b>Hisobot</b>da baholaysiz (yoki AI baholaydi).</p>`;
  if (k === 'blank' || k === 'math') { const show = t => k === 'math' ? mathHtml(t) : esc(t), ans = (k === 'math' ? it.answers.map(mathHtml) : it.answers.map(fmt)).join(' · ');
    return `<p>To'g'ri javob: <b>${ans}</b></p><table>${s.texts.map(t => `<tr><td style="width:28px">${t.correct ? '✔' : '✗'}</td><td>${show(t.text)}</td>
    <td style="width:40%">${bar(t.count, n, t.correct ? 'ok' : 'bad')}</td><td style="width:40px"><b>${t.count}</b></td></tr>`).join('')}</table>`; }
  if (k === 'order') return `<div class="olist">${it.options.map((o, j) => `<div class="orow"><b>${j + 1}</b><div class="grow">${fmt(o)}</div></div>`).join('')}</div>`;
  return `<table>${it.options.map((o, j) => `<tr><td>${fmt(o)}</td><td style="width:30px">↔</td><td>${fmt(it.rights[j])}</td></tr>`).join('')}</table>`;
}
// o'quvchini sessiyadan chiqarish tugmasi (sessiya tugaguncha)
const kickBtn = p => liveState && liveState.status !== 'ended' ? `<button class="kick" data-act="kick" data-pid="${p.id}" data-name="${esc(p.name)}" title="Sessiyadan chiqarish">×</button>` : '';

// ---------- o'yin rejimlari va fon musiqasi (faqat jonli dars) ----------
const GAMES = {
  classic: { icon: '🏆', name: 'Klassik', desc: "Tez va to'g'ri javob — ko'proq ball. Har savoldan keyin reyting va o'rinlar o'zgarishi." },
  teams: { icon: '👥', name: 'Jamoalar bellashuvi', desc: "O'quvchilar avtomatik 2–4 jamoaga bo'linadi. Jamoa bali — a'zolarning o'rtacha bali, kichik jamoa ham teng kurashadi." },
  race: { icon: '🚀', name: 'Raketa poygasi', desc: "Har to'g'ri javob raketani marraga yaqinlashtiradi. Ekranda jonli poyga." },
  treasure: { icon: '💰', name: 'Xazina ovi', desc: "To'g'ri javob bergan o'quvchi 3 sandiqdan birini ochadi: tilla, x2, o'g'irlash yoki bo'sh. Bilim + omad." },
};
let animKey = '', lastJoin = -1, lastTickSec = -1, feedSeen = { key: '', n: 0 };
const teamDot = (s, p) => s.game && s.game.teamDefs && s.game.teamDefs[p.team] ? `<i class="tdot" style="background:${s.game.teamDefs[p.team].color}"></i>` : '';
const streakTag = p => p.streak >= 2 ? ` <span class="streak" title="${p.streak} ta ketma-ket to'g'ri">🔥${p.streak}</span>` : '';
const deltaTag = p => p.delta > 0 ? `<span class="dlt up">▲${p.delta}</span>` : p.delta < 0 ? `<span class="dlt down">▼${-p.delta}</span>` : '';
const pct = (v, mx) => (mx > 0 ? Math.max(0, Math.min(100, v / mx * 100)) : 0).toFixed(1) + '%';
const FEED = { gold: f => `💰 <b>${esc(f.name)}</b> +${f.amount} tilla topdi`, jackpot: f => `💎 <b>${esc(f.name)}</b> — KATTA XAZINA: +${f.amount} tilla!`, double: f => `✨ <b>${esc(f.name)}</b> tillasini ikki barobar qildi (+${f.amount})`,
  steal: f => `🦝 <b>${esc(f.name)}</b> → ${esc(f.target)}dan ${f.amount} tilla oldi`, empty: f => `📦 <b>${esc(f.name)}</b> — sandiq bo'sh chiqdi`, lose: f => `💸 <b>${esc(f.name)}</b> ${f.amount} tilla yo'qotdi` };
function gamePanel(s, anim) {
  const g = s.game, P = s.participants, cls = anim ? ' anim' : '';
  if (g.type === 'teams') {
    const mx = Math.max(1, ...g.teams.map(t => t.avg));
    return `<div class="card gpanel"><h3>👥 Jamoalar</h3>${g.teams.map((t, i) => `<div class="trow"><div class="tname"><b>${i + 1}.</b> <i class="tdot" style="background:${t.color}"></i>${esc(t.name)} <span class="mute">(${t.members} kishi)</span></div>
      <div class="gbar${cls}" style="--a:${pct(t.prevAvg, mx)};--b:${pct(t.avg, mx)};--c:${t.color}"><i></i></div><b class="tval">${t.avg}</b></div>`).join('')}
      <p class="mute">Jamoa bali — a'zolarning o'rtacha bali.</p></div>`;
  }
  if (g.type === 'race') {
    const mx = g.maxScore || 1, top = P.slice(0, 8);
    return `<div class="card gpanel"><h3>🚀 Raketa poygasi</h3><div class="track">${top.map((p, i) => `<div class="lane"><span class="lname">${i + 1}. ${esc(p.name)}${streakTag(p)}</span>
      <div class="lroad"><span class="rocket${cls}" style="--a:${pct(p.prev, mx)};--b:${pct(p.score, mx)}">🚀</span><span class="flag">🏁</span></div></div>`).join('')}</div>
      ${P.length > 8 ? `<p class="mute">Yana ${P.length - 8} ta raketa yo'lda…</p>` : ''}</div>`;
  }
  if (g.type === 'treasure') {
    const fk = String(s.index), fresh = feedSeen.key === fk ? Math.max(0, g.feed.length - feedSeen.n) : g.feed.length; feedSeen = { key: fk, n: g.feed.length }; // faqat yangi voqealar animatsiyalanadi
    const rk = [...P].sort((a, b) => b.gold - a.gold), mx = Math.max(1, ...rk.map(p => Math.max(p.gold, p.prev))), picking = P.filter(p => p.chest === 'pick').length;
    return `<div class="card gpanel"><div class="row"><h3 class="grow" style="margin:0">💰 Xazina ovi</h3>${picking ? `<span class="tag warn">Sandiq tanlamoqda: ${picking}</span>` : ''}</div>
      <div class="gsplit"><div>${rk.slice(0, 8).map((p, i) => `<div class="trow"><div class="tname"><b>${i + 1}.</b> ${esc(p.name)}${streakTag(p)}</div><div class="gbar gold${cls}" style="--a:${pct(p.prev, mx)};--b:${pct(p.gold, mx)}"><i></i></div><b class="tval">${p.gold}</b></div>`).join('')}</div>
      <div class="feed">${g.feed.length ? g.feed.map((f, i) => `<div${i < fresh ? ' class="new"' : ''}>${(FEED[f.kind] || FEED.gold)(f)}</div>`).join('') : '<span class="mute">To\'g\'ri javob berganlar sandiq ochmoqda…</span>'}</div></div></div>`;
  }
  const mx = Math.max(1, ...P.map(p => p.score));
  return `<div class="card gpanel"><h3>🏆 Reyting</h3>${P.slice(0, 5).map((p, i) => `<div class="trow"><div class="tname"><b>${i + 1}.</b> ${esc(p.name)}${streakTag(p)} ${deltaTag(p)}</div>
    <div class="gbar${cls}" style="--a:${pct(p.prev, mx)};--b:${pct(p.score, mx)}"><i></i></div><b class="tval">${p.score}</b></div>`).join('')}</div>`;
}
function podium(s) { // yakuniy shohsupa
  const g = s.game, P = s.participants;
  const list = g.type === 'teams' ? g.teams.map(t => ({ name: t.name + ' jamoasi', val: t.avg + ' ball', color: t.color }))
    : (g.type === 'treasure' ? [...P].sort((a, b) => b.gold - a.gold).map(p => ({ name: p.name, val: p.gold + ' tilla' })) : P.map(p => ({ name: p.name, val: p.score + ' ball' })));
  if (!list.length) return '';
  const col = (x, place) => x ? `<div class="pod p${place}"><div class="pname">${esc(x.name)}</div><div class="pval">${esc(x.val)}</div><div class="pblock"${x.color ? ` style="background:${x.color}"` : ''}>${['🥇', '🥈', '🥉'][place - 1]}</div></div>` : '<div class="pod"></div>';
  return `<div class="card podium-card"><div class="mute center">${GAMES[g.type].icon} ${GAMES[g.type].name}</div><h1 class="center" style="margin:4px 0 0">${g.type === 'teams' ? "G'olib jamoa" : "G'oliblar"}</h1>
    <div class="podium">${col(list[1], 2)}${col(list[0], 1)}${col(list[2], 3)}</div><div class="confetti">${Array.from({ length: 36 }, (_, i) => `<i style="--x:${(i * 37) % 100}%;--d:${(i % 7) * 0.35}s;--h:${(i * 53) % 360}"></i>`).join('')}</div></div>`;
}
function lobbyTeams(s) {
  const g = s.game; if (!g || g.type !== 'teams') return '';
  return `<div class="card"><h3>👥 Jamoalar</h3><div class="teams">${g.teamDefs.map((t, i) => { const m = s.participants.filter(p => p.team === i);
    return `<div class="team" style="--c:${t.color}"><div class="thead">${esc(t.name)} <span>${m.length}</span></div>${m.map(p => `<div class="tm">${esc(p.name)}${kickBtn(p)}</div>`).join('') || '<div class="mute">—</div>'}</div>`; }).join('')}</div></div>`;
}
// fon musiqasi: lobby — kutish, slayd — sokin, savol — tezkor, natija — yengil, yakun — tantanali
function syncMusic(s) {
  if (!window.Music) return;
  const bar = document.getElementById('musicbar'); if (bar) bar.hidden = s.mode === 'exam';
  if (s.mode === 'exam') return Music.play('off'); // imtihon — jiddiy rejim, musiqasiz
  const m = { lobby: 'lobby', slide: 'calm', question: 'question', reveal: 'leader', ended: 'end' }[s.status] || 'off';
  if (m !== Music.mood) { if (m === 'leader') Music.sfx('reveal'); if (m === 'end') Music.sfx('fanfare'); }
  Music.play(m, Number(s.code) + (s.index + 1) * 7);
  if (s.status === 'lobby') { if (lastJoin >= 0 && s.participants.length > lastJoin) Music.sfx('join'); lastJoin = s.participants.length; }
}
async function musicBar() {
  if (!window.Music || document.getElementById('musicbar')) return;
  const el = document.createElement('div'); el.id = 'musicbar'; el.className = 'musicbar'; el.hidden = true;
  document.body.appendChild(el);
  const files = await api('/api/music').catch(() => []);
  Music.setFiles(files);
  const c = Music.cfg;
  el.innerHTML = `<button id="mOn" title="Fon musiqasi">${c.on ? '🎵' : '🔇'}</button><input type="range" id="mVol" min="0" max="100" value="${Math.round(c.vol * 100)}" title="Ovoz balandligi">
    ${files.length ? `<select id="mSrc" title="Musiqa manbai"><option value="synth" ${c.src !== 'files' ? 'selected' : ''}>Najot kuylari</option><option value="files" ${c.src === 'files' ? 'selected' : ''}>Mening musiqam (${files.length})</option></select>` : ''}`;
  el.querySelector('#mOn').onclick = e => { Music.setOn(!Music.cfg.on); e.currentTarget.textContent = Music.cfg.on ? '🎵' : '🔇'; };
  el.querySelector('#mVol').oninput = e => { Music.setVol(e.target.value / 100); if (!Music.cfg.on) { Music.setOn(true); el.querySelector('#mOn').textContent = '🎵'; } };
  const src = el.querySelector('#mSrc'); if (src) src.onchange = () => Music.setSource(src.value);
  if (liveState) el.hidden = liveState.mode === 'exam';
}
const fin = p => p.fin !== undefined ? p.fin : p.progress >= p.qCount; // erkin tartibda (ingliz tili) — "Topshirish" bosilganmi
// Online topshiriq: havola muddatgacha ochiq, har bir o'quvchi kirgan paytdan o'z vaqtini oladi (faqat markaziy serverda)
function taskModal(quizId) {
  const pad = n => String(n).padStart(2, '0'), d = new Date(Date.now() + 3 * 864e5); d.setHours(23, 59, 0, 0);
  const local = x => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}`;
  const ov = document.createElement('div'); ov.className = 'modal-ov';
  ov.innerHTML = `<div class="card modal" role="dialog"><h3>🌐 Online topshiriq — havola yaratish</h3>
    <p class="mute">O'quvchilar havolani istalgan qurilmada (telefon, uy kompyuteri) ochib, o'zlariga qulay vaqtda topshiradi. Ustoz kutib turishi shart emas. Sinfdagi jonli dars va imtihonlar odatdagidek ishlayveradi.</p>
    <label>Har bir o'quvchiga vaqt (daqiqa)</label><input type="number" id="tMin" min="1" max="300" value="40">
    <label>Havola qachongacha ochiq</label><input type="datetime-local" id="tEnd" value="${local(d)}" min="${local(new Date(Date.now() + 15 * 60e3))}" max="${local(new Date(Date.now() + 14 * 864e5))}">
    <p class="mute">Vaqt o'quvchi kirgan paytdan boshlanadi, lekin havola yopilgach hech kim davom eta olmaydi. Imtihondagi kabi slaydlar va so'rovnomalar ko'rsatilmaydi.</p>
    <div class="err" id="tErr"></div>
    <div class="row"><div class="grow"></div><button data-close>Bekor qilish</button><button class="pri" data-go>Havola yaratish</button></div></div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', async e => {
    if (e.target === ov || e.target.closest('[data-close]')) return ov.remove();
    if (!e.target.closest('[data-go]')) return;
    const min = parseInt(ov.querySelector('#tMin').value), end = new Date(ov.querySelector('#tEnd').value).getTime(), err = ov.querySelector('#tErr');
    if (!(min >= 1 && min <= 300)) return err.textContent = "Vaqt 1 dan 300 daqiqagacha bo'lishi kerak";
    if (!(end > Date.now() + 10 * 60e3)) return err.textContent = "Yopilish vaqti kamida 10 daqiqadan keyin bo'lsin";
    try { const r = await api('/api/sessions', { quizId: Number(quizId), mode: 'task', duration: min, closesAt: end }); ov.remove(); openLive(r.code); }
    catch (er) { err.textContent = er.message; }
  });
}
function startModal(quizId) {
  const last = (() => { try { return JSON.parse(localStorage.getItem('lastGame') || '{}'); } catch (e) { return {}; } })();
  let type = GAMES[last.type] ? last.type : 'classic';
  const ov = document.createElement('div'); ov.className = 'modal-ov';
  ov.innerHTML = `<div class="card modal wide-modal" role="dialog"><h3>Jonli dars — o'yin turini tanlang</h3>
    <div class="gpick">${Object.entries(GAMES).map(([k, g]) => `<button class="gopt ${k === type ? 'on' : ''}" data-g="${k}"><span class="gicon">${g.icon}</span><b>${g.name}</b><span class="mute">${g.desc}</span></button>`).join('')}</div>
    <div class="row" id="teamRow" ${type === 'teams' ? '' : 'hidden'}><label class="inl">Jamoalar soni:</label><select id="teamN">${[2, 3, 4].map(n => `<option ${n === (last.teams || 2) ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <label class="inl" style="margin-top:12px"><input type="checkbox" id="music" ${Music.cfg.on ? 'checked' : ''}> 🎵 Fon musiqasi (ustoz kompyuterining karnayidan)</label>
    <p class="mute">Hisobotdagi ball o'yin turiga bog'liq emas — o'yin faqat sinfdagi bellashuv uchun.</p>
    <div class="err" id="gErr"></div>
    <div class="row"><div class="grow"></div><button data-close>Bekor qilish</button><button class="pri" data-go>Boshlash</button></div></div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', async e => {
    const o = e.target.closest('.gopt');
    if (o) { type = o.dataset.g; ov.querySelectorAll('.gopt').forEach(b => b.classList.toggle('on', b === o)); ov.querySelector('#teamRow').hidden = type !== 'teams'; return; }
    if (e.target === ov || e.target.closest('[data-close]')) return ov.remove();
    if (e.target.closest('[data-go]')) {
      const game = { type, teams: Number(ov.querySelector('#teamN').value) };
      try { localStorage.setItem('lastGame', JSON.stringify(game)); } catch (er) { }
      Music.setOn(ov.querySelector('#music').checked); // tugma bosilishi brauzerga ovozni yoqishga ruxsat beradi
      try { const r = await api('/api/sessions', { quizId: Number(quizId), game }); ov.remove(); openLive(r.code); }
      catch (er) { ov.querySelector('#gErr').textContent = er.message; }
    }
  });
}

const waitBtn = s => `<button data-act="waitLate" data-on="${s.waitLate ? 0 : 1}" title="Yoqilsa, hamma topshirib bo'lsa ham imtihon yopilmaydi — kech kelgan o'quvchi kirib yoza oladi">${s.waitLate ? '⏳ Kutish yoqilgan — o\'chirish' : '⏳ Kech qolganlarni kutish'}</button>`;
function renderLive() {
  const s = liveState, n = s.participants.length, last = s.index >= s.total - 1;
  syncMusic(s);
  const key = s.index + ':' + s.status, anim = s.status === 'reveal' && animKey !== key; animKey = key; // natija animatsiyasi har savolda bir marta
  if (s.status === 'slide') { // slayd butun ekranda (proyektor uchun); tugmalar o'ng pastda, sichqoncha olib borilganda aniq ko'rinadi
    app.innerHTML = slideStage(s.item, `Slayd · ${s.index + 1} / ${s.total} · 👥 ${n}`,
      `<span class="hint">→ / Probel — keyingi</span><button data-act="home">← Bosh sahifa</button>
       <button data-act="fs" title="To'liq ekran (F)">⛶</button><button class="danger" data-act="end">Tugatish</button>
       <button class="pri big" data-act="next">${last ? 'Yakunlash' : 'Keyingi →'}</button>`);
    return;
  }
  let main = '', btn = '';
  if (s.status === 'lobby') {
    const links = addresses.map(a => a + '/?code=' + s.code);
    let qr = '';
    if (links.length && window.qrcode) { const q = qrcode(0, 'M'); q.addData(links[0]); q.make(); qr = q.createSvgTag({ cellSize: 6, margin: 2 }); }
    main = (s.bankDraw ? `<div class="card syncnote">📚 Test bazasi: bazadagi ${s.qTotal} ta savoldan har bir o'quvchiga <b>${s.bankDraw}</b> ta tasodifiy savol tushadi.</div>` : '') + `<div class="card"><h3>O'quvchilar 3 xil usulda qo'shilishi mumkin</h3><div class="ways">
      <div class="way"><span class="tag">1-usul: kod bilan</span><p class="mute">Brauzerda manzilni ochib, kodni yozadi</p><b>${addresses.map(esc).join('<br>') || 'manzil topilmadi'}</b><div class="code">${s.code}</div></div>
      <div class="way"><span class="tag">2-usul: QR kod</span><p class="mute">Telefon yoki noutbuk kamerasi bilan skanerlaydi</p>${qr || '<span class="mute">QR kod uchun tarmoq manzili topilmadi</span>'}</div>
      <div class="way"><span class="tag">3-usul: tayyor havola</span><p class="mute">Havolani ochsa, kod o'zi yoziladi — faqat ism kiritiladi</p>${links.map(l => `<div class="link">${esc(l)}</div>`).join('') || '<span class="mute">manzil topilmadi</span>'}
        ${links.length ? '<button data-act="copyLink">Havolani nusxalash</button>' : ''}</div></div></div>` + (s.game ? lobbyTeams(s) : '');
    btn = `<button class="pri big" data-act="next" ${n ? '' : 'disabled'}>Boshlash</button>${s.mode === 'exam' ? waitBtn(s) : ''}`;
  } else if (s.status === 'exam' && s.closesAt) { // online topshiriq: havola muddatgacha ochiq, har kim o'z vaqtida
    const link = (addresses[0] || location.origin) + '/?code=' + s.code, done = s.participants.filter(p => p.done).length;
    let qr = ''; if (window.qrcode) { const q = qrcode(0, 'M'); q.addData(link); q.make(); qr = q.createSvgTag({ cellSize: 5, margin: 2 }); }
    const state = p => fin(p) ? '<span class="tag ok">Topshirdi</span>' : p.done ? '<span class="tag bad">Vaqti tugadi</span>' : '<span class="tag warn">Ishlamoqda</span>';
    main = `<div class="card"><h3>🌐 Havolani o'quvchilarga yuboring (Telegram, guruh chat…)</h3><div class="ways">
      <div class="way"><span class="tag">Havola</span><p class="mute">Istalgan qurilmadan ochiladi — o'quvchi faqat ismini yozadi</p><div class="link">${esc(link)}</div><button data-act="copyLink">Havolani nusxalash</button></div>
      <div class="way"><span class="tag">QR kod</span>${qr}</div>
      <div class="way"><span class="tag">Qoidalar</span><p>Har bir o'quvchiga <b>${s.duration} daqiqa</b> — vaqt u kirgan paytdan boshlanadi.</p><p>Havola <b>${fmtDate(s.closesAt)}</b> gacha ochiq, keyin topshiriq o'zi yopiladi va hisobot tayyor bo'ladi.</p><p class="mute">Kod: <b>${s.code}</b></p></div></div></div>
      <div class="card"><div class="row"><span class="tag warn">Online topshiriq davom etmoqda</span><span class="mute">Yakunladi: <b>${done}</b> / ${n}</span><div class="grow"></div><span class="mute">Yopilishiga:</span> <div class="timer" id="timer"></div></div>
      ${n ? `<table><tr><th>O'quvchi</th><th>Kirdi</th><th>Javob berdi</th><th></th><th>Holat</th><th>Qoidabuzarlik</th><th></th></tr>${s.participants.map(p => `<tr><td>${esc(p.name)}${p.online || p.done ? '' : ' <span class="tag bad">uzilgan</span>'}</td><td class="mute">${p.joinedAt ? fmtDate(p.joinedAt) : ''}</td>
        <td style="width:30%">${bar(p.progress, p.qCount, fin(p) ? 'ok' : '')}</td><td>${p.progress} / ${p.qCount}</td><td>${state(p)}</td>
        <td>${vtag(p)}</td><td style="width:36px">${kickBtn(p)}</td></tr>`).join('')}</table>` : '<p class="mute">Hali hech kim kirmadi. Sahifani yopishingiz mumkin — topshiriq serverda ishlayveradi, bosh sahifadagi «Faol» kartadan qaytasiz.</p>'}</div>`;
    btn = `<span class="mute">Muddat tugaganda topshiriq o'zi yopiladi. Oldinroq yopish uchun — «Sessiyani tugatish».</span>`;
  } else if (s.status === 'exam') {
    const done = s.participants.filter(fin).length;
    main = `<div class="card"><div class="row"><span class="tag warn">Imtihon davom etmoqda</span><span class="mute">Yakunladi: <b>${done}</b> / ${n}</span><div class="grow"></div><div class="timer" id="timer"></div></div>
      <div class="row latejoin"><span class="tag">➕ Kech qolganlar qo'shilishi mumkin</span><span>Kod: <b class="lcode">${s.code}</b></span><span class="mute">${addresses.map(esc).join(' yoki ')}</span>${addresses.length ? '<button data-act="copyLink">Havolani nusxalash</button>' : ''}</div>
      <table><tr><th>O'quvchi</th><th>Javob berdi</th><th></th><th>Qoidabuzarlik</th><th></th></tr>${s.participants.map(p => `<tr><td>${esc(p.name)}${p.online ? '' : ' <span class="tag bad">uzilgan</span>'}</td>
        <td style="width:40%">${bar(p.progress, p.qCount, fin(p) ? 'ok' : '')}</td><td>${p.progress} / ${p.qCount}${p.fin !== undefined ? (p.fin ? ' <span class="tag ok">Topshirdi</span>' : ' <span class="tag warn">Ishlamoqda</span>') : ''}</td>
        <td>${vtag(p)}</td><td style="width:36px">${kickBtn(p)}</td></tr>`).join('')}</table></div>`;
    btn = `<span class="mute">${s.waitLate ? "Kech qolganlar kutilmoqda: imtihon vaqt tugaganda yoki «Tugatish» bosilganda yopiladi." : "Hamma yakunlasa yoki vaqt tugasa, imtihon o'zi tugaydi."}</span>${waitBtn(s)}<span class="mute">Vaqt qo'shish:</span>${[5, 10, 15].map(x => `<button data-act="addTime" data-m="${x}">+${x} daq</button>`).join('')}`;
  } else if (s.status === 'slide') {
    main = `<div class="card"><span class="tag warn">Slayd</span><h1 style="margin-top:8px">${fmt(s.item.title)}</h1>${imgTag(s.item.image)}<div class="slide">${fmt(s.item.text)}</div></div>`;
    btn = `<button class="pri big" data-act="next">${last ? 'Yakunlash' : 'Keyingi →'}</button>`;
  } else if (s.status === 'question' || s.status === 'reveal') {
    const it = s.item, rv = s.status === 'reveal', k = kindOf(it);
    main = `<div class="card"><div class="row"><span class="tag">Savol ${s.qNo} / ${s.qTotal}</span><span class="tag warn">${KINDS[k]}</span><span class="mute">Javob berdi: <b>${s.answeredCount}</b> / ${n}</span><div class="grow"></div>
      ${rv ? (k === 'poll' ? '' : `<span class="tag ok">To'g'ri: ${s.okCount} / ${n}</span>`) : '<div class="timer" id="timer"></div>'}</div>
      ${it.head ? `<div class="qhead">${fmt(it.head)}</div>` : ''}<div class="qtext">${fmt(it.text)}</div>${imgTag(it.image)}${liveBody(it, s, n)}${rv && it.explanation ? explHtml(it.explanation) : ""}</div>`
      + (rv && s.game && n && k !== 'poll' ? gamePanel(s, anim) : '');
    if (s.passage) { // o'qish matni chapda, savol va natijalar o'ngda
      const ps = s.passage, cards = main.split('<div class="card gpanel">');
      main = `<div class="split"><div class="card passage"><div class="ptag">📖 O'qish matni</div>${ps.title ? `<h3>${fmt(ps.title)}</h3>` : ''}${imgTag(ps.image)}<div class="ptext">${fmt(ps.text)}</div></div><div>${cards[0]}</div></div>` + (cards[1] ? '<div class="card gpanel">' + cards[1] : '');
    }
    btn = rv ? `<button class="pri big" data-act="next">${last ? 'Yakunlash' : 'Keyingi →'}</button>` : `<button class="big" data-act="next">Javoblarni ko'rsatish</button>`;
  } else {
    main = (s.game ? podium(s) : '') + `<div class="card center"><h1>Test yakunlandi</h1><button class="pri big" data-act="report" data-id="${s.sessionId}">Hisobotni ochish</button></div>`;
  }
  app.innerHTML = `<div class="row"><button data-act="home">← Bosh sahifa</button><h1 class="grow" style="margin:0">${esc(s.title)}</h1>
    ${s.closesAt ? `<span class="tag warn">🌐 Online topshiriq · ${s.duration} daqiqa</span>` : s.mode === 'exam' ? `<span class="tag warn">Imtihon · ${s.duration} daqiqa</span>` : s.game ? `<span class="tag gtag">${GAMES[s.game.type].icon} ${GAMES[s.game.type].name}</span>` : ''}<span class="tag">Kod: ${s.code}</span>
    ${s.status !== 'ended' ? `<button class="danger" data-act="end">${s.status === 'lobby' && !s.participants.length ? 'Bekor qilish' : 'Sessiyani tugatish'}</button>` : ''}</div><div style="height:14px"></div>
    ${main}<div class="center" style="margin:16px 0">${btn}</div>
    <div class="card" ${s.status === 'exam' ? 'hidden' : ''}><h3>${s.status === 'ended' ? 'Yakuniy reyting' : 'Qatnashchilar'} (${n})</h3>
    ${s.status === 'lobby' || s.status === 'question'
      ? `<div class="chips">${s.participants.map(p => `<span class="chip ${p.answered ? 'done' : ''} ${p.online ? '' : 'off'}">${teamDot(s, p)}${esc(p.name)}${p.answered ? ' ✔' : ''}${kickBtn(p)}</span>`).join('') || '<span class="mute">Hali hech kim qo\'shilmadi…</span>'}</div>`
      : `<table><tr><th>#</th><th>O'quvchi</th><th>Ball</th>${s.game && s.game.type === 'treasure' ? '<th>Tilla</th>' : ''}<th>Qoidabuzarlik</th>${s.status !== 'ended' ? '<th></th>' : ''}</tr>${s.participants.map((p, i) => `<tr><td>${i + 1}</td><td>${teamDot(s, p)}${esc(p.name)}${streakTag(p)}${p.online ? '' : ' <span class="tag bad">uzilgan</span>'}</td><td><b>${p.score}</b></td>${s.game && s.game.type === 'treasure' ? `<td>💰 ${p.gold}</td>` : ''}<td>${vtag(p)}</td>${s.status !== 'ended' ? `<td style="width:36px">${kickBtn(p)}</td>` : ''}</tr>`).join('')}</table>`}</div>`;
  tick();
}
function tick() {
  const t = document.getElementById('timer');
  if (!t || !liveState) return;
  const r = Math.max(0, Math.ceil((liveEnd - performance.now()) / 1000));
  if (liveState.status === 'exam' && r >= 3600) { const d = Math.floor(r / 86400), h = Math.floor(r / 3600) % 24, mi = Math.floor(r / 60) % 60; t.textContent = (d ? d + ' kun ' : '') + h + ' soat ' + mi + ' daq'; }
  else if (liveState.status === 'exam') t.textContent = Math.floor(r / 60) + ':' + String(r % 60).padStart(2, '0');
  else if (liveState.status === 'question') {
    t.textContent = r;
    if (window.Music && liveState.mode !== 'exam') {
      Music.setIntensity(r <= 10 ? 1 : 0);
      if (r !== lastTickSec && r > 0 && r <= 5) Music.sfx(r <= 2 ? 'tock' : 'tick');
    }
    t.classList.toggle('hurry', r <= 5);
    lastTickSec = r;
  }
}
setInterval(tick, 250);

// ---------- hisobot ----------
const MANUAL_KINDS = new Set(['open', 'code']);
const isPending = a => a && a.status === 'pending';
const isPartial = a => a && !a.correct && a.points > 0 && !isPending(a);
const STATUS_TAG = { pending: '<span class="tag warn">⏳ Baholanmagan</span>', ai: '<span class="tag">✨ AI baholagan</span>', teacher: '<span class="tag ok">✔ Ustoz baholagan</span>' };
const cellMark = a => !a ? ['', ''] : isPending(a) ? ['pend', '⏳'] : a.correct ? ['ok', '✓'] : isPartial(a) ? ['part', '◐'] : ['bad', '✗'];
// jadval ustuni: qutili matnning bitta bo'sh joyi — o'sha joy to'g'rimi (ustoz/AI qayta baholagan bo'lsa — umumiy belgi)
const colMark = (c, a) => c.j === null || !a || isPending(a) || a.status === 'teacher' || a.status === 'ai' || !Array.isArray(a.marks) ? cellMark(a) : a.marks[c.j] ? ['ok', '✓'] : ['bad', '✗'];
function reportBody(q, P) {
  const it = q.it, row = (mark, text, v, cls) => `<tr><td style="width:28px">${mark}</td><td>${text}</td><td style="width:35%">${bar(v, P, cls)}</td><td style="width:40px"><b>${v}</b></td></tr>`;
  if (q.dist) return `<table>${it.options.map((o, j) => { const c = q.k !== 'poll' && it.correct.includes(j); return row(c ? '✔' : '', fmt(o), q.dist[j], q.k === 'poll' ? '' : c ? 'ok' : 'bad'); }).join('')}</table>`;
  if (q.k === 'cloze') return `<p class="mute">To'g'ri javoblar va har bir bo'sh joyni nechta o'quvchi to'g'ri yozgani:</p>${clozeFilled(it, q.gapOk, P)}`;
  if (q.k === 'finderr') return `<p class="mute">Yashil — xato so'z; raqam — nechta o'quvchi shu so'zni belgilagan:</p>${finderrView(it, q.tokDist, P)}`;
  if (MANUAL_KINDS.has(q.k)) {
    const graded = q.ans.filter(a => !isPending(a)), avg = graded.length ? Math.round(graded.reduce((t, a) => t + a.points, 0) / graded.length) : 0;
    return `<p>${q.pending ? `<b class="err">${q.pending} ta javob baholanmagan.</b> ` : ''}${graded.length ? `Baholangan: <b>${graded.length}</b>, o'rtacha ball: <b>${avg}</b> / ${it.points}.` : ''} <a href="#g${q.i}">Baholash bo'limiga o'tish ↓</a></p>`;
  }
  if (q.texts) { const show = t => q.k === 'math' ? mathHtml(t) : esc(t), ans = q.k === 'words' ? esc(it.words.join(' ') + (it.end || '')) : (q.k === 'math' ? it.answers.map(mathHtml) : it.answers.map(a => q.k === 'fix' ? esc(a) : fmt(a))).join(' · ');
    const keyBtn = t => !t.correct && (q.k === 'blank' || q.k === 'fix') && String(t.text).trim() ? ` <button class="sm" data-act="keyAdd" data-i="${q.i}" data-t="${esc(t.text)}" title="Shu javobni yozgan hamma o'quvchiga ball beriladi va javob testning kalitiga qo'shiladi">✔ To'g'ri — kalitga qo'shish</button>` : '';
    return `<p>To'g'ri javob: <b class="${q.k === 'fix' && looksCodeEd(it.answers[0]) ? 'mono' : ''}">${ans}</b>${q.k === 'solve' && it.tol ? ` (±${esc(it.tol)})` : ''}</p><table>${q.texts.map(t => row(t.correct ? '✔' : '✗', show(t.text) + keyBtn(t), t.count, t.correct ? 'ok' : 'bad')).join('') || '<tr><td class="mute">Javob yo\'q</td></tr>'}</table>`; }
  const hint = `<p class="mute">Har bir qatorda: necha o'quvchi shu ${q.k === 'order' ? "elementni o'z o'rniga qo'ygan" : 'juftlikni to\'g\'ri topgan'}.</p>`;
  return hint + `<table>${it.options.map((o, j) => row(q.k === 'order' ? j + 1 : '', q.k === 'order' ? fmt(o) : `${fmt(o)} ↔ ${fmt(it.rights[j])}`, q.rowOk[j], 'ok')).join('')}</table>`;
}
// o'quvchi javobi va to'g'ri javob matni (drill-down va baholash uchun)
const ansText = (it, sel, a) => {
  const k = kindOf(it);
  if (sel == null) return '—';
  if (k === 'blank' || k === 'math') return esc(String(sel));
  if (k === 'fix') return `<div class="wrongbox ${a && a.correct ? 'okbox' : ''}${looksCodeEd(sel) ? ' mono' : ''}">${esc(sel)}</div>`;
  if (k === 'open') return `<div class="anstext">${esc(sel)}</div>`;
  if (k === 'code') return `<pre class="codeblk" data-lang="${esc(LANG_NAMES[it.lang] || '')}"><code>${esc(sel)}</code></pre>`;
  if (k === 'solve') return `<b>${esc(sel.answer)}</b>${sel.work ? `<div class="anstext" style="margin-top:6px"><span class="mute">Yechim yo'li:</span>\n${esc(sel.work)}</div>` : ''}`;
  if (k === 'words') return Array.isArray(sel) ? `<span class="tag ${a && a.correct ? 'ok' : a && a.points ? 'warn' : 'bad'}">${esc(sel.join(' ') + (it.end || ''))}</span>` : '—';
  if (k === 'cloze') return Array.isArray(sel) ? sel.map((v, i) => `<span class="tag ${a && a.marks ? (a.marks[i] ? 'ok' : 'bad') : ''}">${esc(v)}</span>`).join(' ') : '—';
  if (k === 'finderr') { const t = toks(it.sentence); return Array.isArray(sel) ? sel.map(i => `<span class="tag ${it.errors.includes(i) ? 'ok' : 'bad'}">${esc(t[i])}</span>`).join(' ') : '—'; }
  if (!Array.isArray(sel)) return '—';
  if (k === 'order') return sel.map(i => fmt(it.options[i])).join(' → ');
  if (k === 'match') return sel.map((rr, i) => fmt(it.options[i]) + ' = ' + (rr != null ? fmt(it.rights[rr]) : '—')).join(', ');
  return sel.map(i => fmt(it.options[i])).join(', ');
};
const correctText = it => {
  const k = kindOf(it);
  if (k === 'blank' || k === 'math') return it.answers.map(fmt).join(' / ');
  if (k === 'solve') return it.answers.map(fmt).join(' / ') + (it.tol ? ` (±${esc(it.tol)})` : '');
  if (k === 'fix') return `<div class="wrongbox okbox${looksCodeEd(it.answers[0]) ? ' mono' : ''}">${esc(it.answers[0])}</div>`;
  if (k === 'words') return esc(it.words.join(' ') + (it.end || ''));
  if (k === 'cloze') return parseCloze(it.cloze).gaps.map(g => `<span class="tag ok">${esc(g.answers.join('/'))}</span>`).join(' ');
  if (k === 'finderr') return toks(it.sentence).filter((_, i) => it.errors.includes(i)).map(esc).join(', ');
  if (MANUAL_KINDS.has(k)) return it.sample ? (k === 'code' ? `<pre class="codeblk"><code>${esc(it.sample)}</code></pre>` : `<div class="anstext">${esc(it.sample)}</div>`) : '<span class="mute">namunaviy javob kiritilmagan</span>';
  if (k === 'tf') return fmt(it.options[it.correct[0]]);
  if (k === 'order') return it.options.map(fmt).join(' → ');
  if (k === 'match') return it.options.map((o, i) => fmt(o) + ' = ' + fmt(it.rights[i])).join(', ');
  if (k === 'poll') return '—';
  return it.correct.map(i => fmt(it.options[i])).join(', ');
};
// bitta javobni baholash qatori: ball, izoh, saqlash
const CHG_FROM = { auto: 'avtomatik', ai: 'AI', teacher: 'ustoz' };
const changeTag = a => { const c = rep && rep.changes ? rep.changes.filter(x => x.pid === a.pid && x.idx === a.idx).pop() : null;
  return c ? ` <span class="tag chg" title="${esc(c.teacher_name)} · ${fmtDate(c.at)} (oldin: ${CHG_FROM[c.old_status] || c.old_status})">✏ O'zgartirilgan: ${c.old_points} → ${c.new_points}</span>` : ''; };
const canGrade = () => !SHARE && !(me && me.mode === 'local'); // sinfxona kompyuterida baholanmaydi (markazda); ulashilgan hisobot — faqat ko'rish
const gradeForm = (it, a) => `<div class="graderow" data-pid="${a.pid}" data-idx="${a.idx}"><div class="row"><label class="inl" style="margin:0">Ball</label><input type="number" class="gpts" step="0.5" min="0" max="${it.points}" value="${isPending(a) ? '' : a.points}" placeholder="0–${it.points}" style="width:100px"><span class="mute">/ ${it.points}</span>
    <input type="text" class="gfb grow" maxlength="1000" placeholder="Izoh (ixtiyoriy) — masalan: yechim to'g'ri, kichik imlo xatosi" value="${esc(a.feedback || '')}" style="min-width:200px">
    <button class="pri" data-act="saveGrade">Saqlash</button></div></div>`;
const gradeRow = (it, a, name) => `<div class="graderow" data-pid="${a.pid}" data-idx="${a.idx}">
  <div class="row"><b class="grow">${esc(name)}</b>${STATUS_TAG[a.status] || ''}${changeTag(a)}<span class="mute">${sec(a.time_ms)}</span></div>
  <div style="margin:8px 0">${ansText(it, a.selected, a)}</div>
  <div class="row"><label class="inl" style="margin:0">Ball</label><input type="number" class="gpts" step="0.5" min="0" max="${it.points}" value="${isPending(a) ? '' : a.points}" placeholder="0–${it.points}" style="width:100px"><span class="mute">/ ${it.points}</span>
    <input type="text" class="gfb grow" maxlength="1000" placeholder="Izoh (ixtiyoriy)" value="${esc(a.feedback || '')}" style="min-width:200px">
    <button class="pri" data-act="saveGrade">Saqlash</button></div></div>`;
function renderReportStudent(pid) {
  const s = rep.st.find(x => x.id === pid);
  if (!s) return report(rep.id);
  const sq = s.own, paperQ = s.paperQ;
  app.innerHTML = `<div class="row"><button data-act="backRep">← Hisobotga</button><h1 class="grow" style="margin:0">${esc(s.name)}</h1><button data-act="printRep">🖨 Chop etish</button></div>
    <div class="stats"><div class="stat"><span class="mute">Ball</span><b>${s.score}</b></div><div class="stat"><span class="mute">To'g'ri</span><b>${s.okP} / ${paperQ}</b></div>
      <div class="stat"><span class="mute">Aniqlik</span><b>${s.pct}%</b></div><div class="stat"><span class="mute">O'rtacha vaqt</span><b>${s.avg ? sec(s.avg) : '—'}</b></div>${s.pending ? `<div class="stat"><span class="mute">Baholanmagan</span><b>${s.pending}</b></div>` : ''}${s.blur ? `<div class="stat"><span class="mute">Qoidabuzarlik</span><b>${s.blur}</b><span class="mute" style="font-size:12px">${esc(violText(s))}</span></div>` : ''}</div>
    ${sq.map(q => { const a = s.mine.find(x => x.idx === q.i), [c] = cellMark(a);
      const label = !a ? 'Javobsiz' : isPending(a) ? '⏳ Baholanmagan' : a.correct ? '✓ To\'g\'ri' : isPartial(a) ? '◐ Qisman' : '✗ Noto\'g\'ri';
      return `<div class="card"><div class="row"><span class="tag ${c === 'pend' || c === 'part' ? 'warn' : c}">${label}</span><span class="tag warn">${rep.bank ? 'Bazadagi s' : 'S'}avol ${q.lbl}</span><span class="mute">${KINDS[q.k] || ''}</span><div class="grow"></div><span class="mute">${a ? sec(a.time_ms) : '—'} · ${a ? a.points : 0} / ${q.it.points} ball</span></div>
        <div class="qtext" style="font-size:16px;margin:10px 0">${fmt(q.it.text)}</div>${imgTag(q.it.image)}
        ${q.k === 'fix' ? `<p class="mute">Xato variant:</p><div class="wrongbox${looksCodeEd(q.it.wrong) ? ' mono' : ''}">${esc(q.it.wrong)}</div>` : ''}
        ${a && (MANUAL_KINDS.has(q.k) || q.k === 'solve') ? gradeRow(q.it, a, 'Javobi') : `<div style="margin:8px 0"><span class="mute">Javobi:</span> ${a ? ansText(q.it, a.selected, a) : '—'}${a ? `${STATUS_TAG[a.status] ? ' ' + STATUS_TAG[a.status] : ''}${changeTag(a)}` : ''}</div>
          ${a && canGrade() ? `<details class="editgrade"><summary>✏ Bahoni o'zgartirish <span class="mute">(masalan: yechim to'g'ri, lekin kichik xato bor)</span></summary>${gradeForm(q.it, a)}</details>` : ''}`}
        ${a && a.feedback && !MANUAL_KINDS.has(q.k) && q.k !== 'solve' ? `<p><span class="mute">Izoh:</span> ${esc(a.feedback)}</p>` : ''}
        ${a && a.correct ? '' : `<div class="mute" style="margin-top:6px">${MANUAL_KINDS.has(q.k) ? 'Namunaviy javob / mezon' : "To'g'ri javob"}: ${correctText(q.it)}</div>`}${q.it.explanation ? explHtml(q.it.explanation) : ''}</div>`; }).join('')}`;
}
async function report(id) {
  closeES(); ed = null;
  const r = await api('/api/reports/' + id), P = r.participants.length;
  // test bazasi: har bir o'quvchiga o'z savollari tushgan — foizlar faqat tushgan savollar bo'yicha
  const bank = r.participants.some(p => p.qs), sets = new Map(r.participants.map(p => [p.id, p.qs ? new Set(p.qs) : null])), has = (pid, i) => !sets.get(pid) || sets.get(pid).has(i);
  const qs = r.items.map((it, i) => ({ it, i })).filter(x => x.it.type === 'question').map((x, n) => {
    const k = kindOf(x.it), ans = r.answers.filter(a => a.idx === x.i), ok = ans.filter(a => a.correct).length, asked = r.participants.filter(p => has(p.id, x.i)).length;
    const pending = ans.filter(isPending).length, partial = ans.filter(isPartial).length;
    const q = { ...x, k, n: n + 1, ans, ok, pending, partial, asked, wrong: ans.length - ok - pending - partial, none: asked - ans.length, pct: asked ? Math.round(ok / asked * 100) : 0, ppct: asked && x.it.points ? Math.round(ans.reduce((t, a) => t + (a.points || 0), 0) / (asked * x.it.points) * 100) : 0, avg: ans.length ? ans.reduce((t, a) => t + a.time_ms, 0) / ans.length : 0 };
    if (k === 'choice' || k === 'tf' || k === 'poll') q.dist = x.it.options.map((_, j) => ans.filter(a => a.selected.includes(j)).length);
    if (k === 'order' || k === 'match') q.rowOk = x.it.options.map((_, j) => ans.filter(a => a.selected[j] === j).length);
    if (k === 'cloze') { q.gapOk = parseCloze(x.it.cloze).gaps.map(() => 0); ans.forEach(a => (a.marks || []).forEach((m, j) => { if (m) q.gapOk[j]++; })); }
    if (k === 'finderr') { q.tokDist = toks(x.it.sentence).map(() => 0); ans.forEach(a => a.selected.forEach(j => q.tokDist[j]++)); }
    if (['blank', 'math', 'fix', 'solve', 'words'].includes(k)) {
      const m = new Map();
      ans.forEach(a => { const txt = k === 'solve' ? a.selected.answer : k === 'words' ? (Array.isArray(a.selected) ? a.selected.join(' ') : '') + (x.it.end || '') : a.selected, key = String(txt).trim().toLowerCase(), e = m.get(key) || { text: txt, count: 0, correct: !!a.correct }; e.count++; m.set(key, e); });
      q.texts = [...m.values()].sort((a, b) => b.count - a.count).slice(0, 10);
    }
    return q;
  });
  const sq = qs.filter(q => q.k !== 'poll'), Q = sq.length, scored = new Set(sq.map(q => q.i)); // so'rovlar natijaga kirmaydi
  // qog'ozdagi savollar soni (qutili matn — bo'sh joylar soni) va jami ball
  qs.forEach(q => { q.lbl = String(q.n); });
  let qc = 0;
  sq.forEach(q => { // qog'ozdagi raqamlar: qutili matn (5 ta bo'sh joy) — 1–5-savollar
    const w = Number.isInteger(q.it.qn) ? q.it.qn : q.k === 'cloze' && q.it.bank ? parseCloze(q.it.cloze).gaps.length : q.it.optional ? 0 : 1;
    q.w = w; q.from = qc + 1; qc += w; q.to = qc;
    q.lbl = w === 0 ? 'ixt.' : w === 1 ? String(q.from) : `${q.from}–${q.to}`;
    q.gaps = q.k === 'cloze' && w > 1 && parseCloze(q.it.cloze).gaps.length === w ? w : 0;
  });
  const paperQ = qc;
  // jadval ustunlari: har bir qog'oz savoli (bo'sh joylar alohida)
  const cols = sq.flatMap(q => q.gaps ? Array.from({ length: q.gaps }, (_, j) => ({ q, j, h: String(q.from + j) })) : [{ q, j: null, h: q.lbl }]);
  const ptsAll = sq.reduce((t, q) => t + (q.it.points || 0), 0);
  const st = r.participants.map(p => {
    const mine = r.answers.filter(a => a.pid === p.id && scored.has(a.idx)), ok = mine.filter(a => a.correct).length, own = sq.filter(q => has(p.id, q.i)), maxPts = own.reduce((t, q) => t + (q.it.points || 0), 0), Q = own.length;
    return { ...p, mine, ok, max: maxPts, own, cells: cols.filter(c => has(p.id, c.q.i)), paperQ: own.reduce((t, q) => t + q.w, 0), pending: mine.filter(isPending).length, score: mine.reduce((t, a) => t + a.points, 0), pct: maxPts ? Math.round(mine.reduce((t, a) => t + a.points, 0) / maxPts * 100) : Q ? Math.round(ok / Q * 100) : 0, avg: mine.length ? mine.reduce((t, a) => t + a.time_ms, 0) / mine.length : 0 };
  }).sort((a, b) => (bank ? b.pct - a.pct : 0) || b.score - a.score);
  const sumMax = st.reduce((t, s) => t + s.max, 0), maxPts = bank && P ? Math.round(sumMax / P) : ptsAll, myQ = bank && P ? Math.round(st.reduce((t, s) => t + s.paperQ, 0) / P) : paperQ;
  const overall = P && sumMax ? Math.round(st.reduce((t, s) => t + s.score, 0) / sumMax * 100) : P && Q ? Math.round(sq.reduce((t, q) => t + q.ok, 0) / (P * Q) * 100) : 0; // ball bo'yicha (qisman, AI va ustoz baholari hisobga olinadi)
  const allAns = r.answers.filter(a => scored.has(a.idx)), avgAll = allAns.length ? allAns.reduce((t, a) => t + a.time_ms, 0) / allAns.length : 0;
  const pendingTotal = allAns.filter(isPending).length, aiGraded = allAns.filter(a => a.status === 'ai').length, tGraded = allAns.filter(a => a.status === 'teacher').length;
  const avgScore = st.length ? Math.round(st.reduce((t, s) => t + s.score, 0) / st.length * 10) / 10 : 0;
  const cls = p => p >= 75 ? 'ok' : p >= 50 ? 'warn' : 'bad';
  const completed = Q ? st.filter(s => s.mine.length >= s.own.length).length : P, completion = P ? Math.round(completed / P * 100) : 0;
  st.forEach(s => { s.okP = s.cells.reduce((t, c) => t + (colMark(c, s.mine.find(x => x.idx === c.q.i))[0] === 'ok' ? (c.j === null ? Math.max(1, c.q.w) : 1) : 0), 0); });
  rep = { id, sq, Q, st, cols, paperQ, bank, changes: r.changes || [] };
  const nameOf = pid => (r.participants.find(p => p.id === pid) || {}).name || '?';
  const manualQs = sq.filter(q => (MANUAL_KINDS.has(q.k) || (q.k === 'words' && q.ans.some(a => a.status === 'pending' || a.status === 'ai'))) && q.ans.length); // Writing: kalitdan farqli tartiblar

  // avtomatik xulosalar
  const concl = [];
  if (pendingTotal) concl.push(`<b class="err">${pendingTotal} ta ochiq javob/kod hali baholanmagan</b> — ball va o'zlashtirish ular baholangach to'liq bo'ladi. <a href="#grading">Baholash ↓</a>`);
  if (!P) concl.push('Sessiyada qatnashchilar bo\'lmagan.');
  else if (!Q) concl.push('Bu sessiyada baholanadigan savol bo\'lmagan.');
  else {
    concl.push(`Sinfning umumiy o'zlashtirishi <b>${overall}%</b> — ${overall >= 75 ? 'mavzu yaxshi o\'zlashtirilgan' : overall >= 50 ? 'mavzu qisman o\'zlashtirilgan, ayrim joylarni takrorlash kerak' : 'mavzuni qayta tushuntirish tavsiya etiladi'}.`);
    if (aiGraded || tGraded) concl.push(`Ochiq javoblar baholangan: ${aiGraded ? `<b>${aiGraded}</b> tasini AI` : ''}${aiGraded && tGraded ? ', ' : ''}${tGraded ? `<b>${tGraded}</b> tasini ustoz` : ''} baholagan — ular ball va o'zlashtirishga kiritilgan.`);
    const hard = sq.filter(q => q.asked >= (bank ? 2 : 1) && q.ppct < 50 && !(MANUAL_KINDS.has(q.k) && q.pending)).sort((a, b) => a.ppct - b.ppct);
    hard.slice(0, 5).forEach(q => {
      let why = '';
      if (q.dist) { let top = -1; q.dist.forEach((v, j) => { if (!q.it.correct.includes(j) && v > 0 && (top < 0 || v > q.dist[top])) top = j; }); if (top >= 0) why = ` — ${q.dist[top]} o'quvchi «${fmt(q.it.options[top])}» variantini tanlagan`; }
      else if (q.texts) { const w = q.texts.find(t => !t.correct); if (w) why = ` — eng ko'p uchragan xato javob: «${esc(w.text)}» (${w.count} kishi)`; }
      else if (q.gapOk && q.ans.length) { const j = q.gapOk.indexOf(Math.min(...q.gapOk)); why = ` — eng qiyin bo'sh joy: «${esc(parseCloze(q.it.cloze).gaps[j].answers[0])}» (${q.gapOk[j]} kishi to'g'ri yozgan)`; }
      else if (q.rowOk && q.ans.length) { const j = q.rowOk.indexOf(Math.min(...q.rowOk)); why = ` — eng ko'p xato: «${fmt(q.it.options[j])}»`; }
      concl.push(`<b>${bank ? 'Bazadagi ' : ''}${q.lbl}-savol</b> qiyin bo'ldi (o'rtacha ball: ${q.ppct}%${q.partial ? `, to'liq to'g'ri: ${q.pct}%` : ''})${why}${q.partial ? `, ${q.partial} kishi qisman to'g'ri` : ''}${q.none ? `, ${q.none} kishi javob bermagan` : ''}.`);
    });
    if (!hard.length) concl.push('50% dan past natijali savol yo\'q.');
    const easy = sq.filter(q => q.asked >= (bank ? 2 : 1) && q.ppct >= 90);
    if (easy.length) concl.push(`Oson savollar (90%+ ball): ${easy.map(q => q.lbl).join(', ')}.`);
    const slow = [...sq].sort((a, b) => b.avg - a.avg)[0];
    if (slow && slow.avg) concl.push(`Eng ko'p vaqt olgan savol: <b>${slow.n}-savol</b> (o'rtacha ${sec(slow.avg)}).`);
    const weak = st.filter(s => s.pct < 50);
    if (weak.length) concl.push(`Qo'shimcha yordam kerak bo'lgan o'quvchilar (ballning 50% idan past): ${weak.map(s => esc(s.name)).join(', ')}.`);
    const bl = st.filter(s => s.blur > 0);
    if (bl.length) concl.push(`Test vaqtida qoidabuzarlik qilganlar: ${bl.map(s => `${esc(s.name)} (${esc(violText(s))})`).join('; ')}.`);
    const ex = st.filter(s => s.viol && s.viol.ext);
    if (ex.length) concl.push(`<b>Brauzer kengaytmasi aniqlangan:</b> ${ex.map(s => esc(s.name)).join(', ')} — natijalarini qayta tekshiring.`);
  }

  app.innerHTML = (SHARE ? `<div class="card syncnote">🔗 <b>Ulashilgan hisobot</b> — faqat ko'rish uchun. Ulashgan: ${esc(shareInfo.by)} · havola ${fmtDate(shareInfo.expiresAt)} gacha amal qiladi.</div>` : '')
    + `<div class="row">${SHARE ? '' : '<button data-act="home">← Orqaga</button>'}<h1 class="grow" style="margin:0">${esc(r.session.title)}</h1><button data-act="printRep">🖨 Chop etish</button><a class="btn" href="${SHARE ? '/api/share/' + SHARE + '/xlsx' : `/api/reports/${id}/xlsx`}">↓ Excel hisobot</a>${!SHARE && me && me.mode !== 'local' ? `<button data-act="shareModal" data-id="${id}" title="Kirishsiz ko'rish havolasi (direktor, metodist…)">🔗 Ulashish</button>` : ''}</div>
    ${r.session.final === false ? `<div class="card chgnote" id="finalNote"><b>⏳ Dastlabki natija.</b> Ballar hali o'zgarishi mumkin: ${esc(finalWhy(r.session))}.</div>` : ''}
    <p class="mute">${davrTag(r.session.davr)}${finalTag(r.session)} ${fmtDate(r.session.started_at)}${bank ? ` · 📚 test bazasidan: har bir o'quvchiga ${myQ} ta tasodifiy savol (bazada ${paperQ} ta)` : ''}</p>
    <div class="stats"><div class="stat"><span class="mute">Qatnashchilar</span><b>${P}</b></div><div class="stat"><span class="mute">Savollar</span><b>${myQ}</b><span class="mute statsub">${bank ? `bazada ${paperQ} ta · ` : paperQ !== Q ? `${Q} ta topshiriq · ` : ''}${maxPts} ball</span></div>
      <div class="stat"><span class="mute">O'zlashtirish</span><b>${overall}%</b><span class="mute statsub">o'rtacha ${avgScore} / ${maxPts} ball</span></div><div class="stat"><span class="mute">Yakunlash darajasi</span><b>${completion}%</b></div><div class="stat"><span class="mute">O'rtacha vaqt / savol</span><b>${sec(avgAll)}</b></div>
      ${pendingTotal ? `<a class="stat warnstat" href="#grading"><span class="mute">Baholanmagan javoblar</span><b>${pendingTotal}</b></a>` : aiGraded || tGraded ? `<a class="stat" href="#grading"><span class="mute">Ochiq javoblar</span><b>${aiGraded + tGraded} <span class="okmark">✓</span></b><span class="mute statsub">hammasi baholangan · ${aiGraded ? `AI: ${aiGraded}` : ''}${aiGraded && tGraded ? ' · ' : ''}${tGraded ? `ustoz: ${tGraded}` : ''}</span></a>` : ''}</div>
    <h2>Xulosalar</h2><div class="card"><ul class="concl">${concl.map(c => `<li>${c}</li>`).join('')}</ul></div>
    ${manualQs.length ? `<h2 id="grading">${canGrade() ? 'Ochiq javoblar va kodlarni baholash' : 'Ochiq javoblar va kodlar'}</h2>
      ${me && me.mode === 'local' ? '<div class="card syncnote">🔗 Baholash <b>markaziy serverda</b> bo\'ladi: bu natijalar u yerga avtomatik yuboriladi. Bu yerda faqat ko\'rish mumkin.</div>' : ''}
      ${SHARE || (me && me.mode === 'local') ? '' : `<div class="card aiallbox row" id="aiAllBox"><div class="grow"><b>✨ AI bilan baholash</b><div class="mute">${pendingTotal ? `Barcha savollardagi <b>${pendingTotal}</b> ta baholanmagan javobni AI birdan baholaydi va ballarni o'zi saqlaydi. Sahifani yopsangiz ham davom etadi.` : "Hamma javoblar baholangan. Kerak bo'lsa, AI baholaganlarini qayta baholatish mumkin (siz qo'ygan ballar o'zgarmaydi)."}</div><div id="aiAllProg"></div></div>
        ${pendingTotal ? `<button class="pri big" data-act="aiGradeAll">✨ Hammasini AI bilan baholash (${pendingTotal})</button>` : '<button data-act="aiGradeAll" data-redo="1">AI qayta baholasin</button>'}</div>`}
      ${canGrade() ? `<p class="mute">Yoki har bir javobga o'zingiz ball qo'yib "Saqlash"ni bosing. AI qo'ygan istalgan ballni o'zgartirishingiz mumkin (internet kerak).</p>` : ''}
      ${manualQs.map(q => `<div class="card" id="g${q.i}"><div class="row"><span class="tag">Savol ${q.lbl}</span><span class="tag warn">${KINDS[q.k]}${q.it.lang ? ' · ' + esc(LANG_NAMES[q.it.lang] || q.it.lang) : ''}</span><span class="mute">${q.pending ? `${q.pending} ta baholanmagan` : 'hammasi baholangan'} · maks. ${q.it.points} ball</span><div class="grow"></div>
          ${canGrade() ? `<button class="pri" data-act="aiGrade" data-idx="${q.i}" data-all="${q.pending ? '' : '1'}">✨ ${q.pending ? `AI bilan baholash (${q.pending})` : 'AI qayta baholasin'}</button>` : ''}</div>
        <div class="qtext" style="font-size:16px;margin:10px 0">${fmt(q.it.text)}</div>
        ${q.it.sample ? `<details><summary class="mute">Namunaviy javob / mezon</summary>${correctText(q.it)}</details>` : ''}
        ${q.ans.slice().sort((a, b) => (isPending(b) - isPending(a)) || nameOf(a.pid).localeCompare(nameOf(b.pid))).map(a => gradeRow(q.it, a, nameOf(a.pid))).join('')}</div>`).join('')}` : ''}
    ${canGrade() ? '<div id="krBox"></div>' : ''}
    <h2>Savollar bo'yicha tahlil</h2>
    ${bank ? `<p class="mute">Bazadagi ${qs.length} ta savoldan o'quvchilarga tushgan ${qs.filter(q => q.asked).length} tasi ko'rsatilgan. Foizlar faqat shu savol tushgan o'quvchilar bo'yicha.</p>` : ''}
    ${qs.filter(q => !bank || q.asked).map(q => `<div class="card"><div class="row"><span class="tag">Savol ${q.lbl}</span><span class="tag warn">${KINDS[q.k]}</span>${q.k === 'poll' || (MANUAL_KINDS.has(q.k) && q.pending) ? '' : `<span class="tag ${cls(q.ppct)}">${q.ppct}% ball</span>${q.partial || q.ppct !== q.pct ? `<span class="mute">to'liq to'g'ri: ${q.pct}%</span>` : ''}`}
      <span class="mute">${q.k === 'poll' ? `Javob berdi: <b>${q.ans.length}</b>` : `To'g'ri: <b>${q.ok}</b>${q.partial ? ` · Qisman: <b>${q.partial}</b>` : ''} · Noto'g'ri: <b>${q.wrong}</b>${q.pending ? ` · Baholanmagan: <b>${q.pending}</b>` : ''}`}${bank ? ` · Tushdi: <b>${q.asked}</b> kishiga` : ''} · Javobsiz: <b>${q.none}</b> · O'rtacha vaqt: <b>${q.avg ? sec(q.avg) : '—'}</b></span></div>
      <div class="qtext" style="font-size:16px;margin:10px 0">${fmt(q.it.text)}</div>${reportBody(q, q.asked)}</div>`).join('')}
    <h2>O'quvchilar</h2>
    <p class="mute">Batafsil ko'rish uchun o'quvchini bosing.</p>
    <div class="pcards">${st.map((s, i) => `<div class="pcard" data-act="student" data-pid="${s.id}">
      <div class="row"><b class="grow">${i + 1}. ${esc(s.name)}</b>${s.pending ? ` <span class="tag warn" title="Baholanmagan javoblar">⏳ ${s.pending}</span>` : ''}${s.blur ? ' ' + vtag(s) : ''}</div>
      <div class="pbars">${s.cells.map(col => { const a = s.mine.find(x => x.idx === col.q.i); return `<i class="${a ? colMark(col, a)[0] || 'bad' : 'no'}" title="${col.h}-savol"></i>`; }).join('')}</div>
      <div class="row" style="margin-top:10px;align-items:baseline"><span class="grow"><b style="font-size:20px">${s.score}</b> <span class="mute">ball</span></span><span class="tag ${cls(s.pct)}">${s.pct}%</span><span class="mute">${s.okP}/${s.paperQ}</span></div></div>`).join('') || '<div class="card mute">Qatnashchi yo\'q</div>'}</div>
    <h2>O'quvchilar bo'yicha jadval</h2>
    <p class="mute">✓ to'g'ri · ◐ qisman · ✗ noto'g'ri · ⏳ baholanmagan${bank ? " · ustunlar — o'quvchining o'z savollari (har kimda har xil)" : ''}</p>
    <div class="card scroll"><table><tr><th>#</th><th>O'quvchi</th><th>Ball</th><th>To'g'ri</th><th>%</th><th>O'rtacha vaqt</th><th>Qoidabuzarlik</th>${bank ? Array.from({ length: Math.max(0, ...st.map(s => s.cells.length)) }, (_, i) => `<th>${i + 1}</th>`).join('') : cols.map(c => `<th>${c.h}</th>`).join('')}</tr>
      ${st.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.name)}</td><td><b>${s.score}</b></td><td>${s.okP} / ${s.paperQ}</td><td><span class="tag ${cls(s.pct)}">${s.pct}%</span></td><td>${s.avg ? sec(s.avg) : '—'}</td><td>${vtag(s)}</td>
        ${s.cells.map(col => { const a = s.mine.find(x => x.idx === col.q.i), [c, m] = colMark(col, a); return `<td><span class="cell ${c}" title="${bank ? 'bazadagi ' : ''}${col.h}-savol · ${a ? (col.j === null ? a.points + ' ball' : esc(String((a.selected || [])[col.j] ?? ''))) : 'javobsiz'}">${m}</span></td>`; }).join('')}</tr>`).join('')}</table></div>`;
  if (canGrade()) loadReview(id, r.session.title);
  if (!SHARE && (!me || me.mode !== 'local')) api('/api/reports/' + id + '/ai-grade-all').then(j => { if (j.running) watchAiAll(id); }).catch(() => { }); // fonda baholash ketayotgan bo'lsa — jarayonni ko'rsatish
}
// kalitni tekshirish paneli: kalitdan farqli, lekin to'g'ri bo'lishi mumkin bo'lgan javoblar — qarorni ustoz qabul qiladi
const KR_KIND = { correct: ['ok', "To'g'ri ko'rinadi"], arguable: ['warn', 'Bahsli'], wrong: ['bad', "Noto'g'ri"] };
async function loadReview(id) {
  const k = await api(`/api/reports/${id}/key-review`).catch(() => null), box = document.getElementById('krBox');
  if (!k || !box || !rep || rep.id !== id) return k;
  const open = k.items.filter(x => x.state === 'new'), done = k.items.filter(x => !['new', 'wrong'].includes(x.state)), bad = k.items.filter(x => x.state === 'wrong');
  const line = x => `<div class="krrow"><div class="row"><span class="tag ${KR_KIND[x.verdict][0]}">${KR_KIND[x.verdict][1]}</span><b>«${esc(x.answer)}»</b><span class="mute">kalit: ${esc(x.key)}</span><div class="grow"></div>${['new', 'wrong'].includes(x.state) ? `<button class="${x.state === 'new' ? 'pri ' : ''}sm" data-act="krAccept" data-id="${x.id}" data-ans="${esc(x.answer)}" data-n="${x.students.length}" data-kind="${x.kind}">✔ Qabul qilish (${x.students.length})</button>${x.state === 'new' ? `<button class="sm" data-act="krReject" data-id="${x.id}">✗ Rad etish</button>` : ''}` : `<span class="tag ${x.state === 'accepted' ? 'ok' : ''}">${x.state === 'accepted' ? '✔ qabul qilingan' : 'rad etilgan'}${x.by ? ' · ' + esc(x.by) : ''}</span>`}</div>
    <div class="krq">${esc(x.question)}</div><div class="mute">${esc(x.reason)}${x.students.length ? ` — ${x.students.map(esc).join(', ')}` : ''}</div></div>`;
  box.innerHTML = `<h2>🔎 Kalitni tekshirish</h2><div class="card"><div class="row"><div class="grow mute">Kalitdan farq qilgani uchun "noto'g'ri" bo'lgan, lekin aslida to'g'ri bo'lishi mumkin bo'lgan javoblar. Ball faqat siz qabul qilganingizda o'zgaradi.${k.running ? ` <b>AI tekshirmoqda… ${k.checked}/${k.total}</b>` : k.at ? ` Oxirgi tekshiruv: ${fmtDate(k.at)}.` : ''}</div>${k.running ? '' : `<button data-act="keyReview">✨ ${k.at ? 'Qayta tekshirish' : 'Tekshirish'}</button>`}</div>
    ${k.error ? `<div class="err">${esc(k.error)}</div>` : ''}${open.map(line).join('') || (k.at && !k.running ? `<p>${done.length ? 'Yangi shubhali javob yo\'q.' : 'Shubhali javob topilmadi — kalit to\'g\'ri ishlagan.'}</p>` : '')}
    ${done.length ? `<details><summary class="mute">Ko'rib chiqilganlar (${done.length})</summary>${done.map(line).join('')}</details>` : ''}
    ${bad.length ? `<details><summary class="mute">AI ham noto'g'ri deb topgan javoblar (${bad.length}) — AI ham adashishi mumkin, bir ko'zdan kechiring</summary>${bad.map(line).join('')}</details>` : ''}</div>`;
  if (k.running) setTimeout(() => { if (rep && rep.id === id && document.getElementById('krBox')) loadReview(id).then(n => { if (n && !n.running && rep && rep.id === id) refreshReport(); }); }, 2500);
  return k;
}
const watchReview = id => loadReview(id);
// baholangandan keyin hisobotni yangilash (sahifa joyi saqlanadi)
async function refreshReport(studentPid) {
  const y = window.scrollY;
  await report(rep.id);
  if (studentPid) renderReportStudent(studentPid);
  window.scrollTo(0, y);
}

// ---------- amallar ----------
let pdfjsReady = null;
function ensurePdfJs() {
  if (window.pdfjsLib) return Promise.resolve();
  if (pdfjsReady) return pdfjsReady;
  pdfjsReady = new Promise((ok, bad) => { const sc = document.createElement('script'); sc.src = '/pdfjs/pdf.min.js'; sc.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.js'; ok(); }; sc.onerror = () => bad(new Error('pdf.js yuklanmadi')); document.head.appendChild(sc); });
  return pdfjsReady;
}
function progress(msg) { let el = document.getElementById('prog'); if (!el) { el = document.createElement('div'); el.id = 'prog'; el.className = 'progov'; document.body.appendChild(el); } el.innerHTML = `<div class="progbox">${esc(msg)}</div>`; }
function progressDone() { const el = document.getElementById('prog'); if (el) el.remove(); }
async function openGenerated(j) {
  ed = await api('/api/quizzes/' + j.id);
  enterEditor();
  const el = document.getElementById('err'); if (el) el.textContent = j.count + " ta savol AI tomonidan yaratildi. Tekshiring, kerak bo'lsa tahrirlang, so'ng Saqlash'ni bosing.";
}
function pickImage(cb) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/gif,image/webp';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    if (f.size > 6e6) return alert("Rasm juda katta (6 MB dan kichik bo'lsin)");
    try { const r = await fetch('/api/upload', { method: 'POST', body: f }); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Xatolik'); cb(j.url); }
    catch (e) { alert('Rasm yuklanmadi: ' + e.message); }
  };
  inp.click();
}
const actions = {
  async login() { try { await api('/api/login', { login: document.getElementById('lg').value, password: document.getElementById('pw').value }); home(); } catch (e) { const el = document.getElementById('err'); if (el) el.textContent = e.message === 'auth' ? '' : e.message; } },
  async logout() { await api('/api/logout', {}).catch(() => { }); me = null; showLogin(); },
  async myPw() {
    const old = prompt('Joriy parol:'); if (old === null) return;
    const np = prompt("Yangi parol (kamida 6 belgi):"); if (np === null) return;
    if (np !== prompt('Yangi parolni qayta kiriting:')) return alert('Parollar mos kelmadi');
    try { await api('/api/me/password', { old, password: np }); alert("Parol o'zgartirildi"); } catch (e) { if (e.message !== 'auth') alert(e.message); }
  },
  teachers() { renderTeachers().catch(e => alert(e.message)); },
  gradeLog() { renderGradeLog().catch(e => alert(e.message)); },
  async gradeLogSeen() { await api('/api/grade-log/seen', {}); renderGradeLog(); },
  assignOne(d) { assignModal([Number(d.id)]); },
  assignSel() { const ids = [...document.querySelectorAll('.qsel:checked')].map(c => Number(c.dataset.id)); if (ids.length) assignModal(ids); },
  selAll() { document.querySelectorAll('.qsel').forEach(c => { c.checked = true; }); syncSel(); },
  selNone() { document.querySelectorAll('.qsel').forEach(c => { c.checked = false; }); syncSel(); },
  devices() { renderDevices().catch(e => alert(e.message)); },
  async addDevice() {
    try { const r = await api('/api/devices', { name: document.getElementById('dName').value }); await renderDevices(r); }
    catch (e) { const el = document.getElementById('err'); if (el) el.textContent = e.message; }
  },
  async pairCode(d) {
    if (!confirm(`"${d.name}" uchun yangi ulash kodi yaratilsinmi?\n\nAgar bu kompyuter allaqachon ulangan bo'lsa, eski ulanish bekor bo'ladi va kompyuterni yangi kod bilan qayta ulash kerak bo'ladi.`)) return;
    try { const r = await api(`/api/devices/${d.id}/code`, {}); await renderDevices(r); window.scrollTo(0, 0); } catch (e) { alert(e.message); }
  },
  copyPair(d, b) { const t = document.getElementById('pairLink').textContent.trim(); const done = () => { b.textContent = 'Nusxalandi ✔'; }; if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, () => prompt('Havola:', t)); else prompt('Havola:', t); },
  connectCentral() {
    const ov = document.createElement('div'); ov.className = 'modal-ov';
    ov.innerHTML = `<div class="card modal" role="dialog"><h3>🔗 Markaziy serverga ulash</h3>
      <p class="mute">Markaziy serverda administrator <b>Qurilmalar</b> bo'limida shu kompyuter uchun ulash havolasini yaratadi. Uni bu yerga kiriting:</p>
      <label>Ulash havolasi</label><input type="text" id="pairIn" placeholder="https://.../ulash/1234-5678" autocomplete="off" spellcheck="false">
      <p class="mute">Ulangach: testlar va ustozlar markazdan olinadi (bu yerda tahrirlanmaydi), imtihon natijalari markazga yuboriladi, baholash markazda bo'ladi. Internet faqat sinxronlash uchun kerak — imtihonlar internetsiz ham o'tadi.</p>
      <div class="err" id="pairErr"></div>
      <div class="row"><div class="grow"></div><button data-close>Bekor qilish</button><button class="pri" data-go>Ulash</button></div></div>`;
    document.body.appendChild(ov);
    const inp = ov.querySelector('#pairIn'), err = ov.querySelector('#pairErr'), go = ov.querySelector('[data-go]'); inp.focus();
    const run = async () => {
      go.disabled = true; go.textContent = 'Ulanmoqda…'; err.textContent = '';
      try { const r = await api('/api/sync/connect', { link: inp.value }); ov.remove(); alert(`Ulandi: ${r.device || 'qurilma'}.\nMarkazdan olindi: ${r.pull ? r.pull.added + ' ta yangi test' : '—'}${r.pullError ? '\nOgohlantirish: ' + r.pullError : ''}`); home(); }
      catch (e) { err.textContent = e.message === 'auth' ? '' : e.message; go.disabled = false; go.textContent = 'Ulash'; }
    };
    go.onclick = run; inp.onkeydown = e => { if (e.key === 'Enter') run(); };
    ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('[data-close]')) ov.remove(); });
  },
  async updateApp(d, b) {
    if (!confirm("Dastur markaziy serverdan yangilansinmi?\n\nTestlar, natijalar va sozlamalar o'zgarmaydi. Platforma bir necha soniyaga qayta ishga tushadi — o'quvchilar sahifasi o'zi qayta ulanadi.")) return;
    b.disabled = true; b.textContent = 'Yuklanmoqda…';
    try {
      const r = await api('/api/sync/update', {});
      if (!r.changed) { alert("Dastur allaqachon eng so'nggi versiyada."); return home(); }
      if (!r.restart) { alert(`${r.changed} ta fayl yangilandi. Yangi versiya ishlashi uchun platformani yoping va start.bat ni qayta ishga tushiring.`); return home(); }
      app.innerHTML = '<div class="card center" style="margin-top:40px"><h2>⏳ Platforma yangilanmoqda…</h2><p class="mute">' + r.changed + ' ta fayl yangilandi. Bir necha soniyada sahifa o\'zi yangilanadi.</p></div>';
      await new Promise(res => setTimeout(res, 2500));
      for (let i = 0; i < 40; i++) { try { const x = await fetch('/api/info'); if (x.status === 401 || x.ok) { location.reload(); return; } } catch (e) { } await new Promise(res => setTimeout(res, 1000)); }
      location.reload();
    } catch (e) { b.disabled = false; b.textContent = 'Yangilash'; if (e.message !== 'auth') alert(e.message); }
  },
  async disconnectCentral() {
    if (!confirm("Markaziy serverdan uzilsinmi?\n\nMarkazdan olingan testlar shu kompyuterda qoladi (endi tahrirlash mumkin bo'ladi), yangi natijalar markazga yuborilmaydi.")) return;
    try { await api('/api/sync/disconnect', {}); home(); } catch (e) { alert(e.message); }
  },
  async revokeDevice(d) { if (!confirm(`"${d.name}" bekor qilinsinmi? Bu kompyuter endi markaz bilan sinxronlana olmaydi (yuborgan natijalari qoladi).`)) return; try { await api(`/api/devices/${d.id}/revoke`, {}); renderDevices(); } catch (e) { alert(e.message); } },
  zipModal() { zipModal(); },
  newBank() { bankModal(); },
  bankImport(d) { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.xlsx,.csv'; inp.multiple = true; inp.onchange = async () => { if (inp.files.length) { await bankAdd(d.id, [...inp.files]); home(); } }; inp.click(); },
  pickFan(d) { fanSel = d.f || ''; const y = window.scrollY; return home().then(() => window.scrollTo(0, y)); },
  pickDavr(d) { davrSel = d.d; const y = window.scrollY; return home().then(() => window.scrollTo(0, y)); },
  natijaModal() { natijaModal().catch(e => alert(e.message)); },
  async setDavr() {
    const v = prompt("Yangi imtihonlar qaysi davr nomi bilan saqlansin?\n\nOldingi hisobotlar o'z davrida qoladi.", curDavr); if (v === null || v.trim() === curDavr) return;
    try { const r = await api('/api/davr', { davr: v }); davrSel = r.davr; home(); } catch (e) { alert(e.message); }
  },
  audit(d) { renderAudit(Number(d.id)).catch(e => alert(e.message)); },
  async auditRun(d) { try { await api(`/api/quizzes/${d.id}/audit`, {}); renderAudit(Number(d.id)); } catch (e) { alert(e.message); } },
  async auditOk(d) { try { await api(`/api/quizzes/${d.id}/audit`, { h: d.h }); renderAudit(Number(d.id), true); } catch (e) { alert(e.message); } },
  async auditAdd(d) {
    const add = [...document.querySelectorAll(`[data-h="${d.h}"] .sugc:checked`)].map(c => ({ gap: Number(c.dataset.gap), text: c.value })); if (!add.length) return alert("Kalitga qo'shiladigan javobni belgilang");
    try { await api(`/api/quizzes/${d.id}/audit`, { h: d.h, add }); renderAudit(Number(d.id), true); } catch (e) { alert(e.message); }
  },
  async keyReview(d, b) { // kalitni tekshirish (AI metodist)
    try { await api(`/api/reports/${rep.id}/key-review`, {}); watchReview(rep.id); } catch (e) { if (e.message !== 'auth') alert(e.message); }
  },
  async krAccept(d) {
    const n = Number(d.n), add = d.kind === 'blank' || d.kind === 'fix' || d.kind === 'cloze';
    if (!confirm(`«${d.ans}» to'g'ri deb qabul qilinsinmi?\n\n${n} ta o'quvchiga shu javob uchun ball qo'shiladi.${add ? "\nJavob testning kalitiga ham qo'shiladi — keyingi safar avtomatik to'g'ri bo'ladi." : ''}`)) return;
    try { await api(`/api/reports/${rep.id}/key-review/${d.id}`, { state: 'accepted', addKey: add }); await refreshReport(); } catch (e) { alert(e.message); }
  },
  async krReject(d) { try { await api(`/api/reports/${rep.id}/key-review/${d.id}`, { state: 'rejected' }); await refreshReport(); } catch (e) { alert(e.message); } },
  shareModal(d) { shareModal(Number(d.id)); },
  sendOne(d, b) { sendResults(Number(d.id), b); },
  sendAll(d, b) { sendResults(null, b); },
  async syncNow(d, b) {
    b.textContent = '⏳ Sinxronlanmoqda…';
    try { const r = await api('/api/sync/now', {}); if (r.pullError || r.pushError) alert('Sinxronlash: ' + (r.pullError || r.pushError)); } catch (e) { if (e.message !== 'auth') alert(e.message); }
    home();
  },
  async addTeacher() {
    const v = id => document.getElementById(id).value;
    try { await api('/api/teachers', { name: v('tName'), login: v('tLogin'), password: v('tPw'), subject: v('tSubj') }); renderTeachers(); }
    catch (e) { const el = document.getElementById('err'); if (el) el.textContent = e.message; }
  },
  async resetPw(d) {
    const np = prompt(`${d.name} uchun yangi parol (kamida 6 belgi):`); if (np === null) return;
    try { await api(`/api/teachers/${d.id}/password`, { password: np }); alert("Parol o'zgartirildi. Ustoz barcha qurilmalardan chiqarildi — yangi parol bilan kiradi."); } catch (e) { alert(e.message); }
  },
  async delTeacher(d) {
    if (!confirm(`${d.name} o'chirilsinmi?\n\nUning testlari va hisobotlari administratorga o'tadi, yo'qolmaydi.`)) return;
    try { await api('/api/teachers/' + d.id, null, 'DELETE'); renderTeachers(); } catch (e) { alert(e.message); }
  },
  async delSession(d) {
    if (!confirm(`"${d.title}" hisoboti butunlay o'chirilsinmi?\n\nO'quvchilarning javoblari ham o'chadi, buni qaytarib bo'lmaydi.`)) return;
    try { await api('/api/sessions/' + d.id, null, 'DELETE'); home(); } catch (e) { alert(e.message); }
  },
  async kick(d) {
    if (!confirm(`${d.name} sessiyadan chiqarilsinmi?\n\nUning javoblari o'chiriladi va u shu ism bilan qayta kira olmaydi.`)) return;
    try { await api(`/api/sessions/${liveState.code}/kick`, { pid: Number(d.pid) }); } catch (e) { alert(e.message); }
  },
  home() { if (isDirty() && !confirm("Saqlanmagan o'zgarishlar bor. Ularni yo'qotib chiqib ketasizmi?")) return; ed = null; home(); },
  newQuiz() { ed = { title: '', subject: newSubj(), settings: { oy: hozirOy() }, items: [newQ()] }; enterEditor(); },
  importFile() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.xlsx,.csv';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      const title = f.name.replace(/\.(xlsx|csv)$/i, '');
      try {
        const r = await fetch('/api/import?subject=' + newSubj() + '&title=' + encodeURIComponent(title), { method: 'POST', body: f });
        const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Xatolik');
        ed = await api('/api/quizzes/' + j.id); enterEditor();
        const el = document.getElementById('err'); if (el) el.textContent = j.count + " ta element import qilindi" + (j.types ? ` (${j.types})` : '') + ". Turlar va sonlarni qog'ozdagi test bilan solishtiring, keyin 'Saqlash'ni bosing.";
      } catch (e) { alert('Import xatosi: ' + e.message); }
    };
    inp.click();
  },
  importPdf() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.pdf';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      try {
        progress('pdf.js tayyorlanmoqda…'); await ensurePdfJs();
        const pdf = await pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise;
        const items = [];
        for (let p = 1; p <= pdf.numPages; p++) {
          progress(`PDF slaydga o'girilmoqda… ${p} / ${pdf.numPages}`);
          const page = await pdf.getPage(p);
          const base = page.getViewport({ scale: 1 }), scale = Math.min(2, 1400 / base.width), v = page.getViewport({ scale });
          const canvas = document.createElement('canvas'); canvas.width = Math.round(v.width); canvas.height = Math.round(v.height);
          const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: v }).promise;
          const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.85));
          const r = await fetch('/api/upload', { method: 'POST', body: blob }); const j = await r.json();
          if (!r.ok) throw new Error(j.error || 'rasm yuklanmadi');
          items.push({ type: 'slide', title: '', text: '', image: j.url });
        }
        progressDone();
        if (!items.length) return alert("PDF bo'sh");
        const q = await api('/api/quizzes', { title: f.name.replace(/\.pdf$/i, ''), subject: newSubj(), items });
        ed = await api('/api/quizzes/' + q.id); enterEditor();
        const el = document.getElementById('err'); if (el) el.textContent = items.length + " ta slayd yuklandi. Oralariga savol qo'shib, Saqlash'ni bosing.";
      } catch (e) { progressDone(); alert('PDF import xatosi: ' + e.message); }
    };
    inp.click();
  },
  async aiTopic() {
    const st = await api('/api/ai/status').catch(() => ({ configured: false }));
    if (!st.configured) return alert(AI_NO_KEY);
    openAiModal('new');
  },
  aiPdfQ() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.pdf';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      const st = await api('/api/ai/status').catch(() => ({ configured: false }));
      if (!st.configured) return alert(AI_NO_KEY);
      openAiModal('pdf', f);
    };
    inp.click();
  },
  toggleErr(d) { const it = ed.items[d.i], j = +d.o; it.errors = it.errors.includes(j) ? it.errors.filter(x => x !== j) : [...it.errors, j].sort((x, y) => x - y); renderEd(); },
  addP() { ed.items.push({ type: 'passage', title: '', text: '' }); renderEd(); const cards = app.querySelectorAll('.card'); cards[cards.length - 1].scrollIntoView({ behavior: 'smooth', block: 'center' }); },
  async saveGrade(d, b) {
    const row = b.closest('.graderow'), pts = row.querySelector('.gpts').value, fb = row.querySelector('.gfb').value;
    if (pts === '') return row.querySelector('.gpts').focus();
    b.disabled = true;
    try {
      await api(`/api/reports/${rep.id}/grade`, { pid: Number(row.dataset.pid), idx: Number(row.dataset.idx), points: Number(pts), feedback: fb });
      const inStudent = !!document.querySelector('[data-act=backRep]');
      await refreshReport(inStudent ? Number(row.dataset.pid) : null);
    } catch (e) { b.disabled = false; if (e.message !== 'auth') alert(e.message); }
  },
  async aiGradeAll(d) {
    const st = await api('/api/ai/status').catch(() => ({ configured: false }));
    if (!st.configured) return alert(AI_NO_KEY);
    if (d.redo && !confirm("AI baholagan barcha javoblar qayta baholansinmi? (Siz qo'lda qo'ygan ballar o'zgarmaydi.)")) return;
    try { const j = await api(`/api/reports/${rep.id}/ai-grade-all`, { redo: !!d.redo }); if (!j.total) return alert('Baholanadigan javob yo\'q.'); watchAiAll(rep.id); }
    catch (e) { if (e.message !== 'auth') alert('AI xatosi: ' + e.message); }
  },
  async aiGrade(d) {
    const st = await api('/api/ai/status').catch(() => ({ configured: false }));
    if (!st.configured) return alert(AI_NO_KEY);
    if (d.all && !confirm("Barcha javoblar AI tomonidan qayta baholansinmi? (Siz qo'lda qo'ygan baholar o'zgarmaydi.)")) return;
    try {
      progress('AI javoblarni baholamoqda… (10–60 soniya)');
      const r = await api(`/api/reports/${rep.id}/ai-grade`, { idx: Number(d.idx), all: !!d.all });
      progressDone();
      await refreshReport();
      if (r.total && r.graded < r.total) alert(`AI ${r.total} ta javobdan ${r.graded} tasini baholadi. Qolganlarini qo'lda baholang.`);
    } catch (e) { progressDone(); if (e.message !== 'auth') alert('AI xatosi: ' + e.message); }
  },
  async edit(d) { ed = await api('/api/quizzes/' + d.id); enterEditor(); },
  async del(d) { if (confirm("Test o'chirilsinmi? (O'tkazilgan sessiyalar hisobotlari saqlanib qoladi)")) { await api('/api/quizzes/' + d.id, null, 'DELETE'); home(); } },
  async startExam(d) {
    if (!auditWarn(d.id)) return;
    const v = prompt("Imtihon davomiyligi (daqiqa):\n\n" + (d.draw ? `Har bir o'quvchiga bazadan ${d.draw} ta tasodifiy savol tushadi.\n\n` : '') + "Eslatma: imtihonda slaydlar va so'rov savollari ko'rsatilmaydi — faqat baholanadigan savollar.", '20'); if (v === null) return;
    const min = parseInt(v); if (!(min >= 1 && min <= 300)) return alert("Davomiylik 1 dan 300 daqiqagacha bo'lishi kerak");
    try { const r = await api('/api/sessions', { quizId: Number(d.id), mode: 'exam', duration: min }); openLive(r.code); } catch (e) { alert(e.message); }
  },
  start(d) { startModal(d.id); },
  startTask(d) { if (auditWarn(d.id)) taskModal(d.id); },
  openLive(d) { openLive(d.code); },
  report(d) { report(d.id); },
  student(d) { renderReportStudent(Number(d.pid)); },
  backRep() { report(rep.id); },
  printRep() { window.print(); },
  next() { return api(`/api/sessions/${liveState.code}/next`, {}); },
  fs() { if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); else document.documentElement.requestFullscreen().catch(() => { }); },
  end() { if (confirm(liveState.participants.length ? 'Sessiya hozir tugatilsinmi?' : "O'quvchi qo'shilmagan — sessiya bekor qilinsinmi? (bo'sh hisobot saqlanmaydi)")) return api(`/api/sessions/${liveState.code}/end`, {}); },
  async keyAdd(d, b) {
    if (!confirm(`«${d.t}» javobi to'g'ri deb qabul qilinsinmi?\n\nShu javobni yozgan barcha o'quvchilarga ball beriladi va javob testning kalitiga yangi variant sifatida qo'shiladi.`)) return;
    b.disabled = true;
    try { const r = await api(`/api/reports/${rep.id}/key-add`, { idx: Number(d.i), text: d.t }); await refreshReport(); alert(`Qabul qilindi: ${r.changed} ta javobga ball berildi${r.keyAdded ? ', kalitga qo\'shildi' : ''}.`); } catch (e) { b.disabled = false; alert(e.message); }
  },
  async waitLate(d) { try { await api(`/api/sessions/${liveState.code}/wait`, { on: d.on === '1' }); } catch (e) { alert(e.message); } },
  async addTime(d) { try { await api(`/api/sessions/${liveState.code}/time`, { minutes: +d.m }); } catch (e) { alert(e.message); } },
  async endLive(d) {
    const n = +d.n;
    if (!confirm(n ? `Bu sessiyada ${n} ta o'quvchi bor. Sessiya tugatilsinmi? Natijalar hisobotga saqlanadi.` : "O'quvchi qo'shilmagan. Sessiya bekor qilinsinmi? (bo'sh hisobot saqlanmaydi)")) return;
    try { await api(`/api/sessions/${d.code}/end`, {}); } catch (e) { alert(e.message); }
    home();
  },
  copyLink(d, b) { const l = addresses[0] + '/?code=' + liveState.code; const done = () => { b.textContent = 'Nusxalandi ✔'; }; if (navigator.clipboard) navigator.clipboard.writeText(l).then(done, () => prompt('Havola:', l)); else prompt('Havola:', l); },
  addImg(d) { const i = +d.i; pickImage(url => { ed.items[i].image = url; renderEd(); }); },
  rmImg(d) { delete ed.items[+d.i].image; renderEd(); },
  padAns(d) { const it = ed.items[d.i], j = +d.o; openMathPad(it.answers[j] || '', v => { if (v !== null) { it.answers[j] = v; renderEd(); } }); },
  padText(d) { const i = +d.i; openMathPad('', v => { if (!v) return; const ta = app.querySelector(`textarea[data-i="${i}"][data-f=text]`); const a = ta.selectionStart, b = ta.selectionEnd; ed.items[i].text = ta.value.slice(0, a) + '$' + v + '$' + ta.value.slice(b); renderEd(); }); },
  addQMenu(d, b) { const m = b.parentElement.querySelector('.addq-menu'); m.hidden = !m.hidden; },
  addQ() { ed.items.push(newQ()); renderEd(); const cards = app.querySelectorAll('.card'); cards[cards.length - 1].scrollIntoView({ behavior: 'smooth', block: 'center' }); const ta = cards[cards.length - 1].querySelector('textarea[data-f=text]'); if (ta) ta.focus({ preventScroll: true }); },
  aiAddQ() { closeAddMenu(); openAiModal(); },
  addS() { ed.items.push({ type: 'slide', title: '', text: '' }); renderEd(); },
  pickBank(d) { if (d.k === 's') bankSub = d.v; else bankGr = d.v; const y = window.scrollY; return home().then(() => window.scrollTo(0, y)); },
  pickOy(d) { if (folder) oySel = d.o; else oyHome = d.o; qSearch = ''; const y = window.scrollY; return home().then(() => window.scrollTo(0, y)); },
  openFolder(d) { folder = d.f || ''; qSearch = ''; oySel = oyHome || null; try { localStorage.setItem('qFolder', folder); } catch (e) { } home().then(() => scrollTo(0, 0)); },
  rm(d) { ed.items.splice(d.i, 1); renderEd(); },
  up(d) { const i = +d.i; [ed.items[i - 1], ed.items[i]] = [ed.items[i], ed.items[i - 1]]; renderEd(); },
  down(d) { const i = +d.i; [ed.items[i + 1], ed.items[i]] = [ed.items[i], ed.items[i + 1]]; renderEd(); },
  addOpt(d) { const it = ed.items[d.i]; it.options.push(''); it.rights.push(''); renderEd(); },
  rmOpt(d) { const it = ed.items[d.i], k = +d.o; it.options.splice(k, 1); it.rights.splice(k, 1); it.correct = it.correct.filter(x => x !== k).map(x => x > k ? x - 1 : x); renderEd(); },
  addAns(d) { ed.items[d.i].answers.push(''); renderEd(); },
  rmAns(d) { ed.items[d.i].answers.splice(+d.o, 1); renderEd(); },
  async save() { try { await api('/api/quizzes', ed); if (ed.settings && ed.settings.oy) { oySel = ed.settings.oy; if (folder) { folder = folderOf(ed); try { localStorage.setItem('qFolder', folder); } catch (e) { } } } ed = null; home(); /* saqlangan test turgan papka va oy ochiladi */ } catch (e) { const el = document.getElementById('err'); if (el) { el.textContent = e.message; el.scrollIntoView({ block: 'center' }); } } }
};
app.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  const fn = actions[b.dataset.act]; if (!fn) return;
  const r = fn(b.dataset, b);
  if (r && typeof r.then === 'function') { b.disabled = true; r.finally(() => { b.disabled = false; }); } // dubl bosishdan himoya
});
// Slayd ko'rsatilganda sichqoncha 2,5 soniya qimirlamasa, tugmalar va kursor yashirinadi (proyektorda toza slayd)
let idleT;
const wake = () => { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.add('idle'), 2500); };
['mousemove', 'mousedown', 'touchstart'].forEach(ev => document.addEventListener(ev, wake, { passive: true }));
// Jonli darsni klaviatura bilan boshqarish (proyektor/pult uchun): → , Probel, PageDown — keyingi; F — to'liq ekran
let lastKeyNext = 0;
document.addEventListener('keydown', e => {
  if (!liveState || ed || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (['ArrowRight', 'PageDown', ' '].includes(e.key) && ['slide', 'question', 'reveal'].includes(liveState.status)) {
    e.preventDefault();
    if (Date.now() - lastKeyNext < 500) return; // tasodifan ikki marta bosilsa, slayd o'tib ketmasin
    lastKeyNext = Date.now(); actions.next();
  } else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); actions.fs(); }
});
if (SHARE) (async () => { // ulashilgan hisobot: kirish oynasisiz to'g'ridan-to'g'ri hisobot
  document.title = "Hisobot · Najot Ta'lim maktabi"; const sub = document.querySelector('.topbar .sub'); if (sub) sub.textContent = 'Interaktiv test platformasi · Hisobot';
  me = { mode: 'share', role: 'viewer' }; actions.home = () => report(shareInfo.id);
  try { shareInfo = await (await fetch('/api/share/' + SHARE + '/info')).json(); if (shareInfo.error) throw new Error(shareInfo.error); await report(shareInfo.id); }
  catch (e) { app.innerHTML = `<div class="card center" style="margin-top:40px"><h1>Hisobot ochilmadi</h1><p>${esc(e.message === 'share' ? 'Bu amal ulashilgan hisobotda mavjud emas' : e.message)}</p><p class="mute">Havolani yuborgan ustozdan yangisini so'rang.</p></div>`; }
})();
else home().catch(() => {});
