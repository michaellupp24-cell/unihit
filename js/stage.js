// UNIHIT – Teilchenbühne. Zwei Ebenen:
//   'back'  = Sternen-Leinwand hinter der Spieloberfläche (Goldspur, Supernova, Schallwellen)
//   'front' = Leinwand über der Oberfläche (Logo, Zerfall der Karte, Lichtschweif) – nur aktiv, wenn etwas fliegt
// Dazu Equalizer und Umlaufbahnen rund um die aktuelle Karte (#halo / #orbits).
(function () {
  const Fx = window.Fx, S = Fx.state, C = window.Cosmos;
  const front = document.getElementById('front'), fctx = front.getContext('2d');
  const halo = document.getElementById('halo'), hctx = halo.getContext('2d');
  const orb = document.getElementById('orbits'), octx = orb.getContext('2d');
  const wrap = document.getElementById('activeWrap'), card = document.getElementById('activeCard');
  let dpr = 1, W = 0, H = 0;

  // ---------- Vorgezeichnete Lichter (Bilder sind viel schneller als Verläufe pro Bild) ----------
  const COL = { gold: [255, 196, 84], white: [255, 246, 220], coral: [255, 93, 104], cyan: [80, 226, 230], violet: [160, 96, 255], pink: [240, 90, 200], red: [255, 52, 80] };
  const cache = {};
  function canvas(n, draw) { const c = document.createElement('canvas'); c.width = c.height = n; draw(c.getContext('2d'), n / 2); return c; }
  function glow(col) {
    const c = Array.isArray(col) ? col : COL[col] || COL.gold, key = 'g' + c.join();
    return cache[key] || (cache[key] = canvas(64, (x, m) => {
      const g = x.createRadialGradient(m, m, 0, m, m, m), s = c.join(',');
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.14, `rgba(${s},.95)`); g.addColorStop(0.4, `rgba(${s},.28)`); g.addColorStop(1, `rgba(${s},0)`);
      x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    }));
  }
  function star(col) {
    const c = Array.isArray(col) ? col : COL[col] || COL.gold, key = 's' + c.join();
    return cache[key] || (cache[key] = canvas(64, (x, m) => {
      x.drawImage(glow(c), 16, 16, 32, 32);
      x.fillStyle = `rgb(${c.map((v) => Math.round(v + (255 - v) * 0.6)).join()})`;
      x.beginPath(); // vierzackiger Stern wie im Logo
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; x[i ? 'lineTo' : 'moveTo'](m + Math.cos(a) * m * 0.95, m + Math.sin(a) * m * 0.95); x.lineTo(m + Math.cos(a + 0.785) * 5, m + Math.sin(a + 0.785) * 5); }
      x.fill();
    }));
  }
  function note(ch, col) {
    return cache[ch + col] || (cache[ch + col] = canvas(64, (x, m) => {
      x.font = 'bold 46px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.shadowColor = x.fillStyle = `rgb(${COL[col].join()})`; x.shadowBlur = 8; x.fillText(ch, m, m);
    }));
  }

  // ---------- Größe ----------
  let hw = 0, hh = 0, hd = 1, cw = 0, ch = 0, path = [];
  const PAD = 58, BARS = 72;
  function size() {
    W = innerWidth; H = innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, S.q === 1 ? 2 : S.q > 0.5 ? 1.5 : 1);
    front.width = Math.round(W * dpr); front.height = Math.round(H * dpr);
    cw = card.offsetWidth; ch = card.offsetHeight; hd = dpr;
    hw = cw + PAD * 2; hh = ch + PAD * 2;
    for (const c of [halo, orb]) { c.width = Math.round(hw * hd); c.height = Math.round(hh * hd); c.style.width = hw + 'px'; c.style.height = hh + 'px'; }
    // Punkte auf dem Kartenrand (abgerundetes Rechteck) mit Richtung nach außen
    const off = 7, a = cw / 2 + off, b = ch / 2 + off, r = cw * 0.07 + off, sx = a - r, sy = b - r, arc = Math.PI / 2 * r;
    const total = 4 * (sx + sy) + 4 * arc; path = [];
    for (let i = 0; i < BARS; i++) {
      let d = (i + 0.5) / BARS * total, x, y, nx, ny; // Start: oben Mitte, im Uhrzeigersinn
      const seg = [[sx, 0], [arc, 1], [2 * sy, 2], [arc, 3], [2 * sx, 4], [arc, 5], [2 * sy, 6], [arc, 7], [sx, 8]];
      for (const [len, k] of seg) {
        if (d > len) { d -= len; continue; }
        if (k === 0) { x = d; y = -b; nx = 0; ny = -1; }
        else if (k === 2) { x = a; y = -sy + d; nx = 1; ny = 0; }
        else if (k === 4) { x = sx - d; y = b; nx = 0; ny = 1; }
        else if (k === 6) { x = -a; y = sy - d; nx = -1; ny = 0; }
        else if (k === 8) { x = -sx + d; y = -b; nx = 0; ny = -1; }
        else { const th = -Math.PI / 2 + (k - 1) / 2 * Math.PI / 2 + d / r; nx = Math.cos(th); ny = Math.sin(th); x = (k < 4 ? sx : -sx) + nx * r; y = (k === 1 || k === 7 ? -sy : sy) + ny * r; }
        break;
      }
      path.push({ x, y, nx, ny });
    }
  }
  addEventListener('resize', size); Fx.onQuality(size);

  // ---------- Teilchen ----------
  const parts = { back: [], front: [] }, acts = { back: [], front: [] };
  const cap = () => (S.reduced ? 60 : 1100 * S.q);
  const n = (x) => Math.max(1, Math.round(x * S.q * (S.reduced ? 0.15 : 1))); // Anzahl passend zum Gerät
  function emit(layer, o) {
    const L = parts[layer]; if (L.length >= cap()) return null;
    const p = { x: 0, y: 0, vx: 0, vy: 0, drag: 1, g: 0, swirl: 0, age: 0, life: 1, size: 10, img: null, rot: 0, vr: 0, delay: 0, ...o };
    L.push(p); return p;
  }
  function drawParts(x, L, dt) {
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.age += dt;
      if (p.age >= p.life) { L[i] = L[L.length - 1]; L.pop(); continue; }
      const f = Math.pow(p.drag, dt * 60); p.vx *= f; p.vy = p.vy * f + p.g * dt;
      if (p.swirl) { const c = Math.cos(p.swirl * dt), s = Math.sin(p.swirl * dt), vx = p.vx; p.vx = vx * c - p.vy * s; p.vy = vx * s + p.vy * c; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      const k = p.age / p.life, a = Math.min(1, k * 8) * (1 - k * k), z = p.size * (1 - k * 0.5);
      x.globalAlpha = a * (p.tw ? 0.6 + 0.4 * Math.sin(p.age * p.tw) : 1);
      if (p.rot) { x.save(); x.translate(p.x, p.y); x.rotate(p.rot); x.drawImage(p.img, -z / 2, -z / 2, z, z); x.restore(); }
      else x.drawImage(p.img, p.x - z / 2, p.y - z / 2, z, z);
    }
    x.globalAlpha = 1;
  }
  // act(ctx, alter, dt) zeichnet ein Einzelereignis und gibt false zurück, wenn es fertig ist
  function act(layer, f) { const a = { f, age: 0 }; acts[layer].push(a); return () => { const i = acts[layer].indexOf(a); if (i >= 0) acts[layer].splice(i, 1); }; }
  function drawActs(x, L, dt) {
    for (let i = 0; i < L.length; i++) { L[i].age += dt; x.save(); const on = L[i].f(x, L[i].age, dt); x.restore(); if (on === false) L.splice(i--, 1); }
  }

  // ---------- Bausteine ----------
  const out = (k) => 1 - Math.pow(1 - k, 3);
  // Ring aus Sternenstaub
  function dustRing(layer, x, y, r, o = {}) {
    const cols = o.cols || ['gold', 'white', 'violet'], m = n(o.n || 90), v = o.v || 130;
    for (let i = 0; i < m; i++) {
      const a = i / m * 6.283 + Math.random() * 0.1, j = 0.85 + Math.random() * 0.3, sq = o.flat || 1;
      emit(layer, { x: x + Math.cos(a) * r * j, y: y + Math.sin(a) * r * j * sq, vx: Math.cos(a) * v * j - Math.sin(a) * v * 0.8, vy: (Math.sin(a) * v * j + Math.cos(a) * v * 0.8) * sq,
        drag: 0.965, swirl: 0.8, life: (o.life || 1) * (0.6 + Math.random() * 0.6), size: 5 + Math.random() * 13, tw: 8 + Math.random() * 10, img: (Math.random() < 0.25 ? star : glow)(cols[i % cols.length]) });
    }
  }
  function ring(layer, x, y, o = {}) {
    const d = o.dur || 0.9, c = (Array.isArray(o.col) ? o.col : COL[o.col] || COL.gold).join(), wd = o.width || 10;
    act(layer, (g, t) => {
      const k = t / d; if (k >= 1) return false;
      g.globalCompositeOperation = 'lighter';
      const r = (o.r0 || 0) + ((o.r1 || 200) - (o.r0 || 0)) * out(k), a = (1 - k) * (o.a || 0.8);
      g.strokeStyle = `rgba(${c},${a * 0.28})`; g.lineWidth = wd * (1 - k * 0.5); g.beginPath(); g.ellipse(x, y, r, r * (o.flat || 1), o.rot || 0, 0, 6.283); g.stroke();
      g.strokeStyle = `rgba(255,245,215,${a})`; g.lineWidth = Math.max(0.6, wd * 0.16 * (1 - k)); g.stroke();
    });
  }
  // Lichtspur hinter einem bewegten Punkt
  function trail(layer, pos, dur, o = {}) {
    if (S.reduced) return;
    const pts = [], im = glow(o.col || 'gold'), life = o.life || 0.42, sz = o.size || 34;
    act(layer, (g, t) => {
      if (t < dur) { const p = pos(); if (p) pts.push({ x: p.x, y: p.y, t }); if (p && Math.random() < 0.8 * S.q) emit(layer, { x: p.x + (Math.random() - 0.5) * 24, y: p.y + (Math.random() - 0.5) * 24, vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 50 + 14, life: 0.5 + Math.random() * 0.5, size: 5 + Math.random() * 9, tw: 14, img: star(o.col || 'gold') }); }
      while (pts.length && t - pts[0].t > life) pts.shift();
      if (t > dur + life) return false;
      g.globalCompositeOperation = 'lighter';
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], k = 1 - (t - b.t) / life, z = sz * (0.25 + k * 0.75), st = Math.min(8, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 7));
        g.globalAlpha = k * 0.34;
        for (let j = 0; j < st; j++) g.drawImage(im, a.x + (b.x - a.x) * j / st - z / 2, a.y + (b.y - a.y) * j / st - z / 2, z, z);
      }
    });
  }
  // Goldene Supernova. power 1..4 (Serie richtiger Antworten), 6 = Sieg
  function supernova(x, y, power = 1, layer = 'back') {
    const big = power > 4, R = Math.min(W, H, 620) * (big ? 0.95 : 0.4 + power * 0.07);
    const cols = power > 2 ? ['gold', 'white', 'coral', 'pink', 'cyan'] : power > 1 ? ['gold', 'white', 'coral'] : ['gold', 'white'];
    if (!S.reduced) {
      const rays = 10 + power * 3, seed = Array.from({ length: rays }, () => 0.45 + Math.random() * 0.55), dur = big ? 2.4 : 1.5;
      act(layer, (g, t) => {
        const k = t / dur; if (k >= 1) return false;
        const a = Math.min(1, t * 5) * Math.pow(1 - k, 1.6), r = R * out(Math.min(1, k * 1.5));
        g.globalCompositeOperation = 'lighter'; g.globalAlpha = a * 0.85;
        const z = r * 3.6; g.drawImage(glow('gold'), x - z / 2, y - z / 2, z, z); // weicher Anstieg, kein Blitz
        g.translate(x, y); g.rotate(t * 0.25); g.fillStyle = 'rgb(255,214,120)';
        for (let i = 0; i < rays; i++) { g.globalAlpha = a * 0.42; g.rotate(6.283 / rays); const l = r * 2 * seed[i]; g.beginPath(); g.moveTo(0, -3 - power); g.lineTo(l, 0); g.lineTo(0, 3 + power); g.fill(); }
      });
    }
    for (let i = 0; i < (big ? 4 : Math.min(3, power)); i++) setTimeout(() => ring(layer, x, y, { r0: 30, r1: R * (1.1 + i * 0.2), dur: 1 + i * 0.15, col: cols[(i * 2) % cols.length], width: 16 }), i * 150);
    const m = n((big ? 420 : 70 + power * 45));
    for (let i = 0; i < m; i++) { // Sterne breiten sich kreisförmig aus
      const a = i / m * 6.283 * (big ? 7 : 2) + Math.random() * 0.12, v = R * (2.4 + Math.random() * (big ? 6 : 3.4)); // Reichweite = v / 3,4
      emit(layer, { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 0.945, g: big ? 40 : 0, life: (big ? 1.6 : 0.9) + Math.random() * 1, size: 6 + Math.random() * 16, tw: 6 + Math.random() * 12, img: (i % 3 ? glow : star)(cols[i % cols.length]), rot: i % 3 ? 0 : 0.01, vr: i % 3 ? 0 : 2 });
    }
  }
  // Vinyl-Scratch: Rillen rucken hin und her, die Nadel zieht einen Kratzer
  function scratch(x, y, r) {
    const jag = Array.from({ length: 14 }, (_, i) => [i / 13 * 2 - 1, (Math.random() - 0.5) * 0.22]);
    act('front', (g, t) => {
      const d = 0.85, k = t / d; if (k >= 1) return false;
      const a = Math.sin(Math.PI * Math.min(1, k * 1.15)) * (S.reduced ? 0.4 : 1), turn = S.reduced ? 0 : Math.sin(k * 19) * (1 - k) * 1.1;
      g.translate(x, y); g.rotate(turn); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
      for (let i = 0; i < 7; i++) { g.strokeStyle = i % 2 ? `rgba(255,52,80,${a * 0.55})` : `rgba(160,70,255,${a * 0.55})`; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, r * (0.75 + i * 0.1), i * 0.7, i * 0.7 + 2.1); g.stroke(); g.beginPath(); g.arc(0, 0, r * (0.75 + i * 0.1), i * 0.7 + 3.4, i * 0.7 + 5.1); g.stroke(); }
      g.rotate(-turn - 0.55); const reach = Math.min(1, k * 3.2) * 2 - 1;
      g.strokeStyle = `rgba(255,225,235,${a * 0.9})`; g.lineWidth = 2; g.beginPath();
      jag.forEach(([px, py], i) => { if (px <= reach) g[i ? 'lineTo' : 'moveTo'](px * r * 1.35, py * r); }); g.stroke();
    });
  }

  // ---------- Musik-Bühne um die Karte ----------
  const ORB = Array.from({ length: 16 }, (_, i) => ({ a: i * 2.4, v: 0.55 + (i % 4) * 0.16, tilt: [-0.42, 0.34, 0.05][i % 3], rx: 0.74 + (i % 5) * 0.025, ry: 0.28 + (i % 3) * 0.1, c: ['gold', 'cyan', 'pink', 'white'][i % 4], s: 5 + (i % 4) * 2.5 }));
  const EQC = ['255,198,92', '255,110,110', '232,80,190', '150,90,255', '90,160,255', '80,226,230'];
  let on = 0, waves = 0, lastBeats = 0, box = null, boxAge = 9, clean = true;
  function music(dt) {
    const playing = window.Stage.live;
    on += ((playing ? 1 : 0) - on) * Math.min(1, dt * 5);
    if (on < 0.02) { if (!clean) { hctx.clearRect(0, 0, halo.width, halo.height); octx.clearRect(0, 0, orb.width, orb.height); clean = true; } lastBeats = S.beats; return; }
    clean = false;
    if (card.offsetWidth !== cw) size();
    const T = S.tension, soft = S.reduced ? 0.35 : 1;
    // Equalizer: Balken rund um die Karte, oben und unten gespiegelt
    hctx.setTransform(hd, 0, 0, hd, 0, 0); hctx.clearRect(0, 0, hw, hh); hctx.translate(hw / 2, hh / 2);
    hctx.lineCap = 'round'; hctx.lineWidth = 3.2; hctx.globalCompositeOperation = 'lighter';
    const B = Fx.Beat.bands, N = B.length;
    for (let c = 0; c < 6; c++) {
      hctx.strokeStyle = `rgba(${T > 0.05 && c > 2 ? EQC[(c + 4) % 3] : EQC[c]},${on * (0.5 + S.level * 0.35)})`; hctx.beginPath();
      for (let i = 0; i < BARS; i++) {
        const m = i < BARS / 2 ? i : BARS - 1 - i, q = Math.floor(m / (BARS / 2) * N); // links/rechts gleich
        if (Math.floor(q / N * 6) !== c) continue;
        const p = path[i], l = 2 + B[q] * 34 * Math.min(1, cw / 190) * on * soft + S.pulse * 3 * soft + T * 4;
        hctx.moveTo(p.x, p.y); hctx.lineTo(p.x + p.nx * l, p.y + p.ny * l);
      }
      hctx.stroke();
    }
    // Teilchen auf Umlaufbahnen: hintere Hälfte hinter der Karte, vordere davor
    octx.setTransform(hd, 0, 0, hd, 0, 0); octx.clearRect(0, 0, hw, hh); octx.globalCompositeOperation = 'lighter';
    if (!S.reduced) {
      const k = Math.ceil(ORB.length * S.q);
      for (let i = 0; i < k; i++) {
        const o = ORB[i]; o.a += dt * o.v * (0.7 + S.level * 0.7 + T * 2.2);
        const ex = Math.cos(o.a) * hw / 2 * o.rx, ey = Math.sin(o.a) * hh / 2 * o.ry, x = ex * Math.cos(o.tilt) - ey * Math.sin(o.tilt), y = ex * Math.sin(o.tilt) + ey * Math.cos(o.tilt);
        const near = Math.sin(o.a) > 0, z = o.s * (near ? 1.5 : 1) * (1 + S.pulse * 0.4), g = near ? octx : hctx;
        g.globalAlpha = on * (near ? 0.75 : 0.5);
        g.drawImage(glow(T > 0.4 ? 'coral' : o.c), x - z + (near ? hw / 2 : 0), y - z + (near ? hh / 2 : 0), z * 2, z * 2);
      }
    }
    hctx.globalAlpha = octx.globalAlpha = 1;
    // Konzentrische Lichtwellen wie Plattenrillen
    if ((boxAge += dt) > 0.5 || !box) { const r = wrap.getBoundingClientRect(); box = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; boxAge = 0; }
    const g = C.ctx, R0 = ch * 0.5, R = Math.max(W, H) * 0.6;
    waves += dt * (0.1 + S.level * 0.07) * soft;
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const p = (waves + i / 7) % 1;
      g.strokeStyle = `rgba(${EQC[T > 0.3 ? i % 2 : i % 6]},${on * Math.sin(Math.PI * p) * (0.1 + S.bass * 0.13)})`; g.lineWidth = 1 + S.bass * 2;
      g.beginPath(); g.arc(box.x, box.y, R0 + (R - R0) * p, 0, 6.283); g.stroke();
    }
    g.restore();
    if (S.beats !== lastBeats) { lastBeats = S.beats; if (!S.reduced && S.beats % 4 === 0) ring('back', box.x, box.y, { r0: R0 * 0.9, r1: R * 0.7, dur: 1.3, a: 0.2, width: 14, col: ['gold', 'pink', 'cyan', 'violet'][(S.beats / 4) % 4] }); }
  }

  let frontOn = false;
  Fx.onDraw((dt) => {
    const b = C.ctx;
    music(dt);
    b.globalCompositeOperation = 'lighter';
    drawActs(b, acts.back, dt); drawParts(b, parts.back, dt);
    b.globalCompositeOperation = 'source-over';
    const busy = parts.front.length || acts.front.length;
    if (!busy && !frontOn) return;
    if (!!busy !== frontOn) { frontOn = !!busy; front.style.display = frontOn ? 'block' : 'none'; }
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0); fctx.globalCompositeOperation = 'source-over'; fctx.clearRect(0, 0, W, H);
    fctx.globalCompositeOperation = 'lighter';
    drawActs(fctx, acts.front, dt); drawParts(fctx, parts.front, dt);
  });

  window.Stage = { live: false, emit, act, ring, dustRing, trail, supernova, scratch, glow, star, note, n, COL, resize: size, clear() { for (const k of ['back', 'front']) parts[k].length = acts[k].length = 0; } };
  size();
})();
