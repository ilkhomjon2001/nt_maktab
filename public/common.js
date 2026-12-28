// Ikkala sahifa uchun umumiy yordamchilar
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Matnni xavfsiz chiqaradi; $...$ orasidagi qism formula sifatida ko'rsatiladi (masalan: $\frac{1}{2}$, $x^2$),
// ``` bilan o'ralgan qism kod bloki sifatida (informatika: "bu kod nima chiqaradi?").
// Bitta ` belgisi kod deb olinmaydi — o'zbekcha matnda u tutuq belgisi o'rnida ishlatiladi (o`quvchi).
function fmt(s) {
  const src = String(s ?? ''), re = /```([\w+#.-]*)[ \t]*\n?([\s\S]*?)```/g; let out = '', last = 0, m;
  while ((m = re.exec(src))) {
    out += fmtInline(src.slice(last, m.index));
    out += `<pre class="codeblk"${m[1] ? ` data-lang="${esc(m[1])}"` : ''}><code>${esc(m[2].replace(/\n$/, ''))}</code></pre>`;
    last = re.lastIndex;
  }
  return out + fmtInline(src.slice(last));
}
function fmtInline(s) {
  return String(s ?? '').split(/(\$[^$\n]+\$)/).map(p => {
    if (p.length > 2 && p[0] === '$' && p[p.length - 1] === '$' && window.katex) {
      try { return katex.renderToString(p.slice(1, -1), { throwOnError: false }); } catch (e) { }
    }
    return esc(p);
  }).join('');
}

// LaTeX formulani HTML ko'rinishida chiqaradi
function mathHtml(latex) { if (!latex) return ''; try { return katex.renderToString(String(latex), { throwOnError: false, displayMode: true }); } catch (e) { return esc(latex); } }

// Rasm tegi (bo'sh bo'lsa hech narsa)
function imgTag(src) { return src ? '<img class="qimg" src="' + esc(src) + '" alt="">' : ''; }

// Izoh bloki
function explHtml(t) { return t ? '<div class="expl"><b>Izoh:</b> ' + fmt(t) + '</div>' : ''; }

// Slaydni butun ekranga chiqaradi (o'quvchi va ustoz uchun bir xil).
// Rasmli slayd (masalan, PDF'dan) ekranni to'ldiradi, nisbati saqlanadi; matnli slayd katta shriftda markazda.
// corner — chap yuqoridagi kichik yorliq, controls — o'ng pastdagi tugmalar (ustoz uchun)
function slideStage(it, corner, controls) {
  const img = !!it.image;
  return `<div class="stage ${img ? 'img' : 'txt'}${it.type === 'passage' ? ' reading' : ''}">` // o'qish matni — chapdan, o'qishga qulay shriftda
    + (it.title ? `<div class="stage-title">${fmt(it.title)}</div>` : '')
    + (img ? `<img class="stage-img" src="${esc(it.image)}" alt="" draggable="false">` : '')
    + (it.text || !img ? `<div class="stage-text">${fmt(it.text || '')}</div>` : '')
    + (corner ? `<div class="stage-corner">${corner}</div>` : '')
    + (controls ? `<div class="stage-ctl">${controls}</div>` : '')
    + '</div>';
}

// ---------- Tungi rejim: 🌙 / ☀️ tugmasi (har bir qurilmada o'z tanlovi saqlanadi) ----------
(function () {
  const get = () => { try { return localStorage.getItem('theme'); } catch (e) { return null; } };
  const sys = () => window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  const apply = t => { document.documentElement.dataset.theme = t; const b = document.querySelector('.themebtn'); if (b) { b.textContent = t === 'dark' ? '☀️' : '🌙'; b.title = t === 'dark' ? 'Kunduzgi rejim' : 'Tungi rejim'; } };
  apply(get() || sys());
  const add = () => {
    if (document.querySelector('.themebtn')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'themebtn'; b.setAttribute('aria-label', 'Tungi / kunduzgi rejim');
    b.onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('theme', t); } catch (e) { } apply(t); };
    document.body.appendChild(b); apply(document.documentElement.dataset.theme);
  };
  const watch = () => { add(); new MutationObserver(() => { if (!document.querySelector('.themebtn')) add(); }).observe(document.body, { childList: true }); }; // sahifa qayta chizilganda tugma yo'qolmasin
  if (document.body) watch(); else document.addEventListener('DOMContentLoaded', watch);
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (!get()) apply(sys()); });
})();
