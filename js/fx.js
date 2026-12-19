// UNIHIT – Kern des Animationssystems: Takterkennung, Bildschleife, Leistungsregler.
//   fx.js      Takt, Schleife, Qualität (dieses Modul zeichnet selbst nichts)
//   cosmos.js  Himmel: Artwork-Parallaxe, Sterne, Sternschnuppen, Lichttunnel, Farbnebel
//   stage.js   Teilchen: Goldspur, Sternenstaub, Supernova, Equalizer und Umlaufbahnen um die Karte
//   motion.js  Choreografien (GSAP): Logo, Spielstart, Karten, Spielerwechsel, Sieg, Lichtwelle der Knöpfe
(function () {
  const lerp = (a, b, t) => a + (b - a) * t;
  const COLORS = window.RUSHIT_COLORS;
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

  const state = {
    reduced: false,
    mode: 'idle',             // idle | party | calm
    calmColor: null,          // Farbfamilie nach dem Aufdecken
    level: 0, pulse: 0,       // Lautstärke 0..1 und Bass-Schlag (springt auf 1, klingt ab)
    bass: 0, mid: 0, high: 0, hat: 0, beats: 0,
    amp: 0,                   // 0 = Musik steht, 1 = Musik läuft (weich)
    tension: 0,               // 0..1 in den letzten fünf Sekunden
    q: 1,                     // Qualität: 1 | 0.65 | 0.4
    frozen: false, t: 0
  };

  // ================= Takterkennung (Bass / Mitten / Höhen) =================
  // Analysiert die Musik live (Web Audio). Geht das nicht (z. B. kopiergeschützte
  // ganze Lieder), läuft eine ruhige Ersatzbewegung im 120-BPM-Takt.
  function band(d, from, to) { let s = 0; for (let i = from; i < to; i++) s += d[i]; return s / (to - from); }
  const BANDS = 24, bands = new Float32Array(BANDS), lo = new Float32Array(BANDS).fill(1), hi = new Float32Array(BANDS);
  const vivid = (x) => Math.max(0, Math.min(1, (x - 0.5) / 0.5)); // laute Musik hat wenig Hub: Unterschiede sichtbar machen
  const Beat = {
    analyser: null, data: null, playing: false, fake: true, silentFor: 0,
    avgBass: 0, avgHigh: 0, lastBeat: 0, lastHat: 0,
    peak: { bass: 1, mid: 1, high: 1, all: 1 },
    use(analyser) { this.analyser = analyser; this.data = analyser ? new Uint8Array(analyser.frequencyBinCount) : null; this.silentFor = 0; this.fake = !analyser; lo.fill(1); hi.fill(0); },
    bands, // geglättete Frequenzbänder 0..1 für den Equalizer
    update(dt, now) {
      state.amp = lerp(state.amp, this.playing ? 1 : 0, Math.min(1, dt * 4));
      if (!this.playing) {
        for (const k of ['level', 'bass', 'mid', 'high']) state[k] = lerp(state[k], 0, 0.05);
        state.pulse *= 0.9; state.hat *= 0.8;
        for (let i = 0; i < BANDS; i++) bands[i] *= 0.92;
        return;
      }
      let bass, mid, high, all, beat = false, hat = false;
      if (!this.fake) {
        const d = this.data, P = this.peak;
        this.analyser.getByteFrequencyData(d);
        // fftSize 512 bei 44,1 kHz: 1 Bin ≈ 86 Hz
        const rb = band(d, 1, 4), rm = band(d, 4, 30), rh = band(d, 30, 100), ra = band(d, 0, 128);
        if (ra < 1) { this.silentFor += dt; if (this.silentFor > 1.5) this.fake = true; } else this.silentFor = 0;
        P.bass = Math.max(P.bass * 0.996, rb, 1); P.mid = Math.max(P.mid * 0.996, rm, 1);
        P.high = Math.max(P.high * 0.996, rh, 1); P.all = Math.max(P.all * 0.996, ra, 1);
        bass = vivid(rb / P.bass); mid = vivid(rm / P.mid); high = vivid(rh / P.high); all = vivid(ra / P.all);
        this.avgBass = lerp(this.avgBass, rb, 0.05); this.avgHigh = lerp(this.avgHigh, rh, 0.08);
        if (rb > this.avgBass * 1.15 && rb > 80 && now - this.lastBeat > 250) { beat = true; this.lastBeat = now; }
        if (rh > this.avgHigh * 1.25 && rh > 20 && now - this.lastHat > 110) { hat = true; this.lastHat = now; }
        for (let i = 0; i < BANDS; i++) {
          const a = Math.floor(1 + Math.pow(i / BANDS, 1.8) * 90), v = d[a] / 255;
          lo[i] = Math.min(lo[i] + 0.0015, v); hi[i] = Math.max(hi[i] - 0.0015, v); // jedes Band misst sich an sich selbst
          const w = 0.05 + 0.95 * Math.pow(Math.max(0, (v - lo[i]) / Math.max(0.15, hi[i] - lo[i])), 1.6);
          bands[i] = lerp(bands[i], w, w > bands[i] ? 0.55 : 0.16);
        }
      } else {
        const ph = (now % 500) / 500;
        bass = Math.max(0, 1 - ph * 2.5); mid = 0.5 + 0.3 * Math.sin(now / 900); high = 0.4 + 0.4 * Math.max(0, Math.cos(ph * Math.PI * 4));
        all = 0.55 + 0.35 * Math.cos(ph * Math.PI * 2);
        if (now - this.lastBeat >= 500) { beat = true; this.lastBeat = now - (now % 500); }
        if (now - this.lastHat >= 250) { hat = true; this.lastHat = now - (now % 250); }
        const s = now / 1000;
        for (let i = 0; i < BANDS; i++) {
          const v = 0.36 + 0.2 * Math.sin(s * 1.9 + i * 0.55) + 0.16 * Math.sin(s * 3.1 - i * 0.9) + bass * 0.3 * Math.max(0, 1 - i / 10);
          bands[i] = lerp(bands[i], Math.max(0.06, v), 0.2);
        }
      }
      state.level = lerp(state.level, all, 0.25);
      state.bass = lerp(state.bass, bass, 0.35);
      state.mid = lerp(state.mid, mid, 0.2);
      state.high = lerp(state.high, high, 0.3);
      if (beat) { state.pulse = 1; state.beats++; } else state.pulse *= 0.9;
      state.hat = hat ? 1 : state.hat * 0.75;
    }
  };

  // ================= Leistungsregler =================
  // Misst die Bildzeit und stellt Teilchenzahl und Auflösung passend zum Gerät ein.
  const STEPS = [0.4, 0.65, 1];
  let step = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 3 ? 1 : 2;
  state.q = STEPS[step];
  const qHooks = [];
  let sum = 0, frames = 0, good = 0, ceiling = 2;
  function setStep(n) { step = n; state.q = STEPS[n]; sum = frames = good = 0; qHooks.forEach((f) => f(state.q)); }
  function govern(ms) {
    if (ms > 120) return; // Fenster war im Hintergrund
    sum += ms;
    if (++frames < 45) return;
    const avg = sum / frames; sum = frames = 0;
    if (avg > 21 && step > 0) { ceiling = Math.min(ceiling, step); setStep(step - 1); if (avg > 30) ceiling = step; }
    else if (avg < 17.6 && step < ceiling) { if (++good > 10) setStep(step + 1); }
    else good = 0;
  }

  // ================= Hauptschleife =================
  // onFrame: Spiel-Uhr (läuft immer, echte Zeit). onDraw: alles Sichtbare (bei Pause fast stehend).
  // Ist die Seite nicht zu sehen, hält der Browser die Schleife und GSAP von selbst an.
  const frameHooks = [], drawHooks = [];
  const safe = (f, a, b) => { try { f(a, b); } catch (e) { if (!f.warned) { f.warned = 1; console.warn(e); } } };
  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const ms = now - last, dt = Math.min(0.05, Math.max(0, ms / 1000)); last = now;
    govern(ms);
    const v = state.frozen ? dt * 0.12 : dt;
    state.t += v;
    Beat.update(dt, now);
    for (const f of drawHooks) safe(f, v, now);
    for (const f of frameHooks) safe(f, dt, now);
  }
  requestAnimationFrame(loop);

  window.Fx = {
    state, Beat, rgb, lerp,
    freeze(v) { state.frozen = v; },
    setMode(mode, colorKey) { state.mode = mode; if (colorKey) state.calmColor = colorKey; },
    setReduced(v) { state.reduced = v; qHooks.forEach((f) => f(state.q)); },
    onFrame(f) { frameHooks.push(f); },
    onDraw(f) { drawHooks.push(f); },
    onQuality(f) { qHooks.push(f); },
    glow: (key) => rgb((COLORS[key] || COLORS.gold).glow)
  };
})();
