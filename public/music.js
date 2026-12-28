// Fon musiqasi va ovoz effektlari (ustoz ekrani / proyektor uchun).
// Musiqa tayyor fayl emas — brauzerning o'zida (Web Audio) sintez qilinadi: internet va litsenziya kerak emas.
// Kayfiyatlar: lobby (kutish), calm (slayd), question (savol, vaqt tugashiga yaqin tezlashadi), leader (natijalar), end (yakun).
// Ixtiyoriy: "music" papkasiga mp3/ogg qo'yilsa, sintez o'rniga o'sha fayllar navbat bilan chalinadi.
var Music = (() => { // var — window.Music sifatida ham ko'rinadi
  const store = (() => { try { return JSON.parse(localStorage.getItem('music') || '{}'); } catch (e) { return {}; } })();
  const cfg = { on: store.on !== false, vol: typeof store.vol === 'number' ? store.vol : 0.55, src: store.src || 'synth' };
  const save = () => { try { localStorage.setItem('music', JSON.stringify(cfg)); } catch (e) { } };
  let ctx = null, master, music, sfxBus, delay, noise, timer = null, mood = 'off', pat = null, step = 0, nextT = 0, intensity = 0, rnd = Math.random, lead = [];
  let files = [], audio = null, fileIdx = 0;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  function init() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    master = ctx.createGain(); master.gain.value = cfg.on ? cfg.vol : 0;
    music = ctx.createGain(); music.gain.value = 0; sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9;
    delay = ctx.createDelay(1); const fb = ctx.createGain(), wet = ctx.createGain(); fb.gain.value = 0.28; wet.gain.value = 0.22;
    delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(music);
    music.connect(master); sfxBus.connect(master); master.connect(comp); comp.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // brauzer ovozni faqat foydalanuvchi bosgandan keyin ruxsat beradi
    const wake = () => { if (ctx.state === 'suspended') ctx.resume(); };
    ['pointerdown', 'keydown'].forEach(e => document.addEventListener(e, wake, { passive: true }));
    return true;
  }
  // ---------- cholg'ular ----------
  function env(g, t, a, peak, dur, rel) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + Math.max(a, dur)); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a, dur) + rel); }
  function osc(type, f, t, end, out, detune) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; if (detune) o.detune.value = detune; o.connect(out); o.start(t); o.stop(end); return o; }
  function pad(t, notes, dur, lvl = 0.035) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700 + intensity * 1400; const g = ctx.createGain(); f.connect(g); g.connect(music);
    env(g, t, 0.35, lvl, dur - 0.35, 0.8);
    notes.forEach(n => { osc('sawtooth', hz(n), t, t + dur + 1, f, -7); osc('sawtooth', hz(n), t, t + dur + 1, f, 7); });
  }
  function pluck(t, n, lvl = 0.07, dec = 0.32, wetSend = true) {
    const g = ctx.createGain(); g.connect(music); if (wetSend) g.connect(delay);
    g.gain.setValueAtTime(lvl, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    osc('triangle', hz(n), t, t + dec + 0.05, g); osc('sine', hz(n + 12), t, t + dec * 0.6, g);
  }
  function bell(t, n, lvl = 0.06, dec = 0.9) {
    const g = ctx.createGain(); g.connect(music); g.connect(delay);
    g.gain.setValueAtTime(lvl, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    osc('sine', hz(n), t, t + dec, g); const g2 = ctx.createGain(); g2.gain.setValueAtTime(lvl * 0.35, t); g2.gain.exponentialRampToValueAtTime(0.0001, t + dec * 0.4); g2.connect(music); osc('sine', hz(n) * 2.76, t, t + dec * 0.4, g2);
  }
  function bass(t, n, dur, lvl = 0.16) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380 + intensity * 300; const g = ctx.createGain(); f.connect(g); g.connect(music);
    env(g, t, 0.01, lvl, dur * 0.7, 0.08); osc('sine', hz(n), t, t + dur + 0.1, f); osc('triangle', hz(n), t, t + dur + 0.1, f);
  }
  function kick(t, lvl = 0.55) {
    const g = ctx.createGain(); g.connect(music); g.gain.setValueAtTime(lvl, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    const o = osc('sine', 150, t, t + 0.35, g); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
  }
  function hiss(t, type, f, dec, lvl, out = music) {
    const s = ctx.createBufferSource(); s.buffer = noise; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; const g = ctx.createGain();
    s.connect(fl); fl.connect(g); g.connect(out); g.gain.setValueAtTime(lvl, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dec); s.start(t); s.stop(t + dec + 0.02);
  }
  const hat = (t, lvl = 0.05, open) => hiss(t, 'highpass', 7500, open ? 0.14 : 0.035, lvl);
  const clap = (t, lvl = 0.12) => { hiss(t, 'bandpass', 1600, 0.13, lvl); hiss(t + 0.012, 'bandpass', 1900, 0.09, lvl * 0.6); };

  // ---------- kayfiyatlar (original kompozitsiyalar: akkordlar + ritm + har sessiyada yangi kuy) ----------
  const C = (r, q) => q === 'm7' ? [r, r + 3, r + 7, r + 10] : q === 'M7' ? [r, r + 4, r + 7, r + 11] : q === '7' ? [r, r + 4, r + 7, r + 10] : q === 'm' ? [r, r + 3, r + 7] : [r, r + 4, r + 7];
  const MOODS = {
    lobby: { bpm: 98, level: 0.9, chords: [C(65, 'M7'), C(64, 'm7'), C(62, 'm7'), C(60, 'M7')], roots: [41, 40, 38, 36], scale: [72, 74, 76, 79, 81, 84],
      kick: [0, 7, 10], clap: [4, 12], hat: [2, 6, 10, 14], arp: 8, bassSteps: [0, 3, 8, 11], leadDensity: 0.45, swing: 0.08 },
    calm: { bpm: 76, level: 0.55, chords: [C(60, 'M7'), C(57, 'm7'), C(65, 'M7'), C(67, '7')], roots: [36, 33, 41, 43], scale: [72, 74, 76, 79, 81],
      kick: [], clap: [], hat: [], arp: 4, bassSteps: [0], leadDensity: 0.18, swing: 0 },
    question: { bpm: 124, level: 0.85, chords: [C(57, 'm'), C(53), C(60), C(55)], roots: [33, 29, 36, 31], scale: [69, 72, 74, 76, 79, 81],
      kick: [0, 4, 8, 12], clap: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], arp: 16, bassSteps: [0, 2, 4, 6, 8, 10, 12, 14], leadDensity: 0.3, swing: 0, tense: true },
    leader: { bpm: 108, level: 0.8, chords: [C(60), C(67), C(57, 'm'), C(65)], roots: [36, 43, 33, 41], scale: [72, 74, 76, 79, 81, 84],
      kick: [0, 8, 11], clap: [4, 12], hat: [2, 6, 10, 14], arp: 8, bassSteps: [0, 6, 8, 14], leadDensity: 0.5, swing: 0.06 },
    end: { bpm: 122, level: 0.85, chords: [C(60), C(65), C(67), C(60)], roots: [36, 41, 43, 36], scale: [72, 76, 79, 84, 88],
      kick: [0, 4, 8, 12], clap: [4, 12], hat: [2, 6, 10, 14], arp: 16, bassSteps: [0, 4, 8, 12], leadDensity: 0.55, swing: 0 },
  };
  function seeded(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function makeLead(m) { // 2 taktli motiv: A A' B A — tasodifiy, lekin takrorlanadi (kuy bo'lib eshitiladi)
    const phrase = () => { const p = []; let i = Math.floor(rnd() * m.scale.length); for (let s = 0; s < 32; s++) { if (s % 2 === 0 && rnd() < m.leadDensity) { i = Math.max(0, Math.min(m.scale.length - 1, i + Math.round((rnd() - 0.5) * 3))); p.push(m.scale[i]); } else p.push(null); } return p; };
    const A = phrase(), B = phrase(), A2 = A.map((n, s) => s > 24 ? (rnd() < 0.5 ? null : n) : n);
    return [...A, ...A2, ...B, ...A];
  }
  function schedule() {
    const m = pat; if (!m) return;
    const sd = 60 / m.bpm / 4, la = ctx.currentTime + 0.14;
    while (nextT < la) {
      const t = nextT + (step % 2 ? m.swing * sd * 2 : 0), pos = step % 16, bar = Math.floor(step / 16) % m.chords.length, ch = m.chords[bar], hot = m.tense && intensity > 0.5;
      if (pos === 0) { pad(t, ch, sd * 16, m === MOODS.calm ? 0.03 : 0.022); }
      if (m.kick.includes(pos)) kick(t, m === MOODS.calm ? 0.3 : 0.5);
      if (m.clap.includes(pos)) clap(t);
      if (hot && (pos === 14 || pos === 15)) clap(t, 0.07);
      if (m.hat.includes(pos) || (hot && pos % 2)) hat(t, pos % 4 === 2 ? 0.06 : 0.035, m === MOODS.lobby && pos === 14);
      if (m.bassSteps.includes(pos)) bass(t, m.roots[bar] + (m.tense && pos % 4 === 2 ? 12 : 0), sd * (m.tense ? 1.6 : 3));
      if (m.arp && pos % (16 / m.arp) === 0) { const k = Math.floor(pos / (16 / m.arp)); const n = ch[(k + (k >> 2)) % ch.length] + 12; pluck(t, n, m.tense ? 0.035 + intensity * 0.02 : 0.045, m.tense ? 0.18 : 0.3); }
      const ln = lead[step % lead.length]; if (ln) bell(t, ln + (hot ? 0 : 0), 0.045);
      nextT += sd; step++;
    }
  }
  function fade(to, sec = 0.6) { const g = music.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(to, t + sec); }

  // ---------- o'z musiqa fayllari ----------
  function stopFile() { if (audio) { audio.pause(); } }
  function playFile() {
    if (!files.length) return false;
    if (!audio) {
      audio = new Audio(); audio.preload = 'auto';
      try { ctx.createMediaElementSource(audio).connect(music); } catch (e) { }
      audio.onended = () => { fileIdx = (fileIdx + 1) % files.length; audio.src = '/music/' + encodeURIComponent(files[fileIdx]); audio.play().catch(() => { }); };
    }
    if (!audio.src) { fileIdx = Math.floor(Math.random() * files.length); audio.src = '/music/' + encodeURIComponent(files[fileIdx]); }
    audio.play().catch(() => { });
    return true;
  }
  const useFiles = () => cfg.src === 'files' && files.length > 0;

  // ---------- ommaviy API ----------
  function play(next, seed) {
    if (!init()) return;
    if (seed !== undefined) rnd = seeded(seed);
    if (next === mood) return;
    mood = next;
    if (next === 'off' || !MOODS[next]) { fade(0, 0.5); clearInterval(timer); timer = null; pat = null; setTimeout(() => { if (mood === 'off') stopFile(); }, 600); return; }
    const m = MOODS[next];
    if (useFiles()) { clearInterval(timer); timer = null; pat = null; playFile(); fade(m.level * 0.8, 0.8); return; }
    stopFile();
    pat = m; lead = makeLead(m); step = 0; nextT = ctx.currentTime + 0.08; intensity = 0;
    delay.delayTime.value = 60 / m.bpm * 0.75;
    music.gain.setValueAtTime(0, ctx.currentTime); fade(m.level, 0.9);
    if (!timer) timer = setInterval(schedule, 30);
    schedule();
  }
  function sfx(name) {
    if (!init() || !cfg.on || ctx.state !== 'running') return;
    const t = ctx.currentTime + 0.01, out = sfxBus;
    const tone = (type, n, at, dur, lvl) => { const g = ctx.createGain(); g.connect(out); g.gain.setValueAtTime(lvl, at); g.gain.exponentialRampToValueAtTime(0.0001, at + dur); osc(type, typeof n === 'number' && n < 200 ? hz(n) : n, at, at + dur + 0.02, g); };
    if (name === 'join') { const g = ctx.createGain(); g.connect(out); g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18); const o = osc('sine', 520, t, t + 0.2, g); o.frequency.exponentialRampToValueAtTime(1040, t + 0.09); }
    else if (name === 'tick') { tone('square', 84, t, 0.05, 0.05); hiss(t, 'bandpass', 3000, 0.03, 0.08, out); }
    else if (name === 'tock') { tone('square', 96, t, 0.07, 0.08); }
    else if (name === 'reveal') { [72, 76, 79, 84].forEach((n, i) => tone('triangle', n, t + i * 0.07, 0.5, 0.12)); hiss(t + 0.28, 'highpass', 6000, 0.4, 0.05, out); }
    else if (name === 'timeup') { tone('sawtooth', 48, t, 0.6, 0.08); tone('sine', 36, t, 0.8, 0.2); }
    else if (name === 'fanfare') { [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79, 84]].forEach((c, i) => c.forEach(n => tone('sawtooth', n, t + i * 0.22, i === 3 ? 1.4 : 0.2, 0.035))); kick(t + 0.66, 0.4); hiss(t + 0.66, 'highpass', 5000, 1.2, 0.06, out); }
    else if (name === 'coin') { tone('square', 83, t, 0.08, 0.06); tone('square', 88, t + 0.08, 0.3, 0.06); }
  }
  function setIntensity(x) { intensity = Math.max(0, Math.min(1, x)); }
  function setOn(on) { cfg.on = !!on; save(); if (!init()) return; if (ctx.state === 'suspended') ctx.resume(); master.gain.setTargetAtTime(cfg.on ? cfg.vol : 0, ctx.currentTime, 0.08); }
  function setVol(v) { cfg.vol = Math.max(0, Math.min(1, v)); save(); if (ctx) master.gain.setTargetAtTime(cfg.on ? cfg.vol : 0, ctx.currentTime, 0.05); }
  function setSource(src) { cfg.src = src === 'files' ? 'files' : 'synth'; save(); const m = mood; mood = '__'; if (m !== 'off') play(m); else mood = 'off'; }
  function setFiles(list) { files = (list || []).slice(); }
  return { play, sfx, setIntensity, setOn, setVol, setSource, setFiles, cfg, get mood() { return mood; }, get files() { return files; } };
})();
