// UNIHIT – Spielablauf und Animationen (GSAP)
(function () {
  const $ = (id) => document.getElementById(id);
  const COLORS = window.RUSHIT_COLORS;
  const Motion = window.Motion, Cosmos = window.Cosmos, Stage = window.Stage;
  // Spielbar ist jedes Lied mit Apple-Hörprobe
  const songList = () => (window.RUSHIT_SONGS || []).filter((s) => window.Music.playable(s));
  const gsap = window.gsap;
  const T = window.I18n.t;

  // ---------- Einstellungen ----------
  const stored = localStorage.getItem('unihit.reduced');
  // Volle Effekte auch dann, wenn am Handy "Bewegung reduzieren" an ist; abschaltbar in den Einstellungen.
  const settings = { reduced: stored === '1' };
  const D = (s) => (settings.reduced ? s * 0.35 : s); // Animationsdauer
  // Bedenkzeit pro Lied: Sekunden als Zahl oder 'inf' (unendlich). Gilt nur mit Apple Music (ganze Lieder);
  // mit Hörproben sind es immer 30 Sekunden.
  const THINK_OPTIONS = ['15', '30', '60', 'inf'];
  settings.think = localStorage.getItem('unihit.think');
  if (!THINK_OPTIONS.includes(settings.think)) settings.think = '30'; // z. B. früher gespeicherte eigene Zeit
  function applySettings() {
    $('optReduced').checked = settings.reduced;
    window.Fx.setReduced(settings.reduced);
    document.body.classList.toggle('reduced', settings.reduced);
  }

  // ---------- Elemente ----------
  const screens = { start: $('screenStart'), players: $('screenPlayers'), game: $('screenGame'), end: $('screenEnd') };
  const game = screens.game;
  const deckEl = $('deck'), activeCard = $('activeCard'), cardInner = $('cardInner');
  const ringBar = $('ringBar'), ring = $('ring'), countdownEl = $('countdown');
  const cardGlow = $('cardGlow'), timeEl = $('time'), appleLink = $('appleLink'), resultEl = $('result');
  const RING_C = 2 * Math.PI * 96;
  ringBar.style.strokeDasharray = RING_C;

  window.Music.init($('audio'));

  // ---------- Zustand ----------
  let deck = [], idx = 0, current = null, source = null, phase = 'ready', docked = false;
  let floatTl = null, lastCount = null, wakeLock = null, revealTl = null;

  // ---------- Spieler, Zeitleisten & Punkte ----------
  let GOAL = Number(localStorage.getItem('unihit.goal')) || 10; // so viele richtig eingeordnete Karten = Sieg (5, 10 oder 15)
  const START_MIN = 1970, NOW = new Date().getFullYear();
  const PLAYER_COLORS = ['rot', 'blau', 'gold', 'gruen', 'lila', 'rosa', 'tuerkis', 'lachs', 'gelb', 'braun'];
  let players = [], turn = 0, chosenSlot = null;
  const colVars = (key) => { const c = COLORS[key]; return `--l:${c.light};--d:${c.dark};--g:${c.glow}`; };
  const esc = (t) => String(t).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const score = (p) => p.timeline.length - 1; // Startkarte zählt nicht
  const active = () => players[turn];

  // ---------- Online (Lobby mit Code, siehe online.js) ----------
  // Jedes Handy führt das Spiel selbst aus; übertragen werden nur die Spielzüge (ziehen, legen, aufdecken, weiter).
  // Nur wer dran ist, kann tippen – alle anderen schauen zu und hören dasselbe Lied auf ihrem eigenen Handy.
  const ON = window.Online;
  let online = false;
  const keyOf = (s) => (s.appleId ? 'a:' + s.appleId : 'y:' + s.yt);
  // Wer führt den Zug für Spieler i aus? Dessen Handy – ist es weg, übernimmt der Host.
  const actorOf = (i) => { const p = players[i]; if (!p || !p.peer) return null; return ON.isGone(p.peer) ? ON.hostId : p.peer; };
  const myTurn = () => !online || !players.length || actorOf(turn) === ON.myId;
  function emit(a, data) { if (online) ON.act(a, data); }
  function setSpectator() {
    const watch = online && players.length && !myTurn();
    game.classList.toggle('spectator', !!watch);
    $('specInfo').textContent = watch ? T('onWatch', { name: active().name }) : '';
  }
  function soundHelp(on) { $('btnTapSound').hidden = !on; if (on) $('btnTapSound').textContent = T('onTapSound'); }
  // Züge der anderen nacheinander ausführen. Kommt einer zu früh (Animation läuft noch), kurz warten.
  const queue = []; let qTimer = 0;
  const canApply = (a) => ({ draw: phase === 'ready', slot: phase === 'playing', reveal: phase === 'playing' && chosenSlot !== null,
    next: phase === 'revealed', broken: phase === 'playing' || phase === 'error', skip: phase === 'playing' || phase === 'error' })[a];
  function runQueue() {
    clearTimeout(qTimer);
    while (queue.length) {
      const q = queue[0];
      if (!online || currentScreen !== game) { queue.length = 0; return; }
      if (!canApply(q.m.a)) {
        if (Date.now() - q.t < 8000) { qTimer = setTimeout(runQueue, 120); return; }
        console.warn('Online-Zug übersprungen', q.m); queue.shift(); continue;
      }
      queue.shift();
      const m = q.m;
      if (m.a === 'draw') drawCard();
      else if (m.a === 'slot') { chosenSlot = m.i; renderTimeline({ animateGhost: true }); }
      else if (m.a === 'reveal') reveal();
      else if (m.a === 'next') nextCard();
      else if (m.a === 'broken') showBroken(true);
      else if (m.a === 'skip') { if (phase !== 'error') showBroken(true); skipBroken(); }
    }
  }
  ON.on('action', (m) => { queue.push({ m, t: Date.now() }); runQueue(); });

  function loadNames() {
    try { const n = JSON.parse(localStorage.getItem('unihit.players')); if (Array.isArray(n) && n.length) return n; } catch (e) {}
    return [`${T('player')} 1`, `${T('player')} 2`];
  }
  function renderPlayerInputs(names) {
    const list = $('playerList'); list.innerHTML = '';
    names.forEach((n) => addPlayerRow(n, false));
  }
  function addPlayerRow(name, animate) {
    const list = $('playerList');
    if (list.children.length >= 10) return toast(T('maxPlayers'));
    const i = list.children.length;
    const row = document.createElement('div');
    row.className = 'player-row';
    row.style.cssText = colVars(PLAYER_COLORS[i % PLAYER_COLORS.length]);
    row.innerHTML = `<span class="player-dot"></span><input type="text" maxlength="16" placeholder="${T('name')}" value="${esc(name)}" aria-label="${T('name')} ${i + 1}"><button class="btn btn-icon" aria-label="${T('remove')}">✕</button>`;
    row.querySelector('button').addEventListener('click', () => {
      if (list.children.length <= 1) return;
      gsap.to(row, { x: 80, opacity: 0, duration: D(0.25), onComplete: () => { row.remove(); recolorRows(); } });
    });
    list.appendChild(row);
    if (animate) { gsap.from(row, { x: -40, opacity: 0, duration: D(0.45), ease: 'power3.out' }); row.querySelector('input').focus(); }
  }
  function recolorRows() { [...$('playerList').children].forEach((r, i) => { r.style.cssText = colVars(PLAYER_COLORS[i % PLAYER_COLORS.length]); }); }

  // Namensliste mit der Maus hoch-/runterziehen (am Handy wischt der Browser selbst)
  (function () {
    const list = $('playerList');
    let drag = null, dragged = false;
    list.addEventListener('pointerdown', (e) => {
      dragged = false;
      if (e.pointerType === 'mouse' && e.button === 0) drag = { y: e.clientY, top: list.scrollTop };
    });
    addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dy = e.clientY - drag.y;
      if (!dragged && Math.abs(dy) < 6) return;
      if (!dragged && document.activeElement) document.activeElement.blur(); // beim Ziehen keinen Text markieren
      dragged = true;
      getSelection().removeAllRanges();
      list.scrollTop = drag.top - dy;
    });
    addEventListener('pointerup', () => { drag = null; });
    addEventListener('pointercancel', () => { drag = null; });
    list.addEventListener('dragstart', (e) => e.preventDefault());
    // Nach dem Ziehen nicht aus Versehen auf ✕ klicken
    list.addEventListener('click', (e) => { if (dragged && e.detail) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
  })();
  function readPlayers() {
    const names = [...$('playerList').querySelectorAll('input')].map((inp, i) => inp.value.trim() || `${T('player')} ${i + 1}`);
    localStorage.setItem('unihit.players', JSON.stringify(names));
    return names.map((name, i) => ({ name, color: PLAYER_COLORS[i % PLAYER_COLORS.length], timeline: [] }));
  }
  function renderScoreboard() {
    $('scoreboard').innerHTML = players.map((p, i) => `<div class="score-chip${i === turn ? ' active' : ''}" style="${colVars(p.color)}" data-i="${i}"><span class="dot"></span>${esc(p.name)} <span class="pts">${score(p)}<small>/${GOAL}</small></span></div>`).join('');
    const chip = document.querySelector(`.score-chip[data-i="${turn}"]`);
    if (chip) chip.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }
  function renderTurn() {
    const p = active();
    const t = $('turn'); t.style.cssText = colVars(p.color);
    $('turnName').textContent = T('turn', { name: p.name });
    setSpectator();
    Cosmos.setTint(p.color);
    Motion.beamIn(t, 0);
  }

  // ----- Zeitleiste -----
  const tl = $('timeline');
  function miniCard(c) {
    if (c.start) return `<div class="tl-card start"><span class="tl-tag">${T('startTag')}</span><b>${c.year}</b></div>`;
    const col = COLORS[c.song.color] || COLORS.gold;
    return `<div class="tl-card" style="--l:${col.light};--d:${col.dark}"><b>${c.year}</b><small>${esc(c.song.artist)}</small></div>`;
  }
  function renderTimeline(opts = {}) {
    const p = active();
    const canPlace = phase === 'playing' && myTurn();
    let html = '';
    p.timeline.forEach((c, i) => {
      html += chosenSlot === i ? '<div class="tl-card ghost" data-slot="' + i + '"><span>?</span></div>' : `<button class="tl-slot" data-slot="${i}" ${canPlace ? '' : 'disabled'} aria-label="${T('placeHere')}">＋</button>`;
      html += miniCard(c);
    });
    const n = p.timeline.length;
    html += chosenSlot === n ? `<div class="tl-card ghost" data-slot="${n}"><span>?</span></div>` : `<button class="tl-slot" data-slot="${n}" ${canPlace ? '' : 'disabled'} aria-label="${T('placeHere')}">＋</button>`;
    tl.innerHTML = html;
    tl.classList.toggle('placing', canPlace);
    $('tlLabel').textContent = !myTurn() ? T('onWatch', { name: p.name })
      : phase === 'playing'
      ? (chosenSlot === null ? T('tapPlus', { name: p.name }) : T('sure'))
      : phase === 'error' ? T('brokenLabel')
      : T(phase === 'ready' ? 'tapDeck' : 'timeline', { name: p.name });
    const ghost = tl.querySelector('.ghost');
    if (ghost) {
      ghost.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
      if (opts.animateGhost) Motion.ghostIn(ghost);
    }
    updateRevealBtn();
    setSpectator();
  }
  // Zeitleiste wischen: am Handy macht das der Browser, mit der Maus ziehen oder das Mausrad drehen
  (function () {
    let drag = null, dragged = false;
    tl.addEventListener('pointerdown', (e) => {
      dragged = false;
      if (e.pointerType === 'mouse' && e.button === 0) drag = { x: e.clientX, left: tl.scrollLeft };
    });
    addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (!dragged && Math.abs(dx) < 6) return;
      dragged = true;
      tl.scrollLeft = drag.left - dx;
    });
    addEventListener('pointerup', () => { drag = null; });
    addEventListener('pointercancel', () => { drag = null; });
    tl.addEventListener('wheel', (e) => {
      if (tl.scrollWidth <= tl.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      tl.scrollLeft += e.deltaY;
    }, { passive: false });
    // Nach dem Ziehen nicht aus Versehen die Karte einordnen
    tl.addEventListener('click', (e) => { if (dragged && e.detail) { e.stopImmediatePropagation(); dragged = false; } }, true);
  })();
  tl.addEventListener('click', (e) => {
    const b = e.target.closest('.tl-slot'); if (!b || phase !== 'playing' || !myTurn()) return;
    chosenSlot = +b.dataset.slot;
    renderTimeline({ animateGhost: true });
    emit('slot', { i: chosenSlot });
    if (navigator.vibrate) navigator.vibrate(15);
  });
  function updateRevealBtn() {
    const btn = $('btnReveal');
    const ready = chosenSlot !== null;
    btn.disabled = !ready;
    btn.textContent = ready ? T('reveal') : T('placeFirst');
  }
  // Richtig, wenn das Jahr zwischen die Nachbarn passt (gleiches Jahr zählt als richtig)
  function isCorrect(p, slot, year) {
    const prev = p.timeline[slot - 1], next = p.timeline[slot];
    return (!prev || prev.year <= year) && (!next || year <= next.year);
  }
  function correctSlot(p, year) { let i = 0; while (i < p.timeline.length && p.timeline[i].year <= year) i++; return i; }

  function setPhase(p) { phase = p; game.dataset.phase = p; }

  // ---------- Bildschirmwechsel ----------
  let currentScreen = screens.start;
  function show(name) {
    const next = screens[name];
    if (next === currentScreen) return;
    const prev = currentScreen; currentScreen = next;
    Motion.screen(prev, next, name, (el) => el === currentScreen);
  }

  // ---------- Hilfen ----------
  const fmt = (t) => { t = Math.max(0, Math.floor(t)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  window.toastRushit = (msg) => toast(msg); // auch für decks.js (Daumen)
  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
    gsap.fromTo(t, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, ease: 'power3.out' });
    gsap.to(t, { opacity: 0, y: -10, delay: 2.2, duration: 0.3, onComplete: () => t.remove() });
  }

  // ---------- Bildschirm wach halten ----------
  async function keepAwake() {
    try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) { /* nicht unterstützt */ }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && currentScreen === game) keepAwake(); });

  // ---------- Sperrbildschirm / Medien-Steuerung: nichts verraten ----------
  function setMediaSession() {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: 'UNIHIT – ?', artist: 'UNIHIT', album: 'UNIHIT', artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
      navigator.mediaSession.setActionHandler('play', () => togglePause(false));
      navigator.mediaSession.setActionHandler('pause', () => togglePause(true));
      ['nexttrack', 'previoustrack', 'seekbackward', 'seekforward'].forEach((a) => { try { navigator.mediaSession.setActionHandler(a, null); } catch (e) {} });
    } catch (e) {}
  }

  // ---------- Startbildschirm ----------
  async function animateStart() {
    try {
      const svg = await fetch('logo.svg').then((r) => r.text());
      $('logo').innerHTML = svg;
      Motion.logoIn(svg);
    } catch (e) { $('logo').textContent = 'UNIHIT'; $('logo').style.fontSize = '3rem'; }
  }

  // ---------- Stapel ----------
  function buildDeckVisual() {
    deckEl.innerHTML = '';
    const n = Math.min(6, deck.length - idx);
    for (let i = 0; i < n; i++) {
      const c = document.createElement('div');
      c.className = 'card';
      c.innerHTML = '<div class="face back"><div class="panel"></div></div>';
      deckEl.appendChild(c);
      gsap.set(c, { y: -i * 3, x: i * 1.5, rotation: gsap.utils.random(-3, 3) });
    }
  }
  let shuffleTl = null;
  function dockDeck(on) {
    docked = on;
    const stage = deckEl.parentElement.getBoundingClientRect();
    const h = deckEl.offsetHeight, w = deckEl.offsetWidth, sc = 0.2;
    // Ziel: kleiner Stapel oben rechts in der Spielfläche (unter dem Punktestand)
    const cx = deckEl.offsetLeft, cy = deckEl.offsetTop - h * 0.05; // Grundplatz laut CSS
    if (on) gsap.to(deckEl, { x: stage.width - (w * sc) / 2 - 8 - cx, y: (h * sc) / 2 + 6 - cy, scale: sc, duration: D(0.6), ease: 'power3.inOut' });
    else gsap.to(deckEl, { x: 0, y: 0, scale: 1, duration: D(0.6), ease: 'power3.inOut' });
  }
  addEventListener('resize', () => { if (docked) dockDeck(true); }); // Handy gedreht: kleiner Stapel wandert mit

  // ---------- Neues Spiel ----------
  function newGame(remote) {
    if (remote && remote.deck) {
      // Online-Gast: Stapel, Spieler, Startjahre und Regeln kommen vom Host
      const byKey = new Map((window.RUSHIT_SONGS || []).map((s) => [keyOf(s), s]));
      deck = remote.deck.map((k) => byKey.get(k)).filter(Boolean);
      players = remote.players.map((p) => ({ name: p.name, color: p.color, peer: p.peer, timeline: [{ start: true, year: p.start }] }));
      GOAL = remote.goal; settings.think = remote.think;
      renderThink();
    } else {
      if (online) players = players.filter((p) => !ON.isGone(p.peer)); // Online: wer gegangen ist, spielt die neue Runde nicht mit
      // Eigenes Deck (Premium) – sonst alle Lieder im gewählten Jahreszeitraum. Gespielt wird immer gemischt.
      const own = window.Decks.apply(songList());
      deck = shuffle(own || window.YearFilter.filter(songList()));
      // Jeder bekommt ein zufälliges Startjahr zwischen 1970 und heute – bei Jahresfilter/eigenem Deck aus dessen Zeitraum
      const ys = own && own.length ? own.map((s) => s.year) : null;
      const { from, to } = (ys ? { from: Math.min(...ys), to: Math.max(...ys) } : window.YearFilter.range()) || { from: START_MIN, to: NOW };
      players.forEach((p) => { p.streak = 0; p.timeline = [{ start: true, year: from + Math.floor(Math.random() * (to - from + 1)) }]; });
      if (online) ON.start({ // Online-Host: allen dasselbe Spiel schicken
        deck: deck.map(keyOf), goal: GOAL, think: settings.think, mode: window.Music.mode,
        players: players.map((p) => ({ name: p.name, color: p.color, peer: p.peer, start: p.timeline[0].year })),
      });
    }
    idx = 0; current = null; turn = 0; chosenSlot = null; queue.length = 0;
    stopAudio();
    setPhase('ready');
    gsap.set(deckEl, { xPercent: -50, yPercent: -55, x: 0, y: 0, scale: 1 });
    docked = false;
    buildDeckVisual();
    renderScoreboard();
    window.Fx.setMode('idle');
    show('game');
    keepAwake();
    Motion.intro(() => { renderTurn(); renderTimeline(); Motion.timelineIn(tl); shuffleTl = Motion.shuffle(); });
  }

  // ---------- Karte ziehen ----------
  let settled = false; // Karte liegt in der Mitte (Equalizer und Umlaufbahnen dürfen an)
  function drawCard() {
    Motion.skipIntro(); Motion.finishChange();
    if (idx >= deck.length) return endGame();
    current = deck[idx++];
    // Lied hat für die gewählte Quelle nichts (z. B. Quelle mitten im Spiel gewechselt) -> still überspringen
    if (!window.Music.sourceFor(current)) { deck.splice(--idx, 1); return drawCard(); }
    if (shuffleTl) { shuffleTl.progress(1).kill(); shuffleTl = null; }

    // Musik sofort im Tipp-Ereignis starten (Autoplay-Regeln der Browser)
    startMusic(current);

    // Karte vorbereiten: Rückseite zeigen, Vorderseite leer lassen (nichts verraten!)
    clearFront();
    if (revealTl) revealTl.kill();
    gsap.set(cardInner, { rotationY: 0, y: 0, rotationX: 0, rotationZ: 0 });
    gsap.set(appleLink, { opacity: 0 }); appleLink.hidden = true;
    window.Decks.hideVotes();
    soundHelp(false);
    countdownEl.style.opacity = 0; lastCount = null; ring.classList.remove('tense');
    ringBar.style.strokeDashoffset = RING_C;
    timeEl.textContent = window.Music.fullSongs() ? (settings.think === 'inf' ? '0:00 · ∞' : `0:00 / ${fmt(Number(settings.think))}`) : `0:00 / 0:${window.Music.CLIP}`;
    setPhase('playing');
    chosenSlot = null;
    resultEl.className = 'result'; resultEl.textContent = '';
    renderTimeline();
    window.Fx.setMode('party');

    // Flug vom Stapel in die Mitte
    const top = deckEl.lastElementChild;
    const from = (top || deckEl).getBoundingClientRect();
    gsap.killTweensOf(activeCard);
    gsap.set(activeCard, { clearProps: 'transform,filter,clipPath' });
    settled = false;
    Motion.draw(from, () => { settled = true; startFloat(); });
    if (top) gsap.to(top, { opacity: 0, duration: 0.15, onComplete: () => { top.remove(); if (deck.length - idx >= 6) addDeckCardBottom(); } });
    if (!docked) dockDeck(true);
  }
  function addDeckCardBottom() {
    const c = document.createElement('div');
    c.className = 'card';
    c.innerHTML = '<div class="face back"><div class="panel"></div></div>';
    deckEl.insertBefore(c, deckEl.firstChild);
    gsap.utils.toArray(deckEl.children).forEach((el, i) => gsap.set(el, { y: -i * 3, x: i * 1.5 }));
  }
  function startFloat() {
    if (floatTl) floatTl.kill();
    if (settings.reduced || phase !== 'playing') return;
    floatTl = Motion.float();
  }
  function stopFloat() { if (floatTl) { floatTl.kill(); floatTl = null; } }

  // ---------- Musik ----------
  function startMusic(song) {
    stopAudio();
    source = window.Music.sourceFor(song);
    source.onEnded = onEnded;
    setMediaSession();
    const s = source;
    timeUp = false;
    setExpired(false);
    roundStart = Date.now();
    const failed = (e) => playFallback(song, s, e);
    s.onError = failed;
    watch(song, s, failed);
    s.start(song).then(() => {
      if (source !== s) return;
      window.Fx.Beat.use(s.analyser);
      window.Fx.Beat.playing = true;
      setPauseLabel();
      setMediaSession(); // nach dem Start nochmal: der Apple-Music-Player setzt sonst den echten Titel
    }).catch(failed);
  }
  // Kommt nach 12 Sekunden nichts, gilt das Lied als nicht abspielbar – so kann sich das Spiel nicht aufhängen
  let watchTimer = 0;
  function watch(song, s, failed) {
    clearTimeout(watchTimer);
    watchTimer = setTimeout(() => {
      if (current === song && source === s && phase === 'playing' && !s.alive()) failed(new Error('Zeitüberschreitung'));
    }, 12000);
  }
  // Lied lässt sich nicht abspielen: Apple-Hörprobe nehmen, sonst Fehlerkarte
  function playFallback(song, s, e) {
    console.warn(e);
    if (current !== song || source !== s || phase !== 'playing' || game.classList.contains('expired')) return;
    // Ganzes Lied geht nicht -> lieber die Apple-Hörprobe spielen als eine Fehlerkarte zeigen
    if (!window.Music.isFull(s) || !(song.preview || song.appleId)) return showBroken();
    stopAudio();
    setExpired(false);
    toast(T('fullBad'));
    const p = source = window.Music.previewSource(); p.onEnded = onEnded;
    const failed = (err) => playFallback(song, p, err);
    p.onError = failed;
    watch(song, p, failed);
    p.start(song).then(() => { if (source !== p || phase !== 'playing') return; window.Fx.Beat.use(p.analyser); window.Fx.Beat.playing = true; setPauseLabel(); })
      .catch(failed);
  }
  // Fehlerkarte: grau, "Fehler", weiter mit der nächsten Karte (gleicher Spieler)
  function showBroken(remote) {
    // Online und gerade nicht dran: Lied geht nur bei MIR nicht (oder Ton blockiert) -> Spiel läuft weiter,
    // ich bekomme einen Knopf, um den Ton per Tippen zu starten.
    if (online && !remote && !myTurn()) { stopAudio(); source = null; soundHelp(true); return; }
    if (online && !remote) emit('broken');
    stopAudio();
    source = null;
    setExpired(false);
    setPhase('error');
    chosenSlot = null;
    stopFloat();
    ring.classList.remove('tense'); countdownEl.style.opacity = 0; lastCount = null;
    window.Fx.setMode('idle');
    renderTimeline();
  }
  function skipBroken() {
    if (phase !== 'error') return; // doppeltes Tippen ignorieren
    idx--; deck.splice(idx, 1);
    setPhase('ready');
    drawCard(); // direkt im Tipp-Ereignis, damit die Musik starten darf
  }
  function stopAudio() {
    clearTimeout(watchTimer);
    window.Fx.freeze(false);
    if (partyEnd) { partyEnd.kill(); partyEnd = null; }
    if (flyCall) { flyCall.kill(); flyCall = null; }
    if (flyTween) { flyTween.kill(); flyTween = null; }
    game.classList.remove('landed');
    if (source) { source.onEnded = source.onError = null; source.stop(); }
    window.Fx.Beat.playing = false;
  }
  function setExpired(on) {
    game.classList.toggle('expired', on);
    $('btnPause').disabled = $('btnReplay').disabled = on;
  }
  function onEnded() { window.Fx.Beat.playing = false; setPauseLabel(); if (phase === 'playing') window.Fx.setMode('idle'); }
  // playing: gerade gedrückt – der Player meldet seinen neuen Zustand erst etwas später
  function setPauseLabel(playing = !!source && !source.isPaused()) { $('btnPause').textContent = playing ? `⏸ ${T('pause')}` : `▶ ${T('resume')}`; }
  function togglePause(forcePause) {
    if (!source || game.classList.contains('expired')) return;
    const paused = source.isPaused();
    if (forcePause === true || (forcePause === undefined && !paused)) {
      source.pause(); window.Fx.Beat.playing = false;
      window.Fx.freeze(true);
      if (phase === 'playing') window.Fx.setMode('idle');
      if (floatTl) floatTl.pause();
    } else {
      window.Fx.freeze(false);
      const t = source.time();
      (timeUp || (!window.Music.isFull(source) && t.cur >= t.dur - 0.2) ? (timeUp = false, source.replay()) : source.resume());
      window.Fx.Beat.playing = true;
      if (phase === 'playing') window.Fx.setMode('party');
      if (floatTl) floatTl.resume();
    }
    setPauseLabel(!(forcePause === true || (forcePause === undefined && !paused)));
  }
  function replay() {
    if (!source || game.classList.contains('expired')) return;
    timeUp = false; source.replay(); window.Fx.Beat.playing = true;
    window.Fx.freeze(false);
    if (phase === 'playing') window.Fx.setMode('party');
    lastCount = null; ring.classList.remove('tense'); countdownEl.style.opacity = 0;
    if (floatTl) floatTl.resume();
    setPauseLabel(true);
    Motion.rewind();
  }

  // ---------- Pro Bild: Ring, Zeit, Countdown, Leuchten ----------
  let timeUp = false, msTimer = 0, glowA = 0;
  let roundStart = 0;
  // Wie lange darf das aktuelle Lied laufen? (Sekunden oder Infinity)
  function thinkLimit(t) {
    if (!source || !window.Music.isFull(source)) return t.dur || window.Music.CLIP;   // Hörprobe: 30 s
    if (settings.think === 'inf') return Infinity;
    return Math.max(5, Number(settings.think) || 30);
  }
  window.Fx.onFrame((dt) => {
    const st = window.Fx.state;
    Stage.live = currentScreen === game && settled && (phase === 'playing' || phase === 'revealed');
    let tense = 0;
    tick(dt, (v) => { tense = v; });
    st.tension += (tense - st.tension) * Math.min(1, dt * 6);
  });
  function tick(dt, setTension) {
    if (currentScreen !== game || !source || phase === 'ready') return;
    const t = source.time();
    const cur = t.cur, limit = thinkLimit(t);
    const inf = limit === Infinity;
    const dur = inf ? (t.dur || 1) : limit;
    const p = Math.min(1, cur / dur);
    // Apple-Music-Player schreibt ggf. den Titel in die Medien-Steuerung -> regelmäßig überschreiben
    if (window.Music.isFull(source) && (msTimer += dt) > 1) { msTimer = 0; setMediaSession(); }
    if (phase === 'playing' && !inf && !timeUp && cur >= limit && window.Music.isFull(source)) {
      timeUp = true;
      source.pause();
      onEnded(); toast(`⏱ ${T('timeUp')}`);
    }
    if (phase === 'playing') {
      ringBar.style.strokeDashoffset = (RING_C * (1 - p)).toFixed(1);
      timeEl.textContent = inf ? `${fmt(cur)} · ∞` : `${fmt(Math.min(cur, dur))} / ${fmt(dur)}`;
      Motion.needle(p);
      const left = inf ? Infinity : dur - cur;
      const playing = !source.isPaused();
      if (left <= 5.05 && left > 0.05 && playing) {
        setTension(Math.min(1, (5.4 - left) / 5));
        const n = Math.ceil(left);
        if (n !== lastCount) {
          lastCount = n; ring.classList.add('tense');
          countdownEl.textContent = n;
          Motion.count(countdownEl);
        }
      } else if (lastCount !== null && (left > 5.05 || left <= 0.05)) {
        lastCount = null; ring.classList.remove('tense');
        gsap.to(countdownEl, { opacity: 0, duration: 0.3 });
      }
    }
    const st = window.Fx.state;
    const party = st.mode === 'party' && !settings.reduced;
    const want = phase === 'leaving' || !settled ? 0 : phase === 'revealed' ? 0.75 : party ? 0.35 + st.level * 0.35 + st.pulse * 0.12 : 0.25;
    glowA += (want - glowA) * Math.min(1, dt * 12); // weich, damit nichts flackert
    cardGlow.style.opacity = glowA.toFixed(3);
    cardGlow.style.transform = `scale(${(1 + (party ? st.pulse * 0.05 + st.level * 0.05 : 0)).toFixed(3)})`;
  }

  // ---------- Aufdecken ----------
  function keepPlaying() {
    if (!source) return;
    timeUp = false; setExpired(false);
    window.Fx.freeze(false);
    source.resume(); // direkt im Tipp-Ereignis, sonst blockiert der Browser den Ton
    window.Fx.Beat.playing = true;
  }
  function clearFront() { $('fTitle').textContent = ''; $('fArtist').textContent = ''; $('fYear').textContent = ''; }
  function reveal() {
    if (phase !== 'playing' || !current || chosenSlot === null) return;
    const song = current, p = active(), slot = chosenSlot;
    const ok = isCorrect(p, slot, song.year);
    const col = COLORS[song.color] || COLORS.gold;
    keepPlaying(); // richtig oder falsch: das Lied läuft weiter, bis der nächste Spieler dran ist
    setPhase('revealed');
    $('btnNext').disabled = true; $('btnNext').textContent = '…';
    stopFloat();
    ring.classList.remove('tense'); gsap.to(countdownEl, { opacity: 0, duration: 0.2 }); lastCount = null;
    $('tlLabel').textContent = T('timeline', { name: p.name });
    tl.querySelectorAll('.tl-slot').forEach((b) => { b.disabled = true; });

    // Jetzt erst Inhalt in die Karte schreiben
    activeCard.style.setProperty('--light', col.light);
    activeCard.style.setProperty('--dark', col.dark);
    cardGlow.style.setProperty('--glow', col.glow);
    $('fTitle').textContent = song.title;
    $('fArtist').textContent = song.artist;
    revealTl = Motion.reveal({
      year: song.year, now: NOW,
      onResult: () => showResult(ok, song, p, slot),
      onEnd: () => {
        if (song.appleUrl) {
          appleLink.href = song.appleUrl; appleLink.hidden = false;
          gsap.fromTo(appleLink, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: D(0.4) });
        }
        window.Decks.showVotes(song); // Premium: 👍/👎 – erst nach dem Aufdecken, damit nichts verraten wird
      }
    });
  }

  // Richtig erraten: die Karte fliegt unten in die Leiste, das Video (bzw. die Musik) läuft weiter
  let flyCall = null, flyTween = null;
  function flyToTimeline() {
    flyCall = null;
    const ghost = tl.querySelector('.ghost.ok');
    if (phase !== 'revealed' || !ghost) return;
    const slot = +ghost.dataset.slot;
    settled = false;
    gsap.to(resultEl, { opacity: 0, duration: D(0.3) });
    flyTween = Motion.toTimeline(ghost, () => {
      flyTween = null;
      gsap.set(activeCard, { opacity: 0 });
      chosenSlot = null;
      renderTimeline(); // aus dem "?" wird die echte Karte
      const card = tl.querySelectorAll('.tl-card')[slot];
      if (card) card.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
      Motion.snap(tl, slot);
      game.classList.add('landed');
    });
  }

  let pendingWin = null;
  function showResult(ok, song, p, slot) {
    resultEl.textContent = resultText(ok);
    resultEl.className = 'result ' + (ok ? 'ok' : 'bad');
    const ghost = tl.querySelector('.ghost');
    if (ok) {
      p.streak = (p.streak || 0) + 1; // Serie: der Effekt steigert sich
      window.Fx.setMode('calm', song.color);
      if (navigator.vibrate) navigator.vibrate([40, 40, 80]);
      p.timeline.splice(slot, 0, { year: song.year, song });
      if (ghost) ghost.classList.add('ok');
      Motion.right(tl, p.streak);
      pendingWin = score(p) >= GOAL ? p : null;
      flyCall = gsap.delayedCall(D(2.2), flyToTimeline);
    } else {
      p.streak = 0;
      window.Fx.setMode('calm', 'lila');
      if (navigator.vibrate) navigator.vibrate([30, 40, 90]);
      if (ghost) ghost.classList.add('bad');
      Motion.wrong(ghost);
      // Zeigen, wo die Karte hingehört hätte
      const right = tl.querySelector(`.tl-slot[data-slot="${correctSlot(p, song.year)}"]`);
      if (right) { right.classList.add('hint'); }
      pendingWin = null;
    }
    renderScoreboard();
    $('btnNext').disabled = false;
    $('btnNext').textContent = nextLabel();
  }
  const resultText = (ok) => (ok ? `✓ ${T('right')}` : `✗ ${T('wrong')}`);
  function nextLabel() {
    if (pendingWin) return `${T('ceremony')} 🏆`;
    return players.length > 1 ? T('nextPlayer', { name: players[(turn + 1) % players.length].name }) : T('nextCard');
  }

  // ---------- Nächster Zug ----------
  function nextCard() {
    if (phase !== 'revealed') return; // doppeltes Tippen ignorieren
    if (flyTween) flyTween.progress(1); // Flug läuft noch: sofort landen
    const landed = game.classList.contains('landed');
    setPhase('leaving');
    if (revealTl) revealTl.progress(1).kill();
    stopAudio();
    stopFloat();
    gsap.to(appleLink, { opacity: 0, duration: 0.2 });
    window.Decks.hideVotes();
    soundHelp(false);
    gsap.to(resultEl, { opacity: 0, duration: 0.2 });
    if (landed) return afterMove(); // Karte liegt schon in der Leiste
    const ghost = tl.querySelector('.ghost');
    const placed = ghost && ghost.classList.contains('ok');
    if (placed) return void Motion.toTimeline(ghost, () => { gsap.set(activeCard, { opacity: 0 }); afterMove(); });
    Motion.dissolve(['gold', 'coral', 'violet', window.Fx.glow(current.color)], afterMove);
  }
  function afterMove() {
    window.Fx.setMode('idle');
    chosenSlot = null;
    if (pendingWin) { const w = pendingWin; pendingWin = null; return winGame([w]); }
    if (idx >= deck.length) return endGame();
    turn = (turn + 1) % players.length;
    setPhase('ready');
    dockDeck(false);
    renderScoreboard(); renderTurn(); renderTimeline();
    Motion.timelineIn(tl);
    if (players.length > 1) Motion.change(T('turn', { name: active().name }), active().color);
    gsap.set(activeCard, { clearProps: 'transform,opacity' });
  }

  // Werbung NUR nach Spielende (nur App-Store-Version ohne UNIHIT Premium), nie mitten im Spiel.
  // Sie kommt, wenn man den Endbildschirm verlässt ("Neu mischen" / "Zum Start"),
  // damit Rangliste und Siegerehrung vorher in Ruhe zu sehen sind. Einmal pro Spiel.
  let adPending = false, adRunning = false;
  async function endAd() {
    if (!adPending || adRunning) return;
    adPending = false;
    if (!window.Store.adsDue()) return;
    adRunning = true;
    await window.Store.showAd();
    adRunning = false;
  }
  const afterEndAd = (fn) => async () => { if (adRunning) return; await endAd(); fn(); };

  // ---------- Ende ----------
  function endGame() {
    adPending = true;
    stopAudio();
    setPhase('ready');
    $('endTitle').innerHTML = `<span class="et">Stopp!</span><small>${T('deckEmpty')}</small>`;
    $('endText').textContent = T('allDone', { n: deck.length });
    $('trophy').hidden = true;
    Motion.deckEmpty();
    renderRanking(false);
    endScreenOnline();
    show('end');
    window.Fx.setMode('idle');
  }

  function renderRanking(won) {
    const sorted = players.slice().sort((a, b) => score(b) - score(a));
    $('ranking').innerHTML = sorted.map((p, i) => `<li style="${colVars(p.color)}"><span class="pos">${i + 1}.</span><span class="nm">${esc(p.name)}</span><span class="pts">${score(p)}</span></li>`).join('');
    Motion.ranking(won);
  }
  let partyEnd = null;
  function winGame(winners) {
    adPending = true;
    stopAudio();
    setPhase('ready');
    const names = winners.map((w) => w.name);
    const txt = T('wins', { name: names.join(', ') });
    $('endTitle').innerHTML = `<span class="et">${esc(T('winner'))}</span><small>${esc(txt)}</small>`;
    $('endText').textContent = T('winGoal', { goal: GOAL });
    $('trophy').hidden = false;
    const wc = winners[0].color;
    Motion.win(wc);
    renderRanking(true);
    window.Fx.setMode('party');
    window.Fx.Beat.use(null); window.Fx.Beat.playing = true; // Party-Puls für die Siegerehrung
    endScreenOnline();
    show('end');
    partyEnd = gsap.delayedCall(8, () => { window.Fx.Beat.playing = false; window.Fx.setMode('calm', wc); });
  }

  function goHome() {
    if (online) leaveOnline();
    Motion.skipIntro(); Motion.finishChange(); Motion.endStop();
    stopAudio(); setPhase('ready'); current = null;
    window.Fx.setMode('idle');
    if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
    show('start');
  }

  // ---------- Spiellänge (Lobby): bis 5, 10 oder 15 Lieder ----------
  if (![5, 10, 15].includes(GOAL)) GOAL = 10;
  function renderGoal() {
    $('goalOptions').querySelectorAll('button').forEach((b) => {
      const on = Number(b.dataset.v) === GOAL;
      b.classList.toggle('on', on); b.setAttribute('aria-checked', on);
    });
  }
  $('goalOptions').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    GOAL = Number(b.dataset.v); localStorage.setItem('unihit.goal', GOAL);
    renderGoal(); window.I18n.apply(); // die Zahl steht auch im Erklärtext
    Motion.select(b);
  });
  renderGoal();

  // ---------- Bedenkzeit (Lobby) ----------
  const thinkBox = $('thinkSettings');
  function renderThink() {
    const connected = window.Music.fullSongs();
    thinkBox.classList.toggle('locked', !connected);
    $('thinkBadge').textContent = connected ? 'Apple Music ✓' : T('onlyApple');
    $('thinkBadge').classList.toggle('on', connected);
    thinkBox.querySelectorAll('#thinkOptions button').forEach((b) => {
      const on = b.dataset.v === settings.think;
      b.classList.toggle('on', on); b.setAttribute('aria-checked', on); b.disabled = !connected;
    });
    $('thinkHint').textContent = !connected ? T('thinkLocked')
      : settings.think === 'inf' ? T('thinkInf') : T('thinkSecs', { time: humanTime(Number(settings.think)) });
  }
  function humanTime(s) { return s === 60 ? T('min1') : T('secs', { n: s }); }
  function setThink(v) {
    settings.think = String(v); localStorage.setItem('unihit.think', settings.think); renderThink();
  }
  $('thinkOptions').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    setThink(b.dataset.v);
    Motion.select(b);
  });

  // ---------- Premium: was ist eingebunden? ----------
  const store = window.Store, pm = $('premiumModal');
  // Öffnen UND Schließen aller Fenster animiert das CSS (.modal), hier reicht das hidden-Attribut
  const pop = (modal) => { modal.hidden = false; };
  function renderPremium() {
    const state = (id, on, yes, no) => { const el = $(id); el.textContent = T(on ? yes : no); el.classList.toggle('on', on); };
    const inStore = store.inStore(), has = store.premium(), apple = window.Music.appleMusic.isConnected();
    state('prRushitState', has, store.simulated() ? 'pSim' : 'pOn', 'pOff');
    state('prAppleState', apple, 'amOn', 'amOff');
    $('prRushitDesc').textContent = inStore ? T('pDesc') : `${T('pDesc')} ${T('pSoon')}`;
    $('btnBuy').hidden = $('btnRestore').hidden = !inStore || has;
    $('btnPrApple').hidden = apple; $('btnPrApple').textContent = T('connect');
    $('btnPremium').classList.toggle('on', has);
    window.Decks.render(); // Premium gekauft/wiederhergestellt -> eigene Decks freischalten
  }
  async function purchase(action) {
    try { await store[action](); } catch (e) { console.warn(e); toast(T('pFail')); }
    renderPremium();
  }
  $('btnPremium').addEventListener('click', () => { renderPremium(); pop(pm); });
  $('btnPremiumClose').addEventListener('click', () => { pm.hidden = true; });
  $('btnBuy').addEventListener('click', () => purchase('buy'));
  $('btnRestore').addEventListener('click', () => purchase('restore'));
  $('btnPrApple').addEventListener('click', () => $('btnApple').click());
  pm.addEventListener('click', (e) => { if (e.target === pm) pm.hidden = true; });

  // ---------- Apple Music verbinden ----------
  const am = window.Music.appleMusic;
  function renderAppleBtn() {
    const c = am.isConnected();
    $('btnApple').classList.toggle('connected', c);
    $('appleSmall').textContent = T(c ? 'connected' : 'fullSongs');
    $('appleLabel').textContent = c ? 'Apple Music' : T('connect');
    renderThink();
    renderPremium();
  }
  window.Music.onConnectionChange = renderAppleBtn;
  window.Music.onNowPlaying = () => setMediaSession();
  const amModal = $('appleModal');
  function appleInfo(title, text, actionLabel, action) {
    $('appleModalTitle').textContent = title; $('appleModalText').textContent = text;
    const b = $('btnAppleModalAction');
    b.hidden = !actionLabel; b.textContent = actionLabel || ''; b.onclick = action || null;
    amModal.hidden = false;
  }
  $('btnAppleModalClose').addEventListener('click', () => { amModal.hidden = true; });
  $('btnApple').addEventListener('click', async () => {
    if (!am.configured()) {
      return appleInfo(T('soonTitle'), T('soonText'));
    }
    if (am.isConnected()) {
      return appleInfo(T('linkedTitle'), T('linkedText'), T('disconnect'), async () => {
        await am.disconnect(); amModal.hidden = true; renderAppleBtn(); toast(T('disconnected'));
      });
    }
    try {
      $('appleSmall').textContent = T('connecting');
      const ok = await am.connect();
      renderAppleBtn();
      if (ok) { toast(T('linked')); Cosmos.shoot(4); }
    } catch (e) {
      console.warn(e); renderAppleBtn();
      appleInfo(T('failTitle'), T('failText'));
    }
  });

  // ---------- Spiel beenden? ----------
  const qm = $('confirmModal');
  let wasPlaying = false;
  function askQuit() {
    if (currentScreen !== game) return goHome();
    wasPlaying = !!(source && !source.isPaused());
    if (wasPlaying) togglePause(true);
    qm.hidden = false;
  }
  $('btnQuitYes').addEventListener('click', () => { qm.hidden = true; goHome(); });
  $('btnQuitNo').addEventListener('click', () => { qm.hidden = true; if (wasPlaying) togglePause(false); });
  qm.addEventListener('click', (e) => { if (e.target === qm) { qm.hidden = true; if (wasPlaying) togglePause(false); } });

  // ---------- Ereignisse ----------
  $('btnStart').addEventListener('click', () => { if (!songList().length) return toast(T('noneFound')); renderPlayerInputs(loadNames()); renderThink(); window.YearFilter.open(songList); window.Decks.open(songList); show('players'); });
  $('btnPlayersBack').addEventListener('click', () => { if (online) leaveOnline(); show('start'); });
  $('btnAddPlayer').addEventListener('click', () => addPlayerRow('', true));
  $('btnGo').addEventListener('click', () => {
    if (online) {
      const m = ON.members();
      if (m.length < 2) return toast(T('onNeed2'));
      window.Music.unlock();
      players = m.map((x, i) => ({ name: x.name, color: PLAYER_COLORS[i % PLAYER_COLORS.length], peer: x.id, timeline: [] }));
    } else players = readPlayers();
    newGame();
  });
  deckEl.addEventListener('click', () => { if (phase === 'ready' && players.length && myTurn()) { drawCard(); emit('draw'); } });
  deckEl.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && phase === 'ready') { e.preventDefault(); drawCard(); } });
  $('btnPause').addEventListener('click', () => togglePause());
  $('btnReplay').addEventListener('click', replay);
  $('btnReveal').addEventListener('click', () => { if (myTurn() && phase === 'playing' && chosenSlot !== null) { reveal(); emit('reveal'); } });
  $('btnNext').addEventListener('click', () => { if (myTurn() && phase === 'revealed') { nextCard(); emit('next'); } });
  $('btnSkip').addEventListener('click', () => { if (myTurn() && phase === 'error') { skipBroken(); emit('skip'); } });
  $('btnTapSound').addEventListener('click', () => { soundHelp(false); if (current && (phase === 'playing' || phase === 'revealed')) { startMusic(current); if (phase === 'revealed') keepPlaying(); } });
  $('btnReshuffle').addEventListener('click', afterEndAd(newGame));
  $('btnEndHome').addEventListener('click', afterEndAd(goHome));
  $('btnHome').addEventListener('click', askQuit);

  const sm = $('settingsModal');
  const openSettings = () => pop(sm);
  $('btnSettings').addEventListener('click', openSettings);
  $('btnSettings2').addEventListener('click', openSettings);
  $('btnSettingsClose').addEventListener('click', () => { sm.hidden = true; });
  sm.addEventListener('click', (e) => { if (e.target === sm) sm.hidden = true; });
  $('optReduced').addEventListener('change', (e) => {
    settings.reduced = e.target.checked;
    localStorage.setItem('unihit.reduced', settings.reduced ? '1' : '0');
    applySettings();
    if (settings.reduced) stopFloat();
    else if (phase === 'playing') startFloat();
  });

  // Spielregeln in Bildern (Fragezeichen auf dem Startbildschirm)
  const hm = $('howModal');
  $('btnHow').addEventListener('click', () => {
    hm.hidden = false;
    hm.querySelector('.how-list').scrollTop = 0;
    gsap.fromTo('.how-list li', { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: D(0.45), delay: D(0.15), stagger: D(0.07), ease: 'power3.out' });
  });
  $('btnHowClose').addEventListener('click', () => { hm.hidden = true; });
  hm.addEventListener('click', (e) => { if (e.target === hm) hm.hidden = true; });

  $('optSound').checked = localStorage.getItem('unihit.sound') !== '0';
  $('optSound').addEventListener('change', (e) => localStorage.setItem('unihit.sound', e.target.checked ? '1' : '0'));

  // Sprache gewechselt: feste Texte macht I18n selbst, hier die laufenden
  // ---------- Online spielen: Fenster, Lobby, Verbindung ----------
  const om = $('onlineModal');
  let saved = null; // eigene Einstellungen, die ein Online-Spiel (als Gast) vorübergehend überschreibt
  function onlineTexts() {
    $('btnOnline').textContent = '🌐 ' + T('onBtn');
    $('onTitle').textContent = '🌐 ' + T('onBtn');
    $('onNameLbl').textContent = T('onName');
    $('btnOnCreate').textContent = T('onCreate');
    $('onOr').textContent = T('onOr');
    $('btnOnJoin').textContent = T('onJoin');
    $('btnOnClose').textContent = ON.role === 'client' ? T('onLeave') : T('onClose');
    $('olCodeLbl').textContent = $('onWaitLbl').textContent = T('onCodeLbl');
    $('btnOlShare').textContent = T('onShare');
    $('olHint').textContent = T('onHostHint');
    renderMembers(ON.members());
  }
  function renderMembers(list) {
    const html = list.map((m, i) => `<li style="${colVars(PLAYER_COLORS[i % PLAYER_COLORS.length])}"><span class="player-dot"></span><span>${esc(m.name)}</span>`
      + `${m.id === ON.hostId ? `<small>${T('onHostTag')}</small>` : ''}${m.id === ON.myId ? `<small>${T('onYou')}</small>` : ''}</li>`).join('');
    $('olList').innerHTML = html; $('onWaitList').innerHTML = html;
    const host = list.find((m) => m.id === ON.hostId);
    $('onWaitText').textContent = T('onWaitHost', { name: host ? host.name : 'Host' });
    $('btnGo').disabled = online && ON.role === 'host' && list.length < 2;
  }
  function onStatus(msg, bad) { const el = $('onStatus'); el.textContent = msg || ''; el.classList.toggle('bad', !!bad); }
  function onBusy(on) { $('btnOnCreate').disabled = $('btnOnJoin').disabled = on; }
  const onError = (e) => T({ notfound: 'errNotFound', badcode: 'errBadCode', started: 'errStarted', full: 'errFull' }[e && e.type] || 'errNet');
  const myName = () => { const n = $('onName').value.trim().slice(0, 16) || loadNames()[0]; localStorage.setItem('unihit.onName', n); return n; };
  function openOnline() {
    $('onName').value = localStorage.getItem('unihit.onName') || loadNames()[0];
    $('onStart').hidden = false; $('onWait').hidden = true; onStatus(''); onBusy(false);
    onlineTexts(); pop(om);
  }
  function enterOnline(role) {
    online = true;
    saved = { goal: GOAL, think: settings.think };
    document.body.classList.toggle('online-host', role === 'host');
    document.body.classList.toggle('online-client', role === 'client');
  }
  function leaveOnline() {
    ON.leave();
    online = false; queue.length = 0;
    document.body.classList.remove('online-host', 'online-client');
    game.classList.remove('spectator'); soundHelp(false);
    $('onlineBox').hidden = true; $('btnGo').disabled = false; window.YearFilter.refresh();
    if (saved) { GOAL = saved.goal; settings.think = saved.think; saved = null; renderGoal(); renderThink(); }
  }
  $('btnOnline').addEventListener('click', openOnline);
  $('btnOnClose').addEventListener('click', () => { if (ON.role === 'client') leaveOnline(); om.hidden = true; });
  $('onCode').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  $('onCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnOnJoin').click(); });
  $('btnOnCreate').addEventListener('click', async () => {
    if (!songList().length) return toast(T('noneFound'));
    window.Music.unlock(); onBusy(true); onStatus(T('onCreating'));
    try {
      const code = await ON.create(myName());
      enterOnline('host');
      om.hidden = true;
      $('olCode').textContent = code; $('onlineBox').hidden = false;
      renderThink(); window.YearFilter.open(songList); window.Decks.open(songList);
      document.querySelector('.lobby-tabs [data-tab="players"]').click();
      onlineTexts(); show('players');
    } catch (e) { console.warn(e); onStatus(onError(e), true); }
    onBusy(false);
  });
  $('btnOnJoin').addEventListener('click', async () => {
    window.Music.unlock(); onBusy(true); onStatus(T('onConnecting'));
    try {
      const code = await ON.join($('onCode').value, myName());
      enterOnline('client');
      $('onStart').hidden = true; $('onWait').hidden = false; $('onWaitCode').textContent = code;
      onStatus(''); onlineTexts();
    } catch (e) { console.warn(e); onStatus(onError(e), true); }
    onBusy(false);
  });
  $('btnOlShare').addEventListener('click', async () => {
    const text = T('onShareText', { code: ON.code }), url = location.href.split('#')[0];
    try {
      if (navigator.share) await navigator.share({ title: 'UNIHIT', text, url });
      else { await navigator.clipboard.writeText(`${text} ${url}`); toast(T('onCopied')); }
    } catch (e) { /* abgebrochen */ }
  });
  ON.on('members', (list) => renderMembers(list));
  ON.on('start', (m) => { om.hidden = true; $('endWait').textContent = ''; if (!online) return; newGame(m); });
  ON.on('gone', (id) => {
    const p = players.find((x) => x.peer === id) || ON.members().find((x) => x.id === id);
    if (p) toast(T('onGone', { name: p.name }));
    if (currentScreen === game) { setSpectator(); renderTimeline(); }
  });
  ON.on('closed', (why) => {
    if (!online) return;
    toast(T(why === 'hostLeft' ? 'onHostLeft' : 'onLost'));
    online = true; // damit goHome/leaveOnline sauber aufräumt
    if (!om.hidden) { leaveOnline(); om.hidden = true; return; }
    if (currentScreen === screens.start) leaveOnline(); else goHome();
  });
  // Endbildschirm online: nur der Host mischt neu
  function endScreenOnline() {
    if (!online || ON.role !== 'client') { $('endWait').textContent = ''; return; }
    const host = ON.members().find((m) => m.id === ON.hostId);
    $('endWait').textContent = T('onEndWait', { name: host ? host.name : 'Host' });
  }

  window.I18n.onChange(() => {
    renderAppleBtn(); onlineTexts();
    if (currentScreen !== game || !players.length) return;
    renderTurn(); renderTimeline(); setPauseLabel();
    if (phase === 'revealed') { $('btnNext').textContent = nextLabel(); resultEl.textContent = resultText(resultEl.classList.contains('ok')); }
  });

  // ---------- Los geht's ----------
  window.I18n.apply();
  setPhase('ready');
  applySettings();
  renderAppleBtn();
  renderThink();
  onlineTexts();
  animateStart();
  store.refresh().then(renderPremium).catch((e) => console.warn(e));

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
