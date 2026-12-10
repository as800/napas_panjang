/* Napas Panjang 3D
   Dunia low-poly yang mengikuti kondisi permainan. File ini tidak mengubah logika keuangan:
   ia membungkus fungsi tampilan (render, dash, endMonth, fund, act, dst.) lalu menyelaraskan
   adegan 3D dengan variabel global permainan (S, C, PER, need).
   Setiap benda di ruangan mewakili satu menu:
     celengan = Tabungan, toples = Dana darurat, tanaman = Investasi, tumpukan tagihan = Utang,
     payung = Asuransi, pintu + amplop = Tawaran, laptop/tokoh = Ringkasan, kalender = Riwayat. */
(function () {
'use strict';
const T = window.THREE;
const root = document.documentElement;
const $id = id => document.getElementById(id);
const canvas = $id('world');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (!T || !canvas) { root.classList.remove('w3d'); return; }

let renderer;
try {
  renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  console.warn('WebGL tidak tersedia, kembali ke tampilan 2D.', e);
  root.classList.remove('w3d');
  return;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

/* ---------- ALAT BANTU ---------- */
const clamp01 = x => Math.min(1, Math.max(0, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
const V = (x, y, z) => new T.Vector3(x, y, z);
const matCache = new Map();
function mat(color, o) {
  const key = color + (o ? JSON.stringify(o) : '');
  if (!matCache.has(key)) matCache.set(key, new T.MeshStandardMaterial(Object.assign({ color, roughness: 0.82, metalness: 0, flatShading: true }, o)));
  return matCache.get(key);
}
function mesh(geo, color, o) {
  const m = new T.Mesh(geo, color && color.isMaterial ? color : mat(color, o));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function add(parent, obj, x = 0, y = 0, z = 0) { obj.position.set(x, y, z); parent.add(obj); return obj; }
const box = (w, h, d, c, o) => mesh(new T.BoxGeometry(w, h, d), c, o);
const rbox = (w, h, d, r, c, o) => mesh(new T.RoundedBoxGeometry(w, h, d, 2, r), c, o);
const cyl = (rt, rb, h, c, seg = 12, o) => mesh(new T.CylinderGeometry(rt, rb, h, seg), c, o);
const ball = (r, c, o, detail = 1) => mesh(new T.IcosahedronGeometry(r, detail), c, o);
const torus = (r, t, c, arc = Math.PI * 2, o) => mesh(new T.TorusGeometry(r, t, 6, 16, arc), c, o);
function canvasTex(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
  return { c, ctx: c.getContext('2d'), tex, w, h, draw(fn) { fn(this.ctx, w, h); tex.needsUpdate = true; } };
}
function clearGroup(g) { while (g.children.length) g.remove(g.children[0]); }
const DISPLAY = '"Bricolage Grotesque","DM Sans",system-ui,sans-serif';
const BODY = '"DM Sans",system-ui,sans-serif';
function short(n) {
  const a = Math.abs(n), s = n < -0.5 ? '−' : '';
  const f = (v, u) => s + 'Rp ' + v.toFixed(1).replace('.', ',').replace(',0', '') + ' ' + u;
  if (a >= 1e9) return f(a / 1e9, 'M');
  if (a >= 1e6) return f(a / 1e6, 'jt');
  if (a >= 1e3) return s + 'Rp ' + Math.round(a / 1e3) + ' rb';
  return s + 'Rp ' + Math.round(a);
}

/* ---------- SUARA & MUSIK (disintesis, tanpa berkas) ---------- */
// Browser baru mengizinkan audio setelah sentuhan/klik pertama. Konteks audio dibuat dan
// dibuka di sentuhan itu; sebelum terbuka, efek suara dilewati agar tidak menumpuk.
const SFX = (() => {
  let ctx = null, on = true, master = null, sfxBus = null, musBus = null, meter = null;
  try { on = localStorage.getItem('np-sound') !== 'off'; } catch (e) {}
  // iPhone: tetap bunyi walau sakelar senyap aktif
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
  function ac() {
    if (!ctx) {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
      ctx = new A();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
      master = ctx.createGain(); master.gain.value = 1;
      sfxBus = ctx.createGain(); sfxBus.gain.value = 1;
      musBus = ctx.createGain(); musBus.gain.value = 0;
      sfxBus.connect(master); musBus.connect(master); master.connect(comp).connect(ctx.destination);
    }
    return ctx;
  }
  const ready = () => ctx && ctx.state === 'running';
  function tone(f, at, dur, type, vol, f2, out) {
    const c = ctx, t0 = c.currentTime + at, o = c.createOscillator(), gn = c.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    gn.gain.setValueAtTime(0.0001, t0); gn.gain.linearRampToValueAtTime(vol || 0.2, t0 + 0.012); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(gn).connect(out || sfxBus); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(at, dur, vol) {
    const c = ctx;
    const b = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = c.createBufferSource(), f = c.createBiquadFilter(), gn = c.createGain();
    f.type = 'bandpass'; f.frequency.value = 2200; gn.gain.value = vol;
    src.buffer = b; src.connect(f).connect(gn).connect(sfxBus); src.start(c.currentTime + at);
  }
  const S = {
    coin() { tone(1320, 0, 0.09, 'triangle', 0.22); tone(1760, 0.06, 0.16, 'triangle', 0.22); },
    flip() { noise(0, 0.18, 0.9); },
    alarm() { [0, 0.26].forEach(d => { tone(880, d, 0.13, 'square', 0.1); tone(660, d + 0.12, 0.13, 'square', 0.1); }); },
    ding() { tone(988, 0, 0.2, 'sine', 0.26); tone(1319, 0.12, 0.34, 'sine', 0.26); },
    click() { tone(700, 0, 0.06, 'sine', 0.14); },
    morning() { tone(660, 0, 0.2, 'sine', 0.2); tone(880, 0.14, 0.3, 'sine', 0.2); },
    cheer() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.34, 'triangle', 0.24)); },
    sad() { [392, 330, 262].forEach((f, i) => tone(f, i * 0.24, 0.5, 'sine', 0.24)); }
  };

  /* musik latar: progresi akor lembut, bas, dan petikan melodi pentatonik */
  const N = { A2: 110, C3: 130.81, D3: 146.83, E3: 164.81, F2: 87.31, G2: 98, E2: 82.41, D2: 73.42,
    A3: 220, B3: 246.94, C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392, A4: 440, B4: 493.88, Gs3: 207.65 };
  const PROG = {
    normal: [['C3', ['E4', 'G4', 'C4']], ['A2', ['C4', 'E4', 'A3']], ['F2', ['A3', 'C4', 'F4']], ['G2', ['B3', 'D4', 'G4']]],
    sad: [['A2', ['C4', 'E4', 'A3']], ['D2', ['D4', 'F4', 'A3']], ['F2', ['A3', 'C4', 'F4']], ['E2', ['Gs3', 'B3', 'E4']]]
  };
  const MEL = { normal: [523.25, 587.33, 659.25, 783.99, 880], sad: [440, 587.33, 659.25, 880] };
  const BPM = 84, BEAT = 60 / BPM, BAR = BEAT * 4, MUS_VOL = 0.45;
  let mood = 'normal', playing = false, timer = 0, nextBar = 0, barNo = 0, lane = null;
  function pad(f, t0, dur, out) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), gn = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = f; o2.frequency.value = f * 1.004;
    lp.type = 'lowpass'; lp.frequency.value = 1100;
    gn.gain.setValueAtTime(0.0001, t0); gn.gain.linearRampToValueAtTime(0.05, t0 + 0.5);
    gn.gain.setValueAtTime(0.05, t0 + dur - 0.2); gn.gain.linearRampToValueAtTime(0.0001, t0 + dur + 0.4);
    o.connect(lp); o2.connect(lp); lp.connect(gn).connect(out);
    o.start(t0); o2.start(t0); o.stop(t0 + dur + 0.45); o2.stop(t0 + dur + 0.45);
  }
  function pluck(f, t0, vol, len, out) {
    const o = ctx.createOscillator(), gn = ctx.createGain();
    o.type = 'sine'; o.frequency.value = f;
    gn.gain.setValueAtTime(0.0001, t0); gn.gain.linearRampToValueAtTime(vol, t0 + 0.01); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    o.connect(gn).connect(out); o.start(t0); o.stop(t0 + len + 0.02);
  }
  function scheduleBar(t0, i, out) {
    const prog = PROG[mood], [root, notes] = prog[i % prog.length], mel = MEL[mood];
    notes.forEach(n => pad(N[n], t0, BAR, out));
    pluck(N[root], t0, 0.2, BEAT * 1.8, out); pluck(N[root], t0 + BEAT * 2, 0.16, BEAT * 1.8, out);
    // melodi: delapan ketukan setengah, sebagian diisi; pola berulang tiap empat birama agar mudah diingat
    let seed = (i % 8) * 9301 + 49297;
    const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    for (let k = 0; k < 8; k++) {
      if (rnd() < (k % 2 ? 0.28 : 0.55)) pluck(mel[Math.floor(rnd() * mel.length)], t0 + k * BEAT / 2, 0.075, 0.7, out);
    }
  }
  function tick() {
    if (!playing || !ready()) return;
    while (nextBar < ctx.currentTime + 1.6) { scheduleBar(nextBar, barNo++, lane); nextBar += BAR; }
  }
  function startMusic() {
    if (playing || !on || !ready()) return;
    playing = true;
    lane = ctx.createGain(); lane.gain.value = 1; lane.connect(musBus);
    const t = ctx.currentTime;
    musBus.gain.cancelScheduledValues(t); musBus.gain.setValueAtTime(musBus.gain.value, t); musBus.gain.linearRampToValueAtTime(MUS_VOL, t + 1.5);
    nextBar = t + 0.1; tick(); timer = setInterval(tick, 300);
  }
  function stopMusic() {
    if (!playing) return;
    playing = false; clearInterval(timer);
    const old = lane, t = ctx.currentTime; lane = null;
    old.gain.setValueAtTime(1, t); old.gain.linearRampToValueAtTime(0.0001, t + 0.4);
    setTimeout(() => { try { old.disconnect(); } catch (e) {} }, 700);
  }

  // buka audio pada interaksi pertama (klik, sentuh, tombol)
  const EV = ['pointerdown', 'touchend', 'keydown', 'click'];
  function unlock() {
    const c = ac(); if (!c) return;
    try { const b = c.createBuffer(1, 1, 22050), src = c.createBufferSource(); src.buffer = b; src.connect(c.destination); src.start(0); } catch (e) {}
    const done = () => { if (!ready()) return; EV.forEach(e => document.removeEventListener(e, unlock, true)); startMusic(); };
    if (c.state !== 'running') { const r = c.resume(); if (r && r.then) r.then(done, () => {}); } else done();
  }
  EV.forEach(e => document.addEventListener(e, unlock, true));
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) { if (ctx.state === 'running') ctx.suspend(); }
    else if (ctx.state === 'suspended') ctx.resume();
  });

  let lastCoin = 0;
  return {
    play(n) {
      if (!on || !S[n] || !ready()) return;
      if (n === 'coin') { const t = performance.now(); if (t - lastCoin < 150) return; lastCoin = t; }
      try { S[n](); } catch (e) {}
    },
    get on() { return on; },
    set(v) {
      on = v; try { localStorage.setItem('np-sound', v ? 'on' : 'off'); } catch (e) {}
      if (v) unlock(); else stopMusic();
    },
    // suasana musik: 'sad' untuk akhir yang buruk, 'normal' untuk lainnya
    mood(m) { if (PROG[m]) mood = m; },
    // untuk uji otomatis: keadaan audio dan kerasnya keluaran saat ini
    probe() {
      if (!ctx) return { state: 'none', music: playing };
      if (!meter) { meter = ctx.createAnalyser(); meter.fftSize = 2048; master.connect(meter); }
      const d = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(d);
      let sum = 0, peak = 0; for (const x of d) { sum += x * x; peak = Math.max(peak, Math.abs(x)); }
      return { state: ctx.state, music: playing, rms: Math.sqrt(sum / d.length), peak };
    }
  };
})();
// tombol suara di bilah atas
(function soundButton() {
  const hb = $id('hb'); if (!hb || !hb.parentElement) return;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'btn snd'; b.id = 'snd';
  const paint = () => {
    const wave = SFX.on ? '<path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>' : '<path d="m16 9 5 6m0-6-5 6"/>';
    b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z"/>' + wave + '</svg>';
    b.setAttribute('aria-pressed', SFX.on ? 'true' : 'false');
    b.title = SFX.on ? 'Musik dan suara aktif (klik untuk mematikan)' : 'Musik dan suara mati (klik untuk menyalakan)';
    b.setAttribute('aria-label', SFX.on ? 'Matikan musik dan suara' : 'Nyalakan musik dan suara');
  };
  b.addEventListener('click', () => { SFX.set(!SFX.on); paint(); setTimeout(() => SFX.play('click'), 30); });
  paint(); hb.parentElement.insertBefore(b, hb);
})();

/* ---------- ADEGAN, KAMERA, CAHAYA ---------- */
const scene = new T.Scene();
const SKY_DAY = new T.Color('#cfe6f2'), SKY_NIGHT = new T.Color('#1d2b48'); // SKY_DAY diganti per tokoh (applyTheme)
scene.background = SKY_DAY.clone();
const camera = new T.PerspectiveCamera(35, 1, 0.1, 120);
camera.position.set(10, 9, 13);
const controls = new T.OrbitControls(camera, canvas);
controls.target.set(0, 1.3, -0.3);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = false;
controls.minDistance = 7;
controls.maxDistance = 42;
controls.minPolarAngle = 0.55;
controls.maxPolarAngle = 1.38;
controls.minAzimuthAngle = -0.12;
controls.maxAzimuthAngle = 1.4;
controls.rotateSpeed = 0.6;
controls.zoomSpeed = 0.7;
let userCam = false;
controls.addEventListener('start', () => { userCam = true; camTween = null; });

const hemi = new T.HemisphereLight('#ffffff', '#b59c80', 1.25);
scene.add(hemi);
const sun = new T.DirectionalLight('#fff1dc', 2.3);
sun.position.set(7, 13, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -9; sun.shadow.camera.right = 9;
sun.shadow.camera.top = 9; sun.shadow.camera.bottom = -9;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 40;
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.02;
scene.add(sun);
const lamp = new T.PointLight('#ffc874', 0, 9, 1.6);
scene.add(lamp);

/* ---------- RUANGAN ---------- */
// Warna dinding, lantai, karpet, pemandangan jendela, gambar dinding, dan perabot mengikuti tokoh (THEMES).
const THEMES = {
  Andi: { sky: '#c9d8e6', wall: '#e6e9ec', wallL: '#dde1e6', pat: 'panel', patL: 'plain', dado: '#9aa6b3', dadoL: '#929eab', trim: '#5f6b78',
    floor: { type: 'wood', base: '#8a6a52', tones: ['#86664e', '#8f6f56', '#806149', '#937359', '#7b5c45'] }, floorSide: '#5e4636',
    rug: ['#3d4b5c', '#c9d3de', '#3d4b5c'], curtain: '#b8c4d0', view: 'city', pic: 'award' },
  Bayu: { sky: '#cfe3f0', wall: '#e3ebf3', wallL: '#d9e3ee', pat: 'stripes', patL: 'plain', dado: '#9db4cc', dadoL: '#94abc4', trim: '#5d7896',
    floor: { type: 'wood', base: '#c99c70', tones: ['#c4946a', '#cfa477', '#c79a6e', '#d2a87c', '#bf8f64'] }, floorSide: '#a9794f',
    rug: ['#2f4a73', '#e7c36a', '#2f4a73'], curtain: '#9fc3e4', view: 'suburb', pic: 'family' },
  Maya: { sky: '#fde3bf', wall: '#fbecd0', wallL: '#f6dfb5', pat: 'tiles', patL: 'plain', dado: '#e9b76d', dadoL: '#e3ae62', trim: '#c78a3c',
    floor: { type: 'tile', a: '#ecd1ab', b: '#c9744a', n: 10 }, floorSide: '#9c5a3a',
    rug: ['#c8553d', '#f6d55c', '#c8553d'], curtain: '#e86f3c', view: 'kampung', pic: 'tumpeng' },
  Rina: { sky: '#eadff2', wall: '#f8e4e1', wallL: '#f2d9d6', pat: 'dots', patL: 'dots', dado: '#f0c5bf', dadoL: '#ebbdb6', trim: '#d79a92',
    floor: { type: 'wood', base: '#e2c39f', tones: ['#e0bf99', '#e7cba8', '#dcb994', '#ead0ae', '#d8b48d'] }, floorSide: '#b8916a',
    rug: ['#8fc7c0', '#fbe3a1', '#8fc7c0'], curtain: '#ffd6a5', view: 'park', pic: 'crayon' },
  Sari: { sky: '#cdeee4', wall: '#e2f0e6', wallL: '#d6e8dc', pat: 'plain', patL: 'stripes', dado: '#a9cdb5', dadoL: '#a1c6ad', trim: '#6f9e80',
    floor: { type: 'wood', base: '#e8d3b0', tones: ['#e6cfa9', '#eed9b8', '#e1c9a2', '#f0dcbd', '#dcc39b'] }, floorSide: '#bfa47c',
    rug: ['#f29e8e', '#fff3d6', '#f29e8e'], curtain: '#fffaf0', view: 'hills', pic: 'peak' },
  Sinta: { sky: '#cfeadf', wall: '#d7efe4', wallL: '#cbe7da', pat: 'plain', patL: 'plain', dado: '#5ea889', dadoL: '#579f80', trim: '#2f7a5f',
    floor: { type: 'tile', a: '#eef0f2', b: '#c9d1d8', n: 8 }, floorSide: '#8f9aa6',
    rug: ['#e9a23b', '#fdf0c4', '#e9a23b'], curtain: '#f2c94c', view: 'street', pic: 'warung' },
  Tio: { sky: '#ddd6ee', wall: '#d99d80', wallL: '#6a7a83', pat: 'brick', patL: 'plain', dado: '#4a433d', dadoL: '#433d38', trim: '#2a2623',
    floor: { type: 'concrete', a: '#b0b1ad' }, floorSide: '#7d7e7a',
    rug: ['#2b9c8f', '#f2c14e', '#e4572e'], curtain: '#2b9c8f', view: 'city', pic: 'abstract' }
};
let TH = THEMES.Andi, themeName = '';
const room = new T.Group(); scene.add(room);
const tmat = (c, o) => new T.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.85, flatShading: true }, o)); // material sendiri agar bisa diwarnai ulang
const prand = i => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }; // acak tetap
const floorTex = canvasTex(512, 512);
const floorSideMat = tmat('#a9794f');
const floorMats = Array.from({ length: 6 }, (_, i) => i === 2 ? new T.MeshStandardMaterial({ map: floorTex.tex, roughness: 0.85 }) : floorSideMat);
const floor = new T.Mesh(new T.BoxGeometry(10.4, 0.4, 10.4), floorMats);
floor.position.set(0, -0.2, 0); floor.receiveShadow = true; room.add(floor);
const wallTexB = canvasTex(1024, 512), wallTexL = canvasTex(1024, 512);
const wallMatB = tmat('#f4ecdd', { map: wallTexB.tex, roughness: 0.92 }), wallMatL = tmat('#efe5d3', { map: wallTexL.tex, roughness: 0.92 });
add(room, box(10.4, 5.2, 0.3, wallMatB), 0, 2.6, -5.35).castShadow = false;
add(room, box(0.3, 5.2, 10.7, wallMatL), -5.35, 2.6, -0.15).castShadow = false;
const dadoMatB = tmat('#e5d4b6'), dadoMatL = tmat('#e0cfb0'), trimMat = tmat('#c9b38f');
add(room, box(10.4, 1.7, 0.06, dadoMatB), 0, 0.85, -5.18);
add(room, box(0.06, 1.7, 10.4, dadoMatL), -5.18, 0.85, 0);
add(room, box(10.4, 0.06, 0.1, trimMat), 0, 1.72, -5.15);
add(room, box(0.1, 0.06, 10.4, trimMat), -5.15, 1.72, 0);
const rugMats = [tmat('#d9714f'), tmat('#f0b73a'), tmat('#d9714f')];
const rug = add(room, cyl(2.2, 2.2, 0.03, rugMats[0], 28), 0.4, 0.015, 0.8);
add(room, cyl(1.65, 1.65, 0.035, rugMats[1], 28), 0.4, 0.02, 0.8);
add(room, cyl(1.15, 1.15, 0.04, rugMats[2], 28), 0.4, 0.025, 0.8);
rug.castShadow = false;

function drawWall(t, pat) {
  t.draw((x, w, h) => {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
    if (pat === 'stripes') {
      x.fillStyle = 'rgba(30,50,80,.08)'; for (let i = 0; i < w; i += 44) x.fillRect(i, 0, 22, h);
    } else if (pat === 'dots') {
      x.fillStyle = 'rgba(150,60,60,.12)';
      for (let r = 0, yy = 16; yy < h; yy += 38, r++) for (let xx = (r % 2) * 19 + 10; xx < w; xx += 38) { x.beginPath(); x.arc(xx, yy, 5, 0, 7); x.fill(); }
    } else if (pat === 'brick') {
      const bw = 64, bh = 26; x.fillStyle = '#cfcfcf'; x.fillRect(0, 0, w, h);
      for (let r = 0; r * bh < h; r++) for (let c = -1; c * bw < w; c++) {
        x.fillStyle = ['#ffffff', '#f0f0f0', '#e4e4e4', '#f8f8f8', '#ebebeb'][Math.floor(prand(r * 31 + c) * 5)];
        x.fillRect(c * bw + (r % 2 ? bw / 2 : 0) + 2, r * bh + 2, bw - 4, bh - 4);
      }
    } else if (pat === 'tiles') {
      const tw = 52, th = 30; x.fillStyle = '#dcdcdc'; x.fillRect(0, 0, w, h);
      for (let r = 0; r * th < h; r++) for (let c = -1; c * tw < w; c++) {
        x.fillStyle = (r + c) % 5 ? '#ffffff' : '#f3f3f3'; x.fillRect(c * tw + (r % 2 ? tw / 2 : 0) + 2, r * th + 2, tw - 4, th - 4);
      }
    } else if (pat === 'panel') {
      x.fillStyle = 'rgba(0,0,0,.06)'; for (let i = 0; i < w; i += 128) x.fillRect(i, 0, 4, h);
    }
  });
}
function drawFloor(f) {
  floorTex.draw((x, w, h) => {
    if (f.type === 'tile') {
      const n = f.n || 8, s = w / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { x.fillStyle = (i + j) % 2 ? f.a : f.b; x.fillRect(i * s, j * s, s, s); }
      x.fillStyle = 'rgba(60,40,30,.22)'; for (let i = 0; i <= n; i++) { x.fillRect(i * s - 1, 0, 2, h); x.fillRect(0, i * s - 1, w, 2); }
    } else if (f.type === 'concrete') {
      x.fillStyle = f.a; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) { x.fillStyle = prand(i) > 0.5 ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.08)'; x.fillRect(prand(i + 7) * w, prand(i + 13) * h, 2, 2); }
      x.fillStyle = 'rgba(0,0,0,.14)'; for (let i = 128; i < w; i += 128) { x.fillRect(i, 0, 2, h); x.fillRect(0, i, w, 2); }
    } else {
      x.fillStyle = f.base; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 16; i++) {
        x.fillStyle = f.tones[i % f.tones.length]; x.fillRect(0, i * 32, w, 31);
        x.fillStyle = 'rgba(70,45,25,.32)'; x.fillRect(0, i * 32 + 31, w, 1);
        const off = (i * 137) % 256; x.fillRect(off, i * 32, 1.5, 31); x.fillRect(off + 256, i * 32, 1.5, 31);
      }
    }
  });
}

/* jendela: langit sama, pemandangan berbeda per tokoh */
const winTex = canvasTex(320, 220);
let winDrawnTod = -1, viewT = 1;
const NIGHT_INK = new T.Color('#1c2640');
const dusk = (c, k = 1) => '#' + new T.Color(c).lerp(NIGHT_INK, (1 - viewT) * k).getHexString();
const winGlow = (x, X, Y, W, H, i) => { x.fillStyle = viewT < 0.5 ? (prand(i) < 0.55 ? '#ffd77a' : 'rgba(255,255,255,.08)') : 'rgba(255,255,255,.35)'; x.fillRect(X, Y, W, H); };
function tri(x, a, b, c, col) { x.fillStyle = col; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.lineTo(c[0], c[1]); x.fill(); }
function treeBall(x, X, Y, r, col) { x.fillStyle = dusk('#6b4a32'); x.fillRect(X - 2, Y, 4, r + 6); x.fillStyle = dusk(col); x.beginPath(); x.arc(X, Y, r, 0, 7); x.fill(); }
function house(x, X, Y, W, h, body, roof, i) {
  x.fillStyle = dusk(body); x.fillRect(X, Y, W, h - Y);
  tri(x, [X - 6, Y + 1], [X + W / 2, Y - 26], [X + W + 6, Y + 1], dusk(roof));
  winGlow(x, X + 8, Y + 12, 12, 10, i); winGlow(x, X + W - 20, Y + 12, 12, 10, i + 1);
  x.fillStyle = dusk('#7a5235'); x.fillRect(X + W / 2 - 6, h - 24, 12, 24);
}
const VIEWS = {
  city(x, w, h) {
    [[0, 120, 50], [45, 95, 40], [80, 135, 55], [130, 105, 45], [170, 80, 38], [205, 125, 50], [250, 100, 42], [288, 130, 40]].forEach(([bx, by, bw], i) => {
      x.fillStyle = dusk(i % 2 ? '#5f7d99' : '#6f8ba5'); x.fillRect(bx, by, bw, h - by);
      for (let wy = by + 10; wy < h - 10; wy += 16) for (let wx = bx + 7; wx < bx + bw - 8; wx += 12) winGlow(x, wx, wy, 5, 7, wx * 7 + wy * 3 + i);
    });
    x.fillStyle = dusk('#7fb07a'); x.fillRect(0, h - 14, w, 14);
  },
  suburb(x, w, h) {
    x.fillStyle = dusk('#a7d39a'); x.beginPath(); x.ellipse(160, h + 50, 280, 120, 0, 0, 7); x.fill();
    [[18, 150, 60, '#f2b880', '#c0503a'], [96, 162, 52, '#f6e3b4', '#4f6d8f'], [166, 148, 64, '#cfe0f2', '#c0503a'], [246, 160, 56, '#f6c9c9', '#7a5235']]
      .forEach(([X, Y, W, b, r], i) => house(x, X, Y, W, h, b, r, i * 5));
    [[86, 160, 14], [158, 150, 12], [236, 158, 13], [310, 150, 15]].forEach(([X, Y, r]) => treeBall(x, X, Y, r, '#4f8d5c'));
    x.fillStyle = dusk('#f4efe6'); for (let i = 0; i < w; i += 10) x.fillRect(i, h - 18, 3, 12);
    x.fillRect(0, h - 15, w, 2);
  },
  park(x, w, h) {
    x.fillStyle = dusk('#bfe0a8'); x.beginPath(); x.ellipse(70, h + 10, 200, 90, 0, 0, 7); x.fill();
    x.fillStyle = dusk('#a3d08c'); x.beginPath(); x.ellipse(270, h + 20, 190, 95, 0, 0, 7); x.fill();
    x.fillStyle = dusk('#8fc7e6'); x.beginPath(); x.ellipse(200, h - 22, 70, 14, 0, 0, 7); x.fill();
    [[30, 150, 18], [60, 162, 14], [120, 146, 20], [258, 150, 17], [292, 160, 19], [160, 170, 12]].forEach(([X, Y, r]) => treeBall(x, X, Y, r, '#5a9e5f'));
    x.strokeStyle = dusk('#e8d6b0'); x.lineWidth = 7; x.beginPath(); x.moveTo(80, h); x.quadraticCurveTo(140, h - 30, 120, h - 46); x.stroke();
  },
  hills(x, w, h) {
    tri(x, [-20, h], [90, 70], [210, h], dusk('#7fa0b8')); tri(x, [120, h], [240, 92], [360, h], dusk('#6f93ad'));
    tri(x, [72, 92], [90, 70], [108, 92], dusk('#f4f6f8', 0.6)); tri(x, [224, 110], [240, 92], [256, 110], dusk('#f4f6f8', 0.6));
    x.fillStyle = dusk('#8cc47e'); x.beginPath(); x.ellipse(160, h + 30, 260, 80, 0, 0, 7); x.fill();
    for (let i = 0; i < 9; i++) { const X = 10 + i * 38, Y = h - 30 - (i % 3) * 8; tri(x, [X - 11, Y + 16], [X, Y - 16], [X + 11, Y + 16], dusk(i % 2 ? '#2f6b3a' : '#3f7d45')); }
  },
  kampung(x, w, h) {
    tri(x, [40, h], [170, 78], [320, h], dusk('#7d9fb5'));
    for (let i = 0; i < 6; i++) { x.fillStyle = dusk(i % 2 ? '#9cc95a' : '#86b84a'); x.fillRect(0, 150 + i * 12, w, 12); }
    x.fillStyle = dusk('#6f9e3c'); for (let i = 0; i < 6; i++) for (let j = 0; j < w; j += 9) x.fillRect(j + (i % 2) * 4, 153 + i * 12, 2, 6);
    [[30, 140, 54, '#f3e3c0', '#c8553d'], [210, 146, 60, '#fdf0d5', '#b5482f']].forEach(([X, Y, W, b, r], i) => house(x, X, Y, W, Y + 34, b, r, i * 3 + 2));
    [[120, 150], [290, 156]].forEach(([X, Y]) => {
      x.strokeStyle = dusk('#8a6a4a'); x.lineWidth = 5; x.beginPath(); x.moveTo(X, Y + 50); x.quadraticCurveTo(X + 8, Y + 10, X + 2, Y - 40); x.stroke();
      x.strokeStyle = dusk('#3f7d45'); x.lineWidth = 5;
      [[-34, 10], [34, 10], [-26, -14], [26, -14], [0, -24]].forEach(([dx, dy]) => { x.beginPath(); x.moveTo(X + 2, Y - 40); x.quadraticCurveTo(X + 2 + dx * 0.5, Y - 52 + dy * 0.3, X + 2 + dx, Y - 40 + dy + 14); x.stroke(); });
    });
  },
  street(x, w, h) {
    [['#f2c94c', '#e4572e'], ['#9fd3c7', '#2f80ed'], ['#f6c9c9', '#27ae60'], ['#e8d6b0', '#d9534f'], ['#cfe0f2', '#f2994a']].forEach(([f, a], i) => {
      const X = i * 66, Y = 92 + (i % 2) * 14;
      x.fillStyle = dusk(f); x.fillRect(X, Y, 64, h - Y);
      x.fillStyle = dusk('#ffffff'); x.fillRect(X + 6, Y + 8, 52, 14);
      x.fillStyle = dusk(a); x.fillRect(X + 10, Y + 12, 30, 6);
      for (let s = 0; s < 8; s++) { x.fillStyle = dusk(s % 2 ? a : '#ffffff'); x.fillRect(X + s * 8, Y + 44, 8, 12); }
      winGlow(x, X + 10, Y + 28, 14, 10, i * 3); winGlow(x, X + 38, Y + 28, 14, 10, i * 3 + 1);
      x.fillStyle = dusk('#3a3f4a'); x.fillRect(X + 8, Y + 60, 48, h - Y - 74);
    });
    x.fillStyle = dusk('#5b6270'); x.fillRect(0, h - 16, w, 16);
    x.fillStyle = dusk('#f4efe6'); for (let i = 6; i < w; i += 34) x.fillRect(i, h - 9, 16, 3);
  }
};
function drawWindow(t) {
  winDrawnTod = t; viewT = t;
  winTex.draw((x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h);
    const top = new T.Color('#0f1a33').lerp(new T.Color('#7cc3ec'), t), bot = new T.Color('#3a3f66').lerp(new T.Color('#d8f0fb'), t);
    g.addColorStop(0, '#' + top.getHexString()); g.addColorStop(1, '#' + bot.getHexString());
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    if (t > 0.5) {
      x.fillStyle = 'rgba(255,236,170,' + t + ')'; x.beginPath(); x.arc(250, 55, 24, 0, 7); x.fill();
      x.fillStyle = 'rgba(255,255,255,.9)';
      [[70, 50, 1], [150, 85, 0.8]].forEach(([cx, cy, s]) => { x.beginPath(); x.arc(cx, cy, 16 * s, 0, 7); x.arc(cx + 18 * s, cy - 8 * s, 20 * s, 0, 7); x.arc(cx + 40 * s, cy, 15 * s, 0, 7); x.fill(); });
    } else {
      x.fillStyle = '#f4f1d0'; x.beginPath(); x.arc(250, 55, 18, 0, 7); x.fill();
      x.fillStyle = '#ffffff'; for (let i = 0; i < 24; i++) x.fillRect((i * 97) % w, (i * 53) % 110, 2, 2);
    }
    (VIEWS[TH.view] || VIEWS.city)(x, w, h);
  });
}
const win = new T.Group(); add(room, win, 2.6, 3.25, -5.19);
const glass = new T.Mesh(new T.PlaneGeometry(2.7, 1.85), new T.MeshBasicMaterial({ map: winTex.tex, toneMapped: false }));
win.add(glass);
[[0, 0.98, 2.95, 0.14], [0, -0.98, 2.95, 0.14], [-1.4, 0, 0.14, 2.05], [1.4, 0, 0.14, 2.05], [0, 0, 0.08, 1.85], [0, 0.1, 2.7, 0.07]].forEach(([x, y, w, h]) => add(win, box(w, h, 0.14, '#ffffff'), x, y, 0.06));
add(win, box(3.2, 0.12, 0.38, '#ffffff'), 0, -1.08, 0.16);
const curtainMat = tmat('#f6cf63');
add(win, box(0.55, 2.5, 0.08, curtainMat), -1.75, 0.05, 0.12);
add(win, box(0.55, 2.5, 0.08, curtainMat), 1.75, 0.05, 0.12);
add(win, box(4.2, 0.08, 0.08, '#8a6a4a'), 0, 1.32, 0.16);

/* bingkai di dinding kiri: gambarnya mengikuti tokoh */
const picTex = canvasTex(200, 150);
function person(x, X, Y, s, body, hair) {
  x.fillStyle = body; x.beginPath(); x.ellipse(X, Y + 34 * s, 16 * s, 24 * s, 0, 0, 7); x.fill();
  x.fillStyle = '#f0c39b'; x.beginPath(); x.arc(X, Y, 12 * s, 0, 7); x.fill();
  x.fillStyle = hair; x.beginPath(); x.arc(X, Y - 3 * s, 12 * s, Math.PI, 0); x.fill();
}
const PICS = {
  mountain(x, w, h) {
    x.fillStyle = '#bfe3f2'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#f7d36b'; x.beginPath(); x.arc(150, 40, 18, 0, 7); x.fill();
    tri(x, [0, 150], [60, 60], [120, 150], '#6aa874'); tri(x, [70, 150], [140, 75], [210, 150], '#4f8d5c');
  },
  family(x, w, h) {
    x.fillStyle = '#fdf3e1'; x.fillRect(0, 0, w, h); x.fillStyle = '#cfe3f0'; x.fillRect(0, 0, w, 70);
    person(x, 58, 52, 1.25, '#27365e', '#2a2725'); person(x, 142, 56, 1.15, '#c8553d', '#1f1a17');
    person(x, 88, 86, 0.8, '#f2b705', '#2a2725'); person(x, 114, 90, 0.72, '#5b9a68', '#1f1a17');
  },
  crayon(x, w, h) {
    x.fillStyle = '#fffdf6'; x.fillRect(0, 0, w, h); x.lineWidth = 3; x.lineCap = 'round';
    x.strokeStyle = '#f2b705'; x.fillStyle = '#f6d55c'; x.beginPath(); x.arc(160, 34, 16, 0, 7); x.fill();
    for (let i = 0; i < 8; i++) { const a = i * 0.785; x.beginPath(); x.moveTo(160 + Math.cos(a) * 22, 34 + Math.sin(a) * 22); x.lineTo(160 + Math.cos(a) * 32, 34 + Math.sin(a) * 32); x.stroke(); }
    x.fillStyle = '#f29e8e'; x.fillRect(26, 70, 58, 50); tri(x, [18, 72], [55, 36], [92, 72], '#d9534f');
    x.fillStyle = '#8fc7e6'; x.fillRect(42, 84, 16, 16);
    x.strokeStyle = '#3b6fb6';
    [[120, 80, 1], [146, 80, 1], [133, 96, 0.6]].forEach(([X, Y, s]) => {
      x.beginPath(); x.arc(X, Y, 8 * s, 0, 7); x.stroke();
      x.beginPath(); x.moveTo(X, Y + 8 * s); x.lineTo(X, Y + 30 * s); x.moveTo(X - 10 * s, Y + 16 * s); x.lineTo(X + 10 * s, Y + 16 * s);
      x.moveTo(X, Y + 30 * s); x.lineTo(X - 7 * s, Y + 44 * s); x.moveTo(X, Y + 30 * s); x.lineTo(X + 7 * s, Y + 44 * s); x.stroke();
    });
    x.strokeStyle = '#5b9a68'; for (let i = 4; i < w; i += 9) { x.beginPath(); x.moveTo(i, 146); x.lineTo(i + 4, 134); x.stroke(); }
  },
  award(x, w, h) {
    x.fillStyle = '#fbf6e8'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#c9a54a'; x.lineWidth = 4; x.strokeRect(8, 8, w - 16, h - 16);
    x.fillStyle = '#5f6b78'; x.font = '700 15px ' + BODY; x.textAlign = 'center'; x.fillText('PENGHARGAAN', w / 2, 40);
    x.fillStyle = '#2f3542'; x.font = '800 20px ' + DISPLAY; x.fillText('Pegawai Teladan', w / 2, 72);
    x.fillStyle = '#9aa5b1'; x.fillRect(50, 88, 100, 3); x.fillRect(64, 98, 72, 3);
    x.fillStyle = '#e0b84a'; x.beginPath(); x.arc(w / 2, 124, 14, 0, 7); x.fill();
  },
  peak(x, w, h) {
    x.fillStyle = '#ffe3c2'; x.fillRect(0, 0, w, h);
    tri(x, [-10, 150], [100, 40], [210, 150], '#5f7d99'); tri(x, [80, 62], [100, 40], [120, 62], '#ffffff');
    x.fillStyle = '#3a3f4a'; x.fillRect(99, 14, 3, 28); x.fillStyle = '#e4572e'; x.fillRect(102, 14, 24, 14);
    x.fillStyle = '#8cc47e'; x.fillRect(0, 128, w, 22);
  },
  abstract(x, w, h) {
    x.fillStyle = '#1f2a30'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#e4572e'; x.beginPath(); x.arc(70, 70, 44, 0, 7); x.fill();
    x.fillStyle = '#f2c14e'; x.fillRect(110, 26, 60, 60);
    tri(x, [40, 150], [120, 70], [190, 150], '#2b9c8f');
    x.strokeStyle = '#ffffff'; x.lineWidth = 3; x.beginPath(); x.moveTo(10, 120); x.bezierCurveTo(60, 90, 120, 150, 190, 110); x.stroke();
  },
  tumpeng(x, w, h) {
    x.fillStyle = '#fff4dc'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#5b9a68'; x.beginPath(); x.ellipse(100, 120, 80, 20, 0, 0, 7); x.fill();
    tri(x, [62, 118], [100, 34], [138, 118], '#f2c14e');
    [[40, 116, '#c8553d'], [160, 116, '#7a5235'], [56, 128, '#f29e8e'], [146, 128, '#e9a23b']].forEach(([X, Y, c]) => { x.fillStyle = c; x.beginPath(); x.arc(X, Y, 9, 0, 7); x.fill(); });
    x.fillStyle = '#7a5235'; x.font = '800 15px ' + DISPLAY; x.textAlign = 'center'; x.fillText('Katering Maya', w / 2, 24);
  },
  warung(x, w, h) {
    x.fillStyle = '#2f7a5f'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#f2c94c'; x.fillRect(0, 0, w, 14); x.fillRect(0, h - 14, w, 14);
    x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.font = '800 26px ' + DISPLAY; x.fillText('WARUNG', w / 2, 62); x.fillText('SINTA', w / 2, 92);
    x.fillStyle = '#fdf0c4'; x.font = '600 13px ' + BODY; x.fillText('Sembako · Jajan · Es', w / 2, 118);
  }
};
function drawPic(kind) { picTex.draw(PICS[kind] || PICS.mountain); }
const pic = new T.Group(); add(room, pic, -5.18, 3.35, -1.9); pic.rotation.y = Math.PI / 2;
add(pic, box(1.5, 1.15, 0.08, '#7a5235'), 0, 0, 0);
add(pic, new T.Mesh(new T.PlaneGeometry(1.3, 0.95), new T.MeshStandardMaterial({ map: picTex.tex, roughness: 0.9 })), 0, 0, 0.05);

/* ---------- PERABOT KHUSUS TOKOH ----------
   Tempat kosong yang dipakai (tidak menutupi benda interaktif):
   A pojok belakang kiri (-4.4, -4.7) · F lantai di depan dinding belakang (-3.05, -4.8) · C bawah jendela (0.15, -4.8)
   B depan kiri (-3.8, 4.2) · D depan kanan (4.1, 3.9) · dinding belakang di atas A/F (x -4.9 s.d. -2.3, y 2.9 s.d. 4.6) */
function grp(p, x, y, z, ry = 0) { const g = new T.Group(); g.position.set(x, y, z); g.rotation.y = ry; p.add(g); return g; }
function flat(p, x, y, z, ry, w, h, px, drawFn, o) { // papan bergambar (kanvas) menempel di dinding
  const g = grp(p, x, y, z, ry);
  if (!o || o.frame !== false) add(g, box(w + 0.14, h + 0.14, 0.06, (o && o.frame) || '#7a5235'), 0, 0, 0);
  const t = canvasTex(Math.round(w * px), Math.round(h * px)); t.draw(drawFn);
  add(g, new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: t.tex, roughness: 0.9 })), 0, 0, 0.035);
  return g;
}
function legs4(p, w, d, h, c, t = 0.06) { [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => add(p, box(t, h, t, c), a * (w / 2 - t), h / 2, b * (d / 2 - t))); }
function bookshelf(p, x, z, wood, cols) {
  const s = grp(p, x, 0, z);
  add(s, box(1.3, 2.8, 0.06, wood), 0, 1.4, -0.32);
  [-0.62, 0.62].forEach(sx => add(s, box(0.06, 2.8, 0.7, wood), sx, 1.4, 0));
  [0.04, 0.8, 1.55, 2.3, 2.77].forEach(y => add(s, box(1.3, 0.06, 0.7, wood), 0, y, 0));
  [0.07, 0.83, 1.58].forEach((y, r) => {
    for (let i = 0; i < 5; i++) {
      const hh = 0.5 + ((i + r) % 3) * 0.08;
      const b = add(s, box(0.17, hh, 0.46, cols[(i + r * 2) % cols.length]), -0.42 + i * 0.205, y + hh / 2, 0.02);
      if ((i + r) % 4 === 3) { b.rotation.z = 0.2; b.position.x += 0.04; }
    }
  });
  return s;
}
function potPlant(p, x, z, o = {}) {
  const g = grp(p, x, 0, z), ph = o.potH || 0.55, pr = o.potR || 0.3;
  add(g, cyl(pr, pr * 0.78, ph, o.pot || '#c8693f', 10), 0, ph / 2, 0);
  add(g, cyl(pr * 0.9, pr * 0.9, 0.04, '#5a3e2b', 10), 0, ph, 0);
  if (o.kind === 'snake') {
    for (let i = 0; i < 8; i++) {
      const lh = 0.8 + (i % 3) * 0.22, l = add(g, box(0.1, lh, 0.03, i % 2 ? '#2f6b3a' : '#4a8a4f'), Math.cos(i * 2.4) * 0.13, ph + lh / 2, Math.sin(i * 2.4) * 0.13);
      l.rotation.set(Math.sin(i * 1.3) * 0.16, i * 0.8, Math.cos(i * 1.7) * 0.16);
    }
  } else if (o.kind === 'monstera') {
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9, r = 0.28 + (i % 3) * 0.1, y = ph + 0.55 + (i % 3) * 0.32;
      const st = add(g, cyl(0.02, 0.025, y - ph, '#4a7a3f', 4), Math.cos(a) * r * 0.5, ph + (y - ph) / 2, Math.sin(a) * r * 0.5);
      st.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
      const lf = add(g, ball(0.3, i % 2 ? '#2f7a45' : '#3d8c4f'), Math.cos(a) * r, y, Math.sin(a) * r);
      lf.scale.set(1, 0.14, 0.75); lf.rotation.set(0.3 * Math.sin(a), a, 0.3);
    }
  } else {
    const th = o.h || 0.9;
    add(g, cyl(0.04, 0.05, th, '#6b4a32', 5), 0, ph + th / 2, 0);
    [[0, 1, 0, 0.42], [0.24, 0.78, 0.1, 0.3], [-0.22, 0.84, -0.12, 0.32]].forEach(([dx, dy, dz, r]) => add(g, ball(r, o.leaf || '#4f8d5c'), dx, ph + th * dy + 0.15, dz));
  }
  return g;
}
function floorLamp(p, x, z, shade) {
  const g = grp(p, x, 0, z);
  add(g, cyl(0.24, 0.28, 0.06, '#3a3f4a', 12), 0, 0.03, 0);
  add(g, cyl(0.03, 0.03, 2.2, '#3a3f4a', 6), 0, 1.13, 0);
  add(g, mesh(new T.CylinderGeometry(0.24, 0.38, 0.42, 12, 1, true), tmat(shade, { side: T.DoubleSide, emissive: shade, emissiveIntensity: 0.2 })), 0, 2.3, 0);
  return g;
}
function wallClock(p, x, y, z, ry, c, hh, mm) {
  const g = grp(p, x, y, z, ry);
  add(g, cyl(0.38, 0.38, 0.08, c, 20), 0, 0, 0).rotation.x = Math.PI / 2;
  add(g, cyl(0.32, 0.32, 0.02, '#fbfaf6', 20), 0, 0, 0.045).rotation.x = Math.PI / 2;
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; add(g, box(0.025, i % 3 ? 0.04 : 0.07, 0.01, '#3a3f4a'), Math.sin(a) * 0.26, Math.cos(a) * 0.26, 0.06).rotation.z = -a; }
  const hA = grp(g, 0, 0, 0.065); add(hA, box(0.035, 0.16, 0.012, '#222222'), 0, 0.07, 0); hA.rotation.z = -((hh % 12) + mm / 60) / 12 * Math.PI * 2;
  const mA = grp(g, 0, 0, 0.072); add(mA, box(0.025, 0.24, 0.012, '#222222'), 0, 0.1, 0); mA.rotation.z = -mm / 60 * Math.PI * 2;
  return g;
}
function standFan(p, x, z, ry, c, spin) {
  const g = grp(p, x, 0, z, ry);
  add(g, cyl(0.28, 0.32, 0.08, c, 12), 0, 0.04, 0);
  add(g, cyl(0.035, 0.035, 1.25, '#d8dde3', 6), 0, 0.66, 0);
  const head = grp(g, 0, 1.38, 0);
  add(head, cyl(0.1, 0.12, 0.22, c, 10), 0, 0, -0.1).rotation.x = Math.PI / 2;
  add(head, torus(0.36, 0.025, '#d8dde3'), 0, 0, 0.06);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; add(head, box(0.012, 0.7, 0.012, '#d8dde3'), 0, 0, 0.09).rotation.z = a; }
  const blades = grp(head, 0, 0, 0.04);
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; add(blades, box(0.15, 0.28, 0.015, '#8fc3e8'), Math.sin(a) * 0.17, Math.cos(a) * 0.17, 0).rotation.z = -a; }
  add(head, ball(0.06, c), 0, 0, 0.08);
  spin.push(blades);
  return g;
}
function backpack(p, x, z, ry, c, c2) {
  const g = grp(p, x, 0, z, ry);
  add(g, rbox(0.55, 0.7, 0.32, 0.1, c), 0, 0.36, 0);
  add(g, rbox(0.42, 0.3, 0.1, 0.05, c2), 0, 0.25, 0.18);
  add(g, torus(0.1, 0.025, '#3a3f4a', Math.PI), 0, 0.71, 0);
  return g;
}
function gasCyl(p, x, z) {
  const g = grp(p, x, 0, z);
  add(g, cyl(0.16, 0.16, 0.06, '#5b8f35', 10), 0, 0.03, 0);
  add(g, ball(0.21, '#7cbf4a', undefined, 1), 0, 0.29, 0);
  add(g, cyl(0.07, 0.07, 0.1, '#5b8f35', 8), 0, 0.52, 0);
  add(g, cyl(0.035, 0.035, 0.07, '#c9ced4', 6), 0, 0.6, 0);
  return g;
}
function bunting(p, x0, x1, y, z, cols) {
  const n = 8, pts = [];
  for (let i = 0; i < n; i++) { const t = i / (n - 1); pts.push([x0 + (x1 - x0) * t, y - Math.sin(t * Math.PI) * 0.28]); }
  pts.forEach(([X, Y], i) => {
    const f = add(p, cyl(0.13, 0.005, 0.26, cols[i % cols.length], 3), X, Y - 0.14, z); f.scale.z = 0.25;
    if (i) { const [pX, pY] = pts[i - 1], l = Math.hypot(X - pX, Y - pY); add(p, box(l, 0.015, 0.015, '#7a5235'), (X + pX) / 2, (Y + pY) / 2, z).rotation.z = Math.atan2(Y - pY, X - pX); }
  });
}
const drawText = (bg, lines) => (x, w, h) => {
  x.fillStyle = bg; x.fillRect(0, 0, w, h); x.textAlign = 'center';
  lines.forEach(([txt, font, col, y]) => { x.fillStyle = col; x.font = font; x.fillText(txt, w / 2, y * h); });
};

const DECOR = {
  Andi(d, spin) {
    const fc = grp(d, -4.45, 0, -4.75);
    add(fc, rbox(1.0, 1.5, 0.6, 0.03, '#8d99a6'), 0, 0.75, 0);
    for (let i = 0; i < 3; i++) { add(fc, box(0.86, 0.4, 0.03, '#a7b2bd'), 0, 0.3 + i * 0.46, 0.3); add(fc, box(0.26, 0.05, 0.05, '#5f6b78'), 0, 0.42 + i * 0.46, 0.33); }
    ['#d9534f', '#315d8a', '#f2b705', '#e9eef4', '#5b9a68'].forEach((c, i) => add(fc, box(0.62, 0.06, 0.42, c), 0.02 * (i % 2 ? 1 : -1), 1.53 + i * 0.065, 0).rotation.y = (i % 3 - 1) * 0.12);
    flat(d, -3.05, 3.7, -5.16, 0, 1.4, 0.9, 160, (x, w, h) => {
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#2f80ed'; x.lineWidth = 4; x.beginPath(); x.moveTo(14, h - 20); [[50, h - 44], [90, h - 36], [130, h - 74], [170, h - 60]].forEach(([a, b]) => x.lineTo(a, b)); x.stroke();
      x.strokeStyle = '#3a3f4a'; x.lineWidth = 2; x.beginPath(); x.moveTo(12, 12); x.lineTo(12, h - 12); x.lineTo(w * 0.62, h - 12); x.stroke();
      [['#f6d55c', 0.7, 0.12], ['#f29e8e', 0.82, 0.45], ['#8fc7e6', 0.68, 0.6]].forEach(([c, a, b]) => { x.fillStyle = c; x.fillRect(w * a, h * b, 34, 30); });
      x.fillStyle = '#d9534f'; x.font = '800 16px ' + DISPLAY; x.textAlign = 'left'; x.fillText('TARGET', 24, 28);
    }, { frame: '#c9ced4' });
    wallClock(d, -4.45, 3.65, -5.16, 0, '#3a3f4a', 9, 50);
    const cs = grp(d, -3.05, 0, -4.8);
    add(cs, box(0.7, 0.85, 0.45, '#5f6b78'), 0, 0.425, 0);
    add(cs, box(0.3, 0.42, 0.32, '#2f3542'), -0.15, 1.06, 0);
    add(cs, cyl(0.07, 0.08, 0.15, '#6b4a32', 10), -0.15, 0.93, 0.1);
    [[0.12, -0.1], [0.24, 0.06], [0.1, 0.12]].forEach(([a, b]) => add(cs, cyl(0.055, 0.05, 0.11, '#ffffff', 10), a, 0.905, b));
    potPlant(d, 0.15, -4.8, { kind: 'snake', pot: '#e9eef4', potR: 0.26 });
    const bx = grp(d, -3.8, 0, 4.2, 0.2);
    [[0, 0.2, 0], [0, 0.6, 0], [0.66, 0.2, 0.05]].forEach(([a, b, c], i) => { add(bx, box(0.6, 0.4, 0.45, '#c8a26b'), a, b, c).rotation.y = (i - 1) * 0.06; add(bx, box(0.22, 0.12, 0.01, '#ffffff'), a, b, c + 0.23); });
    const bk = grp(d, 4.1, 0, 3.9, -0.6);
    add(bk, box(1.0, 0.08, 0.36, '#3a3f4a'), 0, 0.04, 0);
    add(bk, cyl(0.3, 0.3, 0.08, '#5f6b78', 16), 0.32, 0.38, 0).rotation.x = Math.PI / 2;
    add(bk, box(0.06, 0.75, 0.06, '#3a3f4a'), -0.18, 0.45, 0).rotation.z = 0.2;
    add(bk, rbox(0.3, 0.07, 0.2, 0.03, '#2f3542'), -0.25, 0.85, 0);
    add(bk, box(0.06, 0.85, 0.06, '#3a3f4a'), 0.38, 0.55, 0).rotation.z = -0.25;
    add(bk, box(0.06, 0.06, 0.5, '#2f3542'), 0.48, 0.98, 0);
    add(bk, box(0.06, 0.38, 0.44, '#7fa3dc'), 0.52, 0.8, 0);
  },
  Bayu(d, spin) {
    bookshelf(d, -4.4, -4.75, '#6d4c35', ['#2f4a73', '#d9534f', '#f2b705', '#5b9a68', '#e9eef4', '#8e6bb8']);
    const gl = grp(d, -4.05, 2.8, -4.75);
    add(gl, cyl(0.12, 0.15, 0.05, '#6d4c35', 8), 0, 0.03, 0); add(gl, cyl(0.015, 0.015, 0.2, '#c9b38f', 4), 0, 0.12, 0);
    add(gl, ball(0.2, '#4f8fd1', undefined, 1), 0, 0.38, 0); add(gl, ball(0.1, '#6aa874'), 0.12, 0.44, 0.08); add(gl, ball(0.08, '#6aa874'), -0.1, 0.3, 0.12);
    floorLamp(d, -3.05, -4.8, '#f3e3c0');
    wallClock(d, -3.05, 3.9, -5.16, 0, '#2f4a73', 6, 30);
    const mt = grp(d, 0.15, 0, -4.8);
    add(mt, box(0.85, 0.06, 0.55, '#8a5f40'), 0, 0.78, 0); legs4(mt, 0.85, 0.55, 0.75, '#6d4c35');
    add(mt, rbox(0.32, 0.22, 0.24, 0.03, '#ffffff'), -0.18, 0.92, 0);
    add(mt, box(0.04, 0.13, 0.01, '#d9534f'), -0.18, 0.93, 0.125); add(mt, box(0.13, 0.04, 0.01, '#d9534f'), -0.18, 0.93, 0.125);
    ['#d9534f', '#f2b705', '#5b9a68', '#3b6fb6', '#8e6bb8', '#e07b1f', '#e9eef4'].forEach((c, i) => add(mt, box(0.045, 0.04, 0.08, c), 0.02 + i * 0.05, 0.83, 0.1));
    add(mt, cyl(0.05, 0.045, 0.15, '#cfe8f5', 10), 0.26, 0.885, -0.12);
    backpack(d, -4.0, 4.15, 0.45, '#d9534f', '#e8776f');
    backpack(d, -3.3, 4.45, -0.3, '#3b6fb6', '#6a93cf');
    add(d, ball(0.2, '#ffffff', undefined, 1), -2.7, 0.2, 4.0);
    standFan(d, 4.1, 3.9, -0.75, '#3b6fb6', spin);
  },
  Maya(d, spin) {
    const k = grp(d, -4.35, 0, -4.75);
    add(k, box(1.35, 0.92, 0.62, '#f1e3c8'), 0, 0.46, 0);
    [-0.33, 0.33].forEach(x => { add(k, box(0.62, 0.74, 0.02, '#e3cfa8'), x, 0.46, 0.32); add(k, box(0.04, 0.16, 0.04, '#7a5a44'), x + (x < 0 ? 0.22 : -0.22), 0.6, 0.34); });
    add(k, box(1.45, 0.06, 0.7, '#7a5a44'), 0, 0.95, 0);
    add(k, box(0.7, 0.08, 0.45, '#2f3238'), 0.25, 1.02, 0);
    [0.08, 0.42].forEach(x => add(k, torus(0.09, 0.02, '#5a5f66'), x, 1.07, 0).rotation.x = Math.PI / 2);
    add(k, mesh(new T.SphereGeometry(0.2, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), tmat('#3a3f4a', { side: T.DoubleSide })), 0.08, 1.27, 0);
    add(k, cyl(0.16, 0.15, 0.24, '#b8bec6', 14), 0.42, 1.2, 0); add(k, cyl(0.17, 0.17, 0.02, '#9aa5b1', 14), 0.42, 1.33, 0);
    add(k, box(0.36, 0.03, 0.26, '#c89b6d'), -0.4, 0.995, 0.05);
    [['#d9534f', -0.48], ['#5b9a68', -0.36], ['#d9534f', -0.3]].forEach(([c, x]) => add(k, ball(0.04, c), x, 1.04, 0.06));
    add(k, box(1.3, 0.05, 0.3, '#7a5a44'), 0, 2.4, -0.25);
    ['#d9534f', '#f2b705', '#8a5f40', '#5b9a68', '#e9eef4'].forEach((c, i) => add(k, cyl(0.07, 0.07, 0.18, c, 8), -0.5 + i * 0.25, 2.52, -0.25));
    gasCyl(d, -3.35, -4.85);
    const fr = grp(d, 0.12, 0, -4.8);
    add(fr, rbox(0.85, 2.0, 0.7, 0.06, '#f1f3f5'), 0, 1.0, 0);
    add(fr, box(0.8, 0.02, 0.01, '#c9ced4'), 0, 1.35, 0.355);
    add(fr, box(0.04, 0.35, 0.05, '#9aa5b1'), 0.33, 1.65, 0.37); add(fr, box(0.04, 0.35, 0.05, '#9aa5b1'), 0.33, 0.95, 0.37);
    [['#f29e8e', -0.2, 1.7], ['#f6d55c', 0.0, 1.62], ['#8fc7e6', -0.1, 1.85]].forEach(([c, x, y]) => add(fr, box(0.09, 0.09, 0.02, c), x, y, 0.36));
    flat(d, -2.9, 3.55, -5.16, 0, 1.0, 0.75, 170, drawText('#2f4a3a', [['MENU HARI INI', '800 15px ' + DISPLAY, '#f6d55c', 0.2], ['Nasi kotak', '600 14px ' + BODY, '#ffffff', 0.45], ['Ayam bakar', '600 14px ' + BODY, '#ffffff', 0.63], ['Tumpeng', '600 14px ' + BODY, '#ffffff', 0.81]]), { frame: '#8a5f40' });
    const tb = grp(d, -3.7, 0, 4.1, 0.15);
    add(tb, box(1.3, 0.06, 0.7, '#c89b6d'), 0, 0.78, 0); legs4(tb, 1.3, 0.7, 0.75, '#8a5f40');
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - (i === 2 ? 1 : 0); j++) { add(tb, box(0.3, 0.11, 0.3, '#ffffff'), -0.4 + i * 0.36, 0.87 + j * 0.12, -0.12); add(tb, box(0.31, 0.02, 0.31, '#e86f3c'), -0.4 + i * 0.36, 0.87 + j * 0.12, -0.12); }
    add(tb, cyl(0.17, 0.17, 0.24, '#f4f6f8', 14), 0.35, 0.93, 0.18); add(tb, ball(0.17, '#e9eef4'), 0.35, 1.05, 0.18).scale.y = 0.45;
    [[4.1, 3.9, 0.2], [3.45, 4.3, -0.3]].forEach(([x, z, r]) => { const s = grp(d, x, 0, z, r); add(s, rbox(0.6, 0.72, 0.4, 0.1, '#eee6d2'), 0, 0.36, 0); add(s, box(0.61, 0.13, 0.41, '#5b9a68'), 0, 0.42, 0); add(s, cyl(0.06, 0.08, 0.1, '#eee6d2', 6), 0, 0.76, 0); });
  },
  Rina(d, spin) {
    const tc = grp(d, -4.4, 0, -4.75);
    add(tc, box(1.3, 1.1, 0.55, '#f6f1ea'), 0, 0.55, 0);
    ['#f29e8e', '#8fc7c0', '#f6d55c', '#a8c5ea'].forEach((c, i) => add(tc, box(0.54, 0.4, 0.06, c), (i % 2 ? 0.3 : -0.3), 0.32 + Math.floor(i / 2) * 0.48, 0.28));
    const ted = grp(tc, 0.3, 1.1, 0);
    add(ted, ball(0.2, '#b07a4f'), 0, 0.18, 0).scale.y = 1.1; add(ted, ball(0.15, '#b07a4f'), 0, 0.48, 0.02);
    [-0.1, 0.1].forEach(x => add(ted, ball(0.055, '#9a6840'), x, 0.6, 0)); add(ted, ball(0.055, '#e8c9a4'), 0, 0.46, 0.14);
    [[-0.17, 0.24], [0.17, 0.24]].forEach(([x, y]) => add(ted, ball(0.07, '#9a6840'), x, y, 0.05));
    const ap = grp(d, -3.05, 0, -4.85);
    add(ap, rbox(0.45, 0.95, 0.4, 0.06, '#f4f6f8'), 0, 0.475, 0);
    add(ap, cyl(0.15, 0.15, 0.02, '#9aa5b1', 16), 0, 0.955, 0);
    add(ap, box(0.14, 0.03, 0.01, tmat('#6fd3ff', { emissive: '#6fd3ff', emissiveIntensity: 0.9 })), 0, 0.78, 0.205);
    bunting(d, -4.9, -2.5, 4.55, -5.12, ['#f29e8e', '#8fc7c0', '#f6d55c', '#a8c5ea']);
    const bl = grp(d, -3.8, 0, 4.2);
    [[0, 0.13, 0, '#f29e8e'], [0.3, 0.13, 0.04, '#8fc7c0'], [0.15, 0.39, 0.02, '#f6d55c'], [-0.32, 0.13, 0.3, '#a8c5ea']].forEach(([x, y, z, c], i) => add(bl, box(0.26, 0.26, 0.26, c), x, y, z).rotation.y = i * 0.35);
    add(d, ball(0.18, '#f29e8e', undefined, 2), -3.0, 0.18, 4.6);
    const cr = grp(d, 4.0, 0, 3.85, -0.6);
    add(cr, box(1.4, 0.06, 0.8, '#f6f1ea'), 0, 0.37, 0);
    add(cr, box(1.32, 0.14, 0.72, '#ffffff'), 0, 0.47, 0);
    add(cr, rbox(0.34, 0.08, 0.24, 0.03, '#fbe3a1'), -0.42, 0.58, 0);
    add(cr, box(0.62, 0.04, 0.68, '#8fc7c0'), 0.3, 0.56, 0);
    [[-0.68, -0.38], [0.68, -0.38], [-0.68, 0.38], [0.68, 0.38]].forEach(([x, z]) => add(cr, box(0.07, 1.0, 0.07, '#f6f1ea'), x, 0.5, z));
    [-0.4, 0.4].forEach(z => { add(cr, box(1.42, 0.05, 0.05, '#f6f1ea'), 0, 0.98, z); for (let i = 0; i < 9; i++) add(cr, box(0.03, 0.45, 0.03, '#f6f1ea'), -0.6 + i * 0.15, 0.74, z); });
    [-0.7, 0.7].forEach(x => add(cr, box(0.05, 0.05, 0.82, '#f6f1ea'), x, 0.98, 0));
    const lb = grp(d, 0.15, 0, -4.8);
    add(lb, cyl(0.3, 0.25, 0.5, '#d9c7a5', 10), 0, 0.25, 0);
    [['#f29e8e', -0.08, 0.04], ['#a8c5ea', 0.1, -0.05], ['#fbe3a1', 0.02, 0.1]].forEach(([c, x, z]) => add(lb, ball(0.13, c), x, 0.52, z).scale.y = 0.6);
  },
  Sari(d, spin) {
    const b = grp(d, -4.1, 0, -4.85), c = '#e4572e';
    [-0.55, 0.55].forEach(x => { add(b, torus(0.42, 0.05, '#2b2b2b'), x, 0.47, 0); add(b, cyl(0.05, 0.05, 0.1, '#9aa5b1', 6), x, 0.47, 0).rotation.x = Math.PI / 2; });
    add(b, box(0.72, 0.05, 0.05, c), 0.05, 0.97, 0);
    add(b, box(0.66, 0.05, 0.05, c), 0.2, 0.74, 0).rotation.z = 0.68;
    add(b, box(0.05, 0.58, 0.05, c), -0.12, 0.76, 0).rotation.z = 0.25;
    add(b, box(0.48, 0.04, 0.04, c), -0.32, 0.5, 0);
    add(b, box(0.64, 0.04, 0.04, c), -0.36, 0.72, 0).rotation.z = 0.9;
    add(b, box(0.04, 0.56, 0.04, c), 0.5, 0.74, 0).rotation.z = 0.19;
    add(b, box(0.05, 0.05, 0.5, '#2b2b2b'), 0.43, 1.12, 0);
    add(b, box(0.04, 0.16, 0.04, '#2b2b2b'), 0.45, 1.04, 0);
    add(b, rbox(0.26, 0.06, 0.13, 0.02, '#2b2b2b'), -0.19, 1.07, 0);
    flat(d, -4.2, 3.55, -5.16, 0, 1.0, 0.7, 170, drawText('#f29e8e', [['LARI 10K', '800 22px ' + DISPLAY, '#ffffff', 0.45], ['Minggu pagi', '600 13px ' + BODY, '#fff3d6', 0.72]]), { frame: '#ffffff' });
    [[-3.35, '#2f80ed', '#f2b705'], [-2.85, '#e4572e', '#c9ced4']].forEach(([x, rc, mc]) => {
      const m = grp(d, x, 3.9, -5.14);
      add(m, box(0.05, 0.36, 0.01, rc), -0.06, 0, 0).rotation.z = -0.3; add(m, box(0.05, 0.36, 0.01, rc), 0.06, 0, 0).rotation.z = 0.3;
      add(m, cyl(0.09, 0.09, 0.025, mc, 14), 0, -0.24, 0.01).rotation.x = Math.PI / 2;
    });
    potPlant(d, 0.15, -4.8, { kind: 'monstera', pot: '#f6f1ea', potR: 0.26 });
    const ym = grp(d, -3.7, 0, 4.0, 0.25);
    add(ym, box(0.7, 0.02, 1.7, '#8e6bb8'), 0, 0.01, 0);
    add(d, cyl(0.12, 0.12, 0.7, '#5bb3a6', 12), -2.9, 0.12, 4.55).rotation.z = Math.PI / 2;
    [[-3.25, 3.3], [-3.0, 3.4]].forEach(([x, z]) => { const db = grp(d, x, 0.08, z, 0.3); add(db, cyl(0.025, 0.025, 0.32, '#3a3f4a', 6), 0, 0, 0).rotation.z = Math.PI / 2; [-0.13, 0.13].forEach(o => add(db, cyl(0.08, 0.08, 0.06, '#d9534f', 10), o, 0, 0).rotation.z = Math.PI / 2); });
    add(d, ball(0.45, '#2bb3a3', undefined, 2), 4.1, 0.45, 3.9);
    const kb = grp(d, 3.4, 0, 4.4); add(kb, ball(0.15, '#3a3f4a'), 0, 0.15, 0); add(kb, torus(0.08, 0.025, '#3a3f4a', Math.PI), 0, 0.27, 0);
  },
  Sinta(d, spin) {
    const r = grp(d, -4.4, 0, -4.8);
    [[-0.6, -0.25], [0.6, -0.25], [-0.6, 0.25], [0.6, 0.25]].forEach(([x, z]) => add(r, box(0.05, 2.3, 0.05, '#9aa5b1'), x, 1.15, z));
    const goods = ['#e4572e', '#f2c94c', '#2f80ed', '#27ae60', '#d9534f', '#9b51e0', '#f2994a', '#56ccf2'];
    [0.3, 0.85, 1.4, 1.95].forEach((y, s) => {
      add(r, box(1.25, 0.04, 0.55, '#c9ced4'), 0, y, 0);
      for (let i = 0; i < 5; i++) {
        const c = goods[(i + s * 3) % goods.length];
        if ((i + s) % 3 === 0) add(r, cyl(0.06, 0.06, 0.3, c, 8), -0.48 + i * 0.24, y + 0.17, 0.05);
        else add(r, box(0.2, 0.26 - (i % 2) * 0.06, 0.16, c), -0.48 + i * 0.24, y + 0.15 - (i % 2) * 0.03, 0.05);
      }
    });
    add(d, box(1.25, 0.03, 0.03, '#9aa5b1'), -3.05, 3.7, -5.08);
    goods.slice(0, 6).forEach((c, i) => {
      const s = grp(d, -3.55 + i * 0.2, 3.1, -5.09);
      add(s, box(0.14, 1.1, 0.015, c), 0, 0, 0);
      for (let k = 0; k < 5; k++) add(s, box(0.145, 0.012, 0.02, '#ffffff'), 0, -0.44 + k * 0.22, 0);
    });
    const cr = grp(d, -3.05, 0, -4.8, 0.1);
    [0.16, 0.49].forEach(y => add(cr, box(0.62, 0.32, 0.45, '#d9534f'), 0, y, 0));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) add(cr, cyl(0.045, 0.045, 0.1, j ? '#f2f2f2' : '#2b2b2b', 8), -0.18 + i * 0.18, 0.7, -0.1 + j * 0.2);
    const co = grp(d, 0.12, 0, -4.8);
    add(co, rbox(0.85, 1.95, 0.68, 0.05, '#f4f6f8'), 0, 0.975, 0);
    flat(co, 0, 0.95, 0.31, 0, 0.66, 1.3, 120, (x, w, h) => {
      x.fillStyle = '#bfe6f2'; x.fillRect(0, 0, w, h);
      const bc = ['#e4572e', '#27ae60', '#f2c94c', '#2f80ed'];
      for (let r2 = 0; r2 < 4; r2++) { x.fillStyle = '#ffffff'; x.fillRect(0, (r2 + 1) * h / 4 - 3, w, 3); for (let i = 0; i < 5; i++) { x.fillStyle = bc[(i + r2) % 4]; x.fillRect(6 + i * 15, r2 * h / 4 + 8, 9, h / 4 - 14); } }
    }, { frame: '#d8dde3' });
    flat(co, 0, 1.78, 0.345, 0, 0.8, 0.26, 150, drawText('#d9534f', [['ES DINGIN', '800 18px ' + DISPLAY, '#ffffff', 0.72]]), { frame: false });
    [-3.95, -3.35].forEach((x, i) => {
      const t = grp(d, x, 0, 4.25, i ? -0.2 : 0.15);
      add(t, box(0.48, 0.5, 0.48, '#c9ced4'), 0, 0.25, 0);
      add(t, box(0.5, 0.05, 0.5, '#d9534f'), 0, 0.52, 0);
      flat(t, 0, 0.25, 0.245, 0, 0.36, 0.3, 140, (x, w, h) => { x.fillStyle = '#fff7d6'; x.fillRect(0, 0, w, h); x.fillStyle = '#f2c94c'; for (let k = 0; k < 9; k++) { x.beginPath(); x.arc(8 + (k % 3) * 17, 8 + Math.floor(k / 3) * 14, 7, 0, 7); x.fill(); } }, { frame: false });
    });
    [[4.1, 3.9], [3.7, 4.3], [4.45, 4.35]].forEach(([x, z]) => gasCyl(d, x, z));
  },
  Tio(d, spin) {
    const e = grp(d, -4.35, 0, -4.5, 0.5);
    [-0.35, 0.35].forEach(x => { const l = add(e, box(0.05, 1.9, 0.05, '#8a5f40'), x, 0.92, 0.1); l.rotation.z = x < 0 ? 0.12 : -0.12; l.rotation.x = -0.08; });
    add(e, box(0.05, 1.9, 0.05, '#8a5f40'), 0, 0.9, -0.3).rotation.x = 0.3;
    add(e, box(0.9, 0.05, 0.14, '#8a5f40'), 0, 0.82, 0.16);
    const cv = flat(e, 0, 1.28, 0.16, 0, 0.9, 0.7, 160, (x, w, h) => {
      x.fillStyle = '#f6f1ea'; x.fillRect(0, 0, w, h);
      [['#2b9c8f', 30, 40, 40], ['#e4572e', 100, 60, 30], ['#f2c14e', 70, 85, 26]].forEach(([c, X, Y, r]) => { x.fillStyle = c; x.beginPath(); x.arc(X, Y, r, 0, 7); x.fill(); });
      x.strokeStyle = '#1f2a30'; x.lineWidth = 4; x.beginPath(); x.moveTo(10, 100); x.bezierCurveTo(50, 20, 100, 130, 140, 30); x.stroke();
    }, { frame: '#f6f1ea' });
    cv.rotation.x = -0.1;
    const rl = grp(d, -3.05, 0, -4.8);
    [0, 2.09, 4.19].forEach(a => { const l = add(rl, box(0.04, 1.0, 0.04, '#2b2b2b'), Math.sin(a) * 0.18, 0.48, Math.cos(a) * 0.18); l.rotation.set(Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35); });
    add(rl, cyl(0.025, 0.025, 0.9, '#2b2b2b', 6), 0, 1.4, 0);
    add(rl, torus(0.3, 0.045, tmat('#ffffff', { emissive: '#fff2d0', emissiveIntensity: 0.7 })), 0, 2.0, 0.05);
    flat(d, -4.3, 3.85, -5.16, 0, 0.75, 1.0, 150, drawText('#1f2a30', [['STUDIO', '800 20px ' + DISPLAY, '#f2c14e', 0.22], ['TIO', '800 34px ' + DISPLAY, '#e4572e', 0.62], ['kreatif · lepas', '600 11px ' + BODY, '#ffffff', 0.86]]), { frame: '#161414' });
    flat(d, -3.2, 3.6, -5.16, 0, 0.7, 0.9, 150, (x, w, h) => {
      x.fillStyle = '#f2c14e'; x.fillRect(0, 0, w, h);
      tri(x, [0, h], [w / 2, h * 0.3], [w, h], '#2b9c8f'); tri(x, [w * 0.2, h], [w * 0.6, h * 0.5], [w, h], '#e4572e');
      x.fillStyle = '#1f2a30'; x.beginPath(); x.arc(w * 0.7, h * 0.22, 14, 0, 7); x.fill();
    }, { frame: '#161414' });
    const tt = grp(d, 0.15, 0, -4.8);
    add(tt, box(0.85, 0.7, 0.5, '#2f3238'), 0, 0.35, 0);
    ['#e4572e', '#2b9c8f', '#f2c14e', '#8e6bb8'].forEach((c, i) => add(tt, box(0.02, 0.3, 0.3, c), -0.3 + i * 0.05, 0.36, 0.1));
    add(tt, box(0.5, 0.08, 0.38, '#8a5f40'), 0, 0.74, 0);
    add(tt, cyl(0.15, 0.15, 0.02, '#161414', 16), -0.06, 0.79, 0);
    add(tt, box(0.02, 0.02, 0.22, '#c9ced4'), 0.17, 0.8, 0).rotation.y = 0.35;
    const gt = grp(d, -4.05, 0, 4.3, 0.5);
    const gb = grp(gt, 0, 0, 0); gb.rotation.z = 0.12;
    add(gb, cyl(0.29, 0.29, 0.1, '#c46a2b', 16), 0, 0.42, 0).rotation.x = Math.PI / 2;
    add(gb, cyl(0.22, 0.22, 0.1, '#c46a2b', 16), 0, 0.76, 0).rotation.x = Math.PI / 2;
    add(gb, cyl(0.07, 0.07, 0.11, '#2b1a10', 12), 0, 0.62, 0.005).rotation.x = Math.PI / 2;
    add(gb, box(0.09, 0.72, 0.05, '#5a3e2b'), 0, 1.3, 0);
    add(gb, box(0.13, 0.2, 0.05, '#2b1a10'), 0, 1.75, 0);
    const am = grp(d, -3.35, 0, 4.5, -0.2);
    add(am, box(0.55, 0.5, 0.32, '#222222'), 0, 0.25, 0); add(am, box(0.45, 0.3, 0.01, '#555555'), 0, 0.22, 0.165);
    [-0.15, 0, 0.15].forEach(x => add(am, cyl(0.025, 0.025, 0.03, '#d8dde3', 8), x, 0.43, 0.165).rotation.x = Math.PI / 2);
    add(d, ball(0.55, '#e4572e', undefined, 1), 4.1, 0.3, 3.9).scale.set(1, 0.55, 1);
  }
};
const decorCache = new Map();
let decorG = null;
function applyTheme(name) {
  const th = THEMES[name] || THEMES.Andi;
  themeName = name; TH = th;
  wallMatB.color.set(th.wall); wallMatL.color.set(th.wallL);
  drawWall(wallTexB, th.pat); drawWall(wallTexL, th.patL);
  dadoMatB.color.set(th.dado); dadoMatL.color.set(th.dadoL); trimMat.color.set(th.trim);
  drawFloor(th.floor); floorSideMat.color.set(th.floorSide);
  rugMats.forEach((m, i) => m.color.set(th.rug[i]));
  curtainMat.color.set(th.curtain);
  drawPic(th.pic);
  SKY_DAY.set(th.sky);
  root.style.setProperty('--room-sky', th.sky);
  if (decorG) room.remove(decorG);
  decorG = decorCache.get(name);
  if (!decorG) {
    decorG = new T.Group(); decorG.userData.spin = [];
    (DECOR[name] || DECOR.Andi)(decorG, decorG.userData.spin);
    decorCache.set(name, decorG);
  }
  room.add(decorG);
  setTod(tod); drawWindow(tod);
}

/* ---------- BENDA INTERAKTIF ---------- */
const OBJ = {};
const pickables = [];
const labelsEl = $id('world-labels');
function interactive(key, group, tab, title, anchor) {
  group.userData.key = key;
  pickables.push(group);
  let label = null;
  if (labelsEl) {
    label = document.createElement('button');
    label.type = 'button'; label.className = 'wl'; label.dataset.key = key;
    label.innerHTML = '<b></b><span></span>';
    label.querySelector('b').textContent = title;
    label.addEventListener('click', () => openTab(OBJ[key].tab, key));
    labelsEl.appendChild(label);
  }
  OBJ[key] = { key, group, tab, title, anchor, label, pulse: 0, base: group.scale.clone() };
  return OBJ[key];
}
function setLabel(key, value, cls) {
  const o = OBJ[key]; if (!o || !o.label) return;
  const sp = o.label.querySelector('span');
  if (sp.textContent !== value) sp.textContent = value;
  o.label.className = 'wl' + (cls ? ' ' + cls : '');
  o.label.setAttribute('aria-label', o.title + ': ' + value);
}

/* Tabungan: celengan + tumpukan koin di atas meja bundar */
const kasG = new T.Group(); add(room, kasG, -2.5, 0, 1.5);
add(kasG, cyl(0.75, 0.75, 0.1, '#b9875f', 20), 0, 1.0, 0);
add(kasG, cyl(0.08, 0.1, 0.95, '#8a5f40', 8), 0, 0.5, 0);
add(kasG, cyl(0.45, 0.5, 0.06, '#8a5f40', 16), 0, 0.03, 0);
const piggy = new T.Group(); add(kasG, piggy, -0.1, 1.05, 0.05);
const PINK = '#f29bb0';
const pigBody = add(piggy, ball(0.42, PINK, null, 2), 0, 0.42, 0); pigBody.scale.set(1.15, 0.95, 0.95);
add(piggy, cyl(0.15, 0.17, 0.14, '#ef8aa3', 12), 0.5, 0.42, 0).rotation.z = Math.PI / 2;
[-0.06, 0.06].forEach(z => add(piggy, box(0.02, 0.05, 0.03, '#a84a63'), 0.575, 0.43, z));
[-0.17, 0.17].forEach(z => { const e = add(piggy, mesh(new T.ConeGeometry(0.1, 0.18, 4), PINK), 0.2, 0.8, z); e.rotation.z = -0.3; });
[-0.17, 0.17].forEach(z => add(piggy, box(0.05, 0.08, 0.04, '#2b2230'), 0.38, 0.55, z));
[[-0.25, -0.2], [-0.25, 0.2], [0.25, -0.2], [0.25, 0.2]].forEach(([x, z]) => add(piggy, cyl(0.07, 0.08, 0.16, '#ef8aa3', 8), x, 0.08, z));
add(piggy, box(0.22, 0.03, 0.05, '#7a3448'), 0, 0.82, 0);
add(piggy, torus(0.06, 0.018, '#ef8aa3'), -0.5, 0.5, 0);
const coinsG = new T.Group(); add(kasG, coinsG, 0.38, 1.05, -0.15);
const COIN_GEO = new T.CylinderGeometry(0.13, 0.13, 0.05, 14);
const COIN_MAT = new T.MeshStandardMaterial({ color: '#f5c542', metalness: 0.55, roughness: 0.35, emissive: '#5a4300', emissiveIntensity: 0.25, flatShading: true });
const COIN_RED = new T.MeshStandardMaterial({ color: '#e46a55', metalness: 0.3, roughness: 0.45, emissive: '#5a1a10', emissiveIntensity: 0.3, flatShading: true });
let coinCount = -1;
function setCoins(n) {
  if (n === coinCount) return; coinCount = n; clearGroup(coinsG);
  for (let i = 0; i < n; i++) {
    const st = i % 4, lvl = Math.floor(i / 4);
    const c = new T.Mesh(COIN_GEO, COIN_MAT); c.castShadow = true;
    c.position.set([0, 0.24, 0.05, 0.26][st], 0.03 + lvl * 0.055, [0, 0.05, 0.27, 0.3][st]);
    c.rotation.y = i; coinsG.add(c);
  }
}
interactive('kas', kasG, 'kas', 'Tabungan', V(-2.55, 2.1, 1.5));

/* Dana darurat: toples kaca di atas lemari kecil */
const efG = new T.Group(); add(room, efG, -1.5, 0, -4.55);
add(efG, box(1.7, 1.15, 0.9, '#9b6c49'), 0, 0.575, 0);
add(efG, box(0.75, 0.9, 0.04, '#b9875f'), -0.4, 0.58, 0.46);
add(efG, box(0.75, 0.9, 0.04, '#b9875f'), 0.4, 0.58, 0.46);
[-0.1, 0.1].forEach(x => add(efG, box(0.04, 0.2, 0.06, '#e8d6b0'), x, 0.6, 0.5));
const jarGlass = new T.Mesh(new T.CylinderGeometry(0.46, 0.46, 1.15, 20, 1, true), new T.MeshStandardMaterial({ color: '#dff4ff', transparent: true, opacity: 0.32, roughness: 0.05, metalness: 0.1, side: T.DoubleSide, depthWrite: false }));
add(efG, jarGlass, 0, 1.73, 0);
add(efG, cyl(0.46, 0.46, 0.04, '#cfe8f2', 20, { transparent: true, opacity: 0.6 }), 0, 1.17, 0);
add(efG, cyl(0.5, 0.5, 0.16, '#d9534f', 20), 0, 2.38, 0);
add(efG, box(0.1, 0.32, 0.04, '#ffffff'), 0, 1.95, 0.465);
add(efG, box(0.32, 0.1, 0.04, '#ffffff'), 0, 1.95, 0.465);
const liquidMat = new T.MeshStandardMaterial({ color: '#46b77f', roughness: 0.4, emissive: '#0f4a2c', emissiveIntensity: 0.35, flatShading: true });
const liquid = new T.Mesh(new T.CylinderGeometry(0.42, 0.42, 1, 20), liquidMat);
liquid.position.set(0, 1.2, 0); liquid.castShadow = false; efG.add(liquid);
[0.5, 1].forEach(f => add(efG, torus(0.47, 0.012, '#ffffff'), 0, 1.2 + f * 1.05, 0).rotation.x = Math.PI / 2);
let jarFill = 0;
interactive('ef', efG, 'ef', 'Dana darurat', V(-1.5, 2.75, -4.55));

/* Investasi: tiga tanaman di bangku dekat dinding kiri */
const invG = new T.Group(); add(room, invG, -4.45, 0, -2.0);
add(invG, box(0.95, 0.12, 3.3, '#b9875f'), 0, 0.55, 0);
[-1.5, 1.5].forEach(z => add(invG, box(0.85, 0.55, 0.12, '#8a5f40'), 0, 0.275, z));
const PLANTS = {};
[['su', -1.05, '#7cc576'], ['rd', 0, '#3fa35e'], ['sh', 1.05, '#2e7d52']].forEach(([k, z, col]) => {
  const pot = new T.Group(); add(invG, pot, 0, 0.61, z);
  add(pot, cyl(0.3, 0.22, 0.42, '#c8673f', 10), 0, 0.21, 0);
  add(pot, cyl(0.32, 0.32, 0.07, '#b65a35', 10), 0, 0.42, 0);
  add(pot, cyl(0.27, 0.27, 0.02, '#5a3d2b', 10), 0, 0.44, 0);
  const plant = new T.Group(); add(pot, plant, 0, 0.44, 0);
  const leafMat = new T.MeshStandardMaterial({ color: col, roughness: 0.8, flatShading: true });
  const stem = add(plant, cyl(0.04, 0.05, 0.6, '#6b8f3a', 6), 0, 0.3, 0);
  if (k === 'su') {
    [[0, 0.55, 0, 0.32], [0.18, 0.42, 0.1, 0.22], [-0.17, 0.44, -0.08, 0.24]].forEach(([x, y, zz, r]) => add(plant, mesh(new T.IcosahedronGeometry(r, 0), leafMat), x, y, zz));
  } else if (k === 'rd') {
    stem.scale.y = 1.4; stem.position.y = 0.42;
    [[0, 0.95, 0, 0.36], [0.2, 0.78, 0.1, 0.26], [-0.2, 0.8, -0.05, 0.26]].forEach(([x, y, zz, r]) => add(plant, mesh(new T.IcosahedronGeometry(r, 1), leafMat), x, y, zz));
  } else {
    [[0.62, 0.42], [0.95, 0.34], [1.24, 0.25]].forEach(([y, r]) => add(plant, mesh(new T.ConeGeometry(r, 0.5, 7), leafMat), 0, y, 0));
  }
  const sprout = add(pot, mesh(new T.ConeGeometry(0.05, 0.14, 5), '#7cc576'), 0, 0.52, 0);
  plant.scale.setScalar(0.001);
  PLANTS[k] = { plant, leafMat, base: new T.Color(col), sprout, s: 0 };
});
interactive('inv', invG, 'inv', 'Investasi', V(-4.45, 2.85, -2.0));

/* Meja kerja: laptop (Ringkasan), lampu meja */
const deskG = new T.Group(); add(room, deskG, 2.6, 0, -4.3);
add(deskG, box(3.1, 0.12, 1.3, '#b9875f'), 0, 1.25, 0);
[[-1.45, -0.55], [1.45, -0.55], [-1.45, 0.55], [1.45, 0.55]].forEach(([x, z]) => add(deskG, box(0.1, 1.2, 0.1, '#8a5f40'), x, 0.6, z));
add(deskG, box(0.9, 0.5, 1.1, '#9b6c49'), 1.0, 0.92, 0);
const chair = new T.Group(); add(room, chair, 2.2, 0, -3.1); chair.rotation.y = 0.15;
add(chair, box(0.85, 0.1, 0.8, '#315d8a'), 0, 0.75, 0);
add(chair, box(0.85, 0.9, 0.1, '#315d8a'), 0, 1.2, 0.38);
add(chair, cyl(0.06, 0.06, 0.7, '#3a3f4a', 6), 0, 0.37, 0);
add(chair, cyl(0.4, 0.4, 0.05, '#3a3f4a', 6), 0, 0.03, 0);
const lampG = new T.Group(); add(deskG, lampG, 1.2, 1.31, -0.3);
add(lampG, cyl(0.18, 0.2, 0.05, '#2f3a4a', 12), 0, 0.03, 0);
add(lampG, cyl(0.03, 0.03, 0.7, '#2f3a4a', 6), 0, 0.38, 0).rotation.z = 0.25;
const shadeMat = new T.MeshStandardMaterial({ color: '#f2b705', emissive: '#ffb94a', emissiveIntensity: 0, flatShading: true });
add(lampG, mesh(new T.ConeGeometry(0.22, 0.3, 10, 1, true), shadeMat), -0.12, 0.78, 0).rotation.z = 0.5;
lamp.position.set(2.6 + 1.05, 1.95, -4.6);
const lapG = new T.Group(); add(room, lapG, 2.25, 1.31, -4.2); lapG.rotation.y = -0.25;
add(lapG, box(1.0, 0.05, 0.68, '#3a3f4a', { roughness: 0.4, metalness: 0.3 }), 0, 0.025, 0);
add(lapG, box(0.86, 0.01, 0.4, '#262a33'), 0, 0.055, 0.04);
const lapLid = new T.Group(); add(lapG, lapLid, 0, 0.05, -0.33); lapLid.rotation.x = -0.28;
add(lapLid, box(1.0, 0.66, 0.04, '#3a3f4a', { roughness: 0.4, metalness: 0.3 }), 0, 0.33, 0);
const lapTex = canvasTex(320, 200);
const lapScreen = new T.Mesh(new T.PlaneGeometry(0.9, 0.56), new T.MeshBasicMaterial({ map: lapTex.tex, toneMapped: false }));
add(lapLid, lapScreen, 0, 0.33, 0.022);
let lapKey = '';
function drawLaptop(net, mo) {
  const key = Math.round(net / 1000) + '|' + mo; if (key === lapKey) return; lapKey = key;
  lapTex.draw((x, w, h) => {
    x.fillStyle = '#16294a'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#f2b705'; x.fillRect(0, 0, w, 34);
    x.fillStyle = '#14233a'; x.font = '800 20px ' + DISPLAY; x.fillText('RINGKASAN', 14, 24);
    x.fillStyle = '#c9d6e6'; x.font = '500 18px ' + BODY; x.fillText('Arus kas bulan ini', 14, 72);
    x.fillStyle = net >= 0 ? '#7ee0a6' : '#ff8b78'; x.font = '800 40px ' + DISPLAY;
    x.fillText((net >= 0 ? '+' : '') + short(net).replace('Rp ', 'Rp'), 14, 122);
    const bars = [0.4, 0.65, 0.5, 0.8, 0.6, 0.9];
    bars.forEach((b, i) => { x.fillStyle = i === bars.length - 1 ? '#f2b705' : '#3d5b86'; x.fillRect(16 + i * 30, 190 - b * 50, 20, b * 50); });
    x.fillStyle = '#c9d6e6'; x.font = '500 15px ' + BODY; x.fillText(mo, 210, 186);
  });
}
drawLaptop(0, '');
interactive('sum', lapG, 'sum', 'Ringkasan', V(2.15, 2.05, -4.1));

/* Utang: tumpukan tagihan di lantai */
const debtG = new T.Group(); add(room, debtG, 4.5, 0, 0.1);
add(debtG, box(1.0, 0.08, 0.8, '#7d8794'), 0, 0.04, 0);
const billsG = new T.Group(); add(debtG, billsG, 0, 0.08, 0);
const PAPER = ['#ffffff', '#f6f1e6', '#fbf7ee'];
let billKey = '';
const warnMat = new T.MeshStandardMaterial({ color: '#d9534f', emissive: '#b3261e', emissiveIntensity: 0.6, flatShading: true });
function setBills(n, pinjol) {
  const key = n + '|' + pinjol; if (key === billKey) return; billKey = key; clearGroup(billsG);
  for (let i = 0; i < n; i++) {
    const p = add(billsG, box(0.82, 0.06, 0.6, PAPER[i % 3]), (Math.sin(i * 2.1) * 0.05), 0.03 + i * 0.065, Math.cos(i * 1.7) * 0.04);
    p.rotation.y = Math.sin(i * 1.3) * 0.18;
    if (i % 3 === 1) add(p, box(0.3, 0.005, 0.12, '#d9534f'), 0.15, 0.032, 0.1);
  }
  if (n) {
    const band = add(billsG, box(0.12, n * 0.065 + 0.02, 0.62, pinjol ? '#b3261e' : '#d9534f'), -0.15, n * 0.065 / 2 + 0.01, 0);
    band.rotation.y = 0.05;
    if (pinjol) {
      const s = add(billsG, new T.Group(), 0, n * 0.065 + 0.5, 0);
      add(s, mesh(new T.OctahedronGeometry(0.22, 0), warnMat), 0, 0, 0);
      s.userData.spin = true;
    }
  }
}
interactive('debt', debtG, 'debt', 'Utang', V(4.5, 0.85, 0.1));

/* Asuransi: payung (terbuka saat aktif) */
const insG = new T.Group(); add(room, insG, 4.6, 0, -3.0);
add(insG, cyl(0.26, 0.22, 0.75, '#315d8a', 12), 0, 0.375, 0);
add(insG, cyl(0.27, 0.27, 0.05, '#264a6e', 12), 0, 0.75, 0);
const umb = new T.Group(); add(insG, umb, 0, 0.35, 0);
add(umb, cyl(0.025, 0.025, 2.6, '#3a3f4a', 6), 0, 1.3, 0);
add(umb, torus(0.1, 0.025, '#8a5f40', Math.PI), 0.1, 0.05, 0).rotation.z = Math.PI;
const canopyMat = new T.MeshStandardMaterial({ color: '#f2b705', roughness: 0.7, flatShading: true, side: T.DoubleSide });
const canopy = new T.Mesh(new T.ConeGeometry(1.15, 0.55, 8, 1, true), canopyMat);
canopy.castShadow = true; add(umb, canopy, 0, 2.45, 0);
add(umb, ball(0.05, '#3a3f4a', null, 0), 0, 2.75, 0);
let umbOpen = 0;
interactive('ins', insG, 'ins', 'Asuransi', V(4.6, 3.55, -3.0));

/* Tawaran: pintu + amplop melayang */
const offG = new T.Group(); add(room, offG, -5.15, 0, 2.7);
add(offG, box(0.16, 3.4, 1.9, '#ffffff'), 0, 1.7, 0);
add(offG, box(0.14, 3.15, 1.6, '#a8714a'), 0.04, 1.6, 0);
[0.9, 2.3].forEach(y => add(offG, box(0.03, 0.9, 1.2, '#b98258'), 0.12, y, 0));
add(offG, ball(0.07, '#e2b24a', { metalness: 0.6, roughness: 0.3 }, 0), 0.18, 1.55, 0.6);
add(offG, box(0.5, 0.03, 1.4, '#c7b28d'), 0.4, 0.015, 0);
const envelope = new T.Group(); add(offG, envelope, 0.9, 2.1, 0);
const envMat = new T.MeshStandardMaterial({ color: '#fff4d6', emissive: '#f2b705', emissiveIntensity: 0.25, flatShading: true });
add(envelope, new T.Mesh(new T.BoxGeometry(0.05, 0.5, 0.75), envMat), 0, 0, 0);
const flap = add(envelope, mesh(new T.ConeGeometry(0.38, 0.28, 3), '#f6e3b0'), 0.03, 0.11, 0); flap.rotation.set(0, Math.PI / 2, Math.PI); flap.scale.z = 0.1;
add(envelope, cyl(0.07, 0.07, 0.03, '#c2402d', 10), 0.04, 0.02, 0).rotation.z = Math.PI / 2;
envelope.visible = false;
interactive('off', offG, 'off', 'Tawaran', V(-5.0, 3.75, 2.7));

/* Kalender dinding: Riwayat */
const calTex = canvasTex(256, 300);
let calKey = '';
function drawCalendar(y, mo) {
  const key = y + '|' + mo; if (key === calKey) return; calKey = key;
  calTex.draw((x, w, h) => {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#c2402d'; x.fillRect(0, 0, w, 74);
    x.fillStyle = '#ffffff'; x.font = '800 34px ' + DISPLAY; x.textAlign = 'center';
    x.fillText(y ? 'TAHUN ' + y : 'NAPAS', w / 2, 50);
    x.fillStyle = '#14233a'; x.font = '800 128px ' + DISPLAY; x.fillText(mo ? String(mo) : 'NP', w / 2, 205);
    x.fillStyle = '#5a6878'; x.font = '700 26px ' + BODY; x.fillText(mo ? 'BULAN' : 'PANJANG', w / 2, 250);
    x.fillStyle = '#d7dde5'; for (let i = 0; i < 7; i++) x.fillRect(24 + i * 30, 268, 20, 14);
  });
}
drawCalendar(0, 0);
const calG = new T.Group(); add(room, calG, -1.5, 3.55, -5.17);
add(calG, box(1.35, 1.6, 0.06, '#e6e6e6'), 0, 0, 0);
add(calG, new T.Mesh(new T.PlaneGeometry(1.25, 1.47), new T.MeshStandardMaterial({ map: calTex.tex, roughness: 0.9 })), 0, 0, 0.035);
[-0.35, 0, 0.35].forEach(x => add(calG, torus(0.05, 0.012, '#555'), x, 0.8, 0.04));
const calPage = new T.Group(); add(calG, calPage, 0, 0.74, 0.05);
const calPageMesh = new T.Mesh(new T.PlaneGeometry(1.25, 1.47), new T.MeshStandardMaterial({ color: '#ffffff', side: T.DoubleSide, transparent: true }));
calPageMesh.position.y = -0.735; calPage.add(calPageMesh); calPage.visible = false;
interactive('hist', calG, 'hist', 'Riwayat', V(-1.5, 4.55, -5.1));

/* ---------- TOKOH ---------- */
const LOOKS = {
  Andi: { shirt: '#7fa3dc', pants: '#2f3542', hair: '#1c1919', style: 'short', glasses: true },
  Bayu: { shirt: '#27365e', pants: '#3b3f47', hair: '#2a2725', style: 'short', beard: true, grey: true, watch: true },
  Maya: { shirt: '#f5f1e8', pants: '#4a3f38', hair: '#1f1a17', style: 'bun', apron: '#6b4a32', fem: true },
  Rina: { shirt: '#f3eadc', pants: '#5b6473', hair: '#5a3a28', style: 'bob', fem: true },
  Sari: { shirt: '#f2b9be', pants: '#3e4a5e', hair: '#1c1818', style: 'long', fem: true },
  Sinta: { shirt: '#dcc7a5', pants: '#4b4e57', hair: '#1f1a17', style: 'bun', apron: '#9c2f35', fem: true },
  Tio: { shirt: '#6b7356', inner: '#202226', pants: '#2f3238', hair: '#161414', style: 'curly', glasses: true, beard: true }
};
const SKIN = '#f0c39b';
const CHAR_POS = V(0.4, 0, 0.8);
const charG = new T.Group(); charG.position.copy(CHAR_POS); scene.add(charG);
let ch = null, charName = '';
function buildCharacter(name) {
  const look = LOOKS[name] || LOOKS.Andi;
  if (ch) charG.remove(ch.root);
  charName = name;
  const g = new T.Group(); charG.add(g);
  const P = { root: g, arms: [], eyes: [] };
  [-1, 1].forEach(s => {
    add(g, box(0.3, 0.78, 0.34, look.pants), s * 0.18, 0.47, 0);
    add(g, rbox(0.33, 0.16, 0.48, 0.06, '#2b2b2f'), s * 0.18, 0.08, 0.05);
  });
  const torsoG = new T.Group(); add(g, torsoG, 0, 0.86, 0); P.torso = torsoG;
  add(torsoG, rbox(0.92, 0.96, 0.54, 0.13, look.shirt), 0, 0.47, 0);
  if (look.inner) { add(torsoG, box(0.32, 0.82, 0.02, look.inner), 0, 0.5, 0.272); }
  if (look.apron) {
    add(torsoG, box(0.66, 0.78, 0.03, look.apron), 0, 0.37, 0.275);
    [-0.2, 0.2].forEach(x => add(torsoG, box(0.06, 0.3, 0.03, look.apron), x, 0.85, 0.26));
  }
  add(torsoG, box(0.4, 0.06, 0.32, look.shirt), 0, 0.97, 0.05);
  add(torsoG, cyl(0.12, 0.13, 0.18, SKIN, 8), 0, 1.02, 0);
  [-1, 1].forEach(s => {
    const sh = new T.Group(); add(torsoG, sh, s * 0.57, 0.86, 0);
    add(sh, rbox(0.25, 0.62, 0.29, 0.08, look.shirt), 0, -0.28, 0);
    add(sh, rbox(0.21, 0.24, 0.25, 0.07, SKIN), 0, -0.68, 0);
    if (s === -1 && look.watch) add(sh, box(0.24, 0.06, 0.28, '#cfd4da', { metalness: 0.6, roughness: 0.3 }), 0, -0.55, 0);
    P.arms.push({ g: sh, s });
  });
  const head = new T.Group(); add(torsoG, head, 0, 1.48, 0); P.head = head;
  add(head, rbox(0.8, 0.82, 0.74, 0.2, SKIN, { flatShading: false }), 0, 0, 0);
  [-1, 1].forEach(s => add(head, ball(0.09, SKIN, null, 0), s * 0.41, -0.02, 0));
  [-1, 1].forEach(s => P.eyes.push(add(head, box(0.085, 0.13, 0.03, '#1d1d22'), s * 0.16, 0.03, 0.375)));
  [-1, 1].forEach(s => add(head, box(0.17, 0.04, 0.03, look.hair), s * 0.16, 0.17, 0.375));
  const mouth = add(head, torus(0.1, 0.022, '#7a2f2f', Math.PI), 0, -0.17, 0.378); P.mouth = mouth;
  add(head, box(0.07, 0.1, 0.06, '#e4ae85'), 0, -0.05, 0.39);
  if (look.fem) [-1, 1].forEach(s => add(head, cyl(0.06, 0.06, 0.01, '#f3a0a0', 10), s * 0.25, -0.1, 0.374).rotation.x = Math.PI / 2);
  if (look.glasses) {
    [-1, 1].forEach(s => add(head, torus(0.115, 0.02, '#1b1b1f'), s * 0.16, 0.03, 0.4));
    add(head, box(0.1, 0.025, 0.02, '#1b1b1f'), 0, 0.05, 0.4);
  }
  if (look.beard) add(head, box(0.22, 0.1, 0.05, look.hair), 0, -0.3, 0.36);
  const c = look.hair, side = look.grey ? '#77716b' : c;
  add(head, rbox(0.88, 0.3, 0.82, 0.12, c), 0, 0.32, -0.01);
  if (look.style === 'short' || look.style === 'curly') {
    add(head, box(0.86, 0.42, 0.18, side), 0, 0.12, -0.3);
    [-1, 1].forEach(s => add(head, box(0.1, 0.3, 0.5, side), s * 0.42, 0.17, -0.08));
    add(head, box(0.78, 0.1, 0.14, c), 0, 0.27, 0.33);
    if (look.style === 'curly') for (let i = 0; i < 9; i++) add(head, ball(0.15, c, null, 0), -0.3 + (i % 3) * 0.3, 0.46 + ((i * 7) % 3) * 0.03, -0.25 + Math.floor(i / 3) * 0.25);
  } else {
    const len = look.style === 'long' ? 1.2 : look.style === 'bob' ? 0.82 : 0.5;
    add(head, box(0.88, len, 0.22, c), 0, 0.28 - len / 2, -0.31);
    [-1, 1].forEach(s => add(head, box(0.12, len * 0.85, 0.56, c), s * 0.44, 0.28 - len * 0.85 / 2, -0.06));
    add(head, box(0.8, 0.12, 0.16, c), 0, 0.29, 0.32);
    if (look.style === 'bun') add(head, ball(0.21, c, null, 1), 0, 0.34, -0.43);
  }
  // awan stres & kilau tenang
  const fx = new T.Group(); add(g, fx, 0, 3.35, 0); P.fx = fx;
  const cloudMat = new T.MeshStandardMaterial({ color: '#e8eef5', roughness: 0.9, flatShading: true, transparent: true, opacity: 0.95 });
  const cloud = new T.Group(); fx.add(cloud); P.cloud = cloud; P.cloudMat = cloudMat;
  [[-0.3, 0, 0, 0.3], [0.05, 0.1, 0, 0.38], [0.38, 0, 0.02, 0.28], [0.05, -0.08, 0.15, 0.26]].forEach(([x, y, z, r]) => add(cloud, new T.Mesh(new T.IcosahedronGeometry(r, 0), cloudMat), x, y, z));
  const rainMat = new T.MeshBasicMaterial({ color: '#7fb4e6' });
  P.rain = [];
  for (let i = 0; i < 12; i++) { const d = add(cloud, new T.Mesh(new T.BoxGeometry(0.025, 0.14, 0.025), rainMat), -0.45 + (i % 6) * 0.18, -0.3, -0.1 + Math.floor(i / 6) * 0.2); d.userData.o = i * 0.37; P.rain.push(d); }
  const sparkMat = new T.MeshStandardMaterial({ color: '#ffd24a', emissive: '#ffb400', emissiveIntensity: 0.8, flatShading: true });
  const sparks = new T.Group(); fx.add(sparks); P.sparks = sparks;
  for (let i = 0; i < 3; i++) add(sparks, new T.Mesh(new T.OctahedronGeometry(0.08, 0), sparkMat), Math.cos(i * 2.1) * 0.7, 0, Math.sin(i * 2.1) * 0.7);
  ch = P;
}
const pickChar = new T.Mesh(new T.CylinderGeometry(0.7, 0.7, 2.9, 8), new T.MeshBasicMaterial({ visible: false }));
pickChar.position.y = 1.45; charG.add(pickChar);
interactive('char', charG, 'sum', 'Tokoh', V(0, 0, 0));
if (OBJ.char.label) OBJ.char.label.remove(), OBJ.char.label = null;

/* ---------- KEJADIAN MENDADAK ---------- */
const EVENT_POS = V(2.5, 0, 1.9);
const evG = new T.Group(); evG.position.copy(EVENT_POS); scene.add(evG);
const evProp = new T.Group(); evG.add(evProp);
const ringMat = new T.MeshBasicMaterial({ color: '#e5483a', transparent: true, opacity: 0.8 });
const ring = new T.Mesh(new T.TorusGeometry(0.95, 0.05, 6, 40), ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.04; evG.add(ring);
const bangTex = canvasTex(128, 128);
bangTex.draw((x, w, h) => { x.fillStyle = '#e5483a'; x.beginPath(); x.arc(64, 64, 58, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 6; x.stroke(); x.fillStyle = '#fff'; x.font = '900 86px ' + DISPLAY; x.textAlign = 'center'; x.fillText('!', 64, 94); });
const bang = new T.Sprite(new T.SpriteMaterial({ map: bangTex.tex, depthTest: false, toneMapped: false })); bang.scale.set(0.62, 0.62, 1); bang.position.y = 2.1; bang.renderOrder = 5; evG.add(bang);
evG.visible = false;
let evKey = '', evShow = 0;
function eventKind(t) {
  t = (t || '').toLowerCase();
  if (/pajak/.test(t)) return 'tax';
  if (/sakit|dokter|gigi|berobat|medis/.test(t)) return 'medic';
  if (/motor|kendaraan/.test(t)) return 'motor';
  if (/laptop|hp rusak/.test(t)) return 'phone';
  if (/nikah|hajatan/.test(t)) return 'gift';
  if (/kulkas|ac rusak|pipa|bocor/.test(t)) return 'repair';
  if (/orang tua|kampung/.test(t)) return 'family';
  if (/hewan/.test(t)) return 'pet';
  if (/daftar ulang|semester|spp|ujian|sertifikasi|kursus|pendidikan/.test(t)) return 'school';
  if (/usaha/.test(t)) return 'biz';
  if (/defisit/.test(t)) return 'deficit';
  return 'crate';
}
function crate(p, x, y, z, s = 1) {
  const c = add(p, box(0.8 * s, 0.6 * s, 0.6 * s, '#c08a55'), x, y + 0.3 * s, z);
  [-0.2, 0.2].forEach(dy => add(c, box(0.82 * s, 0.06 * s, 0.62 * s, '#9a6a3c'), 0, dy * s, 0));
  return c;
}
function buildEvent(kind) {
  clearGroup(evProp);
  const p = evProp;
  if (kind === 'medic') {
    add(p, rbox(0.95, 0.7, 0.6, 0.08, '#ffffff'), 0, 0.35, 0);
    add(p, box(0.42, 0.12, 0.02, '#e5483a'), 0, 0.38, 0.31); add(p, box(0.12, 0.42, 0.02, '#e5483a'), 0, 0.38, 0.31);
    add(p, torus(0.14, 0.03, '#9aa4b1', Math.PI), 0, 0.7, 0);
    add(p, cyl(0.09, 0.09, 0.3, '#f2b705', 8), 0.65, 0.15, 0.1).rotation.z = Math.PI / 2;
  } else if (kind === 'motor') {
    const m = add(p, new T.Group(), 0, 0, 0); m.rotation.y = -0.6;
    add(m, rbox(1.3, 0.42, 0.42, 0.12, '#d9534f'), 0, 0.62, 0);
    add(m, rbox(0.6, 0.12, 0.38, 0.05, '#2b2b2f'), -0.25, 0.88, 0);
    const col = add(m, box(0.14, 0.75, 0.3, '#d9534f'), 0.55, 0.95, 0); col.rotation.z = -0.25;
    add(m, box(0.08, 0.08, 0.8, '#2b2b2f'), 0.66, 1.33, 0);
    [-0.5, 0.55].forEach(x => { add(m, torus(0.24, 0.09, '#2b2b2f'), x, 0.28, 0); add(m, cyl(0.1, 0.1, 0.1, '#cfd4da', 8), x, 0.28, 0).rotation.x = Math.PI / 2; });
    for (let i = 0; i < 3; i++) add(m, ball(0.12 + i * 0.04, '#9aa4b1', { transparent: true, opacity: 0.7 }, 0), -0.9 - i * 0.25, 0.35 + i * 0.22, 0);
  } else if (kind === 'phone') {
    const ph = add(p, rbox(0.55, 0.95, 0.08, 0.05, '#2b2b2f'), 0, 0.55, 0); ph.rotation.set(-0.25, -0.4, 0);
    add(ph, box(0.46, 0.82, 0.01, '#1a1f2b'), 0, 0, 0.045);
    [[-0.08, 0.15, 0.6], [0.06, 0.0, -0.7], [-0.04, -0.17, 0.5]].forEach(([x, y, r]) => add(ph, box(0.22, 0.015, 0.01, '#ffffff'), x, y, 0.052).rotation.z = r);
    add(p, box(0.5, 0.08, 0.35, '#3a3f4a'), 0, 0.04, 0.2);
  } else if (kind === 'gift') {
    add(p, box(0.8, 0.7, 0.8, '#d9534f'), 0, 0.35, 0);
    add(p, box(0.84, 0.12, 0.84, '#c94640'), 0, 0.72, 0);
    add(p, box(0.15, 0.74, 0.82, '#f2b705'), 0, 0.37, 0); add(p, box(0.82, 0.74, 0.15, '#f2b705'), 0, 0.37, 0);
    [-1, 1].forEach(s => add(p, torus(0.14, 0.045, '#f2b705'), s * 0.13, 0.86, 0).rotation.y = s * 0.5);
    const card = add(p, box(0.5, 0.35, 0.03, '#fff4d6'), 0.6, 0.3, 0.35); card.rotation.set(-0.3, -0.5, 0);
  } else if (kind === 'repair') {
    add(p, rbox(0.9, 0.42, 0.42, 0.05, '#d9534f'), 0, 0.21, 0);
    add(p, torus(0.16, 0.035, '#3a3f4a', Math.PI), 0, 0.42, 0);
    const wr = add(p, box(0.7, 0.07, 0.12, '#9aa4b1', { metalness: 0.6, roughness: 0.3 }), 0.25, 0.47, 0.3); wr.rotation.y = 0.6;
    add(p, cyl(0.6, 0.6, 0.01, '#7fb4e6', 18, { transparent: true, opacity: 0.6 }), -0.4, 0.01, 0.35);
  } else if (kind === 'family') {
    add(p, box(0.9, 0.7, 0.8, '#f4ecdd'), 0, 0.35, 0);
    const rf = add(p, mesh(new T.ConeGeometry(0.75, 0.5, 4), '#c2402d'), 0, 0.95, 0); rf.rotation.y = Math.PI / 4;
    add(p, box(0.24, 0.42, 0.02, '#8a5f40'), 0, 0.21, 0.41);
    add(p, box(0.2, 0.2, 0.02, '#7fb4e6'), 0.27, 0.45, 0.41);
  } else if (kind === 'pet') {
    add(p, cyl(0.32, 0.24, 0.18, '#315d8a', 14), 0, 0.09, 0);
    const bone = add(p, new T.Group(), 0.55, 0.08, 0.2); bone.rotation.y = 0.7;
    add(bone, cyl(0.05, 0.05, 0.5, '#f4ecdd', 8), 0, 0, 0).rotation.z = Math.PI / 2;
    [-0.27, 0.27].forEach(x => [-0.06, 0.06].forEach(z => add(bone, ball(0.07, '#f4ecdd', null, 0), x, 0, z)));
    add(p, box(0.35, 0.25, 0.03, '#ffffff'), -0.1, 0.55, 0).rotation.z = 0.1;
    add(p, box(0.08, 0.2, 0.031, '#e5483a'), -0.1, 0.55, 0); add(p, box(0.2, 0.08, 0.031, '#e5483a'), -0.1, 0.55, 0);
  } else if (kind === 'school') {
    ['#315d8a', '#d9534f', '#5b9a68'].forEach((c, i) => { const b = add(p, box(0.85 - i * 0.08, 0.16, 0.6, c), 0, 0.08 + i * 0.17, 0); b.rotation.y = i * 0.15; add(b, box(0.83 - i * 0.08, 0.12, 0.02, '#f4ecdd'), 0, 0, 0.3); });
    add(p, box(0.7, 0.04, 0.7, '#14233a'), 0, 0.62, 0).rotation.y = 0.7;
    add(p, cyl(0.2, 0.22, 0.14, '#14233a', 10), 0, 0.54, 0);
    add(p, cyl(0.015, 0.015, 0.3, '#f2b705', 4), 0.3, 0.5, 0.1);
  } else if (kind === 'tax') {
    for (let i = 0; i < 4; i++) add(p, box(0.7, 0.04, 0.5, i % 2 ? '#f6f1e6' : '#ffffff'), 0, 0.02 + i * 0.045, 0).rotation.y = i * 0.07;
    add(p, cyl(0.2, 0.2, 0.08, '#c2402d', 12), 0.1, 0.22, 0.05);
    add(p, cyl(0.06, 0.08, 0.3, '#8a5f40', 8), 0.1, 0.42, 0.05);
    add(p, ball(0.1, '#8a5f40', null, 0), 0.1, 0.62, 0.05);
  } else if (kind === 'biz') {
    crate(p, -0.2, 0, 0);
    const c2 = crate(p, 0.45, 0, 0.35, 0.8); c2.rotation.z = 0.5; c2.position.y = 0.3;
    [0, 1, 2].forEach(i => add(p, ball(0.09, '#e07b1f', null, 0), -0.5 + i * 0.25, 0.09, 0.55));
  } else if (kind === 'deficit') {
    const w = add(p, rbox(0.8, 0.12, 0.55, 0.05, '#8a5f40'), 0, 0.06, 0); w.rotation.y = 0.3;
    const w2 = add(p, rbox(0.8, 0.12, 0.55, 0.05, '#7a5235'), -0.05, 0.32, -0.25); w2.rotation.set(-1.1, 0.3, 0);
    add(p, box(0.5, 0.02, 0.3, '#ff8b78'), 0.5, 0.02, 0.4).rotation.y = -0.4;
  } else {
    crate(p, 0, 0, 0);
  }
}

/* ---------- PARTIKEL KOIN ---------- */
const flights = [];
const flyLayer = new T.Group(); scene.add(flyLayer);
let clock = 0;
function flyCoins(from, to, n = 8, red = false) {
  if (!from || !to) return;
  SFX.play('coin');
  if (reduceMotion) return;
  for (let i = 0; i < n; i++) {
    const m = new T.Mesh(COIN_GEO, red ? COIN_RED : COIN_MAT); m.castShadow = true; m.visible = false; flyLayer.add(m);
    flights.push({ m, a: from.clone(), b: to.clone().add(V((Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3)), t0: clock + i * 0.06, dur: 0.75, h: 1.3 + Math.random() * 0.6, spin: 6 + Math.random() * 8 });
  }
}
function spot(key) {
  const k = key;
  if (k === 'cash' || k === 'kas') return V(-2.6, 1.9, 1.55);
  if (k === 'ef') return V(-1.5, 2.3, -4.55);
  if (k === 'su' || k === 'rd' || k === 'sh') return V(-4.4, 1.6, -2.0 + { su: -1.05, rd: 0, sh: 1.05 }[k]);
  if (k === 'keluarga' || k === 'kartu' || k === 'pinjol' || k === 'pajak' || k === 'debt' || k === 'tax') return V(4.5, 0.9, 0.1);
  if (k === 'need') return V(EVENT_POS.x, 0.9, EVENT_POS.z);
  if (k === 'door') return V(-4.6, 1.9, 2.7);
  return null;
}

/* angka biaya yang melayang di atas kejadian mendadak */
const costEl = labelsEl ? labelsEl.appendChild(Object.assign(document.createElement('div'), { className: 'wl-cost' })) : null;
function showCost(v) {
  if (!costEl) return;
  costEl.innerHTML = '<span></span>'; costEl.firstChild.textContent = short(-v);
  costUntil = clock + 2.4;
}

/* akhir permainan: konfeti untuk nilai A/B, hujan dan ruangan redup untuk D/E */
const confetti = new T.Group(); confetti.visible = false; scene.add(confetti);
{
  const cols = ['#f2b705', '#e4572e', '#2bb3a3', '#2f80ed', '#f29e8e', '#9b51e0', '#ffffff'];
  for (let i = 0; i < 140; i++) {
    const m = new T.Mesh(new T.PlaneGeometry(0.1, 0.16), new T.MeshBasicMaterial({ color: cols[i % cols.length], side: T.DoubleSide }));
    m.userData = { x: -3.6 + prand(i) * 7.6, z: -3.4 + prand(i + 300) * 7.4, y: prand(i + 600) * 6, v: 0.9 + prand(i + 900) * 0.9, r: prand(i + 1200) * 6 };
    confetti.add(m);
  }
}
function startFinale(gr) {
  const good = /[AB]/.test(gr), bad = /[DE]/.test(gr);
  finale = { good, bad };
  if (good) { cheerUntil = clock + 1e6; slumpReport = false; confetti.visible = !reduceMotion; SFX.play('cheer'); }
  else if (bad) { slumpReport = true; gloom = true; cheerUntil = 0; tween(1.4, k => setTod(1 - 0.45 * k)); SFX.play('sad'); SFX.mood('sad'); }
  else { slumpReport = false; waveUntil = clock + 3; }
}
function stopFinale() {
  finale = null; gloom = false; confetti.visible = false; cheerUntil = 0; slumpReport = false;
  SFX.mood('normal');
  if (tod < 1 && !busy) tween(0.8, k => setTod(tod + (1 - tod) * k), () => setTod(1));
}

/* ---------- STATUS & SINKRONISASI ---------- */
let mode = 'none', busy = false, lastCash = null, tod = 1, faceKey = null, faceUntil = 0, waveUntil = 0, cheerUntil = 0, slumpReport = false;
let shockUntil = 0, evCam = false, lastOffer = false, finale = null, gloom = false, costUntil = 0;
let showcaseName = Object.keys(LOOKS)[Math.floor(Math.random() * Object.keys(LOOKS).length)];
const W = { cash: 0, ef: 0, exp: 1, gaji: 1, iv: { su: 0, rd: 0, sh: 0 }, ret: { su: 0, rd: 0, sh: 0 }, debt: 0, pinjol: false, ins: false, offer: false, stress: 20, needT: '', needRem: 0 };
const getters = {};
// membaca variabel global (let/const/function) milik skrip permainan
function g(name) { return (getters[name] || (getters[name] = new Function('try { return ' + name + '; } catch (e) { return undefined; }')))(); }
function detectMode() {
  const st = g('S');
  if (!document.body.classList.contains('playing') || !st) return 'setup';
  if ($id('insy')) return 'intro';
  const stage = $id('stage');
  if (!$id('game-menu') || (stage && stage.innerHTML.trim())) return 'report';
  return 'play';
}
function readWorld() {
  const st = g('S'), C0 = g('C');
  if (mode === 'setup' || !st || !C0) {
    Object.assign(W, { cash: 4e6, ef: 9e6, exp: 7e6, gaji: 9e6, iv: { su: 3e6, rd: 5e6, sh: 2e6 }, ret: { su: 0.01, rd: 0.02, sh: -0.01 }, debt: 0, pinjol: false, ins: true, offer: false, stress: 25, needT: '', needRem: 0 });
    return;
  }
  const n = g('need');
  let exp = C0.exp; try { exp = g('expNow')(); } catch (e) {}
  const debt = st.debt.keluarga + st.debt.kartu + st.debt.pinjol + (st.taxDebt || 0);
  Object.assign(W, { cash: st.cash, ef: st.ef, exp, gaji: C0.gaji, iv: Object.assign({}, st.iv), ret: Object.assign({}, st.ret), debt, pinjol: st.debt.pinjol > 1, ins: !!st.ins, offer: !!st.offer, stress: st.stress, needT: n && n.rem >= 1 ? n.title : '', needRem: n && n.rem >= 1 ? n.rem : 0 });
}
// menu ikon bisa menggulir di layar sempit: tandai kalau masih ada ikon di kanan
function menuHint() {
  const m = $id('game-menu');
  if (!m) return;
  const f = () => m.classList.toggle('more', m.scrollWidth - m.scrollLeft - m.clientWidth > 2);
  if (!m.dataset.hint) { m.dataset.hint = '1'; m.addEventListener('scroll', f, { passive: true }); }
  f();
}
window.addEventListener('resize', () => menuHint());

function sync() {
  const m = detectMode();
  if (m !== mode) onMode(m);
  readWorld();
  const per = g('PER'), pick = g('PERSEL'), list = g('PERSONAS');
  const chosen = list && pick != null && list[pick] ? list[pick].nama : showcaseName;
  const name = mode === 'setup' || !per ? chosen : per.nama;
  if (name !== charName) { if (charName && mode === 'setup') waveUntil = clock + 2; buildCharacter(name); }
  if (name !== themeName) applyTheme(name);
  menuHint();
  const st = g('S');
  // kas & koin
  setCoins(Math.round(Math.min(16, Math.max(0, W.cash / (W.exp * 0.25)))));
  if (mode === 'play' && lastCash != null && st && Math.abs(st.cash - lastCash) > 1 && !pendingFlight) {
    const d = st.cash - lastCash;
    if (d > 0) flyCoins(V(-2.6, 3.6, 1.55), spot('cash'), 4);
  }
  pendingFlight = false;
  lastCash = st && mode !== 'setup' ? st.cash : null;
  // tagihan
  setBills(W.debt < 1 ? 0 : Math.min(20, Math.max(1, Math.ceil(W.debt / (W.gaji * 0.12)))), W.pinjol);
  // kejadian
  const key = W.needT;
  if (key && mode === 'play') {
    if (key !== evKey) {
      buildEvent(eventKind(key)); evKey = key; evShow = 0.001; faceTo('need', 3);
      shockUntil = clock + 1.6; showCost(W.needRem);
      if (!evCam) { evCam = true; goCam('event', 1.1); }
      SFX.play('alarm');
      if (labelsEl) { labelsEl.classList.remove('alarm'); void labelsEl.offsetWidth; labelsEl.classList.add('alarm'); }
    }
    evG.visible = true;
  } else if (evKey) { evKey = ''; }
  if (evCam && (!key || mode !== 'play')) { evCam = false; if (mode === 'play') goCam('play', 1.2); }
  // tawaran baru
  if (mode === 'play' && W.offer && !lastOffer) SFX.play('ding');
  lastOffer = mode === 'play' && W.offer;
  // akhir permainan
  const fin = mode === 'report' && !!$id('again');
  if (fin && !finale) startFinale(((document.querySelector('#stage .grade') || {}).textContent || '').trim());
  else if (!fin && finale) stopFinale();
  // kalender & laptop
  if (st && mode !== 'setup') {
    const cm = mode === 'report' ? Math.max(0, st.m - 1) : st.m; // rapor tampil setelah bulan terakhir tahun itu
    drawCalendar(Math.floor(cm / 12) + 1, cm % 12 + 1);
    const cur = st.cur;
    drawLaptop(cur ? cur.inc + cur.side - cur.exp - cur.prem : 0, 'Bln ' + (st.m % 12 + 1));
  } else { drawCalendar(0, 0); drawLaptop(1850000, ''); }
  // label
  if (labelsEl) {
    labelsEl.classList.toggle('off', mode !== 'play');
    const tab = st && st.tab, urgent = !!W.needT;
    const ex = W.exp || 1;
    setLabel('kas', short(W.cash), cls('kas'));
    setLabel('ef', (W.ef / ex).toFixed(1).replace('.', ',') + ' bulan', cls('ef') + (W.ef < ex ? ' bad' : ''));
    setLabel('inv', short(W.iv.su + W.iv.rd + W.iv.sh), cls('inv'));
    setLabel('debt', W.debt < 1 ? 'Bebas utang' : short(W.debt), cls('debt') + (W.debt >= 1 ? ' bad' : ''));
    setLabel('ins', W.ins ? 'Aktif' : 'Tidak aktif', cls('ins'));
    setLabel('off', W.offer ? 'Ada tawaran!' : 'Belum ada', cls('off') + (W.offer && tab !== 'off' ? ' hot' : ''));
    setLabel('sum', 'Lihat bulan ini', cls('sum'));
    setLabel('hist', 'Lihat riwayat', urgent ? 'dim' : '');
    if (!OBJ.need) {
      OBJ.need = { key: 'need', tab: 'need', title: 'Mendesak', anchor: V(EVENT_POS.x, 2.75, EVENT_POS.z), group: evG, pulse: 0, base: evG.scale.clone() };
      const b = document.createElement('button'); b.type = 'button'; b.className = 'wl urg'; b.innerHTML = '<b>Mendesak</b><span></span>';
      b.addEventListener('click', () => openTab('need', 'need')); labelsEl.appendChild(b); OBJ.need.label = b; pickables.push(evG); evG.userData.key = 'need';
    }
    setLabel('need', W.needT ? short(W.needRem) : '', W.needT ? 'urg' + (tab === 'need' ? ' on' : '') : 'hide');
    function cls(k) { return (tab === k ? 'on' : '') + (urgent ? ' dim' : ''); }
    for (const k in OBJ) { const o = OBJ[k]; if (o.label) { o.lw = o.label.offsetWidth; o.lh = o.label.offsetHeight; } }
  }
  placeHud();
}

/* HUD: pindahkan ringkasan angka (#dash) keluar dari panel agar melayang di atas dunia 3D */
const hud = $id('hud');
function placeHud() {
  if (!hud) return;
  if (mode === 'setup' || mode === 'intro') { if (hud.childNodes.length) hud.innerHTML = ''; return; }
  const d = document.querySelector('#app #dash');
  if (d) { hud.innerHTML = ''; const t = document.createElement('div'); t.className = 'hud-time'; hud.appendChild(t); hud.appendChild(d); }
  const st = g('S'), t = hud.querySelector('.hud-time');
  if (t && st) {
    const total = (g('C') || {}).thn * 12 || 0, label = 'Tahun ' + (Math.floor(Math.min(st.m, Math.max(0, total - 1)) / 12) + 1) + ' · Bulan ' + (Math.min(st.m, Math.max(0, total - 1)) % 12 + 1);
    const txt = mode === 'report' ? 'Rapor' : label;
    if (t.textContent !== txt) t.textContent = txt;
  }
}

/* ---------- MODE & KAMERA ---------- */
const CAM = {
  setup: { fw: 16, fh: 12.5, phi: 1.04, theta: 0.6, t: [-0.6, 1.2, -0.4] },
  intro: { fw: 7, fh: 7.5, phi: 1.22, theta: 0.5, t: [0.2, 1.6, 0.6] },
  play: { fw: 15.5, fh: 12, phi: 1.0, theta: 0.62, t: [-0.6, 1.1, -0.5] },
  report: { fw: 7, fh: 7.5, phi: 1.2, theta: 0.55, t: [0.2, 1.6, 0.6] },
  event: { fw: 7.6, fh: 6.4, phi: 1.08, theta: 0.6, t: [1.5, 1.0, 1.35] } // tokoh dan kejadian mendadak sekaligus
};
// jarak kamera agar ukuran fw × fh (satuan dunia) muat di area yang tidak tertutup panel
let freeW = 1, freeH = 1, fitKey = '';
function fitDist(p) { const k = 2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)); return Math.max(p.fw * vh / freeW, p.fh * (isMobile() ? 0.9 : 1) * vh / freeH) / k; }
let camTween = null;
function goCam(name, dur = 1.5) {
  const p = CAM[name]; if (!p) return;
  const s = new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  camTween = { t0: clock, dur: reduceMotion ? 0.001 : dur, a: { r: s.radius, phi: s.phi, theta: s.theta, t: controls.target.clone() }, b: { r: fitDist(p), phi: p.phi, theta: p.theta, t: V(p.t[0], p.t[1], p.t[2]) } };
  userCam = false;
}
function onMode(m) {
  const prev = mode; mode = m; userCam = false;
  if (m === 'intro') waveUntil = clock + 4.5;
  if (m === 'report') {
    const st = g('S'), sc = st && st.scores && st.scores[st.scores.length - 1];
    const good = sc ? /[AB]/.test(sc.gr) : true;
    if (good) cheerUntil = clock + 3.5; slumpReport = !good;
  } else slumpReport = false;
  if (m === 'setup') { lastCash = null; }
  root.dataset.mode = m;
  const app = $id('app'); if (app) app.scrollTop = 0;
  fitKey = '';
  layout(prev === 'none' ? 0.001 : 1.6);
}

/* ---------- INTERAKSI ---------- */
const ray = new T.Raycaster(), ndc = new T.Vector2();
let hoverKey = null, downPt = null;
function pick(ev) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(pickables.filter(o => o.visible), true);
  for (const h of hits) { let o = h.object; while (o && !o.userData.key) o = o.parent; if (o && o.visible !== false) return o.userData.key; }
  return null;
}
function setHover(key) {
  if (key === hoverKey) return;
  if (hoverKey && OBJ[hoverKey]) glow(OBJ[hoverKey].group, false);
  hoverKey = key;
  if (key && OBJ[key]) glow(OBJ[key].group, true);
  canvas.style.cursor = key ? 'pointer' : '';
}
function glow(group, on) {
  group.traverse(o => {
    if (!o.isMesh || !o.material || !o.material.emissive || o === pickChar) return;
    if (!o.userData.own) { o.material = o.material.clone(); o.userData.own = true; o.userData.e0 = o.material.emissive.clone(); o.userData.i0 = o.material.emissiveIntensity; }
    if (on) { o.material.emissive.setRGB(0.22, 0.18, 0.1); o.material.emissiveIntensity = 1; }
    else { o.material.emissive.copy(o.userData.e0); o.material.emissiveIntensity = o.userData.i0; }
  });
}
canvas.addEventListener('pointermove', ev => { if (mode !== 'play' || ev.pointerType === 'touch') return setHover(null); setHover(pick(ev)); });
canvas.addEventListener('pointerleave', () => setHover(null));
canvas.addEventListener('pointerdown', ev => { downPt = [ev.clientX, ev.clientY]; });
canvas.addEventListener('pointerup', ev => {
  if (!downPt) return; const moved = Math.hypot(ev.clientX - downPt[0], ev.clientY - downPt[1]); downPt = null;
  if (moved > 6 || mode !== 'play') return;
  const k = pick(ev); if (k && OBJ[k]) openTab(OBJ[k].tab, k);
});
function openTab(tab, key) {
  if (mode !== 'play' || busy) return;
  const st = g('S'), n = g('need');
  if (!st) return;
  if (tab === 'hist') { const hb = $id('hb'); if (hb && !hb.classList.contains('hide')) hb.click(); pulse(key); return; }
  if (n && n.rem >= 1 && tab !== 'need') { toast('Selesaikan kebutuhan mendadak dulu.'); pulse('need'); return; }
  st.tab = tab; st.msg = ''; g('render')(); pulse(key); faceTo(key, 2.5); revealPanel(); SFX.play('click');
}
function pulse(key) { if (OBJ[key]) OBJ[key].pulse = 1; }
function faceTo(key, secs) { if (key === 'char') return; faceKey = key; faceUntil = clock + secs; }
function revealPanel() {
  const app = $id('app'); if (!app) return;
  if (isMobile()) window.scrollTo({ top: Math.max(0, app.getBoundingClientRect().top + window.scrollY - 70), behavior: reduceMotion ? 'auto' : 'smooth' });
  else app.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
}
let toastT = 0;
function toast(msg) {
  const el = $id('world-toast'); if (!el) return;
  el.textContent = msg; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2200);
}
function flash(big, small, ms) {
  const el = $id('month-flash'); if (!el) return;
  el.innerHTML = ''; const b = document.createElement('div'); b.textContent = big; el.appendChild(b);
  if (small) { const s = document.createElement('small'); s.textContent = small; el.appendChild(s); }
  el.classList.add('show'); setTimeout(() => el.classList.remove('show'), ms);
}

/* ---------- PEMBUNGKUS FUNGSI PERMAINAN ---------- */
let pendingFlight = false;
function wrap(name, before, after) {
  const orig = window[name]; if (typeof orig !== 'function') return;
  window[name] = function () {
    const ctx = before ? before.apply(this, arguments) : null;
    const r = orig.apply(this, arguments);
    try { if (after) after(ctx, arguments); sync(); } catch (e) { console.error(e); }
    return r;
  };
}
['render', 'dash', 'setup', 'intro', 'yearReport', 'final', 'afterEvents'].forEach(n => wrap(n));
wrap('fund', k => { pendingFlight = true; return { from: spot(k), red: ['keluarga', 'kartu', 'pinjol'].includes(k) }; }, ctx => flyCoins(ctx.from, spot('need'), 8, ctx.red));
wrap('act', (a, k) => {
  pendingFlight = true;
  const map = { efin: ['cash', 'ef'], efout: ['ef', 'cash'], buy: ['cash', k], sell: [k, 'cash'], pay: ['cash', 'debt'], borrow: ['debt', 'cash'] }[a];
  return map ? { from: spot(map[0]), to: spot(map[1]), red: a === 'borrow' } : null;
}, (ctx, args) => {
  if (ctx) flyCoins(ctx.from, ctx.to, 7, ctx.red);
  const a = args[0], k = args[1];
  if (a === 'ins') pulse('ins');
  if (a === 'buy' || a === 'sell') pulse('inv');
  if (a === 'pay' || a === 'borrow') pulse('debt');
  if (a === 'efin' || a === 'efout') pulse('ef');
  void k;
});
wrap('takeOffer', () => { pendingFlight = true; const o = (g('S') || {}).offer; return o && o.up > 0 ? true : null; }, ctx => { if (ctx) flyCoins(spot('cash'), spot('door'), 7); pulse('off'); });

const origEnd = window.endMonth;
if (typeof origEnd === 'function') {
  window.endMonth = function () {
    if (busy) return;
    const st = g('S'); const mo = st ? st.m % 12 + 1 : 0;
    const args = arguments, self = this;
    const run = () => {
      pendingFlight = true;
      origEnd.apply(self, args);
      try { sync(); } catch (e) { console.error(e); }
    };
    if (reduceMotion) { run(); return; }
    busy = true; root.classList.add('w3d-busy');
    flash('Bulan ' + mo + ' selesai', 'Malam tiba, tagihan dibayar…', 1100);
    tween(0.8, k => setTod(1 - k));
    // urutan memakai timer agar lamanya tetap sama walau frame lambat atau tab tidak aktif
    setTimeout(() => {
      setTod(0); calFlip(); run();
      const s2 = g('S');
      setTimeout(() => {
        if (mode === 'play' && s2) {
          flash('Tahun ' + (Math.floor(s2.m / 12) + 1) + ' · Bulan ' + (s2.m % 12 + 1), 'Gaji masuk. Selamat pagi!', 1300);
          lastCash = s2.cash; flyCoins(spot('door'), spot('cash'), 10); SFX.play('morning');
          const app = $id('app'); if (app && !isMobile()) app.scrollTop = 0;
        }
        tween(1.0, k => setTod(k));
        setTimeout(() => { setTod(1); busy = false; root.classList.remove('w3d-busy'); }, 1000);
      }, 350);
    }, 800);
  };
}
let flipT = -1;
function calFlip() { flipT = clock; calPage.visible = true; SFX.play('flip'); }

/* ---------- WAKTU HARI ---------- */
function setTod(v) {
  tod = clamp01(v);
  scene.background.copy(SKY_NIGHT).lerp(SKY_DAY, tod);
  hemi.intensity = 0.35 + 0.9 * tod;
  sun.intensity = 0.15 + 2.15 * tod;
  lamp.intensity = (1 - tod) * 9;
  shadeMat.emissiveIntensity = (1 - tod) * 1.2;
  if (Math.abs(tod - winDrawnTod) > 0.12 || (tod === 1 && winDrawnTod !== 1) || (tod === 0 && winDrawnTod !== 0)) drawWindow(tod);
}
const tweens = [];
function tween(dur, fn, done) { tweens.length = 0; tweens.push({ t0: clock, dur, fn, done }); } // hanya satu tween waktu-hari yang aktif

/* ---------- TATA LETAK ---------- */
const mq = matchMedia('(max-width: 820px)');
const isMobile = () => mq.matches;
let vw = 1, vh = 1;
function layout(dur) {
  const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
  vw = w; vh = h;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  let ox = 0, oy = 0; freeW = w; freeH = h;
  const app = $id('app');
  if (!isMobile() && app) {
    const r = app.getBoundingClientRect();
    const panelW = Math.max(0, w - r.left);
    freeW = w - panelW; ox = panelW / 2;
    const top = (mode === 'play' || mode === 'report') ? 150 : 76;
    freeH = h - top; oy = -top / 2;
  } else {
    const top = (mode === 'play' || mode === 'report') ? 116 : 64;
    freeH = h - top; oy = -top / 2;
  }
  camera.setViewOffset(w, h, ox, oy, w, h);
  camera.updateProjectionMatrix();
  const key = [w, h, freeW, freeH, mode].join('|');
  if (key !== fitKey) { fitKey = key; if (!userCam && CAM[mode]) goCam(mode, typeof dur === 'number' ? dur : 0.5); }
}
window.addEventListener('resize', () => layout());
if (mq.addEventListener) mq.addEventListener('change', () => layout());

/* ---------- LOOP ANIMASI ---------- */
const tmp = new T.Vector3();
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(0.25, (now - last) / 1000); last = now; clock += real;
  const dt = Math.min(0.05, real);
  const t = clock;
  if (decorG && !reduceMotion) decorG.userData.spin.forEach(s => { s.rotation.z += dt * 9; });
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i], k = clamp01((t - tw.t0) / tw.dur);
    tw.fn(ease(k)); if (k >= 1) { tweens.splice(i, 1); tw.done && tw.done(); }
  }
  // kamera
  if (camTween) {
    const k = ease(clamp01((t - camTween.t0) / camTween.dur)), a = camTween.a, b = camTween.b;
    const s = new T.Spherical(lerp(a.r, b.r, k), lerp(a.phi, b.phi, k), lerp(a.theta, b.theta, k));
    controls.target.lerpVectors(a.t, b.t, k);
    camera.position.setFromSpherical(s).add(controls.target);
    if (k >= 1) camTween = null;
  } else if (mode === 'setup' && !userCam && !reduceMotion) {
    const p = CAM.setup;
    camera.position.setFromSpherical(new T.Spherical(fitDist(p), p.phi, p.theta + Math.sin(t * 0.12) * 0.32)).add(controls.target);
  }
  controls.enabled = !camTween;
  controls.update();

  const ex = W.exp || 1;
  // celengan
  const pigS = 0.75 + 0.45 * clamp01(W.cash / (ex * 2));
  piggy.scale.setScalar(lerp(piggy.scale.x, pigS, 0.08));
  piggy.rotation.y = Math.sin(t * 0.8) * 0.08;
  // toples
  jarFill = lerp(jarFill, clamp01(W.ef / (ex * 6)), 0.06);
  liquid.scale.y = Math.max(0.001, jarFill * 1.05); liquid.position.y = 1.2 + liquid.scale.y / 2;
  liquidMat.color.set(W.ef < ex ? '#e0a03a' : '#46b77f');
  // tanaman
  for (const k in PLANTS) {
    const P = PLANTS[k], v = W.iv[k] || 0;
    const target = v < 1 ? 0.001 : 0.35 + 0.75 * Math.sqrt(clamp01(v / (ex * 3)));
    P.s = lerp(P.s, target, 0.06); P.plant.scale.setScalar(Math.max(0.001, P.s));
    P.sprout.visible = P.s < 0.1;
    const r = W.ret[k] || 0;
    P.leafMat.color.copy(P.base).lerp(new T.Color('#c9b04a'), r < 0 ? clamp01(-r * 8) : 0);
    P.plant.rotation.z = Math.sin(t * 1.3 + P.base.r * 10) * 0.03;
  }
  // payung
  umbOpen = lerp(umbOpen, W.ins ? 1 : 0, 0.07);
  canopy.scale.set(lerp(0.16, 1, umbOpen), lerp(2.6, 1, umbOpen), lerp(0.16, 1, umbOpen));
  canopy.position.y = lerp(1.75, 2.45, umbOpen);
  canopyMat.color.set(umbOpen > 0.5 ? '#f2b705' : '#9aa4b1');
  // amplop tawaran
  envelope.visible = W.offer && mode === 'play';
  if (envelope.visible) { envelope.position.y = 2.1 + Math.sin(t * 2.2) * 0.12; envelope.rotation.y = Math.sin(t * 1.4) * 0.6; envMat.emissiveIntensity = 0.35 + Math.sin(t * 4) * 0.25; }
  // tagihan berbahaya
  billsG.children.forEach(c => { if (c.userData.spin) { c.rotation.y += dt * 2; c.position.y += Math.sin(t * 3) * 0.002; } });
  // kejadian
  if (evKey && mode === 'play') { evShow = Math.min(1, evShow + dt * 2.5); }
  else { evShow = Math.max(0, evShow - dt * 3); if (evShow <= 0) evG.visible = false; }
  if (evG.visible) {
    const s = ease(evShow); evProp.scale.setScalar(Math.max(0.001, s));
    ring.scale.setScalar(1 + Math.sin(t * 4) * 0.08); ringMat.opacity = 0.55 + Math.sin(t * 4) * 0.25;
    bang.position.y = 2.1 + Math.sin(t * 3) * 0.1; bang.material.opacity = s;
  }
  // kalender membalik
  if (flipT >= 0) {
    const k = clamp01((t - flipT) / 0.6); calPage.rotation.x = -k * Math.PI * 0.95; calPageMesh.material.opacity = 1 - k;
    if (k >= 1) { flipT = -1; calPage.visible = false; calPage.rotation.x = 0; }
  }
  // denyut benda yang diklik
  for (const k in OBJ) {
    const o = OBJ[k]; if (!o.pulse || k === 'need' || k === 'char') continue;
    o.pulse = Math.max(0, o.pulse - dt * 1.8);
    const s = 1 + Math.sin((1 - o.pulse) * Math.PI * 3) * 0.06 * o.pulse;
    o.group.scale.set(o.base.x * s, o.base.y * s, o.base.z * s);
  }
  // koin terbang
  for (let i = flights.length - 1; i >= 0; i--) {
    const f = flights[i], k = (t - f.t0) / f.dur;
    if (k < 0) continue;
    f.m.visible = true;
    const kk = clamp01(k);
    f.m.position.lerpVectors(f.a, f.b, kk); f.m.position.y += Math.sin(kk * Math.PI) * f.h;
    f.m.rotation.x = t * f.spin; f.m.rotation.z = t * f.spin * 0.5;
    if (k >= 1) { flyLayer.remove(f.m); flights.splice(i, 1); }
  }
  if (confetti.visible) confetti.children.forEach(m => {
    const u = m.userData; u.y -= dt * u.v; if (u.y < 0) u.y += 6;
    m.position.set(u.x + Math.sin(t * 1.5 + u.r) * 0.3, u.y, u.z); m.rotation.set(t * 2 + u.r, t * 3 + u.r, 0);
  });
  animateCharacter(t, dt);
  // label
  if (labelsEl && mode === 'play') {
    const items = [];
    for (const k in OBJ) {
      const o = OBJ[k]; if (!o.label) continue;
      tmp.copy(o.anchor); if (k === 'need') tmp.y = 2.75 + Math.sin(t * 3) * 0.1 + 0.25;
      tmp.project(camera);
      items.push({ o, x: (tmp.x * 0.5 + 0.5) * vw, y: (-tmp.y * 0.5 + 0.5) * vh, w: o.lw || 0, h: o.lh || 0, hide: tmp.z > 1 });
    }
    // label yang bertumpuk digeser ke atas; label paling bawah di layar tetap di tempatnya
    const placed = [];
    items.filter(i => i.w && !i.hide).sort((a, b) => b.y - a.y).forEach(i => {
      for (let n = 0; n < 8; n++) {
        const hit = placed.find(p => Math.abs(p.x - i.x) < (p.w + i.w) / 2 + 2 && i.y > p.y - p.h - 10 && i.y - i.h - 10 < p.y);
        if (!hit) break;
        i.y = hit.y - hit.h - 12;
      }
      placed.push(i);
    });
    items.forEach(i => {
      i.o.label.style.transform = 'translate(' + i.x.toFixed(1) + 'px,' + i.y.toFixed(1) + 'px) translate(-50%,-100%)';
      i.o.label.style.visibility = i.hide ? 'hidden' : '';
    });
    if (costEl) {
      const on = t < costUntil; costEl.style.visibility = on ? 'visible' : 'hidden';
      if (on) { tmp.set(EVENT_POS.x, 3.4, EVENT_POS.z).project(camera); costEl.style.transform = 'translate(' + ((tmp.x * 0.5 + 0.5) * vw).toFixed(1) + 'px,' + ((-tmp.y * 0.5 + 0.5) * vh).toFixed(1) + 'px) translate(-50%,-100%)'; }
    }
  }
  renderer.render(scene, camera);
}

function animateCharacter(t, dt) {
  if (!ch) return;
  const stress = W.stress || 0;
  // menghadap kamera, atau benda yang baru dipilih
  let target = Math.atan2(camera.position.x - charG.position.x, camera.position.z - charG.position.z);
  if (faceKey && t < faceUntil && OBJ[faceKey]) {
    const a = OBJ[faceKey].anchor; target = Math.atan2(a.x - charG.position.x, a.z - charG.position.z);
  }
  let d = target - charG.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
  charG.rotation.y += d * Math.min(1, dt * 4);
  // napas & lompat
  const cheer = t < cheerUntil, shock = t < shockUntil && !cheer;
  ch.root.position.y = cheer ? Math.abs(Math.sin(t * 7)) * 0.35 : shock ? Math.abs(Math.sin((shockUntil - t) * 10)) * 0.14 * clamp01((shockUntil - t) / 0.8) : 0;
  ch.torso.scale.y = 1 + Math.sin(t * 2.2) * 0.015;
  const slump = slumpReport || stress >= 70;
  ch.torso.rotation.x = lerp(ch.torso.rotation.x, slump ? 0.1 : 0, 0.05);
  // kepala melihat benda yang disorot
  let headY = 0;
  if (hoverKey && OBJ[hoverKey] && hoverKey !== 'char') {
    const a = OBJ[hoverKey].anchor, ang = Math.atan2(a.x - charG.position.x, a.z - charG.position.z);
    let hd = ang - charG.rotation.y; hd = Math.atan2(Math.sin(hd), Math.cos(hd)); headY = Math.max(-0.7, Math.min(0.7, hd));
  }
  ch.head.rotation.y = lerp(ch.head.rotation.y, headY, 0.1);
  ch.head.rotation.x = lerp(ch.head.rotation.x, slump ? 0.28 : Math.sin(t * 0.9) * 0.03, 0.06);
  // lengan
  const wave = t < waveUntil;
  ch.arms.forEach(({ g: a, s }) => {
    let z = s * 0.06, x = Math.sin(t * 1.6 + s) * 0.05;
    if (cheer) z = s * (2.7 + Math.sin(t * 10) * 0.15);
    else if (shock) { z = s * (2.1 + Math.sin(t * 24) * 0.06); x = -0.25; }
    else if (wave && s === 1) z = 2.55 + Math.sin(t * 9) * 0.35;
    else if (slump) { z = s * 0.02; x = 0.15; }
    a.rotation.z = lerp(a.rotation.z, z, 0.15); a.rotation.x = lerp(a.rotation.x, x, 0.15);
  });
  // kedip
  const blink = (t % 3.7) < 0.12;
  ch.eyes.forEach(e => { e.scale.y = shock ? 1.4 : blink ? 0.15 : 1; });
  // mulut sesuai stres
  if (stress < 45 || cheer) { ch.mouth.rotation.z = Math.PI; ch.mouth.scale.set(1, 1, 1); }
  else if (stress < 65) { ch.mouth.rotation.z = Math.PI; ch.mouth.scale.set(0.9, 0.2, 1); }
  else { ch.mouth.rotation.z = 0; ch.mouth.scale.set(0.9, 0.7, 1); ch.mouth.position.y = -0.21; }
  if (stress < 65 || cheer) ch.mouth.position.y = -0.17;
  if (shock) { ch.mouth.rotation.z = 0; ch.mouth.scale.set(0.55, 1.1, 1); ch.mouth.position.y = -0.22; }
  // awan stres / kilau tenang
  const cloudOn = mode !== 'setup' && (stress >= 45 || gloom) && !cheer;
  ch.cloud.visible = cloudOn;
  if (cloudOn) {
    const k = gloom ? 1 : clamp01((stress - 45) / 40);
    ch.cloudMat.color.set('#dfe5ec').lerp(new T.Color('#4f5a6a'), k);
    ch.cloud.scale.setScalar(0.75 + k * 0.45);
    ch.cloud.position.x = Math.sin(t * 0.8) * 0.12;
    const rain = stress >= 65 || gloom;
    ch.rain.forEach(r => { r.visible = rain; if (rain) { const p = ((t * 1.6 + r.userData.o) % 1); r.position.y = -0.25 - p * 0.75; } });
  }
  ch.sparks.visible = (stress < 30 || cheer) && mode !== 'setup';
  if (ch.sparks.visible) { ch.sparks.rotation.y = t * 1.2; ch.sparks.children.forEach((s, i) => { s.position.y = Math.sin(t * 2 + i * 2) * 0.12; s.rotation.y = t * 3; }); }
}

/* ---------- MULAI ---------- */
buildCharacter(showcaseName);
setTod(1);
sync();
layout();
requestAnimationFrame(frame);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { calKey = ''; lapKey = ''; decorCache.clear(); themeName = ''; sync(); }); // gambar bertulisan digambar ulang dengan huruf yang sudah dimuat
window.NP3D = { sync, scene, camera, setTod, sfx: SFX, themes: Object.keys(THEMES), showcase(n) { const list = g('PERSONAS') || [], i = list.findIndex(p => p.nama === n); if (i >= 0 && g('pickPersona')) g('pickPersona')(i); showcaseName = n; sync(); } };
})();
