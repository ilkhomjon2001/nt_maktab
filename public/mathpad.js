// Matematik formula kiritish oynasi — kalkulyator uslubidagi klaviatura. Internetsiz ishlaydi.
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const lab = l => { try { return katex.renderToString(l, { throwOnError: false }); } catch (e) { return esc(l); } };
  // [ko'rinadigan belgi, kiritiladigan LaTeX, (ixtiyoriy) matn-belgimi]
  const VARS = [['x', 'x', 1], ['y', 'y', 1], ['z', 'z', 1], ['n', 'n', 1], ['\\pi', '\\pi '], ['\\infty', '\\infty ']];
  const FNS = [['x^2', '^2'], ['x^n', '^{}'], ['x_n', '_{}'], ['\\sqrt{x}', '\\sqrt{}'], ['\\sqrt[n]{x}', '\\sqrt[]{}'], ['\\frac{a}{b}', '\\frac{}{}'], ['(\\ )', '()'], ['|x|', '||']];
  const NUMS = [['7', '7', 1], ['8', '8', 1], ['9', '9', 1], ['4', '4', 1], ['5', '5', 1], ['6', '6', 1], ['1', '1', 1], ['2', '2', 1], ['3', '3', 1], ['0', '0', 1], ['.', '.', 1], ['=', '=', 1]];
  const OPS = [['+', '+', 1], ['-', '-', 1], ['\\times', '\\times '], ['\\div', '\\div '], ['<', '<', 1], ['>', '>', 1], ['\\le', '\\le '], ['\\ge', '\\ge ']];
  const EXTRA = [['\\neq', '\\neq '], ['\\pm', '\\pm '], ['^\\circ', '^\\circ '], ['\\%', '\\% '], ['\\approx', '\\approx '], ['\\angle', '\\angle '], ['\\triangle', '\\triangle '], ['\\parallel', '\\parallel '], ['\\perp', '\\perp '], ['\\sum', '\\sum '], ['\\int', '\\int '],
    ['\\alpha', '\\alpha '], ['\\beta', '\\beta '], ['\\gamma', '\\gamma '], ['\\theta', '\\theta '], ['\\lambda', '\\lambda '], ['\\mu', '\\mu '], ['\\Delta', '\\Delta '], ['\\Omega', '\\Omega '],
    ['\\sin', '\\sin '], ['\\cos', '\\cos '], ['\\tan', '\\tan '], ['\\log', '\\log '], ['\\ln', '\\ln ']];
  const key = ([l, snip, plain]) => `<button type="button" class="mk${plain ? ' pl' : ''}" data-snip="${esc(snip)}">${plain ? esc(l) : lab(l)}</button>`;

  window.openMathPad = function (initial, onDone) {
    const ov = document.createElement('div');
    ov.className = 'mpad-ov';
    ov.innerHTML = `<div class="mpad">
      <div class="mpad-prev" id="mpadPrev"></div>
      <input class="mpad-in" id="mpadIn" value="${esc(initial || '')}" autocomplete="off" spellcheck="false" placeholder="tugmalar bilan tuzing yoki yozing">
      <div class="mpad-vars">${VARS.map(key).join('')}</div>
      <div class="mpad-main">
        <div class="mpad-fns">${FNS.map(key).join('')}</div>
        <div class="mpad-nums">${NUMS.map(key).join('')}</div>
        <div class="mpad-ops">${OPS.map(key).join('')}</div>
      </div>
      <button type="button" class="mpad-morebtn" id="mpadMore">Ko'proq belgilar (yunon, funksiyalar) ▾</button>
      <div class="mpad-extra" id="mpadExtra" hidden>${EXTRA.map(key).join('')}</div>
      <div class="mpad-ctrl"><button type="button" class="mk wide" data-act="space">bo'sh joy</button><button type="button" class="mk" data-act="back">⌫</button><button type="button" class="mk" data-act="clear">Tozalash</button></div>
      <div class="mpad-foot"><button type="button" data-act="cancel">Bekor qilish</button><button type="button" class="pri" data-act="ok">Tasdiqlash</button></div>
    </div>`;
    document.body.appendChild(ov);
    const inp = ov.querySelector('#mpadIn'), prev = ov.querySelector('#mpadPrev');
    let caret = inp.value.length;
    const upd = () => { try { prev.innerHTML = inp.value.trim() ? katex.renderToString(inp.value, { throwOnError: false, displayMode: true }) : '<span class="mute">Bu yerda formula ko\'rinadi</span>'; } catch (e) { prev.textContent = inp.value; } };
    const mark = () => { caret = inp.selectionStart; };
    inp.addEventListener('input', () => { mark(); upd(); });
    inp.addEventListener('keyup', mark);
    inp.addEventListener('click', mark);
    function insert(snip) {
      const v = inp.value, s = inp.selectionStart ?? caret, e = inp.selectionEnd ?? s;
      const spots = ['{}', '[]', '()', '||'].map(p => snip.indexOf(p)).filter(i => i >= 0);
      const idx = spots.length ? Math.min(...spots) : -1;
      inp.value = v.slice(0, s) + snip + v.slice(e);
      const pos = idx >= 0 ? s + idx + 1 : s + snip.length;
      inp.focus(); inp.setSelectionRange(pos, pos); caret = pos; upd();
    }
    function close() { ov.remove(); }
    ov.addEventListener('mousedown', ev => { if (ev.target === ov) { close(); onDone && onDone(null); } });
    ov.addEventListener('click', ev => {
      if (ev.target.id === 'mpadMore') { const ex = ov.querySelector('#mpadExtra'); ex.hidden = !ex.hidden; ev.target.textContent = (ex.hidden ? "Ko'proq belgilar (yunon, funksiyalar) ▾" : 'Yashirish ▴'); return; }
      const k = ev.target.closest('[data-snip]'), a = ev.target.closest('[data-act]');
      if (k) return insert(k.dataset.snip);
      if (!a) return;
      const act = a.dataset.act;
      if (act === 'space') insert(' ');
      else if (act === 'clear') { inp.value = ''; inp.focus(); caret = 0; upd(); }
      else if (act === 'back') { const s = inp.selectionStart, e = inp.selectionEnd; if (e > s) { inp.value = inp.value.slice(0, s) + inp.value.slice(e); inp.setSelectionRange(s, s); caret = s; } else if (s > 0) { inp.value = inp.value.slice(0, s - 1) + inp.value.slice(s); inp.setSelectionRange(s - 1, s - 1); caret = s - 1; } inp.focus(); upd(); }
      else if (act === 'cancel') { close(); onDone && onDone(null); }
      else if (act === 'ok') { const val = inp.value.trim(); close(); onDone && onDone(val); }
    });
    upd();
    setTimeout(() => inp.focus(), 0);
  };
})();
