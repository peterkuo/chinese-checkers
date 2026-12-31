'use strict';

(() => {
  const E = CCEngine;
  const AI = CCAI;
  const Classics = CCClassics;
  const CFG = ChineseCheckersConfig;
  const STORAGE_KEY = 'taione:' + CFG.id + ':state:v1';
  const PREFS_KEY = 'taione:' + CFG.id + ':prefs:v1';
  const MISTAKES_KEY = 'taione:' + CFG.id + ':mistakes:v1';
  const BG_PRESETS = {
    warm: { bg: '#f4f1e8', surface: '#fbf9f3', btn: '#e7e2d5', active: '#dcd5c4', ink: '#2c2a26', muted: '#5c564c', line: '#d6cfc0', accent: '#38574a', accentInk: '#ffffff', red: '#b83a2d', dark: false },
    parchment: { bg: '#dfd9cb', surface: '#e8e2d5', btn: '#d5cebe', active: '#c8c0ae', ink: '#27231e', muted: '#524b41', line: '#c4bba8', accent: '#355245', accentInk: '#ffffff', red: '#a82622', dark: false },
    sage: { bg: '#d3dfd4', surface: '#dfe9e0', btn: '#c8d6c9', active: '#bacab9', ink: '#1e2820', muted: '#465448', line: '#b4c6b6', accent: '#2c5540', accentInk: '#ffffff', red: '#a42622', dark: false },
    slate: { bg: '#d4dce3', surface: '#e0e7ed', btn: '#c8d2dc', active: '#b9c5d1', ink: '#1d252d', muted: '#47535f', line: '#b2beca', accent: '#2b4f6e', accentInk: '#ffffff', red: '#a42622', dark: false },
    walnut: { bg: '#231f1b', surface: '#2e2923', btn: '#3a332b', active: '#473e34', ink: '#f3ece0', muted: '#c2b6a3', line: '#4d443a', accent: '#7da68d', accentInk: '#141c17', red: '#ff8c82', dark: true },
    charcoal: { bg: '#161918', surface: '#202523', btn: '#2a312e', active: '#353e3a', ink: '#eef1ed', muted: '#b1bbb5', line: '#3b4440', accent: '#7bb396', accentInk: '#111814', red: '#ff8c82', dark: true }
  };
  let studyPrevEval = false;
  let reviewRunning = false;
  let newGameArmed = false;
  let newGameArmTimer = null;

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    const c = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }
  function relLum([r, g, b]) {
    const f = v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function deriveCustomPalette(hex) {
    const rgb = hexToRgb(hex) || [244, 241, 232];
    const dark = relLum(rgb) < 0.32;
    const s = d => rgbToHex(rgb[0] + d, rgb[1] + d, rgb[2] + d);
    return {
      bg: rgbToHex(...rgb), surface: s(dark ? 14 : 11), btn: s(dark ? 26 : -14), active: s(dark ? 38 : -26),
      ink: dark ? '#f2f0eb' : '#1f1d1a', muted: dark ? '#c2beb5' : '#4a4640', line: s(dark ? 42 : -30),
      accent: dark ? '#7cb396' : '#2f5242', accentInk: dark ? '#101814' : '#ffffff', red: dark ? '#ff8c82' : '#a82622', dark
    };
  }
  function applyBgTheme(key, customHex) {
    const p = key === 'custom' ? deriveCustomPalette(customHex) : (BG_PRESETS[key] || BG_PRESETS.warm);
    const rs = document.documentElement.style;
    rs.setProperty('--bg', p.bg);
    rs.setProperty('--surface', p.surface);
    rs.setProperty('--btn', p.btn);
    rs.setProperty('--btn-active', p.active);
    rs.setProperty('--ink', p.ink);
    rs.setProperty('--muted', p.muted);
    rs.setProperty('--line', p.line);
    rs.setProperty('--accent', p.accent);
    rs.setProperty('--accent-ink', p.accentInk);
    rs.setProperty('--red', p.red);
    document.body.dataset.bgDark = p.dark ? '1' : '0';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', p.bg);
    for (const sw of document.querySelectorAll('.bg-swatch')) {
      sw.setAttribute('aria-checked', String(sw.dataset.bgTheme === key));
    }
    if ($('bgColorPicker')) {
      $('bgColorPicker').value = key === 'custom' && /^#[0-9a-f]{6}$/i.test(customHex || '') ? customHex : p.bg;
    }
  }
  function loadMistakes() {
    try {
      const arr = JSON.parse(localStorage.getItem(MISTAKES_KEY) || '[]');
      return Array.isArray(arr) ? arr.slice(0, 50) : [];
    } catch { return []; }
  }
  function saveMistake(entry) {
    if (!entry || !entry.id) return;
    const next = loadMistakes().filter(x => x && x.id !== entry.id);
    next.unshift({ ...entry, ts: Date.now() });
    try { localStorage.setItem(MISTAKES_KEY, JSON.stringify(next.slice(0, 50))); } catch {}
  }

  const $ = id => document.getElementById(id);
  const SVG_NS = 'http://www.w3.org/2000/svg';

  // ---- App State ----
  let lang = 'en';
  let prefs = {
    lang: 'auto',
    level: CFG.defaultLevel,
    sound: true,
    coords: false,
    theme: 'warm',
    bgTheme: 'warm',
    bgCustom: '#f4f1e8',
    evalProfile: 'fast',
    jump: 'standard',
    win: 'antiBlockade'
  };

  let state = E.createState({ rules: { jump: 'standard', win: 'antiBlockade' } });
  let viewPly = null; // null = live tip; integer 0..history.length = inspecting historical ply
  let mode = 'ai'; // 'ai' | 'local' | 'pvp' | 'spectator' | 'setup' | 'study'
  let humanSide = 'w'; // 'w' (Red) or 'b' (Green) in AI/PvP mode
  let flipped = false;
  let selectedCell = -1;
  let legalForSelected = [];
  let hoveredDest = -1;
  let aiThinking = false;
  let aiTimer = null;
  let evalActive = false;
  let evalResult = null;
  let evalSelfLv = 6;
  let animating = false;
  let animMarble = null; // { side, x, y }
  let toastTimer = null;
  let resignConfirmArmed = false;
  let resignConfirmTimer = null;

  // Setup mode state
  let setupBoard = null;
  let setupTurn = 'w';
  let setupRules = E.defaultRules();
  let setupBrush = E.RED; // RED | GREEN | EMPTY
  let prevStateBeforeSetup = null;
  let isCustomEndgame = false;

  // Study mode state
  let studyGame = null;
  let studyPly = 0;
  let studyGuess = false;
  let studyAutoTimer = null;
  let studyReturnSnapshot = null; // saved when taking over from study

  // PvP / Local state
  let pvpSession = null;
  let pvpRole = null; // 'host' | 'guest' | 'spectator'
  let pvpRoomCode = '';
  let pvpRules = BoardPvP.defaultRules();
  let pvpGameRules = E.defaultRules();
  let pvpLocalOrient = 'same';
  let pvpPendingConsent = null;
  let pvpSpectatorCount = 0;
  let pvpConnected = false;
  let pvpDisconnectReason = null; // 'resign' | 'localOffline' | 'opponentTimeout' | null

  // Pending external URL import
  let pendingExternalImport = null;

  // ---- Localization ----
  function t(key, vars) {
    const dict = messages[lang] || messages.en;
    let s = dict[key] !== undefined ? dict[key] : (messages.en[key] !== undefined ? messages.en[key] : key);
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        s = s.replaceAll('{' + k + '}', String(v));
      }
    }
    return s;
  }

  function resolveLang() {
    const urlLang = new URLSearchParams(location.search).get('lang');
    if (urlLang && messages[urlLang]) return urlLang;
    if (prefs.lang && prefs.lang !== 'auto' && messages[prefs.lang]) return prefs.lang;
    return detectLanguage(navigator.languages || [navigator.language]);
  }

  function applyLanguage() {
    lang = resolveLang();
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = t('appTitle');
    for (const el of document.querySelectorAll('[data-text]')) {
      const k = el.getAttribute('data-text');
      if (k) el.textContent = t(k);
    }
    for (const el of document.querySelectorAll('[data-html]')) {
      const k = el.getAttribute('data-html');
      if (k) el.innerHTML = t(k);
    }
    const verEl = $('version');
    if (verEl && typeof RELEASE !== 'undefined') verEl.textContent = RELEASE;
    const activeVer = $('activeVersion');
    if (activeVer && typeof RELEASE !== 'undefined') activeVer.textContent = RELEASE;
    populateSelects();
    renderAll();
  }

  function populateSelects() {
    const langSel = $('language');
    if (langSel) {
      langSel.innerHTML = '';
      const autoOpt = document.createElement('option');
      autoOpt.value = 'auto';
      autoOpt.textContent = t('auto');
      langSel.appendChild(autoOpt);
      for (const [code, dict] of Object.entries(messages)) {
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = dict.name;
        langSel.appendChild(opt);
      }
      langSel.value = prefs.lang || 'auto';
    }

    const lvSel = $('levelSelect');
    if (lvSel) {
      lvSel.innerHTML = '';
      for (const lv of CFG.levels) {
        const opt = document.createElement('option');
        opt.value = String(lv);
        opt.textContent = `Lv.${lv} ${t('level' + lv)}`;
        lvSel.appendChild(opt);
      }
      lvSel.value = String(prefs.level);
    }

    const selfSel = $('evalSelfSelect');
    if (selfSel) {
      selfSel.innerHTML = '';
      for (const lv of CFG.levels) {
        const o1 = document.createElement('option');
        o1.value = String(lv);
        o1.textContent = t('evalSelfPrefix') + ' Lv.' + lv;
        selfSel.appendChild(o1);
      }
      selfSel.value = String(evalSelfLv);
    }

    const searchEl = $('studySearch');
    if (searchEl) searchEl.placeholder = t('studySearchPlaceholder');
  }

  // ---- Sound (Web Audio marble click, zero silent audio) ----
  let audioCtx = null;
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => {
    if (!audioCtx || audioCtx.state === 'closed') return;
    audioCtx.close().catch(() => {});
    audioCtx = null;
  });
  function playClickSound(pitch = 560) {
    if (!prefs.sound) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(pitch, now);
      osc.frequency.exponentialRampToValueAtTime(pitch * 0.45, now + 0.045);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    } catch {}
  }

  // ---- Toast ----
  function showToast(msg, anchorEl) {
    const toast = $('appToast');
    if (!toast) return;
    toast.textContent = msg;
    if (anchorEl && anchorEl.getBoundingClientRect) {
      const r = anchorEl.getBoundingClientRect();
      const top = Math.max(12, Math.min(window.innerHeight - 54, r.bottom + 8));
      const left = Math.max(80, Math.min(window.innerWidth - 80, r.left + r.width / 2));
      toast.style.top = top + 'px';
      toast.style.left = left + 'px';
    } else {
      toast.style.top = '18px';
      toast.style.left = '50%';
    }
    try {
      if (toast.matches(':popover-open')) toast.hidePopover();
      toast.showPopover();
    } catch {
      toast.hidden = false;
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      try { toast.hidePopover(); } catch { toast.hidden = true; }
    }, 2200);
  }

  async function copyText(text, okMsg, anchorEl) {
    try {
      await copyWithFallback(text);
      showToast(okMsg || t('copiedUrl'), anchorEl);
      return true;
    } catch {}
    const row = $('copyFallbackRow');
    const inp = $('copyFallbackInput');
    const lbl = $('copyFallbackLabel');
    if (row && inp && lbl) {
      lbl.textContent = t('copyFallback');
      inp.value = text;
      row.hidden = false;
      inp.focus();
      inp.select();
    }
    showToast(t('copyFallback'), anchorEl);
    return false;
  }

  // ---- Persistence ----
  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch {}
  }

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          prefs = { ...prefs, ...parsed };
        }
      }
    } catch {}
    document.documentElement.dataset.theme = prefs.theme || 'warm';
    applyBgTheme(prefs.bgTheme || 'warm', prefs.bgCustom || '#f4f1e8');
    const st = $('soundToggle'); if (st) st.checked = !!prefs.sound;
    const ct = $('coordsToggle'); if (ct) ct.checked = !!prefs.coords;
    const th = $('themeSelect'); if (th) th.value = prefs.theme || 'warm';
    const ep = $('evalProfileSelect'); if (ep) ep.value = prefs.evalProfile || 'fast';
  }

  function saveGame() {
    if (mode !== 'ai' && mode !== 'local') return;
    try {
      const payload = {
        mode,
        humanSide,
        flipped,
        isCustomEndgame,
        startCode: state.startCode,
        rules: state.rules,
        moves: state.history.map(h => h.notation)
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {}
  }

  function loadGame() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!d || !d.startCode) return false;
      const base = E.decodePosition(d.startCode);
      if (!base) return false;
      if (Array.isArray(d.moves)) {
        for (const mv of d.moves) {
          if (!E.applyMove(base, mv)) break;
        }
      }
      state = base;
      mode = d.mode === 'local' ? 'local' : 'ai';
      humanSide = d.humanSide === 'b' ? 'b' : 'w';
      flipped = !!d.flipped;
      isCustomEndgame = !!d.isCustomEndgame;
      prefs.jump = state.rules.jump;
      prefs.win = state.rules.win;
      return true;
    } catch { return false; }
  }

  // ---- Coordinate Projection (121 holes -> SVG 500x540) ----
  const CX = 250;
  const CY = 270;
  const SCALE = 33.5;

  function cellXY(idx) {
    const c = E.CELLS[idx];
    const sign = flipped ? -1 : 1;
    return {
      x: CX + sign * c.x * SCALE,
      y: CY + sign * c.y * SCALE
    };
  }

  function getDisplayState() {
    if (mode === 'setup' && setupBoard) {
      return { board: setupBoard, turn: setupTurn, rules: setupRules, history: [], status: { over: false } };
    }
    if (mode === 'study' && studyGame) {
      const base = studyGame.setup ? E.decodePosition(studyGame.setup) : E.createState({ rules: studyGame.rules });
      for (let i = 0; i < studyPly && i < studyGame.moves.length; i++) {
        E.applyMove(base, studyGame.moves[i]);
      }
      return base;
    }
    if (viewPly !== null && viewPly < state.history.length) {
      return E.stateAtPly(state, viewPly);
    }
    return state;
  }

  // ---- SVG Board Rendering ----
  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function renderBoard() {
    const svg = $('boardSvg');
    if (!svg) return;
    const disp = getDisplayState();
    svg.innerHTML = '';

    // Defs: marble gradients & arrow marker
    const defs = svgEl('defs');
    const rgRed = svgEl('radialGradient', { id: 'gradRed', cx: '35%', cy: '30%', r: '68%' });
    rgRed.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#ef8b7e' }));
    rgRed.appendChild(svgEl('stop', { offset: '55%', 'stop-color': '#b83a2d' }));
    rgRed.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#6e1c14' }));
    defs.appendChild(rgRed);

    const rgGreen = svgEl('radialGradient', { id: 'gradGreen', cx: '35%', cy: '30%', r: '68%' });
    rgGreen.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#6fb096' }));
    rgGreen.appendChild(svgEl('stop', { offset: '55%', 'stop-color': '#2f5d4b' }));
    rgGreen.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#163327' }));
    defs.appendChild(rgGreen);

    const marker = svgEl('marker', {
      id: 'evalArrowHead', viewBox: '0 0 10 10', refX: '7', refY: '5',
      markerWidth: '5', markerHeight: '5', orient: 'auto-start-reverse'
    });
    marker.appendChild(svgEl('path', { d: 'M 0 1.5 L 8.5 5 L 0 8.5 z', fill: '#38574a' }));
    defs.appendChild(marker);
    svg.appendChild(defs);

    // 1. Hexagram star silhouette (two overlapping equilateral triangles)
    const R = SCALE * 8.65;
    const upPts = [
      [CX, CY - R],
      [CX - R * 0.8660254, CY + R * 0.5],
      [CX + R * 0.8660254, CY + R * 0.5]
    ].map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
    const dnPts = [
      [CX, CY + R],
      [CX - R * 0.8660254, CY - R * 0.5],
      [CX + R * 0.8660254, CY - R * 0.5]
    ].map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');

    svg.appendChild(svgEl('polygon', { points: upPts, fill: 'var(--board-star)', stroke: 'var(--board-stroke)', 'stroke-width': '2.2', 'stroke-linejoin': 'round' }));
    svg.appendChild(svgEl('polygon', { points: dnPts, fill: 'var(--board-star)', stroke: 'var(--board-stroke)', 'stroke-width': '2.2', 'stroke-linejoin': 'round' }));

    // Highlight Top & Bottom Home Triangles
    const tipTopY = CY - R;
    const baseTopY = CY - R * 0.5;
    const halfBase = R * 0.2887; // R / (2*sqrt(3))
    const topTriPts = `${CX},${tipTopY.toFixed(1)} ${(CX - halfBase).toFixed(1)},${baseTopY.toFixed(1)} ${(CX + halfBase).toFixed(1)},${baseTopY.toFixed(1)}`;
    const botTriPts = `${CX},${(CY + R).toFixed(1)} ${(CX - halfBase).toFixed(1)},${(CY + R * 0.5).toFixed(1)} ${(CX + halfBase).toFixed(1)},${(CY + R * 0.5).toFixed(1)}`;
    svg.appendChild(svgEl('polygon', { points: topTriPts, fill: flipped ? 'var(--zone-red)' : 'var(--zone-green)' }));
    svg.appendChild(svgEl('polygon', { points: botTriPts, fill: flipped ? 'var(--zone-green)' : 'var(--zone-red)' }));

    // Subtle grid lines connecting adjacent holes
    const gridGroup = svgEl('g', { stroke: 'var(--board-stroke)', 'stroke-width': '0.9', opacity: '0.45' });
    for (let i = 0; i < E.NUM_CELLS; i++) {
      const p1 = cellXY(i);
      const nb = E.NEIGHBORS[i];
      for (let d = 0; d < 6; d++) {
        const j = nb[d];
        if (j > i) {
          const p2 = cellXY(j);
          gridGroup.appendChild(svgEl('line', { x1: p1.x.toFixed(1), y1: p1.y.toFixed(1), x2: p2.x.toFixed(1), y2: p2.y.toFixed(1) }));
        }
      }
    }
    svg.appendChild(gridGroup);

    // Last move path highlight
    const lastRec = disp.history && disp.history.length ? disp.history[disp.history.length - 1] : null;
    if (lastRec && lastRec.path && lastRec.path.length >= 2) {
      const lastGrp = svgEl('g', { opacity: '0.72' });
      for (let i = 0; i < lastRec.path.length - 1; i++) {
        const a = cellXY(lastRec.path[i]);
        const b = cellXY(lastRec.path[i + 1]);
        lastGrp.appendChild(svgEl('line', {
          x1: a.x.toFixed(1), y1: a.y.toFixed(1),
          x2: b.x.toFixed(1), y2: b.y.toFixed(1),
          stroke: lastRec.side === 'w' ? '#c84b3c' : '#2f5d4b',
          'stroke-width': '3', 'stroke-dasharray': '5 4', 'stroke-linecap': 'round'
        }));
      }
      svg.appendChild(lastGrp);
    }

    // Legal destination map for quick lookup
    const destMap = new Map();
    for (const m of legalForSelected) destMap.set(m.to, m);

    // 2. Render 121 holes & marbles
    const holeR = 11.4;
    const marbleR = 12.6;

    for (let i = 0; i < E.NUM_CELLS; i++) {
      const { x, y } = cellXY(i);
      const val = disp.board[i];
      const isSel = i === selectedCell;
      const moveToHere = destMap.get(i);
      const isLastEnd = lastRec && (lastRec.from === i || lastRec.to === i);

      const g = svgEl('g', { 'data-cell': String(i), style: 'cursor:pointer' });

      // Enlarged transparent touch/click hit area for easier mobile tapping
      g.appendChild(svgEl('circle', {
        cx: x.toFixed(1), cy: y.toFixed(1), r: '15.5',
        fill: 'transparent'
      }));

      // Base hole
      g.appendChild(svgEl('circle', {
        cx: x.toFixed(1), cy: y.toFixed(1), r: String(holeR),
        fill: 'var(--hole-fill)',
        stroke: isLastEnd ? (lastRec.side === 'w' ? '#c84b3c' : '#2f5d4b') : 'var(--hole-stroke)',
        'stroke-width': isLastEnd ? '2.2' : '1.2'
      }));

      // Optional coordinate label
      if (prefs.coords && val === E.EMPTY) {
        const txt = svgEl('text', {
          x: x.toFixed(1), y: (y + 3).toFixed(1),
          'text-anchor': 'middle', 'font-size': '7.2', fill: 'var(--muted)',
          'pointer-events': 'none'
        });
        txt.textContent = E.CELLS[i].label;
        g.appendChild(txt);
      }

      // Marble (skip rendering static marble on animating destination)
      if (val !== E.EMPTY && !(animating && animMarble && animMarble.destIdx === i)) {
        if (isSel) {
          g.appendChild(svgEl('circle', {
            cx: x.toFixed(1), cy: y.toFixed(1), r: String(marbleR + 3.4),
            fill: 'none', stroke: '#d48b1c', 'stroke-width': '2.8'
          }));
        }
        // Subtle drop shadow
        g.appendChild(svgEl('circle', {
          cx: (x + 1.2).toFixed(1), cy: (y + 2.0).toFixed(1), r: String(marbleR),
          fill: 'rgba(0,0,0,0.18)', 'pointer-events': 'none'
        }));
        g.appendChild(svgEl('circle', {
          cx: x.toFixed(1), cy: y.toFixed(1), r: String(isSel ? marbleR + 1.0 : marbleR),
          fill: val === E.RED ? 'url(#gradRed)' : 'url(#gradGreen)',
          stroke: val === E.RED ? '#6e1c14' : '#163327',
          'stroke-width': '0.9'
        }));
        // Gloss highlight
        g.appendChild(svgEl('circle', {
          cx: (x - 3.6).toFixed(1), cy: (y - 3.8).toFixed(1), r: '3.2',
          fill: 'rgba(255,255,255,0.42)', 'pointer-events': 'none'
        }));
      }

      // Legal move indicator
      if (moveToHere) {
        const isHov = hoveredDest === i;
        g.appendChild(svgEl('circle', {
          cx: x.toFixed(1), cy: y.toFixed(1),
          r: moveToHere.isJump ? (isHov ? '8.5' : '6.8') : (isHov ? '7.2' : '5.2'),
          fill: moveToHere.isJump ? '#38574a' : 'rgba(56,87,74,0.35)',
          stroke: '#ffffff', 'stroke-width': '1.6'
        }));
        if (moveToHere.path.length >= 3) {
          const hops = moveToHere.path.length - 1;
          const badge = svgEl('text', {
            x: x.toFixed(1), y: (y + 3).toFixed(1),
            'text-anchor': 'middle', 'font-size': '8.5', 'font-weight': '700',
            fill: '#ffffff', 'pointer-events': 'none'
          });
          badge.textContent = String(hops);
          g.appendChild(badge);
        }
      }

      // Pointer handlers
      g.addEventListener('click', () => onCellClick(i));
      if (moveToHere) {
        g.addEventListener('mouseenter', () => {
          if (hoveredDest !== i) {
            hoveredDest = i;
            renderBoard();
          }
        });
        g.addEventListener('mouseleave', () => {
          if (hoveredDest === i) {
            hoveredDest = -1;
            renderBoard();
          }
        });
      }
      svg.appendChild(g);
    }

    // 3. Hovered jump-chain preview path
    if (hoveredDest >= 0 && destMap.has(hoveredDest)) {
      const m = destMap.get(hoveredDest);
      const grp = svgEl('g', { 'pointer-events': 'none' });
      for (let k = 0; k < m.path.length - 1; k++) {
        const a = cellXY(m.path[k]);
        const b = cellXY(m.path[k + 1]);
        grp.appendChild(svgEl('line', {
          x1: a.x.toFixed(1), y1: a.y.toFixed(1),
          x2: b.x.toFixed(1), y2: b.y.toFixed(1),
          stroke: '#d48b1c', 'stroke-width': '3.5',
          'stroke-linecap': 'round', 'stroke-dasharray': '6 4'
        }));
      }
      for (let k = 1; k < m.path.length - 1; k++) {
        const p = cellXY(m.path[k]);
        grp.appendChild(svgEl('circle', {
          cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: '7.5',
          fill: '#d48b1c', stroke: '#fff', 'stroke-width': '1.5'
        }));
        const num = svgEl('text', {
          x: p.x.toFixed(1), y: (p.y + 3).toFixed(1),
          'text-anchor': 'middle', 'font-size': '8.5', 'font-weight': '700', fill: '#fff'
        });
        num.textContent = String(k);
        grp.appendChild(num);
      }
      svg.appendChild(grp);
    }

    // 4. Evaluation top-3 arrows & win% tags
    if (evalActive && !(mode === 'study' && studyGuess) && evalResult && evalResult.bestMoves && evalResult.bestMoves.length) {
      const eGrp = svgEl('g', { 'pointer-events': 'none' });
      const colors = ['#38574a', '#5a7f6f', '#89a598'];
      evalResult.bestMoves.forEach((bm, idx) => {
        const col = colors[idx] || '#89a598';
        const pts = bm.path && bm.path.length >= 2 ? bm.path : [bm.from, bm.to];
        for (let k = 0; k < pts.length - 1; k++) {
          const a = cellXY(pts[k]);
          const b = cellXY(pts[k + 1]);
          eGrp.appendChild(svgEl('line', {
            x1: a.x.toFixed(1), y1: a.y.toFixed(1),
            x2: b.x.toFixed(1), y2: b.y.toFixed(1),
            stroke: col, 'stroke-width': idx === 0 ? '4.2' : '2.8',
            opacity: idx === 0 ? '0.9' : '0.62',
            'stroke-linecap': 'round',
            'marker-end': k === pts.length - 2 ? 'url(#evalArrowHead)' : ''
          }));
        }
        const dest = cellXY(bm.to);
        eGrp.appendChild(svgEl('rect', {
          x: (dest.x - 20).toFixed(1), y: (dest.y - 24).toFixed(1),
          width: '40', height: '16', rx: '8',
          fill: col, opacity: '0.94'
        }));
        const lbl = svgEl('text', {
          x: dest.x.toFixed(1), y: (dest.y - 13).toFixed(1),
          'text-anchor': 'middle', 'font-size': '9', 'font-weight': '700', fill: '#fff'
        });
        lbl.textContent = Math.round(bm.winPct) + '%';
        eGrp.appendChild(lbl);
      });
      svg.appendChild(eGrp);
    }

    // 5. Active animating marble overlay
    if (animating && animMarble) {
      const ag = svgEl('g', { 'pointer-events': 'none' });
      ag.appendChild(svgEl('circle', {
        cx: (animMarble.x + 2).toFixed(1), cy: (animMarble.y + 4).toFixed(1), r: String(marbleR),
        fill: 'rgba(0,0,0,0.22)'
      }));
      ag.appendChild(svgEl('circle', {
        cx: animMarble.x.toFixed(1), cy: animMarble.y.toFixed(1), r: String(marbleR + 1.2),
        fill: animMarble.side === 'w' ? 'url(#gradRed)' : 'url(#gradGreen)',
        stroke: animMarble.side === 'w' ? '#6e1c14' : '#163327', 'stroke-width': '1'
      }));
      ag.appendChild(svgEl('circle', {
        cx: (animMarble.x - 3.6).toFixed(1), cy: (animMarble.y - 3.8).toFixed(1), r: '3.2',
        fill: 'rgba(255,255,255,0.48)'
      }));
      svg.appendChild(ag);
    }
  }

  // ---- Smooth Segment-by-Segment Hop Animation ----
  function animateMovePath(rec, onDone) {
    if (!rec || !rec.path || rec.path.length < 2 || typeof requestAnimationFrame === 'undefined') {
      playClickSound(560);
      if (onDone) onDone();
      return;
    }
    animating = true;
    const path = rec.path;
    const segMs = path.length > 3 ? 115 : 145;
    let segIdx = 0;
    let segStart = performance.now();

    function frame(now) {
      if (!animating) { if (onDone) onDone(); return; }
      const elapsed = now - segStart;
      const p = Math.min(1, elapsed / segMs);
      const a = cellXY(path[segIdx]);
      const b = cellXY(path[segIdx + 1]);
      // Smooth ease + parabolic hop lift
      const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      const lift = Math.sin(Math.PI * p) * (rec.isJump ? 14 : 5);
      animMarble = {
        side: rec.side,
        destIdx: rec.to,
        x: a.x + (b.x - a.x) * ease,
        y: a.y + (b.y - a.y) * ease - lift
      };
      renderBoard();
      if (p < 1) {
        requestAnimationFrame(frame);
      } else {
        playClickSound(520 + segIdx * 45);
        segIdx++;
        if (segIdx < path.length - 1) {
          segStart = now;
          requestAnimationFrame(frame);
        } else {
          animating = false;
          animMarble = null;
          renderBoard();
          if (onDone) onDone();
        }
      }
    }
    requestAnimationFrame(frame);
  }

  // ---- Move Execution & AI ----
  function canHumanMoveNow() {
    if (animating || aiThinking) return false;
    if (mode === 'spectator') return false;
    if (mode === 'setup') return true;
    if (mode === 'study') return studyGuess;
    const disp = getDisplayState();
    if (disp.status.over) return false;
    if (mode === 'ai') return disp.turn === humanSide;
    if (mode === 'local') return true;
    if (mode === 'pvp') return pvpConnected && disp.turn === humanSide;
    return false;
  }

  function onCellClick(idx) {
    if (animating) return;

    // Endgame setup brush
    if (mode === 'setup') {
      const cur = setupBoard[idx];
      if (cur === setupBrush) {
        setupBoard[idx] = E.EMPTY;
      } else if (setupBrush === E.EMPTY) {
        setupBoard[idx] = E.EMPTY;
      } else {
        const counts = E.countPieces(setupBoard);
        const sideCnt = setupBrush === E.RED ? counts.red : counts.green;
        if (cur !== setupBrush && sideCnt >= 10) {
          showToast(t('setupMax10'));
          return;
        }
        setupBoard[idx] = setupBrush;
      }
      playClickSound(480);
      renderAll();
      return;
    }

    if (!canHumanMoveNow()) return;

    const disp = getDisplayState();
    const sNum = E.sideNum(disp.turn);

    // Check if clicking a legal destination for currently selected marble
    const destMove = legalForSelected.find(m => m.to === idx);
    if (selectedCell >= 0 && destMove) {
      if (mode === 'study' && studyGuess) {
        handleStudyGuess(destMove);
        return;
      }
      executeHumanMove(destMove);
      return;
    }

    // Otherwise select own marble
    if (disp.board[idx] === sNum) {
      if (selectedCell === idx) {
        selectedCell = -1;
        legalForSelected = [];
        hoveredDest = -1;
      } else {
        selectedCell = idx;
        legalForSelected = E.generateMovesForPiece(disp.board, idx, disp.rules);
        hoveredDest = -1;
      }
      if (evalActive) runEvaluation();
      renderBoard();
    } else {
      selectedCell = -1;
      legalForSelected = [];
      hoveredDest = -1;
      renderBoard();
    }
  }

  function executeHumanMove(move) {
    // If inspecting a historical ply, branch from that ply
    if (viewPly !== null && viewPly < state.history.length) {
      state = E.stateAtPly(state, viewPly);
      viewPly = null;
    }
    const rec = E.applyMove(state, move);
    if (!rec) return;
    selectedCell = -1;
    legalForSelected = [];
    hoveredDest = -1;
    evalResult = null;
    saveGame();

    if (mode === 'pvp' && pvpSession) {
      pvpSession.send({ type: 'move', path: rec.path, ply: state.ply });
      broadcastToSpectators();
    }

    if (mode === 'local' && pvpLocalOrient === 'flip' && !state.status.over) {
      flipped = state.turn === 'b';
    }

    renderAll();
    animateMovePath(rec, () => {
      renderAll();
      if (evalActive && !state.status.over) runEvaluation();
      if (mode === 'ai' && !state.status.over && state.turn !== humanSide) {
        scheduleAiMove();
      }
    });
  }

  function scheduleAiMove() {
    clearTimeout(aiTimer);
    if (mode !== 'ai' || state.status.over || state.turn === humanSide) return;
    aiThinking = true;
    renderStatus();
    const scheduledGame = state;
    const timer = aiTimer = setTimeout(() => {
      if (aiTimer !== timer || state !== scheduledGame || mode !== 'ai' || state.turn === humanSide) return;
      aiThinking = false;
      if (mode !== 'ai' || state.status.over || state.turn === humanSide) {
        renderStatus();
        return;
      }
      const m = AI.chooseMove(state, prefs.level);
      if (!m) { renderAll(); return; }
      const rec = E.applyMove(state, m);
      evalResult = null;
      saveGame();
      renderAll();
      animateMovePath(rec, () => {
        renderAll();
        if (evalActive && !state.status.over) runEvaluation();
      });
    }, 80);
  }

  function cancelAi() {
    clearTimeout(aiTimer);
    aiThinking = false;
  }

  // ---- Evaluation ("◎ Evaluate") ----
  function canUseEvalNow() {
    if (mode === 'pvp') return BoardPvP.canUseAssist(pvpRules, humanSide);
    if (mode === 'local') return BoardPvP.canUseAssist(pvpRules, getDisplayState().turn);
    return true;
  }

  function runEvaluation() {
    if (!evalActive || (mode === 'study' && studyGuess) || !canUseEvalNow()) {
      evalResult = null;
      renderBoard();
      renderStatus();
      updateEvalBar();
      return;
    }
    const disp = getDisplayState();
    if (disp.status.over) {
      evalResult = null;
      renderBoard();
      return;
    }
    // Against Lv.6, PvP, Study, or Endgame: objective strongest win rate (oppLevel=6).
    // Solo vs AI: reflect actual opponent difficulty (`opponentLevel = prefs.level`).
    const oppLv = mode === 'ai' ? prefs.level : 6;
    const selfLv = mode === 'ai' ? evalSelfLv : 6;
    const baseOpts = (mode === 'pvp' || mode === 'local')
      ? BoardPvP.assistCapToEvalOptions(pvpRules.assistCap)
      : { profile: prefs.evalProfile || 'fast' };
    evalResult = AI.evaluatePosition(disp, {
      ...baseOpts,
      opponentLevel: oppLv,
      selfLevel: selfLv,
      filterFrom: selectedCell >= 0 ? selectedCell : -1
    });
    renderBoard();
    renderStatus();
  }

  // ---- Study Mode ----
  function openStudyLibrary() {
    renderStudyList();
    $('studyDialog').showModal();
  }

  let studyCatFilter = 'all';
  function renderStudyList() {
    const catsEl = $('studyCats');
    const listEl = $('studyList');
    const q = ($('studySearch')?.value || '').trim().toLowerCase();

    catsEl.innerHTML = '';
    for (const c of Classics.CATEGORIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn';
      btn.setAttribute('aria-pressed', String(studyCatFilter === c.id));
      btn.textContent = t(c.labelKey);
      btn.addEventListener('click', () => {
        studyCatFilter = c.id;
        renderStudyList();
      });
      catsEl.appendChild(btn);
    }
    const mb = document.createElement('button');
    mb.type = 'button';
    mb.className = 'seg-btn';
    mb.setAttribute('aria-pressed', String(studyCatFilter === 'mistakes'));
    mb.textContent = t('cat_mistakes');
    mb.addEventListener('click', () => { studyCatFilter = 'mistakes'; renderStudyList(); });
    catsEl.appendChild(mb);

    listEl.innerHTML = '';
    if (studyCatFilter === 'mistakes') {
      const mistakes = loadMistakes();
      if (!mistakes.length) {
        const empty = document.createElement('p');
        empty.className = 'muted';
        empty.textContent = t('mistakesEmpty');
        listEl.appendChild(empty);
        return;
      }
      for (const m of mistakes) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'menu-item';
        const st = document.createElement('strong');
        st.textContent = m.title;
        const sp = document.createElement('span');
        sp.textContent = m.desc || '';
        btn.appendChild(st);
        btn.appendChild(sp);
        btn.addEventListener('click', () => {
          $('studyDialog').close();
          if (m.gameId) {
            const g = Classics.GAMES.find(x => x.id === m.gameId);
            if (g) { enterStudyGame(g, m.ply || 0); return; }
          }
          if (m.code) {
            const parsed = E.decodePosition(m.code);
            if (parsed) {
              mode = 'ai';
              state = parsed;
              viewPly = null;
              humanSide = state.turn;
              renderAll();
            }
          }
        });
        listEl.appendChild(btn);
      }
      return;
    }
    const filtered = Classics.GAMES.filter(g => {
      if (studyCatFilter !== 'all' && g.cat !== studyCatFilter) return false;
      if (!q) return true;
      const title = Classics.localized(g.title, lang).toLowerCase();
      const note = Classics.localized(g.note, lang).toLowerCase();
      return title.includes(q) || note.includes(q) || g.id.includes(q);
    });

    for (const g of filtered) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-item';
      const st = document.createElement('strong');
      st.textContent = Classics.localized(g.title, lang);
      const sp = document.createElement('span');
      sp.textContent = Classics.localized(g.note, lang);
      btn.appendChild(st);
      btn.appendChild(sp);
      btn.addEventListener('click', () => {
        $('studyDialog').close();
        enterStudyGame(g);
      });
      listEl.appendChild(btn);
    }
  }

  function enterStudyGame(g, startPly = 0) {
    cancelAi();
    stopStudyAuto();
    mode = 'study';
    studyGame = g;
    studyPly = Math.max(0, Math.min(g.moves.length, startPly));
    studyGuess = false;
    selectedCell = -1;
    legalForSelected = [];
    evalResult = null;
    $('studyGuessBtn').setAttribute('aria-pressed', 'false');
    $('studyStatus').textContent = '';
    renderAll();
    if (evalActive) runEvaluation();
  }

  function stopStudyAuto() {
    clearTimeout(studyAutoTimer);
    studyAutoTimer = null;
    const pb = $('studyPlayBtn');
    if (pb) pb.setAttribute('aria-pressed', 'false');
  }

  function stepStudyForward(onDone) {
    if (!studyGame || studyPly >= studyGame.moves.length) {
      if (onDone) onDone(false);
      return;
    }
    const prevState = getDisplayState();
    const rec = E.applyMove(prevState, studyGame.moves[studyPly]);
    studyPly++;
    selectedCell = -1;
    legalForSelected = [];
    evalResult = null;
    renderAll();
    if (rec) {
      animateMovePath(rec, () => {
        renderAll();
        if (evalActive) runEvaluation();
        if (onDone) onDone(true);
      });
    } else {
      if (evalActive) runEvaluation();
      if (onDone) onDone(true);
    }
  }

  function handleStudyGuess(move) {
    if (!studyGame || studyPly >= studyGame.moves.length) return;
    const expected = studyGame.moves[studyPly];
    const actual = E.formatMove(move);
    if (actual === expected || (move.to === E.LABEL_TO_IDX.get(expected.split('-').pop()))) {
      $('studyStatus').textContent = t('studyGuessRight', { move: expected });
      studyPly++;
      selectedCell = -1;
      legalForSelected = [];
      playClickSound(640);
      renderAll();
      if (evalActive) runEvaluation();
      return;
    }
    let isGoodAlt = false;
    try {
      const baseExp = getDisplayState();
      const baseAlt = getDisplayState();
      if (E.applyMove(baseExp, expected) && E.applyMove(baseAlt, move)) {
        const evExp = AI.evaluatePosition(baseExp, { profile: 'fast', opponentLevel: 6 });
        const evAlt = AI.evaluatePosition(baseAlt, { profile: 'fast', opponentLevel: 6 });
        if (evExp && evAlt && Math.abs((Number(evExp.winPct) || 50) - (Number(evAlt.winPct) || 50)) <= 3) isGoodAlt = true;
      }
    } catch {}
    if (isGoodAlt) {
      $('studyStatus').textContent = t('studyGuessGood').replace('{move}', expected);
      studyPly++;
      selectedCell = -1;
      legalForSelected = [];
      playClickSound(600);
      renderAll();
      if (evalActive) runEvaluation();
      return;
    }
    saveMistake({
      id: `study_${studyGame.id}_${studyPly}`,
      gameId: studyGame.id,
      ply: studyPly,
      title: `${Classics.localized(studyGame.title, lang)} · #${studyPly + 1}`,
      desc: t('studyGuessWrong', { got: actual })
    });
    $('studyStatus').textContent = t('studyGuessWrong', { got: actual });
    playClickSound(280);
  }

  function renderStudyPanel() {
    if (mode !== 'study' || !studyGame) return;
    $('studyTitle').textContent = Classics.localized(studyGame.title, lang);
    const noteEl = $('studyNote');
    const noteTxt = Classics.localized(studyGame.note, lang);
    noteEl.textContent = studyGuess && studyPly < studyGame.moves.length ? '' : noteTxt;
    noteEl.hidden = !noteTxt;

    const listEl = $('studyMoves');
    listEl.innerHTML = '';
    const startChip = document.createElement('button');
    startChip.type = 'button';
    startChip.className = 'move-chip' + (studyPly === 0 ? ' active' : '');
    startChip.textContent = t('studyStartChip');
    startChip.addEventListener('click', () => { stopStudyAuto(); studyPly = 0; selectedCell = -1; legalForSelected = []; renderAll(); if (evalActive) runEvaluation(); });
    listEl.appendChild(startChip);

    studyGame.moves.forEach((mv, idx) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'move-chip' + (studyPly === idx + 1 ? ' active' : '');
      chip.textContent = `${idx + 1}. ${studyGuess && idx >= studyPly ? '?' : mv}`;
      chip.addEventListener('click', () => {
        stopStudyAuto();
        studyPly = idx + 1;
        selectedCell = -1;
        legalForSelected = [];
        renderAll();
        if (evalActive) runEvaluation();
      });
      listEl.appendChild(chip);
    });
    const activeChip = listEl.querySelector('.active');
    if (activeChip && activeChip.scrollIntoView) activeChip.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }

  // ---- Endgame Setup Mode ----
  function enterSetupMode(fromState = null) {
    cancelAi();
    stopStudyAuto();
    prevStateBeforeSetup = E.cloneState(state);
    const basePos = fromState || getDisplayState();
    setupBoard = new Uint8Array(basePos.board);
    setupTurn = basePos.turn;
    setupRules = { ...basePos.rules };
    setupBrush = E.RED;
    mode = 'setup';
    selectedCell = -1;
    legalForSelected = [];
    evalActive = false;
    evalResult = null;
    renderAll();
  }

  function renderSetupControls() {
    if (mode !== 'setup') return;
    const bTxt = setupBrush === E.RED ? t('setupBrushRed') : (setupBrush === E.GREEN ? t('setupBrushGreen') : t('setupBrushErase'));
    $('setupBrushBtn').textContent = bTxt;
    $('setupTurnBtn').textContent = setupTurn === 'w' ? t('redFirst') : t('greenFirst');
    $('setupJumpBtn').textContent = setupRules.jump === 'fast' ? t('ruleJumpFast') : t('ruleJumpStd');
    $('setupWinBtn').textContent = setupRules.win === 'strict' ? t('ruleWinStrict') : t('ruleWinAnti');
  }

  // ---- Render UI Chrome ----
  function renderStatus() {
    const disp = getDisplayState();
    const badge = $('modeBadge');
    const stText = $('statusText');
    const meta = $('statusMeta');
    const ruleTag = $('ruleTag');

    badge.className = 'mode-badge';
    if (mode === 'setup') {
      badge.textContent = t('setupBanner');
      badge.classList.add('is-endgame');
    } else if (mode === 'study') {
      badge.textContent = t('studyBadge');
      badge.classList.add('is-study');
    } else if (mode === 'pvp') {
      badge.textContent = t('pvpBadge');
      badge.classList.add('is-pvp');
    } else if (mode === 'spectator') {
      badge.textContent = t('spectatorBadge');
      badge.classList.add('is-pvp');
    } else if (mode === 'local') {
      badge.textContent = t('localBadge');
      badge.classList.add('is-pvp');
    } else if (isCustomEndgame) {
      badge.textContent = t('endgameBadge');
      badge.classList.add('is-endgame');
    } else {
      badge.textContent = t('soloBadge');
    }

    const r = disp.rules || state.rules;
    ruleTag.textContent = (r.jump === 'fast' ? t('ruleJumpFast') : t('ruleJumpStd')) + ' · ' +
                          (r.win === 'strict' ? t('ruleWinStrict') : t('ruleWinAnti'));

    if (mode === 'setup') {
      const c = E.countPieces(setupBoard);
      stText.textContent = t('setupCountStatus', { red: c.red, green: c.green });
      meta.textContent = '';
    } else if (aiThinking) {
      stText.textContent = t('aiThinking');
    } else if (pvpDisconnectReason) {
      stText.textContent = t('pvpEnd_' + pvpDisconnectReason);
    } else if (disp.status.over) {
      if (disp.status.winner === 'draw') stText.textContent = t('statusDraw');
      else if (disp.status.winner === 'w') stText.textContent = t('statusRedWins');
      else stText.textContent = t('statusGreenWins');
    } else {
      stText.textContent = disp.turn === 'w' ? t('turnRed') : t('turnGreen');
    }

    if (mode !== 'setup') {
      const pr = E.progressStats(disp.board, 'w');
      const pg = E.progressStats(disp.board, 'b');
      let mStr = `${pr.inTarget}/10 · ${pg.inTarget}/10`;
      if (evalActive && evalResult) {
        mStr = `${t('evalWinRate')} ${Math.round(evalResult.winPct)}% · ` + mStr;
      }
      meta.textContent = mStr;
    }

    // Resume AI pill (when viewing historical ply or paused)
    const resumeBtn = $('resumeAiBtn');
    if (resumeBtn) {
      resumeBtn.hidden = !(mode === 'ai' && !disp.status.over && !aiThinking && (viewPly !== null || disp.turn !== humanSide));
    }
    const backStudyBtn = $('backToStudyBtn');
    if (backStudyBtn) {
      backStudyBtn.hidden = !(studyReturnSnapshot && mode !== 'study');
    }

    // Level select visibility
    $('levelSelect').hidden = mode !== 'ai';
    $('localOrientSelect').hidden = mode !== 'local';
    $('pvpRoomBadge').hidden = !(mode === 'pvp' || mode === 'spectator');
    $('pvpRulesBtn').hidden = mode !== 'pvp';
    if (mode === 'pvp' || mode === 'spectator') {
      $('pvpRoomBadge').textContent = `#${pvpRoomCode}` + (pvpSpectatorCount > 0 ? ` 👁${pvpSpectatorCount}` : '');
    }

    // Mode bars
    $('playBar').hidden = mode === 'setup' || mode === 'study';
    $('setupBar').hidden = mode !== 'setup';
    $('studyBar').hidden = mode !== 'study';
    $('moveLog').hidden = mode === 'setup' || mode === 'study';

    // Eval buttons
    $('evalBtn').setAttribute('aria-pressed', String(evalActive));
    $('studyEvalBtn').setAttribute('aria-pressed', String(evalActive));
    $('evalBtn').disabled = !canUseEvalNow();
    $('evalSelfSelect').hidden = mode !== 'ai' || !evalActive;

    // Undo / Redo / Swap availability
    $('undoBtn').disabled = mode === 'spectator' || state.history.length === 0 || (mode === 'pvp' && pvpRules.undo === 'none');
    $('redoBtn').disabled = mode === 'spectator' || mode === 'pvp' || state.redoStack.length === 0;
    $('swapBtn').disabled = mode === 'pvp' || mode === 'spectator';
  }

  function renderMoveLog() {
    const el = $('moveLog');
    if (!el || mode === 'setup' || mode === 'study') return;
    el.innerHTML = '';
    if (!state.history.length) {
      const sp = document.createElement('span');
      sp.className = 'muted';
      sp.textContent = t('moveLogEmpty');
      el.appendChild(sp);
      return;
    }
    const curPly = viewPly === null ? state.history.length : viewPly;
    state.history.forEach((rec, idx) => {
      const plyNum = idx + 1;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'move-chip' + (curPly === plyNum ? ' active' : '');
      const sideMark = rec.side === 'w' ? '●' : '○';
      chip.textContent = `${plyNum}. ${sideMark} ${rec.notation}`;
      chip.addEventListener('click', () => {
        if (mode === 'pvp' || mode === 'spectator') return;
        viewPly = plyNum === state.history.length ? null : plyNum;
        selectedCell = -1;
        legalForSelected = [];
        renderAll();
        if (evalActive) runEvaluation();
      });
      el.appendChild(chip);
    });
    const act = el.querySelector('.active');
    if (act && act.scrollIntoView) act.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }

  function updateEvalBar() {
    const bar = $('evalBar');
    const fill = $('evalBarFill');
    if (!bar || !fill) return;
    const hideForGuess = mode === 'study' && studyGuess;
    if (!evalActive || hideForGuess || !evalResult || mode === 'setup') {
      bar.hidden = true;
      return;
    }
    const disp = getDisplayState();
    const rawPct = Math.max(2, Math.min(98, Number(evalResult.winPct) || 50));
    const redPct = disp.turn === 'w' ? rawPct : (100 - rawPct);
    bar.hidden = false;
    if (window.innerWidth < 900 || window.innerHeight < 580) {
      fill.style.width = redPct.toFixed(1) + '%';
      fill.style.height = '100%';
    } else {
      fill.style.height = redPct.toFixed(1) + '%';
      fill.style.width = '100%';
    }
  }

  function renderAll() {
    renderBoard();
    renderStatus();
    renderMoveLog();
    renderSetupControls();
    renderStudyPanel();
    updateEvalBar();
    const revStrip = $('reviewStrip');
    if (revStrip) {
      const canRev = (mode === 'ai' || mode === 'local') && state.status.over && state.history.length >= 2;
      revStrip.hidden = !canRev;
      if (!canRev && $('reviewResults')) $('reviewResults').hidden = true;
    }
  }

  function runPostGameReview() {
    if (reviewRunning || state.history.length < 2) return;
    reviewRunning = true;
    const btn = $('reviewMistakesBtn');
    const prog = $('reviewProgress');
    const resBox = $('reviewResults');
    const closeBtn = $('reviewCloseBtn');
    if (btn) btn.disabled = true;
    if (prog) { prog.hidden = false; prog.textContent = `0 / ${state.history.length}`; }
    if (resBox) resBox.hidden = true;

    const total = state.history.length;
    const scores = new Array(total + 1).fill(50);
    let idx = 0;
    function step() {
      const st = E.stateAtPly ? E.stateAtPly(state, idx) : null;
      let rPct = 50;
      if (st) {
        if (st.status && st.status.over) rPct = st.status.winner === 'w' ? 100 : (st.status.winner === 'b' ? 0 : 50);
        else {
          try {
            const ev = AI.evaluatePosition(st, { profile: 'fast', opponentLevel: 6 });
            const raw = ev ? (Number(ev.winPct) || 50) : 50;
            rPct = st.turn === 'w' ? raw : (100 - raw);
          } catch {}
        }
      }
      scores[idx] = Math.max(0, Math.min(100, rPct));
      idx++;
      if (prog) prog.textContent = `${Math.min(idx, total)} / ${total}`;
      if (idx <= total) { setTimeout(step, 8); return; }

      reviewRunning = false;
      if (btn) btn.disabled = false;
      if (prog) prog.hidden = true;
      if (closeBtn) closeBtn.hidden = false;
      if (resBox) resBox.hidden = false;

      const chart = $('reviewChart');
      if (chart) {
        chart.textContent = '';
        chart.appendChild(svgEl('line', { x1: 0, y1: 22, x2: 280, y2: 22, stroke: 'var(--line)', 'stroke-dasharray': '3 3', 'stroke-width': 1 }));
        const pts = scores.map((s, i) => `${((i / Math.max(1, total)) * 276 + 2).toFixed(1)},${(42 - (s / 100) * 40).toFixed(1)}`).join(' ');
        chart.appendChild(svgEl('polyline', { fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2, points: pts }));
      }
      const drops = [];
      for (let i = 0; i < total; i++) {
        const isRed = (i % 2) === 0;
        const drop = isRed ? (scores[i] - scores[i + 1]) : (scores[i + 1] - scores[i]);
        if (drop > 2) drops.push({ ply: i, nota: state.history[i].notation || String(i + 1), drop });
      }
      drops.sort((a, b) => b.drop - a.drop);
      const list = $('reviewList');
      if (list) {
        list.textContent = '';
        const top3 = drops.slice(0, 3);
        if (!top3.length) {
          const ok = document.createElement('div');
          ok.className = 'muted';
          ok.textContent = t('reviewNoMistakes');
          list.appendChild(ok);
        } else {
          for (const d of top3) {
            const stBefore = E.stateAtPly ? E.stateAtPly(state, d.ply) : null;
            saveMistake({
              id: `rev_${d.ply}_${d.nota}`,
              code: stBefore && E.encodePosition ? E.encodePosition(stBefore) : undefined,
              title: `#${d.ply + 1} ${d.nota}`,
              desc: t('reviewDropLabel').replace('{drop}', d.drop.toFixed(1))
            });
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'review-item';
            const l = document.createElement('span');
            l.textContent = `#${d.ply + 1} ${d.nota}`;
            const r = document.createElement('span');
            r.className = 'review-drop';
            r.textContent = `-${d.drop.toFixed(1)}%`;
            row.append(l, r);
            row.addEventListener('click', () => { viewPly = d.ply; renderAll(); if (evalActive) runEvaluation(); });
            list.appendChild(row);
          }
        }
      }
    }
    setTimeout(step, 8);
  }

  // ---- Share / QR / Export / Import ----
  function buildShareUrl(includeRoom = false) {
    const base = location.protocol === 'file:' ? CFG.publicUrl : (location.origin + location.pathname);
    if (includeRoom && (mode === 'pvp' || mode === 'spectator') && pvpRoomCode) {
      return `${base}?room=${pvpRoomCode}`;
    }
    const disp = getDisplayState();
    const code = E.encodePosition(disp);
    return `${base}#pos=${encodeURIComponent(code)}`;
  }

  function renderQrInto(boxEl, url) {
    if (!boxEl) return;
    boxEl.innerHTML = '';
    try {
      const svgStr = QrEncode(url, 'svg', { ecc: 'medium', border: 2 });
      boxEl.innerHTML = svgStr;
    } catch {
      boxEl.textContent = url;
    }
  }

  function openQrDialog(url) {
    renderQrInto($('qrBox'), url);
    $('qrDialog').showModal();
  }

  function openIoDialog() {
    const isOnline = mode === 'pvp' || mode === 'spectator';
    $('exportRoomBox').hidden = !isOnline;
    $('exportStatus').textContent = '';
    $('importStatus').textContent = '';
    $('ioDialog').showModal();
  }

  function downloadNotationFile() {
    const text = E.exportNotation(state);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', blobUrl);
    a.setAttribute('download', `${CFG.downloadPrefix}-${Date.now()}.txt`);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    showToast(t('downloadedMoves'));
  }

  function handleImport(action) {
    const raw = $('importInput').value.trim();
    const parsed = E.importText(raw);
    if (!parsed) {
      $('importStatus').textContent = t('importInvalid');
      return;
    }
    $('ioDialog').close();
    cancelAi();
    stopStudyAuto();
    if (action === 'setup') {
      enterSetupMode(parsed.state);
      showToast(t('importLoaded'));
    } else if (action === 'study') {
      const g = {
        id: 'imported',
        cat: 'all',
        title: { en: t('importedStudyTitle') },
        note: { en: '' },
        rules: parsed.state.rules,
        setup: parsed.state.startCode,
        moves: parsed.moves
      };
      enterStudyGame(g, 0);
      showToast(t('importLoaded'));
    } else {
      state = parsed.state;
      viewPly = null;
      mode = 'ai';
      humanSide = state.turn;
      isCustomEndgame = true;
      prefs.jump = state.rules.jump;
      prefs.win = state.rules.win;
      evalResult = null;
      saveGame();
      renderAll();
      if (evalActive) runEvaluation();
      showToast(t('importLoaded'));
    }
  }

  // ---- Online P2P & Spectators ----
  function broadcastToSpectators() {
    if (!pvpSession || pvpRole !== 'host') return;
    pvpSession.broadcastSpectators({
      type: 'sync',
      startCode: state.startCode,
      moves: state.history.map(h => h.notation),
      rules: pvpRules,
      gameRules: state.rules
    });
  }

  function closePvp() {
    if (pvpSession) {
      pvpSession.close();
      pvpSession = null;
    }
    pvpConnected = false;
    pvpRoomCode = '';
    pvpRole = null;
    pvpSpectatorCount = 0;
    pvpDisconnectReason = null;
    pvpPendingConsent = null;
    $('pvpConsentBanner').hidden = true;
    $('pvpOppAssistBar').hidden = true;
  }

  function startOnlineHost() {
    cancelAi();
    aiTimer = null;
    closePvp();
    const code = BoardPvP.generateRoomCode();
    pvpRoomCode = code;
    pvpRole = 'host';
    pvpRules = BoardPvP.normalizeRules({
      undo: $('pvpUndoConsent').getAttribute('aria-pressed') === 'true' ? 'consent' : 'none',
      assist: $('pvpAssistSelect').value
    });
    pvpGameRules = {
      jump: $('pvpJumpFast').getAttribute('aria-pressed') === 'true' ? 'fast' : 'standard',
      win: $('pvpWinStrict').getAttribute('aria-pressed') === 'true' ? 'strict' : 'antiBlockade'
    };
    const sideChoice = $('pvpSideW').getAttribute('aria-pressed') === 'true' ? 'w'
      : ($('pvpSideB').getAttribute('aria-pressed') === 'true' ? 'b' : (Math.random() < 0.5 ? 'w' : 'b'));
    humanSide = sideChoice;
    flipped = humanSide === 'b';
    state = E.createState({ rules: pvpGameRules });
    viewPly = null;
    mode = 'pvp';

    $('pvpCreatedCode').textContent = code;
    renderQrInto($('pvpQrBox'), buildShareUrl(true));
    $('pvpCreatedBox').hidden = false;
    $('pvpLobbyStatus').textContent = t('pvpWaiting');

    pvpSession = BoardPvP.createRoom(CFG.id, code, {
      onStatus: (st, detail) => handlePvpStatus(st, detail),
      onMessage: msg => handlePvpMessage(msg),
      onSpectator: (peerId, count) => {
        pvpSpectatorCount = count;
        if (peerId && pvpSession) {
          pvpSession.sendToSpectator(peerId, {
            type: 'sync',
            startCode: state.startCode,
            moves: state.history.map(h => h.notation),
            rules: pvpRules,
            gameRules: state.rules
          });
        }
        renderStatus();
      }
    });
    renderAll();
  }

  function startOnlineJoin(rawCode) {
    const code = BoardPvP.sanitizeRoomCode(rawCode);
    if (code.length < 4) {
      $('pvpLobbyStatus').textContent = t('pvpInvalidCode');
      return;
    }
    cancelAi();
    aiTimer = null;
    closePvp();
    pvpRoomCode = code;
    pvpRole = 'guest';
    mode = 'pvp';
    $('pvpLobbyStatus').textContent = t('pvpConnecting');

    pvpSession = BoardPvP.joinRoom(CFG.id, code, {
      onStatus: (st, detail) => handlePvpStatus(st, detail),
      onMessage: msg => handlePvpMessage(msg)
    });
    renderAll();
  }

  function handlePvpStatus(st, detail) {
    if (st === 'connected') {
      pvpConnected = true;
      pvpDisconnectReason = null;
      if (pvpRole === 'host') {
        pvpSession.send({
          type: 'hello',
          hostSide: humanSide,
          startCode: state.startCode,
          moves: state.history.map(h => h.notation),
          rules: pvpRules,
          gameRules: state.rules
        });
      }
      if ($('pvpDialog').open) $('pvpDialog').close();
      showToast(t('pvpConnected'));
      renderAll();
    } else if (st === 'spectating') {
      mode = 'spectator';
      pvpRole = 'spectator';
      pvpConnected = true;
      if ($('pvpDialog').open) $('pvpDialog').close();
      showToast(t('pvpSpectating'));
      renderAll();
    } else if (st === 'disconnected') {
      pvpConnected = false;
      if (!state.status.over && !pvpDisconnectReason) {
        pvpDisconnectReason = navigator.onLine === false ? 'localOffline' : 'opponentTimeout';
      }
      renderStatus();
    } else if (st === 'error') {
      $('pvpLobbyStatus').textContent = t('pvpError') + (detail ? ` (${detail})` : '');
    }
  }

  function handlePvpMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'hello' && pvpRole === 'guest') {
      humanSide = msg.hostSide === 'w' ? 'b' : 'w';
      flipped = humanSide === 'b';
      pvpRules = BoardPvP.normalizeRules(msg.rules);
      pvpGameRules = E.normalizeRules(msg.gameRules);
      const base = E.decodePosition(msg.startCode) || E.createState({ rules: pvpGameRules });
      if (Array.isArray(msg.moves)) {
        for (const mv of msg.moves) E.applyMove(base, mv);
      }
      state = base;
      viewPly = null;
      renderAll();
    } else if (msg.type === 'sync' && (mode === 'spectator' || (mode === 'pvp' && pvpRole === 'guest'))) {
      const enteredSpectator = mode !== 'spectator';
      mode = 'spectator';
      pvpRole = 'spectator';
      pvpConnected = true;
      pvpRules = BoardPvP.normalizeRules(msg.rules);
      pvpGameRules = E.normalizeRules(msg.gameRules);
      const base = E.decodePosition(msg.startCode) || E.createState({ rules: pvpGameRules });
      if (Array.isArray(msg.moves)) {
        for (const mv of msg.moves) E.applyMove(base, mv);
      }
      state = base;
      viewPly = null;
      if ($('pvpDialog').open) $('pvpDialog').close();
      if (enteredSpectator) showToast(t('pvpSpectating'));
      renderAll();
    } else if (msg.type === 'move' && Array.isArray(msg.path)) {
      if (mode !== 'pvp' || state.status.over || state.turn === humanSide) return;
      if (typeof msg.ply === 'number' && msg.ply !== state.ply + 1) return;
      const rec = E.applyMove(state, { path: msg.path });
      if (rec) {
        evalResult = null;
        renderAll();
        animateMovePath(rec, () => {
          renderAll();
          if (evalActive) runEvaluation();
        });
        if (pvpRole === 'host') broadcastToSpectators();
      }
    } else if (msg.type === 'assistState') {
      const bar = $('pvpOppAssistBar');
      if (bar) {
        bar.textContent = t('pvpOppAssistOn');
        bar.hidden = !msg.active;
      }
    } else if (msg.type === 'resign') {
      pvpDisconnectReason = 'resign';
      state.status = { over: true, winner: humanSide, reason: 'resign' };
      renderAll();
      showToast(t('pvpOpponentResigned'));
    } else if (msg.type === 'proposeRules' && msg.rules) {
      pvpPendingConsent = { kind: 'rules', rules: BoardPvP.normalizeRules(msg.rules) };
      $('pvpConsentText').textContent = t('pvpConsentRulesMsg');
      $('pvpConsentBanner').hidden = false;
    } else if (msg.type === 'rulesAccepted' && msg.rules) {
      pvpRules = BoardPvP.normalizeRules(msg.rules);
      if ($('pvpDialog').open) $('pvpDialog').close();
      showToast(t('pvpRulesUpdated'));
      renderAll();
    } else if (msg.type === 'proposeUndo') {
      pvpPendingConsent = { kind: 'undo' };
      $('pvpConsentText').textContent = t('pvpConsentUndoMsg');
      $('pvpConsentBanner').hidden = false;
    } else if (msg.type === 'undoAccepted') {
      E.undoMove(state);
      renderAll();
      showToast(t('pvpUndoDone'));
    } else if (msg.type === 'proposeDraw') {
      pvpPendingConsent = { kind: 'draw' };
      $('pvpConsentText').textContent = t('pvpConsentDrawMsg');
      $('pvpConsentBanner').hidden = false;
    } else if (msg.type === 'drawAccepted') {
      state.status = { over: true, winner: 'draw', reason: 'agreement' };
      renderAll();
    } else if (msg.type === 'rematch') {
      state = E.createState({ rules: pvpGameRules });
      pvpDisconnectReason = null;
      viewPly = null;
      renderAll();
      showToast(t('pvpRematchStarted'));
    }
  }

  // ---- URL Hash / Query Parameters ----
  function checkUrlParams() {
    const sp = new URLSearchParams(location.search);
    const room = sp.get('room');
    if (room && /^\d{4,6}$/.test(room)) {
      $('pvpJoinInput').value = room;
      startOnlineJoin(room);
      return;
    }
    const hash = location.hash ? location.hash.slice(1) : '';
    if (!hash) return;
    const hp = new URLSearchParams(hash);
    if (hp.has('level')) {
      const lv = Number(hp.get('level'));
      if (lv >= 1 && lv <= 6) prefs.level = lv;
    }
    if (hp.has('jump')) prefs.jump = hp.get('jump') === 'fast' ? 'fast' : 'standard';
    if (hp.has('win')) prefs.win = hp.get('win') === 'strict' ? 'strict' : 'antiBlockade';
    if (hp.has('pos')) {
      const decoded = E.decodePosition(hp.get('pos'));
      if (decoded) {
        if (state.history.length > 0) {
          pendingExternalImport = decoded;
          $('urlConfirmSummary').textContent = t('urlConfirmPos');
          $('urlConfirmDialog').showModal();
        } else {
          state = decoded;
          isCustomEndgame = true;
          mode = 'ai';
          humanSide = state.turn;
        }
      }
    }
  }

  // ---- Bind Events ----
  function bindEvents() {
    $('language').addEventListener('change', e => {
      prefs.lang = e.target.value;
      savePrefs();
      applyLanguage();
    });

    $('levelSelect').addEventListener('change', e => {
      prefs.level = Number(e.target.value);
      savePrefs();
      if (evalActive) runEvaluation();
    });

    $('evalSelfSelect').addEventListener('change', e => {
      evalSelfLv = Number(e.target.value);
      if (evalActive) runEvaluation();
    });

    $('quickShareBtn').addEventListener('click', () => openIoDialog());
    $('help').addEventListener('click', () => $('helpDialog').showModal());

    // Prefs inside Help
    $('soundToggle').addEventListener('change', e => { prefs.sound = e.target.checked; savePrefs(); });
    $('coordsToggle').addEventListener('change', e => { prefs.coords = e.target.checked; savePrefs(); renderBoard(); });
    $('themeSelect').addEventListener('change', e => {
      prefs.theme = e.target.value;
      document.documentElement.dataset.theme = prefs.theme;
      savePrefs();
      renderBoard();
    });
    for (const sw of document.querySelectorAll('.bg-swatch')) {
      sw.addEventListener('click', () => {
        prefs.bgTheme = sw.dataset.bgTheme || 'warm';
        applyBgTheme(prefs.bgTheme, prefs.bgCustom);
        savePrefs();
      });
    }
    if ($('bgColorPicker')) {
      $('bgColorPicker').addEventListener('input', e => {
        prefs.bgTheme = 'custom';
        prefs.bgCustom = e.target.value;
        applyBgTheme('custom', prefs.bgCustom);
        savePrefs();
      });
    }
    if ($('reviewMistakesBtn')) $('reviewMistakesBtn').addEventListener('click', runPostGameReview);
    if ($('reviewCloseBtn')) $('reviewCloseBtn').addEventListener('click', () => {
      if ($('reviewResults')) $('reviewResults').hidden = true;
      $('reviewCloseBtn').hidden = true;
    });
    $('evalProfileSelect').addEventListener('change', e => {
      prefs.evalProfile = e.target.value;
      savePrefs();
      if (evalActive) runEvaluation();
    });
    $('copySettingsUrlBtn').addEventListener('click', () => {
      const base = location.protocol === 'file:' ? CFG.publicUrl : (location.origin + location.pathname);
      const url = `${base}#level=${prefs.level}&jump=${prefs.jump}&win=${prefs.win}`;
      copyText(url, t('copiedUrl'), $('copySettingsUrlBtn'));
    });

    // Play bar
    function performUndo() {
      if (mode === 'pvp') {
        if (pvpRules.undo === 'consent' && pvpSession) {
          pvpSession.send({ type: 'proposeUndo' });
          showToast(t('pvpUndoSent'), $('undoBtn'));
        }
        return;
      }
      cancelAi();
      viewPly = null;
      if (mode === 'ai') {
        // Undo full round (AI + human) if it's human's turn and >=2 plies
        if (state.turn === humanSide && state.history.length >= 2) {
          E.undoMove(state);
          E.undoMove(state);
        } else {
          E.undoMove(state);
        }
      } else {
        E.undoMove(state);
      }
      selectedCell = -1;
      legalForSelected = [];
      evalResult = null;
      saveGame();
      renderAll();
      if (evalActive) runEvaluation();
  }
  $('undoBtn').addEventListener('click', () => {
    if (mode !== 'local') return performUndo();
    if ($('localUndo') || $('undoBtn').disabled) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'localUndo';
    const question = document.createElement('p');
    question.textContent = t('pvpConsentUndoMsg');
    dialog.setAttribute('aria-label', question.textContent);
    dialog.append(question);
    for (const key of ['pvpDecline', 'pvpAccept']) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'small-btn';
      button.textContent = t(key);
      button.addEventListener('click', () => {
        if (!dialog.open) return;
        dialog.close();
        dialog.remove();
        if (key === 'pvpAccept') performUndo();
      });
      dialog.append(button);
    }
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog);
    dialog.showModal();
    });

    $('redoBtn').addEventListener('click', () => {
      cancelAi();
      viewPly = null;
      if (mode === 'ai' && state.redoStack.length >= 2) {
        E.redoMove(state);
        E.redoMove(state);
      } else {
        E.redoMove(state);
      }
      selectedCell = -1;
      legalForSelected = [];
      evalResult = null;
      saveGame();
      renderAll();
      if (evalActive) runEvaluation();
    });

    $('swapBtn').addEventListener('click', () => {
      if (mode === 'ai') {
        cancelAi();
        humanSide = E.otherSide(humanSide);
        flipped = humanSide === 'b';
        selectedCell = -1;
        legalForSelected = [];
        saveGame();
        renderAll();
        if (!state.status.over && state.turn !== humanSide) scheduleAiMove();
      } else {
        flipped = !flipped;
        renderBoard();
      }
    });

    $('evalBtn').addEventListener('click', () => {
      if (!canUseEvalNow()) return;
      evalActive = !evalActive;
      if (!evalActive) evalResult = null;
      if (mode === 'pvp' && pvpSession) {
        pvpSession.send({ type: 'assistState', active: evalActive });
      }
      renderStatus();
      if (evalActive) runEvaluation();
      else renderBoard();
    });

    $('resumeAiBtn').addEventListener('click', () => {
      if (viewPly !== null && viewPly < state.history.length) {
        state = E.stateAtPly(state, viewPly);
        viewPly = null;
      }
      if (state.turn === humanSide) {
        // Let AI play 1 move for current side
        const m = AI.chooseMove(state, prefs.level);
        if (m) executeHumanMove(m);
      } else {
        scheduleAiMove();
      }
    });

    $('backToStudyBtn').addEventListener('click', () => {
      if (!studyReturnSnapshot) return;
      const snap = studyReturnSnapshot;
      studyReturnSnapshot = null;
      enterStudyGame(snap.game, snap.ply);
    });

    // New Game Dialog
    $('newGameQuickBtn').addEventListener('click', () => {
      $('optSideRed').setAttribute('aria-pressed', String(humanSide === 'w'));
      $('optSideGreen').setAttribute('aria-pressed', String(humanSide === 'b'));
      $('optJumpStd').setAttribute('aria-pressed', String(prefs.jump !== 'fast'));
      $('optJumpFast').setAttribute('aria-pressed', String(prefs.jump === 'fast'));
      $('optWinAnti').setAttribute('aria-pressed', String(prefs.win !== 'strict'));
      $('optWinStrict').setAttribute('aria-pressed', String(prefs.win === 'strict'));
      $('restartEndgameBtn').hidden = !isCustomEndgame;
      $('newGameDialog').showModal();
    });

    const togglePair = (aId, bId) => {
      $(aId).addEventListener('click', () => { $(aId).setAttribute('aria-pressed', 'true'); $(bId).setAttribute('aria-pressed', 'false'); });
      $(bId).addEventListener('click', () => { $(bId).setAttribute('aria-pressed', 'true'); $(aId).setAttribute('aria-pressed', 'false'); });
    };
    togglePair('optSideRed', 'optSideGreen');
    togglePair('optJumpStd', 'optJumpFast');
    togglePair('optWinAnti', 'optWinStrict');
    togglePair('pvpJumpStd', 'pvpJumpFast');
    togglePair('pvpWinAnti', 'pvpWinStrict');
    togglePair('pvpLocalJumpStd', 'pvpLocalJumpFast');
    togglePair('pvpLocalWinAnti', 'pvpLocalWinStrict');
    togglePair('pvpUndoConsent', 'pvpUndoNone');

    $('newGameBtn').addEventListener('click', () => {
      const inProgress = state.history.length > 0 && !state.status.over;
      if (inProgress && !newGameArmed) {
        newGameArmed = true;
        $('newGameBtn').textContent = t('newGameConfirm');
        clearTimeout(newGameArmTimer);
        newGameArmTimer = setTimeout(() => {
          newGameArmed = false;
          if ($('newGameBtn')) $('newGameBtn').textContent = t('newGame');
        }, 3000);
        return;
      }
      newGameArmed = false;
      clearTimeout(newGameArmTimer);
      $('newGameBtn').textContent = t('newGame');
      cancelAi();
      closePvp();
      humanSide = $('optSideGreen').getAttribute('aria-pressed') === 'true' ? 'b' : 'w';
      prefs.jump = $('optJumpFast').getAttribute('aria-pressed') === 'true' ? 'fast' : 'standard';
      prefs.win = $('optWinStrict').getAttribute('aria-pressed') === 'true' ? 'strict' : 'antiBlockade';
      savePrefs();
      mode = 'ai';
      flipped = humanSide === 'b';
      isCustomEndgame = false;
      studyReturnSnapshot = null;
      state = E.createState({ rules: { jump: prefs.jump, win: prefs.win } });
      viewPly = null;
      selectedCell = -1;
      legalForSelected = [];
      evalResult = null;
      $('newGameDialog').close();
      saveGame();
      renderAll();
      if (humanSide === 'b') scheduleAiMove();
      else if (evalActive) runEvaluation();
    });

    $('restartEndgameBtn').addEventListener('click', () => {
      cancelAi();
      const base = E.decodePosition(state.startCode);
      if (base) {
        state = base;
        viewPly = null;
        selectedCell = -1;
        legalForSelected = [];
        evalResult = null;
        saveGame();
      }
      $('newGameDialog').close();
      renderAll();
      if (evalActive) runEvaluation();
    });

    // Modes Dialog
    $('menuBtn').addEventListener('click', () => $('gameDialog').showModal());
    $('soloAiBtn').addEventListener('click', () => {
      $('gameDialog').close();
      closePvp();
      mode = 'ai';
      renderAll();
    });
    $('pvpBtn').addEventListener('click', () => {
      $('gameDialog').close();
      const active = mode === 'pvp' || mode === 'spectator';
      $('pvpLobbyPanel').hidden = active;
      $('pvpActivePanel').hidden = !active;
      if (!active) {
        $('pvpLocalJumpStd').setAttribute('aria-pressed', String(prefs.jump !== 'fast'));
        $('pvpLocalJumpFast').setAttribute('aria-pressed', String(prefs.jump === 'fast'));
        $('pvpLocalWinAnti').setAttribute('aria-pressed', String(prefs.win !== 'strict'));
        $('pvpLocalWinStrict').setAttribute('aria-pressed', String(prefs.win === 'strict'));
      }
      if (active) {
        $('pvpActiveInfo').textContent = `#${pvpRoomCode} (${pvpRole})`;
        $('pvpMidUndo').value = pvpRules.undo;
        $('pvpMidAssist').value = pvpRules.assist;
      }
      $('pvpDialog').showModal();
    });
    $('studyLibraryBtn').addEventListener('click', () => {
      $('gameDialog').close();
      openStudyLibrary();
    });
    $('endgameBtn').addEventListener('click', () => {
      $('gameDialog').close();
      enterSetupMode();
    });
    $('notationBtn').addEventListener('click', () => {
      $('gameDialog').close();
      openIoDialog();
    });

    // Setup Bar
    $('setupBrushBtn').addEventListener('click', () => {
      setupBrush = setupBrush === E.RED ? E.GREEN : (setupBrush === E.GREEN ? E.EMPTY : E.RED);
      renderSetupControls();
    });
    $('setupTurnBtn').addEventListener('click', () => {
      setupTurn = setupTurn === 'w' ? 'b' : 'w';
      renderSetupControls();
    });
    $('setupJumpBtn').addEventListener('click', () => {
      setupRules.jump = setupRules.jump === 'standard' ? 'fast' : 'standard';
      renderSetupControls();
    });
    $('setupWinBtn').addEventListener('click', () => {
      setupRules.win = setupRules.win === 'antiBlockade' ? 'strict' : 'antiBlockade';
      renderSetupControls();
    });
    $('setupClearBtn').addEventListener('click', () => {
      setupBoard = new Uint8Array(E.NUM_CELLS);
      renderAll();
    });
    $('setupResetBtn').addEventListener('click', () => {
      setupBoard = E.createInitialBoard();
      renderAll();
    });
    $('setupShareBtn').addEventListener('click', () => {
      const url = buildShareUrl(false);
      copyText(url, t('copiedUrl'), $('setupShareBtn'));
    });
    $('setupCancelBtn').addEventListener('click', () => {
      if (prevStateBeforeSetup) state = prevStateBeforeSetup;
      mode = 'ai';
      renderAll();
    });
    $('setupStartBtn').addEventListener('click', () => {
      const c = E.countPieces(setupBoard);
      if (c.red === 0 || c.green === 0) {
        showToast(t('setupNeedBoth'), $('setupStartBtn'));
        return;
      }
      state = E.createState({ board: setupBoard, turn: setupTurn, rules: setupRules });
      mode = 'ai';
      humanSide = setupTurn;
      isCustomEndgame = true;
      viewPly = null;
      evalResult = null;
      prefs.jump = setupRules.jump;
      prefs.win = setupRules.win;
      saveGame();
      renderAll();
      if (evalActive) runEvaluation();
    });

    // Study Bar
    $('studySearch').addEventListener('input', () => renderStudyList());
    $('studyFirstBtn').addEventListener('click', () => { stopStudyAuto(); studyPly = 0; renderAll(); if (evalActive) runEvaluation(); });
    $('studyPrevBtn').addEventListener('click', () => { stopStudyAuto(); if (studyPly > 0) studyPly--; renderAll(); if (evalActive) runEvaluation(); });
    $('studyNextBtn').addEventListener('click', () => {
      stopStudyAuto();
      if (studyGame && studyPly < studyGame.moves.length) stepStudyForward();
    });
    $('studyPlayBtn').addEventListener('click', () => {
      if (studyAutoTimer) { stopStudyAuto(); return; }
      if (!studyGame || studyPly >= studyGame.moves.length) return;
      $('studyPlayBtn').setAttribute('aria-pressed', 'true');
      const scheduleNext = () => {
        if ($('studyPlayBtn').getAttribute('aria-pressed') !== 'true') return;
        if (!studyGame || studyPly >= studyGame.moves.length) { stopStudyAuto(); return; }
        stepStudyForward(ok => {
          if (!ok || $('studyPlayBtn').getAttribute('aria-pressed') !== 'true') { stopStudyAuto(); return; }
          if (!studyGame || studyPly >= studyGame.moves.length) { stopStudyAuto(); return; }
          studyAutoTimer = setTimeout(scheduleNext, 650);
        });
      };
      studyAutoTimer = setTimeout(scheduleNext, 120);
    });
    $('studyEvalBtn').addEventListener('click', () => {
      if (studyGuess) return;
      evalActive = !evalActive;
      if (!evalActive) evalResult = null;
      renderStatus();
      updateEvalBar();
      if (evalActive) runEvaluation();
      else renderBoard();
    });
    $('studyGuessBtn').addEventListener('click', () => {
      studyGuess = !studyGuess;
      if (studyGuess) { studyPrevEval = evalActive; evalActive = false; evalResult = null; }
      else { evalActive = studyPrevEval; if (evalActive) runEvaluation(); }
      $('studyGuessBtn').setAttribute('aria-pressed', String(studyGuess));
      $('studyStatus').textContent = studyGuess ? t('studyGuessPrompt') : '';
      renderAll();
    });
    $('studyTakeoverBtn').addEventListener('click', () => {
      stopStudyAuto();
      studyReturnSnapshot = { game: studyGame, ply: studyPly };
      state = E.cloneState(getDisplayState());
      viewPly = null;
      mode = 'ai';
      humanSide = state.turn;
      isCustomEndgame = true;
      evalResult = null;
      renderAll();
      if (evalActive) runEvaluation();
    });
    $('studyFlipBtn').addEventListener('click', () => { flipped = !flipped; renderBoard(); });
    $('studyShareBtn').addEventListener('click', () => copyText(buildShareUrl(false), t('copiedUrl'), $('studyShareBtn')));
    $('studyListBtn').addEventListener('click', () => openStudyLibrary());
    $('studyExitBtn').addEventListener('click', () => { stopStudyAuto(); mode = 'ai'; renderAll(); });

    // IO & Share Dialog
    $('shareEndgameBtn').addEventListener('click', async () => {
      const url = buildShareUrl(false);
      if (navigator.share) {
        try { await navigator.share({ title: t('appTitle'), url }); return; } catch {}
      }
      copyText(url, t('copiedUrl'), $('shareEndgameBtn'));
    });
    $('showQrBtn').addEventListener('click', () => openQrDialog(buildShareUrl(false)));
    $('copyShareUrlBtn').addEventListener('click', () => copyText(buildShareUrl(false), t('copiedUrl'), $('copyShareUrlBtn')));
    $('exportRoomLinkBtn').addEventListener('click', () => copyText(buildShareUrl(true), t('copiedUrl'), $('exportRoomLinkBtn')));
    $('exportRoomQrBtn').addEventListener('click', () => openQrDialog(buildShareUrl(true)));
    $('copyMovesBtn').addEventListener('click', () => copyText(E.exportNotation(state), t('copiedMoves'), $('copyMovesBtn')));
    $('downloadMovesBtn').addEventListener('click', () => downloadNotationFile());
    $('copyCodeBtn').addEventListener('click', () => copyText(E.encodePosition(getDisplayState()), t('copiedCode'), $('copyCodeBtn')));

    $('importFile').addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      $('importInput').value = await f.text();
    });
    $('applyImportBtn').addEventListener('click', () => handleImport('play'));
    $('importToStudyBtn').addEventListener('click', () => handleImport('study'));
    $('importToSetupBtn').addEventListener('click', () => handleImport('setup'));

    $('copyFallbackClose').addEventListener('click', () => { $('copyFallbackRow').hidden = true; });

    // PvP Dialog tabs & actions
    const setPvpTab = active => {
      for (const [tab, pane] of [['pvpTabCreate', 'pvpPaneCreate'], ['pvpTabJoin', 'pvpPaneJoin'], ['pvpTabLocal', 'pvpPaneLocal']]) {
        const on = tab === active;
        $(tab).setAttribute('aria-pressed', String(on));
        $(pane).hidden = !on;
      }
    };
    $('pvpTabCreate').addEventListener('click', () => setPvpTab('pvpTabCreate'));
    $('pvpTabJoin').addEventListener('click', () => setPvpTab('pvpTabJoin'));
    $('pvpTabLocal').addEventListener('click', () => setPvpTab('pvpTabLocal'));

    for (const id of ['pvpSideW', 'pvpSideB', 'pvpSideRand']) {
      $(id).addEventListener('click', () => {
        for (const o of ['pvpSideW', 'pvpSideB', 'pvpSideRand']) $(o).setAttribute('aria-pressed', String(o === id));
      });
    }

    $('pvpCreateBtn').addEventListener('click', () => startOnlineHost());
    $('pvpCopyInviteBtn').addEventListener('click', () => copyText(buildShareUrl(true), t('copiedUrl'), $('pvpCopyInviteBtn')));
    $('pvpJoinBtn').addEventListener('click', () => startOnlineJoin($('pvpJoinInput').value));
    $('pvpStartLocalBtn').addEventListener('click', () => {
      closePvp();
      mode = 'local';
      pvpLocalOrient = $('pvpLocalOrientInit').value;
      $('localOrientSelect').value = pvpLocalOrient;
      pvpRules = BoardPvP.normalizeRules({ undo: 'consent', assist: $('pvpLocalAssistSelect').value });
      const localJump = $('pvpLocalJumpFast').getAttribute('aria-pressed') === 'true' ? 'fast' : 'standard';
      const localWin = $('pvpLocalWinStrict').getAttribute('aria-pressed') === 'true' ? 'strict' : 'antiBlockade';
      prefs.jump = localJump;
      prefs.win = localWin;
      savePrefs();
      state = E.createState({ rules: { jump: localJump, win: localWin } });
      viewPly = null;
      evalResult = null;
      flipped = false;
      $('pvpDialog').close();
      saveGame();
      renderAll();
      if (evalActive) runEvaluation();
    });
    $('localOrientSelect').addEventListener('change', e => {
      pvpLocalOrient = e.target.value;
      if (pvpLocalOrient === 'same') flipped = false;
      else flipped = state.turn === 'b';
      renderBoard();
    });
    $('pvpRulesBtn').addEventListener('click', () => {
      $('pvpLobbyPanel').hidden = true;
      $('pvpActivePanel').hidden = false;
      $('pvpActiveInfo').textContent = `#${pvpRoomCode}`;
      $('pvpDialog').showModal();
    });
    $('pvpActiveCopyBtn').addEventListener('click', () => copyText(buildShareUrl(true), t('copiedUrl'), $('pvpActiveCopyBtn')));
    $('pvpProposeRulesBtn').addEventListener('click', () => {
      const next = BoardPvP.normalizeRules({ undo: $('pvpMidUndo').value, assist: $('pvpMidAssist').value });
      if (pvpSession) pvpSession.send({ type: 'proposeRules', rules: next });
      $('pvpActiveStatus').textContent = t('pvpWaitingConsent');
    });
    $('pvpActiveDrawBtn').addEventListener('click', () => {
      if (pvpSession) pvpSession.send({ type: 'proposeDraw' });
      showToast(t('pvpDrawSent'));
    });
    $('pvpActiveRematchBtn').addEventListener('click', () => {
      state = E.createState({ rules: pvpGameRules });
      pvpDisconnectReason = null;
      evalResult = null;
      if (pvpSession) pvpSession.send({ type: 'rematch' });
      $('pvpDialog').close();
      renderAll();
      if (evalActive) runEvaluation();
    });
    $('pvpActiveResignBtn').addEventListener('click', () => {
      if (!resignConfirmArmed) {
        resignConfirmArmed = true;
        clearTimeout(resignConfirmTimer);
        $('pvpActiveStatus').textContent = t('pvpResignConfirm');
        showToast(t('pvpResignConfirm'), $('pvpActiveResignBtn'));
        resignConfirmTimer = setTimeout(() => {
          resignConfirmArmed = false;
          if ($('pvpActiveStatus').textContent === t('pvpResignConfirm')) $('pvpActiveStatus').textContent = '';
        }, 3000);
        return;
      }
      resignConfirmArmed = false;
      clearTimeout(resignConfirmTimer);
      pvpDisconnectReason = 'resign';
      state.status = { over: true, winner: E.otherSide(humanSide), reason: 'resign' };
      if (pvpSession) pvpSession.send({ type: 'resign' });
      $('pvpDialog').close();
      renderAll();
    });
    $('pvpActiveNotationBtn').addEventListener('click', () => { $('pvpDialog').close(); openIoDialog(); });
    $('pvpLeaveBtn').addEventListener('click', () => {
      closePvp();
      mode = 'ai';
      $('pvpDialog').close();
      renderAll();
    });

    // Consent Banner
    $('pvpAcceptBtn').addEventListener('click', () => {
      const p = pvpPendingConsent;
      pvpPendingConsent = null;
      $('pvpConsentBanner').hidden = true;
      if (!p || !pvpSession) return;
      if (p.kind === 'rules') {
        pvpRules = p.rules;
        pvpSession.send({ type: 'rulesAccepted', rules: pvpRules });
        if ($('pvpDialog').open) $('pvpDialog').close();
        renderAll();
      } else if (p.kind === 'undo') {
        E.undoMove(state);
        pvpSession.send({ type: 'undoAccepted' });
        renderAll();
      } else if (p.kind === 'draw') {
        state.status = { over: true, winner: 'draw', reason: 'agreement' };
        pvpSession.send({ type: 'drawAccepted' });
        renderAll();
      }
    });
    $('pvpDeclineBtn').addEventListener('click', () => {
      pvpPendingConsent = null;
      $('pvpConsentBanner').hidden = true;
    });

    // External URL confirm
    $('urlKeepBtn').addEventListener('click', () => { pendingExternalImport = null; $('urlConfirmDialog').close(); });
    $('urlEditBtn').addEventListener('click', () => {
      const imp = pendingExternalImport;
      pendingExternalImport = null;
      $('urlConfirmDialog').close();
      if (imp) enterSetupMode(imp);
    });
    $('urlApplyBtn').addEventListener('click', () => {
      const imp = pendingExternalImport;
      pendingExternalImport = null;
      $('urlConfirmDialog').close();
      if (imp) {
        state = imp;
        isCustomEndgame = true;
        mode = 'ai';
        humanSide = state.turn;
        viewPly = null;
        evalResult = null;
        saveGame();
        renderAll();
        if (evalActive) runEvaluation();
      }
    });
  }

  // ---- Init ----
  loadPrefs();
  loadGame();
  checkUrlParams();
  bindEvents();
  applyLanguage();
})();

async function copyWithFallback(text) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    // Clipboard access can be unavailable even on a secure origin.
  }
  const active = document.activeElement;
  const field = document.createElement('textarea');
  field.readOnly = true;
  field.value = text;
  field.style.cssText = 'position:fixed;inset:0 auto auto 0;opacity:0;font-size:16px';
  (active?.closest('dialog[open]') || document.querySelector('dialog[open]') || document.body).append(field);
  try {
    field.focus({ preventScroll: true });
    field.select();
    if (!document.execCommand('copy')) throw new Error('Copy unavailable');
  } finally {
    field.remove();
    active?.focus({ preventScroll: true });
  }
}
