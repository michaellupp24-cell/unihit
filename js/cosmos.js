// UNIHIT – der Himmel hinter allem: Artwork mit Parallaxe, Sterne in echter Tiefe, Sternschnuppen,
// Lichttunnel beim Spielstart und ein weicher Farbnebel, der auf Musik und Spielmomente reagiert.
(function () {
  const Fx = window.Fx, S = Fx.state, lerp = Fx.lerp;
  const sky = document.getElementById('sky'), neb = document.getElementById('nebula'), cv = document.getElementById('stars');
  const nx = neb.getContext('2d'), ctx = cv.getContext('2d');
  const GOLD = [255, 198, 92], CORAL = [255, 93, 104], CYAN = [70, 222, 226], VIOLET = [150, 84, 255], PINK = [232, 80, 190], INDIGO = [60, 60, 190];
  let W = innerWidth, H = innerHeight, dpr = 1;

  // ---------- Sterne: Punkte im Raum, die langsam auf uns zukommen ----------
  const STAR_COLS = ['#ffffff', '#ffe9b8', '#bfeeff', '#e6c9ff'];
  let stars = [];
  const mk = (z) => ({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: z || 1, c: Math.floor(Math.random() * 4), b: Math.pow(Math.random(), 3), tw: Math.random() * 6.28, ts: 0.6 + Math.random() * 2.6, age: 0 });
  function size() {
    W = innerWidth; H = innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, S.q === 1 ? 2 : S.q > 0.5 ? 1.5 : 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    neb.width = Math.max(24, Math.ceil(W / 12)); neb.height = Math.max(24, Math.ceil(H / 12));
    const n = Math.round(Math.min(230, 90 + W * H / 7000) * S.q * (S.reduced ? 0.5 : 1));
    while (stars.length < n) { const s = mk(0.2 + Math.random() * 0.8); s.age = 9; stars.push(s); }
    stars.length = n;
  }
  addEventListener('resize', size); Fx.onQuality(size); size();

  // ---------- Parallaxe: langsames Schweben, dazu Maus bzw. Finger ----------
  let tx = 0, ty = 0, px = 0, py = 0;
  addEventListener('pointermove', (e) => { tx = e.clientX / W - 0.5; ty = e.clientY / H - 0.5; }, { passive: true });

  // ---------- Farbstimmung ----------
  const api = window.Cosmos = {
    warp: 0,          // 0..1: Lichttunnel
    push: 0,          // kurzer Schub beim Bildschirmwechsel
    scene: 'menu',    // menu | game | end
    tint: VIOLET,     // Farbe des aktuellen Spielers
    mood: null,       // { cols, until } – kurze Stimmung (falsch = Rot/Violett, richtig = Gold)
    setTint(key) { this.tint = Fx.glow(key); },
    setMood(name, secs) { this.mood = { cols: { bad: [[255, 40, 70], [140, 30, 220], [190, 20, 110]], good: [GOLD, [255, 150, 60], PINK], win: [GOLD, [255, 140, 50], VIOLET] }[name], until: S.t + secs }; },
    shoot(n = 1) { for (let i = 0; i < n; i++) setTimeout(meteor, i * 260 + Math.random() * 160); },
    size: () => ({ W, H }), ctx
  };
  const clouds = [0, 1, 2, 3].map((i) => ({ ph: i * 1.7, col: [VIOLET, CORAL, CYAN, INDIGO][i].slice(), r: 0.5 + (i % 2) * 0.14 }));
  let nebA = 0.2, odd = 0;
  function nebula(dt) {
    if (odd++ % 2) return; // weiches Licht: jedes zweite Bild genügt
    dt *= 2;
    if (api.mood && S.t > api.mood.until) api.mood = null;
    const calm = S.mode === 'calm' && S.calmColor ? Fx.glow(S.calmColor) : null;
    const cols = api.mood ? api.mood.cols : api.scene === 'menu' ? [VIOLET, CORAL, CYAN, INDIGO] : calm ? [calm, VIOLET, calm, INDIGO] : [api.tint, VIOLET, api.scene === 'end' ? GOLD : CYAN, INDIGO];
    const live = S.reduced ? 0 : S.amp;
    const want = api.mood ? 0.5 : api.scene === 'menu' ? 0.16 : 0.26 + live * (S.level * 0.14 + S.pulse * 0.07) + S.tension * 0.1;
    nebA = lerp(nebA, want, Math.min(1, dt * 5));
    const w = neb.width, h = neb.height, m = Math.max(w, h);
    nx.clearRect(0, 0, w, h);
    clouds.forEach((c, i) => {
      c.ph += dt * (S.reduced ? 0.02 : 0.07 + live * 0.08);
      const t = S.tension > 0.05 && !api.mood && i < 2 ? (i ? CORAL : GOLD) : cols[i % cols.length];
      for (let k = 0; k < 3; k++) c.col[k] = lerp(c.col[k], t[k], Math.min(1, dt * (api.mood ? 5 : 1.6)));
      // Umlaufbahn statt Zufall: alle Wolken kreisen um die Bildmitte
      const x = w * (0.5 + 0.48 * Math.cos(c.ph + i * 1.57)), y = h * (0.46 + 0.42 * Math.sin(c.ph + i * 1.57));
      const r = m * c.r * (1 + live * S.bass * 0.08), g = nx.createRadialGradient(x, y, 0, x, y, r), rgb = c.col.map(Math.round).join(',');
      g.addColorStop(0, `rgba(${rgb},${nebA})`); g.addColorStop(0.5, `rgba(${rgb},${nebA * 0.35})`); g.addColorStop(1, `rgba(${rgb},0)`);
      nx.fillStyle = g; nx.fillRect(0, 0, w, h);
    });
  }

  // ---------- Sternschnuppen ----------
  let meteors = [], nextMeteor = 3;
  function meteor() {
    if (S.reduced || document.hidden) return;
    const left = Math.random() < 0.5, a = (0.35 + Math.random() * 0.35) * (left ? 1 : -1), v = 520 + Math.random() * 380;
    meteors.push({ x: left ? Math.random() * W * 0.5 : W * (0.5 + Math.random() * 0.5), y: H * Math.random() * 0.3, vx: Math.cos(a) * v * (left ? 1 : -1), vy: Math.abs(Math.sin(a)) * v, age: 0, life: 0.7 + Math.random() * 0.5, len: 0.16 + Math.random() * 0.1 });
  }
  function drawMeteors(dt) {
    meteors = meteors.filter((m) => {
      m.age += dt; if (m.age > m.life) return false;
      m.x += m.vx * dt; m.y += m.vy * dt;
      const k = Math.sin(Math.PI * m.age / m.life), x2 = m.x - m.vx * m.len * k, y2 = m.y - m.vy * m.len * k;
      const g = ctx.createLinearGradient(m.x, m.y, x2, y2);
      g.addColorStop(0, `rgba(255,250,225,${k})`); g.addColorStop(0.25, `rgba(255,205,110,${k * 0.6})`); g.addColorStop(1, 'rgba(160,90,255,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(x2, y2); ctx.stroke();
      return true;
    });
  }

  // ---------- Lichttunnel ----------
  const TUNNEL = ['255,198,92', '232,80,190', '70,222,226', '150,84,255', '255,93,104'];
  let tz = 0;
  function tunnel(dt) {
    const w = api.warp; tz += dt * (0.35 + w * 1.5);
    const cx = W / 2 + Math.sin(S.t * 1.4) * W * 0.05 * w, cy = H * 0.45 + Math.cos(S.t * 1.1) * H * 0.03 * w, R = Math.max(W, H);
    // Lichtbahnen, die aus der Mitte auf uns zulaufen
    const beams = S.q < 0.5 ? 10 : 18;
    for (let i = 0; i < beams; i++) {
      const a = i / beams * 6.283 + tz * 0.35, p = (tz * 0.9 + i * 0.381) % 1, r0 = R * p * p * 0.9, r1 = r0 + R * (0.06 + p * 0.3);
      ctx.strokeStyle = `rgba(${TUNNEL[i % 5]},${w * 0.55 * Math.min(1, p * 3)})`; ctx.lineWidth = 0.8 + p * 4;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.stroke();
    }
    // Ringe wie Plattenrillen
    for (let i = 0; i < 9; i++) {
      const p = (tz * 0.55 + i / 9) % 1, r = R * (0.02 + p * p * p * 1.1);
      ctx.strokeStyle = `rgba(${TUNNEL[(i * 2) % 5]},${w * 0.7 * Math.min(1, p * 4) * (1 - p * 0.6)})`;
      ctx.lineWidth = 1 + p * 9;
      ctx.beginPath(); ctx.ellipse(cx, cy, r, r * (0.9 + 0.1 * Math.sin(i)), tz * 0.3, 0, 6.283); ctx.stroke();
    }
  }

  // ---------- Zeichnen ----------
  Fx.onDraw((dt) => {
    const still = S.reduced, menu = api.scene === 'menu';
    px = lerp(px, tx, 0.04); py = lerp(py, ty, 0.04);
    const dx = still ? 0 : Math.sin(S.t * 0.11) * 9 + px * -16, dy = still ? 0 : Math.cos(S.t * 0.09) * 7 + py * -12;
    sky.style.transform = `translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0) scale(${(1.05 + api.warp * 0.5).toFixed(4)})`;
    nebula(dt);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    api.push *= Math.pow(0.04, dt);
    const speed = still ? 0 : 0.006 + (menu ? 0 : 0.012 + S.amp * S.level * 0.035) + api.push * 0.5 + api.warp * api.warp * 1.5;
    const cx = W / 2 + dx * 1.6, cy = H * 0.45 + dy * 1.6, fx = W * 0.52, fy = H * 0.5;
    for (let i = 0; i < stars.length; i++) {
      let s = stars[i];
      s.age += dt; s.tw += dt * s.ts; s.z -= speed * dt;
      const k = 1 / Math.max(0.05, s.z);
      const x = cx + s.x * fx * k * 0.9 + dx * k, y = cy + s.y * fy * k * 0.9 + dy * k;
      if (s.z < 0.08 || x < -20 || x > W + 20 || y < -20 || y > H + 20) { stars[i] = mk(); continue; }
      // Im Menü gehören die Sterne nur in den Himmel, nicht auf Berge und Wasser
      const ground = menu ? Math.max(0, Math.min(1, (0.64 - y / H) * 6)) : 1;
      const a = Math.min(1, s.age) * (0.3 + s.b * 0.5 + 0.3 * Math.sin(s.tw)) * ground;
      if (a <= 0.02) continue;
      ctx.globalAlpha = Math.min(1, a + api.warp * 0.4);
      const r = (0.5 + s.b * 1.3) * Math.min(2.2, Math.sqrt(k));
      if (speed > 0.12) {
        const k2 = 1 / (s.z + speed * 0.055);
        ctx.strokeStyle = STAR_COLS[s.c]; ctx.lineWidth = r;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(cx + s.x * fx * k2 * 0.9, cy + s.y * fy * k2 * 0.9); ctx.stroke();
      } else {
        ctx.fillStyle = STAR_COLS[s.c];
        ctx.fillRect(x - r / 2, y - r / 2, r, r);
        if (s.b > 0.55 && a > 0.55) { // heller Stern: feines Funkelkreuz
          const l = r * 5 * (a - 0.4); ctx.globalAlpha = a * 0.5;
          ctx.fillRect(x - l, y - 0.4, l * 2, 0.8); ctx.fillRect(x - 0.4, y - l, 0.8, l * 2);
        }
      }
    }
    ctx.globalAlpha = 1;
    if (api.warp > 0.01) tunnel(dt);
    // Sternschnuppen: im Menü gelegentlich, beim Sieg öfter, während ein Lied läuft gar nicht
    if (!still && !(api.scene === 'game' && S.mode === 'party') && (nextMeteor -= dt) < 0) { meteor(); nextMeteor = api.scene === 'end' ? 1.2 + Math.random() * 1.5 : api.scene === 'menu' ? 5 + Math.random() * 6 : 14 + Math.random() * 12; }
    drawMeteors(dt);
  });
})();
