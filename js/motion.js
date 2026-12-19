// UNIHIT – Choreografien (GSAP). app.js ruft nur diese Funktionen auf; die Spiellogik bleibt dort.
(function () {
  const $ = (id) => document.getElementById(id);
  const gsap = window.gsap, Fx = window.Fx, S = Fx.state, C = window.Cosmos, St = window.Stage;
  const D = (s) => (S.reduced ? s * 0.35 : s);
  const lerp = Fx.lerp;
  const mid = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, l: r.left, t: r.top }; };
  const card = $('activeCard'), inner = $('cardInner'), deckEl = $('deck');

  // ================= 1. Hauptmenü =================
  // Logo: Lichtteilchen strömen spiralförmig zusammen und werden zum Schriftzug
  function logoIn(svgText) {
    const logo = $('logo'), svg = logo.querySelector('svg');
    if (!svg) return;
    const shine = document.createElement('i'); shine.className = 'logo-shine'; shine.innerHTML = '<b></b>'; logo.appendChild(shine);
    if (S.reduced) { gsap.fromTo(svg, { opacity: 0 }, { opacity: 1, duration: 0.4 }); return; }
    gsap.set(svg, { opacity: 0 });
    let finished = false;
    const done = () => {
      if (finished) return; finished = true;
      gsap.fromTo(svg, { opacity: 0, scale: 1.05 }, { opacity: 1, scale: 1, duration: 0.7, ease: 'power2.out' });
      if (C.scene !== 'menu') return;
      const m = mid(logo); St.ring('back', m.x, m.y, { r0: m.w * 0.2, r1: m.w * 0.75, flat: 0.45, dur: 1.3, a: 0.6 });
      gsap.delayedCall(0.5, glint);
    };
    gsap.delayedCall(3, done); // Sicherung: Logo erscheint in jedem Fall
    const img = new Image(), w = 265, h = 101;
    img.onload = () => {
      if (finished) return;
      const r = svg.getBoundingClientRect(), c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h).data, pts = [], gap = S.q === 1 ? 4 : S.q > 0.5 ? 5 : 7;
      for (let py = 0; py < h; py += gap) for (let px = 0; px < w; px += gap) {
        const i = (py * w + px) * 4;
        if (d[i + 3] > 120 && d[i] + d[i + 1] + d[i + 2] > 330) pts.push([px / w, py / h, d[i] > 220 && d[i + 2] < 150 ? (d[i + 1] < 130 ? 'coral' : 'gold') : d[i] > 220 ? 'white' : 'cyan']);
      }
      const R = Math.max(innerWidth, innerHeight) * 0.6, dur = 1.55;
      const fl = pts.map(([u, v, col]) => ({ u, v, im: St.glow(col), a: Math.random() * 6.283, r: R * (0.35 + Math.random() * 0.75), dl: u * 0.4 + Math.random() * 0.25, s: 5 + Math.random() * 6 }));
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      St.act('front', (g, t) => {
        if (t > dur + 0.9 || C.scene !== 'menu') { done(); return false; }
        if (t > dur * 0.95) done();
        const fade = t > dur ? Math.max(0, 1 - (t - dur) / 0.9) : 1;
        for (const p of fl) {
          const k = Math.min(1, Math.max(0, (t - p.dl) / (dur - 0.65))); if (!k) continue;
          const e = 1 - Math.pow(1 - k, 3), q = (1 - e) * p.r, a = p.a + e * 3.4;
          const X = lerp(cx, r.left + p.u * r.width, e) + Math.cos(a) * q, Y = lerp(cy, r.top + p.v * r.height, e) + Math.sin(a) * q * 0.75, z = p.s * (1 + (1 - e) * 0.8) * 1.6;
          g.globalAlpha = Math.min(1, k * 4) * fade * 0.9; g.drawImage(p.im, X - z / 2, Y - z / 2, z, z);
        }
      });
    };
    img.onerror = done;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText.replace('<svg ', '<svg width="1060" height="404" '));
  }
  // Goldener Lichtreflex über dem Logo
  function glint() {
    const b = document.querySelector('.logo-shine b');
    if (b && !S.reduced) gsap.fromTo(b, { xPercent: -160 }, { xPercent: 420, duration: 1.5, ease: 'power1.inOut' });
  }
  setInterval(() => { if (C.scene === 'menu' && !document.hidden) glint(); }, 7000);

  // Karten schweben schwerelos auf einer gemeinsamen Umlaufbahn
  const minis = [...document.querySelectorAll('.start-deck .mini-card')];
  function placeMinis() {
    minis.forEach((m, i) => {
      const t = S.reduced ? 0 : S.t * 0.42, a = t + i * 2.094 + 0.5, z = Math.sin(a), x = Math.cos(a);
      m.style.transform = `translate3d(${(x * 66).toFixed(1)}px,${(Math.sin(a * 2 + i) * 5 + z * 9).toFixed(1)}px,${(z * 70).toFixed(1)}px) rotateY(${(-x * 30).toFixed(1)}deg) rotateX(${(Math.sin(t * 1.7 + i) * 7).toFixed(1)}deg) rotateZ(${(x * 8 + Math.sin(t * 1.3 + i * 2) * 3).toFixed(1)}deg)`;
    });
  }
  placeMinis();
  Fx.onDraw(() => { if (document.body.dataset.screen === 'start' && !S.reduced) placeMinis(); });

  // ================= Bildschirmwechsel: räumlich, vor und zurück =================
  const depth = { start: 0, players: 1, game: 2, end: 3 };
  let prevName = 'start';
  function screen(prev, next, name, isCurrent) {
    const fwd = depth[name] >= depth[prevName], k = S.reduced ? 0 : 1; prevName = name;
    C.scene = name === 'start' || name === 'players' ? 'menu' : name; document.body.dataset.screen = name;
    C.push = S.reduced ? 0 : 1;
    gsap.killTweensOf([prev, next]);
    gsap.to(prev, { opacity: 0, scale: 1 + (fwd ? 0.14 : -0.12) * k, duration: D(0.34), ease: 'power2.in', onComplete: () => { if (!isCurrent(prev)) prev.classList.remove('active'); gsap.set(prev, { clearProps: 'transform' }); } });
    next.classList.add('active');
    gsap.fromTo(next, { opacity: 0, scale: 1 + (fwd ? -0.12 : 0.14) * k }, { opacity: 1, scale: 1, duration: D(0.6), delay: D(0.2), ease: 'power3.out', clearProps: 'transform' });
  }

  // ================= 2. Spielstart: Lichttunnel, dann setzt sich die Oberfläche zusammen =================
  let introTl = null;
  function beamIn(el, delay) {
    gsap.fromTo(el, { opacity: 0, clipPath: 'inset(-12px 50% -12px 50%)' }, { opacity: 1, clipPath: 'inset(-12px -12px -12px -12px)', duration: D(0.55), delay, ease: 'power3.out', clearProps: 'clipPath,opacity' });
    if (S.reduced) return;
    gsap.delayedCall(delay, () => {
      const r = mid(el); if (!r.w || !r.h) return;
      St.act('front', (g, t) => {
        const k = t / 0.75; if (k >= 1) return false;
        const e = 1 - Math.pow(1 - k, 3), w = Math.min(r.w, innerWidth) / 2 * e, a = 1 - k;
        for (const y of [r.t, r.t + r.h]) { // zwei Lichtbahnen laufen aus der Mitte an den Kanten entlang
          g.globalAlpha = a; g.strokeStyle = 'rgba(255,205,110,.8)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(r.x - w, y); g.lineTo(r.x + w, y); g.stroke();
          for (const s of [-1, 1]) g.drawImage(St.glow(y === r.t ? 'gold' : 'pink'), r.x + s * w - 18, y - 18, 36, 36);
        }
      });
    });
  }
  // fill() baut Namen und Zeitleiste auf, sobald der Tunnel sich öffnet
  function intro(fill) {
    endStop(); skipIntro(); finishChange();
    const t0 = S.reduced ? 0.2 : 1.35;
    const parts = [$('screenGame').querySelector('.topbar'), $('scoreboard'), $('timelineWrap')];
    gsap.set(parts, { opacity: 0 }); gsap.set(deckEl, { opacity: 0 });
    const tl = introTl = gsap.timeline({ onComplete: () => { introTl = null; } });
    if (!S.reduced) tl.to(C, { warp: 1, duration: 0.55, ease: 'power2.in' }, 0).to(C, { warp: 0, duration: 0.9, ease: 'power2.out' }, 1.05);
    tl.add(() => { fill(); parts.forEach((el, i) => beamIn(el, i * D(0.14))); }, t0)
      .fromTo(deckEl, { transformPerspective: 900, rotationY: S.reduced ? 0 : -300, rotationX: S.reduced ? 0 : 38, scale: 0.12, opacity: 0 },
        { rotationY: 0, rotationX: 0, scale: 1, opacity: 1, duration: D(1.25), ease: 'power3.out', immediateRender: false }, t0 + D(0.15))
      .add(() => { const m = mid(deckEl); if (!S.reduced) St.dustRing('back', m.x, m.y, m.w * 0.62, { n: 50 }); }, t0 + D(0.95));
  }
  function skipIntro() { if (!introTl) return; const t = introTl; introTl = null; t.progress(1).kill(); C.warp = 0; }
  function shuffle() { // Mischen: die Karten ziehen eine gemeinsame Kreisbahn
    const cards = [...deckEl.children], n = cards.length, w = deckEl.offsetWidth, p = { k: 0 };
    const base = cards.map((c, i) => ({ x: i * 1.5, y: -i * 3, r: Number(gsap.getProperty(c, 'rotation')) }));
    return gsap.to(p, { k: 1, duration: D(1.2), ease: 'sine.inOut', onUpdate: () => cards.forEach((c, i) => {
      const a = i / n * 6.283 + p.k * 6.283, o = Math.sin(Math.PI * p.k) * (S.reduced ? 0.1 : 1);
      gsap.set(c, { x: base[i].x + Math.cos(a) * w * 0.4 * o, y: base[i].y + Math.sin(a) * w * 0.17 * o, rotation: base[i].r + Math.cos(a) * 12 * o, scale: 1 + Math.sin(a) * 0.12 * o });
    }) });
  }

  // ================= 3. Karten =================
  // Orbitalflug: aus dem Stapel in einem räumlichen Bogen um die Mitte herum, mit goldener Lichtspur
  let drawTw = null;
  function draw(from, done) {
    const to = mid(card), s0 = from.width / to.w, dx = from.left + from.width / 2 - to.x, dy = from.top + from.height / 2 - to.y;
    const side = dx > 40 ? -1 : 1, R = S.reduced ? 0 : Math.min(innerWidth * 0.3, 150), p = { k: 0 };
    if (drawTw) drawTw.kill();
    const place = () => {
      const k = p.k, o = Math.sin(Math.PI * k), a = k * Math.PI * 2;
      gsap.set(card, { x: dx * (1 - k) + side * Math.sin(a * 0.75) * R * (1 - k), y: dy * (1 - k) - o * R * 0.42 + Math.sin(a) * R * 0.2, scale: lerp(s0, 1, k) + o * 0.16, opacity: 1 });
      gsap.set(inner, { rotationY: -side * Math.sin(a) * 52 * (1 - k * 0.5), rotationX: o * 24, rotationZ: side * Math.sin(a) * 11 });
    };
    place();
    drawTw = gsap.to(p, { k: 1, duration: D(1.15), ease: 'power2.inOut', onUpdate: place, onComplete: () => {
      drawTw = null; gsap.set(card, { x: 0, y: 0, scale: 1 }); gsap.set(inner, { rotationX: 0, rotationY: 0, rotationZ: 0 });
      St.ring('back', to.x, to.y, { r0: to.w * 0.5, r1: to.w * 1.1, dur: 0.8, a: 0.4 }); done();
    } });
    St.trail('back', () => mid(card), D(1.1), { size: 46 });
  }
  const stopDraw = () => { if (drawTw) drawTw.progress(1); };
  // Schweben mit leichter Neigung, wie im Orbit
  function float() {
    const p = { a: 0 }, ease = { i: 0 };
    const tl = gsap.timeline();
    tl.to(ease, { i: 1, duration: 1.2, ease: 'sine.out' }, 0);
    tl.to(p, { a: 6.283, duration: 7, repeat: -1, ease: 'none', onUpdate: () => {
      gsap.set(inner, { rotationY: Math.sin(p.a) * 11 * ease.i, rotationX: Math.sin(p.a * 2) * 5 * ease.i, rotationZ: Math.sin(p.a * 2) * 1.2 * ease.i, y: Math.sin(p.a * 2) * -5 * ease.i });
    } }, 0);
    return tl;
  }

  // Aufdecken: die Karte kippt in Schräglage durch einen Lichtspalt, darum ein Ring aus Sternenstaub.
  // Danach zählt das Jahr von heute zurück. onResult kommt, wenn das Jahr feststeht.
  function reveal({ year, now, onResult, onEnd }) {
    stopDraw();
    const yEl = $('fYear'), front = [$('fTitle'), $('fArtist')], cnt = { v: 0 }, steps = Math.max(0, now - year), full = !S.reduced;
    let shown = now; yEl.textContent = now; gsap.set(yEl, { opacity: 0 }); gsap.set(front, { opacity: 0 });
    const tl = gsap.timeline();
    tl.to(card, { scale: 1.1, y: -10, duration: D(0.32), ease: 'power2.out' })
      .to(inner, { rotationY: 90, rotationX: full ? 20 : 0, rotationZ: full ? -13 : 0, y: 0, duration: D(0.45), ease: 'power2.in' }, D(0.12))
      .add(() => {
        const m = mid($('activeWrap')), h = card.offsetHeight;
        St.dustRing('back', m.x, m.y, card.offsetWidth * 0.62, { n: 130, v: 170, life: 1.2 });
        St.dustRing('front', m.x, m.y, card.offsetWidth * 0.75, { n: 34, v: 90, flat: 0.32, life: 0.9 });
        St.ring('back', m.x, m.y, { r0: h * 0.3, r1: h * 1.05, dur: 1.1, col: 'gold', width: 18 });
        if (full) St.act('front', (g, t) => { const k = t / 0.5; if (k >= 1) return false; const a = Math.sin(Math.PI * k); g.globalAlpha = a * 0.8; g.translate(m.x, m.y); g.rotate(-0.22); g.drawImage(St.glow('white'), -14 - a * 10, -h * 0.75, 28 + a * 20, h * 1.5); });
      })
      .to(inner, { rotationY: 180, rotationX: 0, rotationZ: 0, duration: D(0.65), ease: 'power3.out' })
      .to(card, { scale: 1, y: 0, duration: D(0.55), ease: 'power2.inOut' }, '<0.1')
      .fromTo(front, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: D(0.4), stagger: D(0.1) }, '<')
      .fromTo(yEl, { opacity: 0, scale: 0.7, y: 0 }, { opacity: 1, scale: 1, duration: D(0.45), ease: 'power2.out' }, '<0.1')
      .to(cnt, { v: steps, duration: D(Math.min(2.8, 1.2 + steps * 0.035)), ease: 'power3.out', onUpdate: () => { const y = now - Math.round(cnt.v); if (y !== shown) { shown = y; yEl.textContent = y; } } }, `>${D(0.2)}`)
      .add(() => { yEl.textContent = year; })
      .to(yEl, { scale: 1.22, duration: D(0.16), ease: 'power2.out', yoyo: true, repeat: 1 })
      .add(onResult, '<')
      .add(onEnd, `>${D(0.25)}`);
    return tl;
  }

  // Bogenflug in die Zeitleiste; fly.progress(1) lässt die Karte sofort landen
  function toTimeline(ghost, done) {
    const g = mid(ghost), c = mid(card), num = (k) => Number(gsap.getProperty(card, k)), x0 = num('x'), y0 = num('y'), s0 = num('scale');
    const dx = g.x - c.x, dy = g.y - c.y, s1 = s0 * g.w / c.w, side = dx < 0 ? 1 : -1, R = S.reduced ? 0 : Math.min(innerWidth * 0.2, 90), p = { k: 0 };
    St.trail('back', () => mid(card), D(0.75), { size: 36 });
    return gsap.to(p, { k: 1, duration: D(0.8), ease: 'power2.inOut', onUpdate: () => {
      const o = Math.sin(Math.PI * p.k);
      gsap.set(card, { x: x0 + dx * p.k + side * o * R, y: y0 + dy * p.k - Math.sin(Math.PI * Math.min(1, p.k * 1.4)) * R * 0.35, scale: lerp(s0, s1, p.k), rotation: side * o * 16 });
    }, onComplete: done });
  }
  // Einrasten: federt leicht nach und schubst die Nachbarn sanft zur Seite
  function snap(tl, slot) {
    const cards = [...tl.querySelectorAll('.tl-card')], el = cards[slot]; if (!el) return;
    gsap.fromTo(el, { scale: 1.2, y: -10 }, { scale: 1, y: 0, duration: D(0.75), ease: 'elastic.out(0.7, 0.55)', clearProps: 'transform' });
    [[slot - 1, -7], [slot + 1, 7]].forEach(([i, x]) => cards[i] && gsap.fromTo(cards[i], { x }, { x: 0, duration: D(0.7), ease: 'elastic.out(0.6, 0.6)', clearProps: 'transform' }));
    const m = mid(el); St.ring('front', m.x, m.y, { r0: 14, r1: 62, dur: 0.6, a: 0.7 });
  }
  function ghostIn(g) {
    gsap.fromTo(g, { rotationY: S.reduced ? 0 : -85, scale: 0.7, opacity: 0, transformPerspective: 400 }, { rotationY: 0, scale: 1, opacity: 1, duration: D(0.5), ease: 'back.out(1.3)', clearProps: 'transform,opacity' });
  }
  function timelineIn(tl) {
    gsap.fromTo([...tl.children], { x: S.reduced ? 0 : 46, rotationY: S.reduced ? 0 : 50, opacity: 0, transformPerspective: 500 }, { x: 0, rotationY: 0, opacity: 1, stagger: D(0.045), duration: D(0.5), ease: 'power3.out', clearProps: 'transform,opacity' });
  }

  // ================= 4. Schallplatte als Countdown =================
  const disc = $('recDisc'), arm = $('tonearm'), back = { a: 0 }; let spin = 0, spinV = 0;
  Fx.onDraw((dt) => {
    if (!St.live && spinV < 1) return;
    spinV = lerp(spinV, Fx.Beat.playing ? 200 + S.tension * 260 : 0, Math.min(1, dt * 3)); // Platte läuft an und aus
    if (S.reduced) spinV = Math.min(spinV, 40);
    spin = (spin + spinV * dt) % 360;
    disc.style.transform = `rotate(${(spin + back.a).toFixed(1)}deg)`;
  });
  function needle(p) { arm.style.transform = `rotate(${(4 + p * 25).toFixed(2)}deg)`; } // außen -> innen
  function rewind() { gsap.fromTo(back, { a: 0 }, { a: -360, duration: D(0.8), ease: 'power2.inOut', overwrite: true, onComplete: () => { back.a = 0; } }); }
  function count(el) {
    gsap.fromTo(el, { scale: 1.5, opacity: 0 }, { scale: 1, opacity: 1, duration: D(0.35), ease: 'power3.out', overwrite: true });
    const m = mid($('activeWrap')); St.ring('back', m.x, m.y, { r0: m.w * 0.45, r1: m.w * 1.1, dur: 0.9, col: 'coral', a: 0.35 + S.tension * 0.4, width: 14 });
  }

  // ================= 5./6. Richtig und falsch =================
  const holo = $('holo'), resultEl = $('result'), streakEl = $('streak');
  function sweep(y, x0, x1, col, dur) { // Lichtschweif
    if (S.reduced) return;
    St.act('front', (g, t) => {
      const k = t / (dur + 0.35); if (k >= 1) return false;
      const e = Math.min(1, t / dur), x = lerp(x0, x1, 1 - Math.pow(1 - e, 2)) + 0.1, a = t < dur ? 1 : 1 - (t - dur) / 0.35, c = St.COL[col].join();
      const gr = g.createLinearGradient(x0, y, x, y); gr.addColorStop(0, `rgba(${c},0)`); gr.addColorStop(1, `rgba(${c},${a * 0.9})`);
      g.strokeStyle = gr; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, y); g.lineTo(x, y); g.stroke();
      g.globalAlpha = Math.max(0, a); g.drawImage(St.glow(col), x - 34, y - 34, 68, 68); g.drawImage(St.star(col), x - 20, y - 20, 40, 40);
    });
  }
  function verdict(ok) { // Schriftzug öffnet sich aus einem Lichtstrich und steigt auf die obere Kartenkante
    const lift = 6 - (card.offsetHeight * 0.4 + resultEl.offsetHeight * 0.5);
    const m = mid(resultEl); sweep(m.y, m.x - m.w * 0.8, m.x + m.w * 0.8, ok ? 'gold' : 'red', 0.5);
    gsap.killTweensOf(resultEl);
    gsap.timeline()
      .fromTo(resultEl, { clipPath: 'inset(-30px 50% -30px 50%)', opacity: 0, scale: 1.15, y: 0, rotation: 0 }, { clipPath: 'inset(-30px -30px -30px -30px)', opacity: 1, scale: 1, duration: D(0.5), ease: 'power3.out' })
      .to(resultEl, { y: lift - (card.offsetWidth < 150 ? 8 : 0), scale: Math.min(0.62, card.offsetWidth / 300), // kleine Karte: Titel bleibt lesbar
        duration: D(0.6), ease: 'power3.inOut', delay: D(0.8) });
  }
  function right(tl, streak) {
    const m = mid(card), power = Math.min(4, Math.max(1, streak));
    C.setMood('good', 1.6 + power * 0.35);
    St.supernova(m.x, m.y, power);
    verdict(true);
    gsap.killTweensOf(holo);
    gsap.fromTo(holo, { opacity: 0 }, { opacity: 1, duration: D(0.3) });
    gsap.fromTo('#holo i', { rotation: 0 }, { rotation: 300 + power * 90, duration: D(2.2), ease: 'power1.out' });
    gsap.to(holo, { opacity: 0, duration: D(0.5), delay: D(1.7) });
    if (streak > 1) {
      streakEl.textContent = `★ ×${streak}`;
      gsap.timeline().fromTo(streakEl, { opacity: 0, scale: 0.4, y: 14 }, { opacity: 1, scale: 1 + power * 0.06, y: 0, duration: D(0.5), delay: D(0.45), ease: 'back.out(1.6)' }).to(streakEl, { opacity: 0, y: -16, duration: D(0.4), delay: D(1.1) });
    }
    // Lichtwelle durch die ganze Zeitleiste, vom neuen Platz nach außen
    const cards = [...tl.children], from = Math.max(0, cards.findIndex((c) => c.classList.contains('ghost')));
    gsap.timeline({ delay: D(0.25), onComplete: () => gsap.set(cards, { clearProps: 'filter,transform' }) })
      .to(cards, { y: S.reduced ? 0 : -5 - power, filter: `brightness(${1.35 + power * 0.1})`, duration: D(0.2), ease: 'sine.out', stagger: { each: D(0.06), from } }, 0)
      .to(cards, { y: 0, filter: 'brightness(1)', duration: D(0.45), ease: 'sine.inOut', stagger: { each: D(0.06), from } }, D(0.22));
    const r = mid(tl); sweep(r.t + r.h - 3, r.l, r.l + r.w, 'gold', 0.8);
  }
  function wrong(ghost) {
    const m = mid(card);
    C.setMood('bad', 1.5);
    St.scratch(m.x, m.y, m.w * 0.78);
    verdict(false);
    // ruckt einmal wie eine angehaltene Platte
    if (!S.reduced) gsap.timeline().to(card, { rotation: -5, duration: 0.09, ease: 'power1.out' }).to(card, { rotation: 4, duration: 0.14 }).to(card, { rotation: -2, duration: 0.13 }).to(card, { rotation: 0, duration: 0.4, ease: 'power2.out' });
    gsap.fromTo(card, { filter: 'saturate(1) hue-rotate(0deg)' }, { filter: 'saturate(1.5) hue-rotate(-24deg)', duration: D(0.25), yoyo: true, repeat: 1, clearProps: 'filter' });
    if (ghost) gsap.fromTo(ghost, { opacity: 1 }, { opacity: 0.55, duration: D(0.6) });
  }
  // Karte zerfällt von oben nach unten in glühende Teilchen
  function dissolve(cols, done) {
    const m = mid(card), p = { k: 0 }, N = 13, rough = Array.from({ length: N }, () => Math.random());
    if (S.reduced) return gsap.to(card, { opacity: 0, duration: 0.25, onComplete: done });
    return gsap.to(p, { k: 1.12, duration: 0.95, ease: 'sine.in', onUpdate: () => {
      const pts = rough.map((r, i) => {
        const y = p.k * 1.1 - 0.1 + (r - 0.5) * 0.12 + Math.sin(i * 1.3 + p.k * 9) * 0.02;
        if (y > 0 && y < 1) for (let j = St.n(1.4); j--;) if (Math.random() < 0.75) St.emit('front', { x: m.l + (i + Math.random() - 0.5) / (N - 1) * m.w, y: m.t + y * m.h, vx: 30 + Math.random() * 120, vy: -40 - Math.random() * 130, swirl: (Math.random() - 0.5) * 3, drag: 0.975, life: 0.6 + Math.random() * 0.9, size: 5 + Math.random() * 13, tw: 10, img: St.glow(cols[Math.floor(Math.random() * cols.length)]) });
        return `${(i / (N - 1) * 100).toFixed(1)}% ${(y * 100).toFixed(1)}%`;
      });
      card.style.clipPath = `polygon(${pts.join(',')},100% 100%,0% 100%)`;
    }, onComplete: () => { gsap.set(card, { opacity: 0 }); card.style.clipPath = ''; done(); } });
  }

  // ================= 7. Spielerwechsel: eine Schallplatte rollt durchs Bild =================
  const ch = $('changer'), chDisc = $('chDisc'), chName = $('chName'); let chTl = null;
  function hideChange() { ch.hidden = true; chTl = null; }
  function finishChange() { if (chTl) { chTl.kill(); hideChange(); } }
  function change(text, key) {
    C.setTint(key); finishChange();
    const col = window.RUSHIT_COLORS[key], roll = innerWidth / 2 + 220;
    for (const [k, v] of [['--l', col.light], ['--d', col.dark], ['--g', col.glow]]) ch.style.setProperty(k, v);
    chName.textContent = text; ch.hidden = false;
    if (S.reduced) { gsap.set([chDisc, chName], { clearProps: 'all' }); chTl = gsap.timeline({ onComplete: hideChange }).fromTo(ch, { opacity: 0 }, { opacity: 1, duration: 0.15 }).to(ch, { opacity: 0, duration: 0.2 }, 0.7); return; }
    C.push = 0.8;
    chTl = gsap.timeline({ onComplete: hideChange })
      .fromTo(ch, { opacity: 0 }, { opacity: 1, duration: 0.22 }, 0)
      .fromTo(chDisc, { x: roll }, { x: 0, duration: 0.65, ease: 'power3.out' }, 0)
      .fromTo('#chDisc .rec-disc', { rotation: 380 }, { rotation: -60, duration: 1.2, ease: 'power2.out' }, 0)
      .fromTo(chName, { clipPath: 'inset(-40px 100% -40px 0%)', opacity: 1, x: -18 }, { clipPath: 'inset(-40px -40px -40px 0%)', x: 0, duration: 0.5, ease: 'power2.out' }, 0.3)
      .add(() => { const m = mid(chName); sweep(m.y + m.h * 0.62, m.l - 30, m.l + m.w + 30, 'gold', 0.5); }, 0.3)
      .to(chDisc, { x: -roll, duration: 0.55, ease: 'power3.in' }, 1.2)
      .to('#chDisc .rec-disc', { rotation: -420, duration: 0.55, ease: 'power2.in' }, 1.21)
      .to(chName, { opacity: 0, x: -50, duration: 0.3, ease: 'power2.in' }, 1.25)
      .to(ch, { opacity: 0, duration: 0.25 }, 1.5);
  }

  // ================= 8. Sieg =================
  let endTw = [];
  const trophy = $('trophy');
  function endStop() { endTw.forEach((t) => t.kill()); endTw = []; gsap.set([trophy, '#rays', '#endTitle', '#endText'], { clearProps: 'all' }); }
  const later = (s, f) => endTw.push(gsap.delayedCall(s, f));
  // Namen Buchstabe für Buchstabe einblenden (Wörter bleiben zusammen)
  function letters(el) {
    const all = [], words = el.textContent.split(' '); el.setAttribute('aria-label', el.textContent); el.textContent = '';
    words.forEach((w, i) => {
      if (i) el.append(' ');
      const b = document.createElement('span'); b.className = 'w'; b.setAttribute('aria-hidden', 'true');
      Array.from(w).forEach((c) => { const s = document.createElement('span'); s.textContent = c; b.append(s); all.push(s); });
      el.append(b);
    });
    return all;
  }
  function notes() { // musikalische Teilchen steigen auf
    const { W, H } = C.size(), c = ['gold', 'pink', 'cyan', 'violet'][Math.floor(Math.random() * 4)];
    St.emit('back', { x: Math.random() * W, y: H + 20, vx: (Math.random() - 0.5) * 40, vy: -70 - Math.random() * 70, life: 5 + Math.random() * 3, size: 26 + Math.random() * 22, rot: 0.01 + (Math.random() - 0.5) * 0.6, vr: (Math.random() - 0.5) * 0.7, img: St.note(Math.random() < 0.5 ? '♪' : '♫', c) });
    endTw = endTw.filter((t) => t.isActive() || t.progress() < 1);
    later(0.45 / S.q, notes);
  }
  function win(colorKey) {
    endStop(); C.setTint(colorKey);
    const small = $('endTitle').querySelector('small'), ls = small ? letters(small) : [];
    if (S.reduced) { endTw.push(gsap.from([trophy, '#endTitle', '#endText'], { opacity: 0, duration: 0.4 })); C.setMood('win', 3); return; }
    const at = { x: innerWidth / 2, y: innerHeight * 0.3 };
    gsap.set([trophy, '#rays', '#endTitle', '#endText'], { opacity: 0 });
    // Ruhe vor der Explosion: Licht wird in die Mitte gesaugt …
    later(0.15, () => { for (let i = St.n(150); i--;) { const a = Math.random() * 6.283, r = 160 + Math.random() * 320, T = 0.55 + Math.random() * 0.4; St.emit('back', { x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r, vx: -Math.cos(a) * r / T, vy: -Math.sin(a) * r / T, life: T, size: 10, img: St.glow(i % 3 ? 'gold' : 'violet') }); } });
    // … und bricht golden auf
    later(1.05, () => { C.setMood('win', 5); C.push = 2; St.supernova(at.x, at.y, 6); C.shoot(5); if (navigator.vibrate) navigator.vibrate([60, 50, 140]); });
    later(2.6, () => { const m = mid(trophy); St.supernova(m.x, m.y, 3); C.shoot(3); });
    const tl = gsap.timeline({ delay: 1.05 }); endTw.push(tl);
    tl.fromTo('#rays', { opacity: 0, scale: 0.2 }, { opacity: 1, scale: 1, duration: 1.4, ease: 'power3.out' }, 0)
      .fromTo(trophy, { opacity: 0, scale: 0.05, rotationY: -720, rotationX: 50, transformPerspective: 900 }, { opacity: 1, scale: 1, rotationY: 0, rotationX: 0, duration: 1.7, ease: 'power3.out' }, 0.05)
      .fromTo('#endTitle', { opacity: 0, scale: 1.5 }, { opacity: 1, scale: 1, duration: 0.8, ease: 'power3.out' }, 0.9)
      .add(() => { const m = mid(small || $('endTitle')); sweep(m.y + m.h * 0.6, m.l, m.l + m.w, 'gold', 0.8); }, 1.2)
      .to('#endText', { opacity: 0.85, duration: 0.5 }, 1.9);
    if (ls.length) tl.fromTo(ls, { opacity: 0, y: 40, rotationX: -90, scale: 1.8, transformPerspective: 500 }, { opacity: 1, y: 0, rotationX: 0, scale: 1, duration: 0.7, stagger: 0.05, ease: 'back.out(1.5)' }, 1.15);
    endTw.push(gsap.to('#rays', { rotation: 360, duration: 60, repeat: -1, ease: 'none' }));
    endTw.push(gsap.to('#trophy .rec-disc', { rotation: 360, duration: 5, repeat: -1, ease: 'none' }));
    endTw.push(gsap.to(trophy, { rotationY: 16, rotationX: -8, y: -6, duration: 2.6, yoyo: true, repeat: -1, ease: 'sine.inOut', delay: 2.9 }));
    later(2, notes);
  }
  function deckEmpty() { endStop(); later(0.6, () => { St.dustRing('back', innerWidth / 2, innerHeight * 0.3, 60, { n: 120, v: 260, life: 1.6 }); C.shoot(4); }); }
  function ranking(won) { endTw.push(gsap.from('#ranking li', { x: S.reduced ? 0 : -50, rotationY: S.reduced ? 0 : 40, transformPerspective: 600, opacity: 0, stagger: D(0.1), duration: D(0.55), delay: won ? D(2.9) : D(0.7), ease: 'power3.out', clearProps: 'transform,opacity' })); }

  // ================= 9. Knöpfe: Lichtwelle vom Berührungspunkt =================
  // Liegt als eigene Ebene über dem Knopf, damit sie auch Ansichten überlebt, die sich beim Tippen ändern.
  addEventListener('pointerdown', (e) => {
    const b = e.target.closest && e.target.closest('button, .apple-link, .switch-row'); if (!b || b.disabled || S.reduced) return;
    const r = b.getBoundingClientRect(), d = Math.hypot(r.width, r.height) * 2, w = document.createElement('div');
    w.className = 'wave'; w.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:${getComputedStyle(b).borderRadius}`;
    const i = document.createElement('i'); i.style.cssText = `left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px;width:${d}px;height:${d}px`;
    setTimeout(() => w.remove(), 700);
    w.append(i); document.body.append(w);
  }, { passive: true });
  const select = (el) => gsap.fromTo(el, { scale: 0.92 }, { scale: 1, duration: D(0.45), ease: 'back.out(2)', clearProps: 'transform' });

  window.Motion = { logoIn, screen, intro, skipIntro, shuffle, draw, stopDraw, float, reveal, toTimeline, snap, ghostIn, timelineIn, needle, rewind, count, right, wrong, dissolve, change, finishChange, win, deckEmpty, endStop, ranking, select, sweep, beamIn };
})();
