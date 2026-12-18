(() => {
  'use strict';

  /* ========================================================================
     Constants & Defaults
     ======================================================================== */
  const STORAGE_KEY = 'pelab_pengukuran_v2';

  const DEFAULT_KEYBINDS = {
    4: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'],
    5: ['KeyD', 'KeyF', 'Space', 'KeyJ', 'KeyK'],
    6: ['KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyL'],
    7: ['KeyS', 'KeyD', 'KeyF', 'Space', 'KeyJ', 'KeyK', 'KeyL'],
    8: ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon'],
  };

  const PRESETS = {
    time: [5, 10, 15, 30],
    clicks: [50, 100, 200],
    lnHold: [150, 250, 400, 600],
    lnCount: [20, 40, 60],
  };

  const LN_VISUAL_TOLERANCE_MS = 25; // Green target zone on keybar (±25ms)
  const LN_ACC_TOLERANCE_MS = 30;    // Accuracy window (±30ms)
  const LN_PERFECT_MS = 15;          // "PERFECT" feedback window (±15ms)
  const LN_BAR_SCALE_MULTIPLIER = 1.5;

  const POST_TEST_COOLDOWN_MS = 800;
  const LIVE_CHART_WINDOW_MS = 1000;
  const LIVE_CHART_HISTORY_MS = 12000;
  const LIVE_CHART_SAMPLE_MS = 50;

  const BLOCKED_REBIND_CODES = new Set(['Escape', 'Tab']);

  /* ========================================================================
     State
     ======================================================================== */
  const config = loadConfig();

  let appState = 'idle'; // 'idle' | 'running' | 'finished' | 'rebinding'
  let rebindMode = 'none'; // 'none' | 'sequential' | 'single'
  let rebindingLane = -1;
  let pendingKeybinds = null;

  let session = createEmptySession(config.keyMode);
  let activeHolds = new Map(); // code -> { downTime, lane }
  let pressedCodes = new Set();

  let rafId = null;
  let endTimerId = null;
  let toastTimerId = null;
  let cooldownTimerId = null;
  let cooldownUntil = 0;

  let lastLiveSampleMs = -1;
  let liveChartPoints = []; // { t, left, right }

  let chartInstance = null;
  let lastResult = null;
  let audioCtx = null;

  /* ========================================================================
     DOM Elements
     ======================================================================== */
  const el = {
    html: document.documentElement,
    soundToggle: document.getElementById('soundToggle'),
    soundLabel: document.getElementById('soundLabel'),
    themeToggle: document.getElementById('themeToggle'),
    themeLabel: document.getElementById('themeLabel'),

    keyModeGroup: document.getElementById('keyModeGroup'),
    testTypeGroup: document.getElementById('testTypeGroup'),
    standardTargetGroup: document.getElementById('standardTargetGroup'),
    targetLabel: document.getElementById('targetLabel'),
    presetGroup: document.getElementById('presetGroup'),
    customTargetInput: document.getElementById('customTargetInput'),
    customTargetUnit: document.getElementById('customTargetUnit'),

    lnSettingsRow: document.getElementById('lnSettingsRow'),
    lnHoldPresetGroup: document.getElementById('lnHoldPresetGroup'),
    customLnHoldInput: document.getElementById('customLnHoldInput'),
    lnCountPresetGroup: document.getElementById('lnCountPresetGroup'),
    customLnCountInput: document.getElementById('customLnCountInput'),

    centerKeyRow: document.getElementById('centerKeyRow'),
    centerKeyName: document.getElementById('centerKeyName'),
    centerAssignGroup: document.getElementById('centerAssignGroup'),

    statusPill: document.getElementById('statusPill'),
    statusText: document.getElementById('statusText'),
    setKeybindBtn: document.getElementById('setKeybindBtn'),
    resetKeybindsBtn: document.getElementById('resetKeybindsBtn'),
    resetBtn: document.getElementById('resetBtn'),

    hudProgressLabel: document.getElementById('hudProgressLabel'),
    hudProgressValue: document.getElementById('hudProgressValue'),
    hudCountLabel: document.getElementById('hudCountLabel'),
    hudTaps: document.getElementById('hudTaps'),
    hudPrimaryLabel: document.getElementById('hudPrimaryLabel'),
    hudKps: document.getElementById('hudKps'),
    hudLeftLabel: document.getElementById('hudLeftLabel'),
    hudLeftKps: document.getElementById('hudLeftKps'),
    hudRightLabel: document.getElementById('hudRightLabel'),
    hudRightKps: document.getElementById('hudRightKps'),
    hudUrLabel: document.getElementById('hudUrLabel'),
    hudUr: document.getElementById('hudUr'),
    testProgressFill: document.getElementById('testProgressFill'),

    keyVisualizer: document.getElementById('keyVisualizer'),
    legendCenter: document.getElementById('legendCenter'),
    legendLnZone: document.getElementById('legendLnZone'),
    rebindHint: document.getElementById('rebindHint'),

    liveChartWrap: document.getElementById('liveChartWrap'),
    liveChartLeftVal: document.getElementById('liveChartLeftVal'),
    liveChartRightVal: document.getElementById('liveChartRightVal'),
    liveKpsCanvas: document.getElementById('liveKpsCanvas'),

    feedbackToast: document.getElementById('feedbackToast'),

    emptyResults: document.getElementById('emptyResults'),
    resultsContent: document.getElementById('resultsContent'),
    compareHeading: document.getElementById('compareHeading'),
    compareSubheading: document.getElementById('compareSubheading'),
    resultMetaBadge: document.getElementById('resultMetaBadge'),
    centerSummaryBadge: document.getElementById('centerSummaryBadge'),

    resLeftTaps: document.getElementById('resLeftTaps'),
    leftMetricsGrid: document.getElementById('leftMetricsGrid'),
    resLeftLabel1: document.getElementById('resLeftLabel1'),
    resLeftVal1: document.getElementById('resLeftVal1'),
    resLeftLabel2: document.getElementById('resLeftLabel2'),
    resLeftVal2: document.getElementById('resLeftVal2'),
    resLeftMetric3: document.getElementById('resLeftMetric3'),
    resLeftVal3: document.getElementById('resLeftVal3'),

    resRightTaps: document.getElementById('resRightTaps'),
    rightMetricsGrid: document.getElementById('rightMetricsGrid'),
    resRightLabel1: document.getElementById('resRightLabel1'),
    resRightVal1: document.getElementById('resRightVal1'),
    resRightLabel2: document.getElementById('resRightLabel2'),
    resRightVal2: document.getElementById('resRightVal2'),
    resRightMetric3: document.getElementById('resRightMetric3'),
    resRightVal3: document.getElementById('resRightVal3'),

    resBalanceLeft: document.getElementById('resBalanceLeft'),
    balanceTitle: document.getElementById('balanceTitle'),
    resBalanceRight: document.getElementById('resBalanceRight'),
    balanceFillLeft: document.getElementById('balanceFillLeft'),

    verdictBox: document.getElementById('verdictBox'),
    verdictBadge: document.getElementById('verdictBadge'),
    verdictTitle: document.getElementById('verdictTitle'),
    verdictDesc: document.getElementById('verdictDesc'),

    chartTitle: document.getElementById('chartTitle'),
    chartSubtitle: document.getElementById('chartSubtitle'),
    chartWindowBadge: document.getElementById('chartWindowBadge'),
    staminaChart: document.getElementById('staminaChart'),

    breakdownTitle: document.getElementById('breakdownTitle'),
    breakdownSubtitle: document.getElementById('breakdownSubtitle'),
    perKeyGrid: document.getElementById('perKeyGrid'),
  };

  /* ========================================================================
     Web Audio API Hitsound (Zero External Files)
     ======================================================================== */
  function getAudioContext() {
    if (!audioCtx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      try {
        audioCtx = new AudioCtor();
      } catch {
        return null;
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playHitSound(kind) {
    if (!config.soundEnabled) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (kind === 'down') {
      // Crisp short mechanical-style tick on keydown
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.022);
      gain.gain.setValueAtTime(0.13, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.024);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.026);
    } else if (kind === 'perfect') {
      // Slightly brighter subtle release tick on LN perfect
      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.022);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.028);
    } else {
      // Distinct softer higher-pitched tick on keyup release
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(360, now + 0.018);
      gain.gain.setValueAtTime(0.075, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.022);
    }
  }

  /* ========================================================================
     Persistence
     ======================================================================== */
  function cloneDefaultKeybinds() {
    const copy = {};
    for (const [k, arr] of Object.entries(DEFAULT_KEYBINDS)) {
      copy[k] = [...arr];
    }
    return copy;
  }

  function loadConfig() {
    const prefersLight =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: light)').matches;

    const fallback = {
      theme: prefersLight ? 'light' : 'dark',
      soundEnabled: true,
      keyMode: 4,
      testType: 'time', // 'time' | 'clicks' | 'ln'
      targetTime: 10,
      targetClicks: 100,
      lnTargetHold: 250,
      lnTargetCount: 20,
      centerAssign: 'center', // 'left' | 'center' | 'right'
      keybinds: cloneDefaultKeybinds(),
    };

    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('pelab_pengukuran_v1');
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);

      const mergedKeybinds = cloneDefaultKeybinds();
      if (parsed.keybinds && typeof parsed.keybinds === 'object') {
        for (const mode of [4, 5, 6, 7, 8]) {
          const arr = parsed.keybinds[mode];
          if (Array.isArray(arr) && arr.length === mode && arr.every((c) => typeof c === 'string')) {
            mergedKeybinds[mode] = [...arr];
          }
        }
      }

      return {
        theme: parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : fallback.theme,
        soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : fallback.soundEnabled,
        keyMode: [4, 5, 6, 7, 8].includes(parsed.keyMode) ? parsed.keyMode : fallback.keyMode,
        testType: ['time', 'clicks', 'ln'].includes(parsed.testType) ? parsed.testType : fallback.testType,
        targetTime: clampNumber(parsed.targetTime, 1, 300, fallback.targetTime),
        targetClicks: clampNumber(parsed.targetClicks, 1, 10000, fallback.targetClicks),
        lnTargetHold: clampNumber(parsed.lnTargetHold, 50, 3000, fallback.lnTargetHold),
        lnTargetCount: clampNumber(parsed.lnTargetCount, 4, 500, fallback.lnTargetCount),
        centerAssign: ['left', 'center', 'right'].includes(parsed.centerAssign)
          ? parsed.centerAssign
          : fallback.centerAssign,
        keybinds: mergedKeybinds,
      };
    } catch {
      return fallback;
    }
  }

  function saveConfig() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }

  function clampNumber(value, min, max, fallback) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, Math.round(num)));
  }

  /* ========================================================================
     Session & Key Helpers
     ======================================================================== */
  function createEmptySession(keyCount) {
    return {
      startTime: 0,
      endTime: 0,
      taps: [], // { time, lane, hand }
      allTimes: [],
      handTimes: { left: [], right: [], center: [] },
      keyCounts: Array(keyCount).fill(0),
      keyHoldTimes: Array.from({ length: keyCount }, () => []),
      // LN mode tracking
      lnReleases: [], // { index, time, lane, hand, holdMs, offsetMs }
      lnOffsetsAll: [],
      lnOffsetsHand: { left: [], right: [], center: [] },
      keyLnOffsets: Array.from({ length: keyCount }, () => []),
    };
  }

  function getActiveKeybinds() {
    return config.keybinds[config.keyMode];
  }

  function getDisplayedKeybinds() {
    if (appState === 'rebinding' && rebindMode === 'sequential' && pendingKeybinds) {
      return pendingKeybinds;
    }
    return getActiveKeybinds();
  }

  function getCurrentTarget() {
    if (config.testType === 'time') return config.targetTime;
    if (config.testType === 'clicks') return config.targetClicks;
    return config.lnTargetCount;
  }

  function getHandForLane(laneIndex, keyCount = config.keyMode) {
    if (keyCount % 2 === 0) {
      return laneIndex < keyCount / 2 ? 'left' : 'right';
    }
    const mid = Math.floor(keyCount / 2);
    if (laneIndex < mid) return 'left';
    if (laneIndex > mid) return 'right';
    return config.centerAssign;
  }

  function getHandShortLabel(hand) {
    if (hand === 'left') return 'L';
    if (hand === 'right') return 'R';
    return 'THUMB';
  }

  function formatKeyCode(code) {
    if (!code) return '?';
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    if (code.startsWith('Numpad')) return 'NP' + code.slice(6);

    const special = {
      Space: 'SPACE',
      Semicolon: ';',
      Comma: ',',
      Period: '.',
      Slash: '/',
      Quote: "'",
      BracketLeft: '[',
      BracketRight: ']',
      Minus: '-',
      Equal: '=',
      Backquote: '`',
      Backslash: '\\',
      ShiftLeft: 'L-SHF',
      ShiftRight: 'R-SHF',
      ControlLeft: 'L-CTL',
      ControlRight: 'R-CTL',
      AltLeft: 'L-ALT',
      AltRight: 'R-ALT',
      ArrowLeft: '←',
      ArrowRight: '→',
      ArrowUp: '↑',
      ArrowDown: '↓',
      Enter: 'ENT',
      Backspace: 'BKSP',
      CapsLock: 'CAPS',
    };

    return special[code] || code.replace(/Left$/, 'L').replace(/Right$/, 'R');
  }

  function formatSignedMs(val, decimals = 1) {
    if (val === null || !Number.isFinite(val)) return '—';
    const sign = val > 0.05 ? '+' : '';
    return `${sign}${val.toFixed(decimals)}ms`;
  }

  /* ========================================================================
     Theme & Audio Toggle Handling
     ======================================================================== */
  function applyTheme(theme) {
    config.theme = theme;
    el.html.setAttribute('data-theme', theme);
    el.themeLabel.textContent = theme === 'dark' ? 'Dark' : 'Light';
    saveConfig();
    drawLiveKpsCanvas();
    if (lastResult) {
      renderResultChart(lastResult);
    }
  }

  function applySoundSetting(enabled) {
    config.soundEnabled = Boolean(enabled);
    el.soundToggle.setAttribute('aria-pressed', String(config.soundEnabled));
    el.soundLabel.textContent = config.soundEnabled ? 'SFX On' : 'Muted';
    saveConfig();
  }

  /* ========================================================================
     UI Rendering: Controls & Visualizer
     ======================================================================== */
  function renderControls() {
    // Key Mode
    el.keyModeGroup.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.keys) === config.keyMode);
    });

    // Test Type
    el.testTypeGroup.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.type === config.testType);
    });

    const isLn = config.testType === 'ln';
    el.standardTargetGroup.classList.toggle('hidden', isLn);
    el.lnSettingsRow.classList.toggle('hidden', !isLn);
    el.liveChartWrap.classList.toggle('hidden', isLn);
    el.legendLnZone.classList.toggle('hidden', !isLn);

    if (!isLn) {
      const isTime = config.testType === 'time';
      el.targetLabel.textContent = isTime ? 'Durasi (detik)' : 'Target Ketukan (taps)';
      el.customTargetUnit.textContent = isTime ? 's' : 'taps';
      el.customTargetInput.max = isTime ? '300' : '10000';

      const currentTarget = getCurrentTarget();
      const presets = PRESETS[config.testType];
      const isPreset = presets.includes(currentTarget);

      el.presetGroup.innerHTML = presets
        .map((val) => {
          const suffix = isTime ? 's' : '';
          const activeClass = val === currentTarget ? ' active' : '';
          return `<button type="button" class="seg-btn${activeClass}" data-target="${val}">${val}${suffix}</button>`;
        })
        .join('');

      const customWrap = el.customTargetInput.closest('.custom-input-wrap');
      if (isPreset) {
        el.customTargetInput.value = '';
        customWrap.classList.remove('active');
      } else {
        el.customTargetInput.value = String(currentTarget);
        customWrap.classList.add('active');
      }
    } else {
      // LN Hold presets & custom
      const isHoldPreset = PRESETS.lnHold.includes(config.lnTargetHold);
      el.lnHoldPresetGroup.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.hold) === config.lnTargetHold);
      });
      const holdWrap = el.customLnHoldInput.closest('.custom-input-wrap');
      if (isHoldPreset) {
        el.customLnHoldInput.value = '';
        holdWrap.classList.remove('active');
      } else {
        el.customLnHoldInput.value = String(config.lnTargetHold);
        holdWrap.classList.add('active');
      }

      // LN Count presets & custom
      const isCountPreset = PRESETS.lnCount.includes(config.lnTargetCount);
      el.lnCountPresetGroup.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.lncount) === config.lnTargetCount);
      });
      const countWrap = el.customLnCountInput.closest('.custom-input-wrap');
      if (isCountPreset) {
        el.customLnCountInput.value = '';
        countWrap.classList.remove('active');
      } else {
        el.customLnCountInput.value = String(config.lnTargetCount);
        countWrap.classList.add('active');
      }
    }

    // Odd-key center option (5K & 7K)
    const isOdd = config.keyMode % 2 === 1;
    el.centerKeyRow.classList.toggle('hidden', !isOdd);
    if (isOdd) {
      const midIdx = Math.floor(config.keyMode / 2);
      el.centerKeyName.textContent = formatKeyCode(getActiveKeybinds()[midIdx]);
      el.centerAssignGroup.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.assign === config.centerAssign);
      });
    }

    el.legendCenter.classList.toggle('hidden', !(isOdd && config.centerAssign === 'center'));
  }

  function renderVisualizer() {
    const binds = getDisplayedKeybinds();
    const isLn = config.testType === 'ln';
    const frag = document.createDocumentFragment();

    // Calculate Target Zone position on LN bar
    const maxBarMs = config.lnTargetHold * LN_BAR_SCALE_MULTIPLIER;
    const targetPct = (config.lnTargetHold / maxBarMs) * 100;
    const zoneStartPct = Math.max(0, ((config.lnTargetHold - LN_VISUAL_TOLERANCE_MS) / maxBarMs) * 100);
    const zoneEndPct = Math.min(100, ((config.lnTargetHold + LN_VISUAL_TOLERANCE_MS) / maxBarMs) * 100);
    const zoneWidthPct = Math.max(2, zoneEndPct - zoneStartPct);

    binds.forEach((code, idx) => {
      const hand = getHandForLane(idx);
      const slot = document.createElement('div');
      slot.className = 'keycap-slot';
      slot.dataset.lane = String(idx);

      const feedback = document.createElement('span');
      feedback.className = 'keycap-feedback';
      feedback.setAttribute('aria-hidden', 'true');
      slot.appendChild(feedback);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `keycap${isLn ? ' ln-mode' : ''}`;
      btn.dataset.lane = String(idx);
      btn.dataset.code = code;
      btn.dataset.hand = hand;
      btn.title =
        idx === 0
          ? `Lane 1 (${formatKeyCode(code)}) — klik untuk set keybind beruntun`
          : `Lane ${idx + 1} (${formatKeyCode(code)}) — klik untuk ubah keybind`;

      if (pressedCodes.has(code) && appState !== 'rebinding') {
        btn.classList.add('pressed');
      }

      let displayLabel = formatKeyCode(code);
      if (appState === 'rebinding') {
        if (rebindingLane === idx) {
          btn.classList.add('rebinding');
          displayLabel = `${idx + 1}/${config.keyMode}`;
        } else if (rebindMode === 'sequential' && idx < rebindingLane) {
          btn.classList.add('rebind-done');
        }
      }

      const meterHtml = isLn
        ? `
          <div class="ln-meter" aria-hidden="true">
            <div class="ln-meter-zone" style="left:${zoneStartPct.toFixed(1)}%;width:${zoneWidthPct.toFixed(1)}%"></div>
            <div class="ln-meter-target" style="left:${targetPct.toFixed(1)}%"></div>
            <div class="ln-meter-fill" data-zone="early" style="width:0%"></div>
          </div>
        `
        : '<span class="keycap-bar" aria-hidden="true"></span>';

      btn.innerHTML = `
        ${meterHtml}
        <span class="keycap-label">${escapeHtml(displayLabel)}</span>
        <span class="keycap-meta">
          <span class="keycap-hand">${getHandShortLabel(hand)}</span>
          <span class="keycap-count">${session.keyCounts[idx] || 0}</span>
        </span>
      `;

      btn.addEventListener('click', () => {
        btn.blur();
        if (idx === 0) {
          startSequentialRebind();
        } else {
          startSingleRebind(idx);
        }
      });

      slot.appendChild(btn);
      frag.appendChild(slot);
    });

    el.keyVisualizer.innerHTML = '';
    el.keyVisualizer.appendChild(frag);
    el.setKeybindBtn.classList.toggle('active', appState === 'rebinding' && rebindMode === 'sequential');
  }

  function updateKeycapVisual(laneIndex, isPressed) {
    const cap = el.keyVisualizer.querySelector(`.keycap[data-lane="${laneIndex}"]`);
    if (!cap) return;
    cap.classList.toggle('pressed', isPressed);
    const countEl = cap.querySelector('.keycap-count');
    if (countEl) {
      countEl.textContent = String(session.keyCounts[laneIndex] || 0);
    }
    if (!isPressed && config.testType === 'ln') {
      resetKeycapLnMeter(cap);
    }
  }

  function resetKeycapLnMeter(cap) {
    if (!cap) return;
    delete cap.dataset.lnZone;
    const fill = cap.querySelector('.ln-meter-fill');
    if (fill) {
      fill.style.width = '0%';
      fill.dataset.zone = 'early';
    }
  }

  function updateLnHoldMeters(now) {
    if (config.testType !== 'ln') return;
    const targetHold = config.lnTargetHold;
    const maxBarMs = targetHold * LN_BAR_SCALE_MULTIPLIER;

    for (const hold of activeHolds.values()) {
      const cap = el.keyVisualizer.querySelector(`.keycap[data-lane="${hold.lane}"]`);
      if (!cap) continue;
      const fill = cap.querySelector('.ln-meter-fill');
      if (!fill) continue;

      const heldMs = Math.max(0, now - hold.downTime);
      const pct = Math.min(100, (heldMs / maxBarMs) * 100);
      const diff = heldMs - targetHold;
      const zone =
        Math.abs(diff) <= LN_VISUAL_TOLERANCE_MS
          ? 'target'
          : diff > LN_VISUAL_TOLERANCE_MS
            ? 'late'
            : 'early';

      fill.style.width = `${pct.toFixed(1)}%`;
      fill.dataset.zone = zone;
      cap.dataset.lnZone = zone;
    }
  }

  function showLaneFeedback(laneIndex, text, grade) {
    const slot = el.keyVisualizer.querySelector(`.keycap-slot[data-lane="${laneIndex}"]`);
    if (!slot) return;
    const fb = slot.querySelector('.keycap-feedback');
    if (!fb) return;

    fb.textContent = text;
    fb.dataset.grade = grade;
    fb.classList.remove('show');
    // Force reflow to restart animation smoothly on fast consecutive releases
    void fb.offsetWidth;
    fb.classList.add('show');
  }

  function setStatus(state, message) {
    el.statusPill.dataset.state = state;
    el.statusText.textContent = message;
  }

  function showToast(message) {
    if (toastTimerId) clearTimeout(toastTimerId);
    el.feedbackToast.textContent = message;
    el.feedbackToast.classList.remove('hidden');
    toastTimerId = setTimeout(() => {
      el.feedbackToast.classList.add('hidden');
    }, 2800);
  }

  /* ========================================================================
     Sequential & Single Keybind Logic
     ======================================================================== */
  function startSequentialRebind() {
    if (appState === 'running') {
      showToast('Selesaikan atau tekan Esc/Tab dulu sebelum ganti keybind.');
      return;
    }
    if (appState === 'rebinding' && rebindMode === 'sequential') {
      cancelRebinding();
      return;
    }

    appState = 'rebinding';
    rebindMode = 'sequential';
    rebindingLane = 0;
    pendingKeybinds = [...getActiveKeybinds()];
    setStatus('rebinding', `Tekan tombol 1/${config.keyMode}... (Esc untuk batal)`);
    el.rebindHint.textContent = `Mode rebind beruntun aktif — tekan tombol 1/${config.keyMode}`;
    renderVisualizer();
  }

  function startSingleRebind(laneIdx) {
    if (appState === 'running') {
      showToast('Selesaikan atau tekan Esc/Tab dulu sebelum ganti keybind.');
      return;
    }
    if (appState === 'rebinding' && rebindMode === 'single' && rebindingLane === laneIdx) {
      cancelRebinding();
      return;
    }

    appState = 'rebinding';
    rebindMode = 'single';
    rebindingLane = laneIdx;
    pendingKeybinds = null;
    setStatus(
      'rebinding',
      `Tekan tombol baru untuk slot ${laneIdx + 1}/${config.keyMode} (Esc untuk batal)`
    );
    el.rebindHint.textContent = `Menunggu tombol untuk slot ${laneIdx + 1}/${config.keyMode}...`;
    renderVisualizer();
  }

  function cancelRebinding() {
    rebindMode = 'none';
    rebindingLane = -1;
    pendingKeybinds = null;
    appState = lastResult ? 'finished' : 'idle';
    if (appState === 'finished') {
      setStatus('finished', 'Tes selesai — tekan Esc / Tab untuk coba lagi');
    } else {
      setStatus('idle', getIdleStatusMessage());
    }
    el.rebindHint.textContent = 'Klik tombol paling kiri atau "Set Keybind" buat rebind beruntun';
    renderVisualizer();
  }

  function applyRebind(newCode) {
    if (BLOCKED_REBIND_CODES.has(newCode)) {
      if (newCode === 'Escape') {
        cancelRebinding();
        showToast('Pengaturan keybind dibatalkan.');
        return;
      }
      showToast('Tombol Tab dipakai buat shortcut Reset/Retry. Pilih tombol lain ya.');
      return;
    }

    if (rebindMode === 'sequential') {
      // Prevent duplicate against already-assigned earlier slots
      const dupIdx = pendingKeybinds.slice(0, rebindingLane).indexOf(newCode);
      if (dupIdx !== -1) {
        showToast(
          `Tombol ${formatKeyCode(newCode)} sudah dipakai di slot ${dupIdx + 1}/${config.keyMode}! Pilih tombol lain.`
        );
        return;
      }

      pendingKeybinds[rebindingLane] = newCode;

      if (rebindingLane + 1 < config.keyMode) {
        rebindingLane += 1;
        setStatus(
          'rebinding',
          `Tekan tombol ${rebindingLane + 1}/${config.keyMode}... (Esc untuk batal)`
        );
        el.rebindHint.textContent = `Slot sebelumnya tersimpan — lanjut tekan tombol ${rebindingLane + 1}/${config.keyMode}`;
        renderVisualizer();
      } else {
        // Finished all slots!
        config.keybinds[config.keyMode] = [...pendingKeybinds];
        saveConfig();
        rebindMode = 'none';
        rebindingLane = -1;
        pendingKeybinds = null;
        el.rebindHint.textContent = 'Klik tombol paling kiri atau "Set Keybind" buat rebind beruntun';
        renderControls();
        resetTest(false);
        showToast(`Keybind ${config.keyMode}K berhasil diperbarui!`);
      }
      return;
    }

    // Single slot rebind — prevent duplicate with any other lane
    const binds = getActiveKeybinds();
    const dupIdx = binds.findIndex((c, i) => i !== rebindingLane && c === newCode);
    if (dupIdx !== -1) {
      showToast(
        `Tombol ${formatKeyCode(newCode)} sudah dipakai di slot ${dupIdx + 1}/${config.keyMode}! Pilih tombol lain.`
      );
      return;
    }

    binds[rebindingLane] = newCode;
    saveConfig();
    const doneSlot = rebindingLane + 1;
    rebindMode = 'none';
    rebindingLane = -1;
    el.rebindHint.textContent = 'Klik tombol paling kiri atau "Set Keybind" buat rebind beruntun';
    renderControls();
    resetTest(false);
    showToast(`Slot ${doneSlot}/${config.keyMode} diubah ke ${formatKeyCode(newCode)}.`);
  }

  function resetCurrentModeKeybinds() {
    if (appState === 'running') {
      showToast('Reset tes dulu sebelum mengembalikan keybind default.');
      return;
    }
    config.keybinds[config.keyMode] = [...DEFAULT_KEYBINDS[config.keyMode]];
    saveConfig();
    rebindMode = 'none';
    rebindingLane = -1;
    pendingKeybinds = null;
    renderControls();
    resetTest(false);
    showToast(`Keybind ${config.keyMode}K dikembalikan ke default.`);
  }

  /* ========================================================================
     Benchmark Engine
     ======================================================================== */
  function getIdleStatusMessage() {
    if (config.testType === 'ln') {
      return `Mode LN (${config.lnTargetHold}ms) — tahan & lepas tombol di zona hijau buat mulai`;
    }
    return 'Siap — tekan tombol keybind mana saja buat mulai';
  }

  function clearCooldown() {
    cooldownUntil = 0;
    if (cooldownTimerId !== null) {
      clearTimeout(cooldownTimerId);
      cooldownTimerId = null;
    }
    el.resetBtn.classList.remove('cooldown');
  }

  function startPostTestCooldown() {
    clearCooldown();
    cooldownUntil = performance.now() + POST_TEST_COOLDOWN_MS;
    el.resetBtn.classList.add('cooldown');
    setStatus('finished', 'Tes selesai — mengunci hasil sebentar...');

    cooldownTimerId = setTimeout(() => {
      cooldownTimerId = null;
      cooldownUntil = 0;
      el.resetBtn.classList.remove('cooldown');
      if (appState === 'finished') {
        setStatus('finished', 'Tes selesai — tekan Esc atau Tab untuk langsung retry');
      }
    }, POST_TEST_COOLDOWN_MS);
  }

  function isInCooldown() {
    return appState === 'finished' && performance.now() < cooldownUntil;
  }

  function resetTest(clearResults = false) {
    stopTimers();
    clearCooldown();
    appState = 'idle';
    rebindMode = 'none';
    rebindingLane = -1;
    pendingKeybinds = null;
    activeHolds.clear();
    pressedCodes.clear();
    session = createEmptySession(config.keyMode);
    liveChartPoints = [];
    lastLiveSampleMs = -1;

    el.rebindHint.textContent = 'Klik tombol paling kiri atau "Set Keybind" buat rebind beruntun';
    setStatus('idle', getIdleStatusMessage());
    updateIdleHud();
    renderVisualizer();
    drawLiveKpsCanvas();

    if (clearResults) {
      lastResult = null;
      el.resultsContent.classList.add('hidden');
      el.emptyResults.classList.remove('hidden');
    }
  }

  function stopTimers() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (endTimerId !== null) {
      clearTimeout(endTimerId);
      endTimerId = null;
    }
  }

  function updateIdleHud() {
    if (config.testType === 'ln') {
      el.hudProgressLabel.textContent = 'Sisa LN';
      el.hudProgressValue.textContent = String(config.lnTargetCount);
      el.hudCountLabel.textContent = 'Done LN';
      el.hudTaps.textContent = '0';
      el.hudPrimaryLabel.textContent = 'Avg Offset';
      el.hudKps.textContent = '—';
      el.hudLeftLabel.textContent = 'Kiri Offset';
      el.hudLeftKps.textContent = '—';
      el.hudRightLabel.textContent = 'Kanan Offset';
      el.hudRightKps.textContent = '—';
      el.hudUrLabel.textContent = 'Release UR';
      el.hudUr.textContent = '—';
    } else {
      const isTime = config.testType === 'time';
      const target = getCurrentTarget();

      el.hudProgressLabel.textContent = isTime ? 'Sisa Waktu' : 'Sisa Taps';
      el.hudProgressValue.textContent = isTime ? `${target.toFixed(2)}s` : `${target}`;
      el.hudCountLabel.textContent = 'Total Taps';
      el.hudTaps.textContent = '0';
      el.hudPrimaryLabel.textContent = 'Overall KPS';
      el.hudKps.textContent = '0.00';
      el.hudLeftLabel.textContent = 'Kiri KPS';
      el.hudLeftKps.textContent = '0.00';
      el.hudRightLabel.textContent = 'Kanan KPS';
      el.hudRightKps.textContent = '0.00';
      el.hudUrLabel.textContent = 'Live UR';
      el.hudUr.textContent = '—';
      el.liveChartLeftVal.textContent = 'L 0.0';
      el.liveChartRightVal.textContent = 'R 0.0';
    }

    el.testProgressFill.style.width = '0%';
  }

  function startTest(firstPressTime) {
    appState = 'running';
    session = createEmptySession(config.keyMode);
    session.startTime = firstPressTime;
    liveChartPoints = [{ t: 0, left: 0, right: 0 }];
    lastLiveSampleMs = 0;

    if (config.testType === 'ln') {
      setStatus('running', `Tahan ${config.lnTargetHold}ms lalu lepas tepat di zona hijau!`);
    } else {
      setStatus('running', 'Tes berjalan... pertahankan ritme stabil!');
    }

    if (config.testType === 'time') {
      const targetMs = config.targetTime * 1000;
      endTimerId = setTimeout(() => {
        if (appState === 'running') {
          finishTest(session.startTime + targetMs);
        }
      }, targetMs);
    }

    rafId = requestAnimationFrame(tickLiveLoop);
  }

  function tickLiveLoop() {
    if (appState !== 'running') return;

    const currentNow = performance.now();
    const elapsedMs = Math.max(0, currentNow - session.startTime);

    if (config.testType === 'ln') {
      updateLnHoldMeters(currentNow);
      updateLnLiveHud();
      rafId = requestAnimationFrame(tickLiveLoop);
      return;
    }

    if (config.testType === 'time') {
      const targetMs = config.targetTime * 1000;
      if (elapsedMs >= targetMs) {
        finishTest(session.startTime + targetMs);
        return;
      }
      const remainingSec = Math.max(0, (targetMs - elapsedMs) / 1000);
      el.hudProgressValue.textContent = `${remainingSec.toFixed(2)}s`;
      el.testProgressFill.style.width = `${Math.min(100, (elapsedMs / targetMs) * 100)}%`;
    } else {
      const target = config.targetClicks;
      const rem = Math.max(0, target - session.taps.length);
      el.hudProgressValue.textContent = String(rem);
      el.testProgressFill.style.width = `${Math.min(100, (session.taps.length / target) * 100)}%`;
    }

    const elapsedSec = elapsedMs / 1000;
    const total = session.taps.length;
    el.hudTaps.textContent = String(total);

    if (elapsedSec >= 0.05) {
      el.hudKps.textContent = (total / elapsedSec).toFixed(2);
      el.hudLeftKps.textContent = (session.handTimes.left.length / elapsedSec).toFixed(2);
      el.hudRightKps.textContent = (session.handTimes.right.length / elapsedSec).toFixed(2);
    }

    const liveUr = computeIntervalUnstableRate(session.allTimes);
    el.hudUr.textContent = liveUr !== null ? liveUr.toFixed(1) : '—';

    // Sample Real-Time Live KPS Chart (1.0s moving window)
    if (elapsedMs - lastLiveSampleMs >= LIVE_CHART_SAMPLE_MS) {
      sampleLiveKpsChart(elapsedMs);
    }

    rafId = requestAnimationFrame(tickLiveLoop);
  }

  function updateLnLiveHud() {
    const done = session.lnReleases.length;
    const rem = Math.max(0, config.lnTargetCount - done);
    el.hudProgressValue.textContent = String(rem);
    el.hudTaps.textContent = String(done);
    el.testProgressFill.style.width = `${Math.min(100, (done / config.lnTargetCount) * 100)}%`;

    const avgAll = computeAverage(session.lnOffsetsAll);
    const avgL = computeAverage(session.lnOffsetsHand.left);
    const avgR = computeAverage(session.lnOffsetsHand.right);
    const relUr = computeValueUnstableRate(session.lnOffsetsAll);

    el.hudKps.textContent = formatSignedMs(avgAll, 1);
    el.hudLeftKps.textContent = formatSignedMs(avgL, 1);
    el.hudRightKps.textContent = formatSignedMs(avgR, 1);
    el.hudUr.textContent = relUr !== null ? relUr.toFixed(1) : '—';
  }

  function finishTest(endTimestamp) {
    if (appState !== 'running') return;
    stopTimers();
    appState = 'finished';
    session.endTime = endTimestamp;

    // Close active holds on Time/Clicks mode so hold time stats stay consistent
    if (config.testType !== 'ln') {
      for (const [code, hold] of activeHolds.entries()) {
        const holdMs = Math.max(0, endTimestamp - hold.downTime);
        session.keyHoldTimes[hold.lane].push(holdMs);
        activeHolds.delete(code);
      }
      // Final live chart sample at exact end
      sampleLiveKpsChart(Math.max(0, endTimestamp - session.startTime));
    } else {
      activeHolds.clear();
      el.keyVisualizer.querySelectorAll('.keycap').forEach(resetKeycapLnMeter);
    }

    el.testProgressFill.style.width = '100%';
    if (config.testType === 'time') {
      el.hudProgressValue.textContent = '0.00s';
    } else {
      el.hudProgressValue.textContent = '0';
    }

    startPostTestCooldown();

    const result = config.testType === 'ln' ? analyzeLnSession() : analyzeStandardSession();
    lastResult = result;

    // Sync final HUD figures cleanly
    if (result.kind === 'ln') {
      el.hudTaps.textContent = String(result.totalLn);
      el.hudKps.textContent = formatSignedMs(result.overallAvgOffset, 1);
      el.hudLeftKps.textContent = formatSignedMs(result.leftAvgOffset, 1);
      el.hudRightKps.textContent = formatSignedMs(result.rightAvgOffset, 1);
      el.hudUr.textContent = result.overallUr !== null ? result.overallUr.toFixed(1) : '—';
    } else {
      el.hudTaps.textContent = String(result.totalTaps);
      el.hudKps.textContent = result.overallKps !== null ? result.overallKps.toFixed(2) : '—';
      el.hudLeftKps.textContent = result.leftKps !== null ? result.leftKps.toFixed(2) : '—';
      el.hudRightKps.textContent = result.rightKps !== null ? result.rightKps.toFixed(2) : '—';
      el.hudUr.textContent = result.overallUr !== null ? result.overallUr.toFixed(1) : '—';
    }

    renderResults(result);
  }

  /* ========================================================================
     Live Real-Time KPS Mini Chart (Lightweight Canvas)
     ======================================================================== */
  function sampleLiveKpsChart(relNowMs) {
    lastLiveSampleMs = relNowMs;
    const winStart = Math.max(0, relNowMs - LIVE_CHART_WINDOW_MS);
    const spanSec = Math.max(0.25, (relNowMs - winStart) / 1000);

    const lCount = countInRange(session.handTimes.left, winStart, relNowMs);
    const rCount = countInRange(session.handTimes.right, winStart, relNowMs);

    const lKps = lCount / spanSec;
    const rKps = rCount / spanSec;

    liveChartPoints.push({ t: relNowMs, left: lKps, right: rKps });

    // Trim points older than history window
    const cutoff = relNowMs - LIVE_CHART_HISTORY_MS - 500;
    while (liveChartPoints.length > 2 && liveChartPoints[0].t < cutoff) {
      liveChartPoints.shift();
    }

    el.liveChartLeftVal.textContent = `L ${lKps.toFixed(1)}`;
    el.liveChartRightVal.textContent = `R ${rKps.toFixed(1)}`;
    drawLiveKpsCanvas();
  }

  function drawLiveKpsCanvas() {
    if (config.testType === 'ln') return;
    const canvas = el.liveKpsCanvas;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const width = parent.clientWidth || 500;
    const height = parent.clientHeight || 88;
    const dpr = window.devicePixelRatio || 1;

    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const colors = getThemeColors();
    const padTop = 10;
    const padBottom = 10;
    const padLeft = 8;
    const padRight = 38;
    const plotW = Math.max(10, width - padLeft - padRight);
    const plotH = Math.max(10, height - padTop - padBottom);

    // Determine dynamic Y max smoothly
    let peak = 6;
    for (let i = 0; i < liveChartPoints.length; i++) {
      const p = liveChartPoints[i];
      if (p.left > peak) peak = p.left;
      if (p.right > peak) peak = p.right;
    }
    const maxVal = Math.ceil((peak * 1.18) / 2) * 2;

    // Subtle horizontal guide lines
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillStyle = colors.tick;
    ctx.textAlign = 'right';

    const gridSteps = [0, 0.5, 1];
    gridSteps.forEach((ratio) => {
      const y = padTop + plotH * (1 - ratio);
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();
      const labelVal = (maxVal * ratio).toFixed(0);
      ctx.fillText(labelVal, width - 6, y + 3);
    });

    if (liveChartPoints.length < 2) {
      ctx.restore();
      return;
    }

    const latestT = liveChartPoints[liveChartPoints.length - 1].t;
    const minT = Math.max(0, latestT - LIVE_CHART_HISTORY_MS);
    const timeSpan = Math.max(2000, Math.min(LIVE_CHART_HISTORY_MS, latestT - minT || 2000));

    const mapX = (t) => padLeft + ((t - minT) / timeSpan) * plotW;
    const mapY = (val) => padTop + plotH - (Math.min(maxVal, Math.max(0, val)) / maxVal) * plotH;

    const drawLine = (key, strokeColor) => {
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < liveChartPoints.length; i++) {
        const pt = liveChartPoints[i];
        if (pt.t < minT) continue;
        const x = mapX(pt.t);
        const y = mapY(pt[key]);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      if (!started) return;

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();

      // Soft translucent fill under curve
      const lastPt = liveChartPoints[liveChartPoints.length - 1];
      const firstVisible = liveChartPoints.find((p) => p.t >= minT) || liveChartPoints[0];
      ctx.lineTo(mapX(lastPt.t), padTop + plotH);
      ctx.lineTo(mapX(firstVisible.t), padTop + plotH);
      ctx.closePath();
      ctx.fillStyle = hexToRgba(strokeColor, 0.1);
      ctx.fill();
    };

    drawLine('left', colors.left);
    drawLine('right', colors.right);

    ctx.restore();
  }

  /* ========================================================================
     Statistical Analysis — Standard (Time / Clicks) & LN Release
     ======================================================================== */
  function computeIntervalUnstableRate(timestampsMs) {
    // osu! standard UR = 10 * population std dev of inter-tap intervals (ms)
    if (!timestampsMs || timestampsMs.length < 3) return null;
    const intervals = [];
    for (let i = 1; i < timestampsMs.length; i++) {
      intervals.push(timestampsMs[i] - timestampsMs[i - 1]);
    }
    return computeValueUnstableRate(intervals);
  }

  function computeValueUnstableRate(valuesMs) {
    // 10 * population std dev of values (ms) — used for intervals & LN release offsets
    if (!valuesMs || valuesMs.length < 2) return null;
    const n = valuesMs.length;
    const mean = valuesMs.reduce((acc, v) => acc + v, 0) / n;
    let sumSq = 0;
    for (let i = 0; i < n; i++) {
      const diff = valuesMs[i] - mean;
      sumSq += diff * diff;
    }
    return 10 * Math.sqrt(sumSq / n);
  }

  function computeAverage(arr) {
    if (!arr || arr.length === 0) return null;
    return arr.reduce((acc, v) => acc + v, 0) / arr.length;
  }

  function computeReleaseAccuracy(offsets) {
    if (!offsets || offsets.length === 0) return null;
    let hits = 0;
    for (let i = 0; i < offsets.length; i++) {
      if (Math.abs(offsets[i]) <= LN_ACC_TOLERANCE_MS) hits += 1;
    }
    return (hits / offsets.length) * 100;
  }

  function analyzeStandardSession() {
    const binds = getActiveKeybinds();
    const totalTaps = session.taps.length;

    const durationSec =
      config.testType === 'time'
        ? config.targetTime
        : Math.max(0, (session.endTime - session.startTime) / 1000);

    const safeRate = (count) => (durationSec > 0.0005 ? count / durationSec : null);

    const leftTaps = session.handTimes.left.length;
    const rightTaps = session.handTimes.right.length;
    const centerTaps = session.handTimes.center.length;

    const overallKps = safeRate(totalTaps);
    const leftKps = safeRate(leftTaps);
    const rightKps = safeRate(rightTaps);
    const centerKps = safeRate(centerTaps);

    const overallUr = computeIntervalUnstableRate(session.allTimes);
    const leftUr = computeIntervalUnstableRate(session.handTimes.left);
    const rightUr = computeIntervalUnstableRate(session.handTimes.right);

    const lrTotal = leftTaps + rightTaps;
    const leftPct = lrTotal > 0 ? (leftTaps / lrTotal) * 100 : 50;
    const rightPct = lrTotal > 0 ? 100 - leftPct : 50;

    const perKey = binds.map((code, idx) => ({
      lane: idx,
      code,
      label: formatKeyCode(code),
      hand: getHandForLane(idx),
      taps: session.keyCounts[idx],
      pct: totalTaps > 0 ? (session.keyCounts[idx] / totalTaps) * 100 : 0,
      avgHoldMs: computeAverage(session.keyHoldTimes[idx]),
    }));

    const series = buildStaminaSeries(durationSec, session.handTimes.left, session.handTimes.right);
    const verdict = buildStandardVerdict({
      leftTaps,
      rightTaps,
      leftUr,
      rightUr,
      leftPct,
      rightPct,
    });

    return {
      kind: 'standard',
      keyMode: config.keyMode,
      testType: config.testType,
      target: getCurrentTarget(),
      centerAssign: config.centerAssign,
      totalTaps,
      durationSec,
      overallKps,
      overallUr,
      leftTaps,
      rightTaps,
      centerTaps,
      leftKps,
      rightKps,
      centerKps,
      leftUr,
      rightUr,
      leftPct,
      rightPct,
      perKey,
      series,
      verdict,
    };
  }

  function analyzeLnSession() {
    const binds = getActiveKeybinds();
    const totalLn = session.lnReleases.length;
    const durationSec = Math.max(0, (session.endTime - session.startTime) / 1000);

    const leftOffsets = session.lnOffsetsHand.left;
    const rightOffsets = session.lnOffsetsHand.right;
    const centerOffsets = session.lnOffsetsHand.center;

    const leftCount = leftOffsets.length;
    const rightCount = rightOffsets.length;
    const centerCount = centerOffsets.length;

    const overallUr = computeValueUnstableRate(session.lnOffsetsAll);
    const overallAvgOffset = computeAverage(session.lnOffsetsAll);
    const overallAcc = computeReleaseAccuracy(session.lnOffsetsAll);

    const leftUr = computeValueUnstableRate(leftOffsets);
    const rightUr = computeValueUnstableRate(rightOffsets);
    const leftAvgOffset = computeAverage(leftOffsets);
    const rightAvgOffset = computeAverage(rightOffsets);
    const leftAcc = computeReleaseAccuracy(leftOffsets);
    const rightAcc = computeReleaseAccuracy(rightOffsets);
    const centerAvgOffset = computeAverage(centerOffsets);

    const lrTotal = leftCount + rightCount;
    const leftPct = lrTotal > 0 ? (leftCount / lrTotal) * 100 : 50;
    const rightPct = lrTotal > 0 ? 100 - leftPct : 50;

    const perKey = binds.map((code, idx) => {
      const offsets = session.keyLnOffsets[idx];
      return {
        lane: idx,
        code,
        label: formatKeyCode(code),
        hand: getHandForLane(idx),
        count: offsets.length,
        avgOffset: computeAverage(offsets),
        acc: computeReleaseAccuracy(offsets),
        ur: computeValueUnstableRate(offsets),
      };
    });

    // Chart data: Release Offset (ms) per LN #1..N split by hand
    const labels = session.lnReleases.map((r) => `#${r.index}`);
    const leftSeries = session.lnReleases.map((r) =>
      r.hand === 'left' ? Number(r.offsetMs.toFixed(1)) : null
    );
    const rightSeries = session.lnReleases.map((r) =>
      r.hand === 'right' ? Number(r.offsetMs.toFixed(1)) : null
    );

    const verdict = buildLnVerdict({
      leftCount,
      rightCount,
      leftUr,
      rightUr,
      leftAvgOffset,
      rightAvgOffset,
      leftAcc,
      rightAcc,
    });

    return {
      kind: 'ln',
      keyMode: config.keyMode,
      targetHold: config.lnTargetHold,
      targetCount: config.lnTargetCount,
      centerAssign: config.centerAssign,
      totalLn,
      durationSec,
      overallUr,
      overallAvgOffset,
      overallAcc,
      leftCount,
      rightCount,
      centerCount,
      leftUr,
      rightUr,
      leftAvgOffset,
      rightAvgOffset,
      leftAcc,
      rightAcc,
      centerAvgOffset,
      leftPct,
      rightPct,
      perKey,
      series: { labels, leftSeries, rightSeries },
      verdict,
    };
  }

  function buildStaminaSeries(durationSec, leftTimesMs, rightTimesMs) {
    if (durationSec <= 0.05) {
      return {
        labels: ['0.0s'],
        leftKps: [0],
        rightKps: [0],
        windowSec: 1.0,
      };
    }

    const stepSec = durationSec <= 6 ? 0.25 : durationSec <= 20 ? 0.5 : 1.0;
    const windowSec = durationSec < 4 ? Math.max(0.5, durationSec / 2) : 1.0;
    const halfWin = windowSec / 2;

    const samplePoints = [];
    for (let t = 0; t < durationSec - 1e-6; t += stepSec) {
      samplePoints.push(Number(t.toFixed(2)));
    }
    samplePoints.push(Number(durationSec.toFixed(2)));

    const labels = [];
    const leftKps = [];
    const rightKps = [];

    for (const t of samplePoints) {
      const winStart = Math.max(0, t - halfWin);
      const winEnd = Math.min(durationSec, t + halfWin);
      const span = Math.max(0.05, winEnd - winStart);

      const lCount = countInRange(leftTimesMs, winStart * 1000, winEnd * 1000);
      const rCount = countInRange(rightTimesMs, winStart * 1000, winEnd * 1000);

      labels.push(`${t.toFixed(stepSec < 1 ? 1 : 0)}s`);
      leftKps.push(Number((lCount / span).toFixed(2)));
      rightKps.push(Number((rCount / span).toFixed(2)));
    }

    return { labels, leftKps, rightKps, windowSec };
  }

  function countInRange(sortedArr, minVal, maxVal) {
    if (!sortedArr.length) return 0;
    let lo = 0;
    let hi = sortedArr.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sortedArr[mid] < minVal) lo = mid + 1;
      else hi = mid;
    }
    const startIdx = lo;

    lo = startIdx;
    hi = sortedArr.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sortedArr[mid] <= maxVal) lo = mid + 1;
      else hi = mid;
    }
    return lo - startIdx;
  }

  function buildStandardVerdict({ leftTaps, rightTaps, leftUr, rightUr, leftPct, rightPct }) {
    if (leftTaps < 4 || rightTaps < 4 || leftUr === null || rightUr === null) {
      return {
        tone: 'neutral',
        badge: 'Data Minim',
        title: 'Ketukan per tangan belum cukup buat analisis UR',
        desc: 'Coba minimal 4+ ketukan di masing-masing tangan (kiri & kanan) supaya perbandingan konsistensi akurat.',
      };
    }

    const balDiff = Math.abs(leftPct - rightPct);
    const urDiff = Math.abs(leftUr - rightUr);
    const leftMoreStable = leftUr < rightUr;
    const dominantHand = leftPct > rightPct ? 'Tangan Kiri' : 'Tangan Kanan';

    if (urDiff <= 10 && balDiff <= 4) {
      return {
        tone: 'balanced',
        badge: 'Seimbang',
        title: 'Kedua tangan seimbang & konsisten!',
        desc: `Balance ${leftPct.toFixed(1)}% L / ${rightPct.toFixed(1)}% R dengan selisih UR cuma ${urDiff.toFixed(1)}. Kontrol kiri dan kanan sudah solid.`,
      };
    }

    if (urDiff > 10) {
      const winner = leftMoreStable ? 'Tangan Kiri' : 'Tangan Kanan';
      const weaker = leftMoreStable ? 'tangan kanan' : 'tangan kiri';
      const tone = leftMoreStable ? 'left' : 'right';

      let extra = `Balance berada di ${leftPct.toFixed(1)}% L / ${rightPct.toFixed(1)}% R.`;
      if (balDiff > 6) {
        extra = `${dominantHand} juga lebih dominan jumlah tap-nya (${leftPct.toFixed(1)}% L / ${rightPct.toFixed(1)}% R).`;
      }

      return {
        tone,
        badge: leftMoreStable ? 'Kiri Stabil' : 'Kanan Stabil',
        title: `${winner} lebih stabil (UR lebih rendah ${urDiff.toFixed(1)} poin)`,
        desc: `Ritme ${weaker} masih sedikit goyah (UR ${leftMoreStable ? rightUr.toFixed(1) : leftUr.toFixed(1)} vs ${leftMoreStable ? leftUr.toFixed(1) : rightUr.toFixed(1)}). ${extra}`,
      };
    }

    const tone = leftPct > rightPct ? 'left' : 'right';
    return {
      tone,
      badge: 'Balance Miring',
      title: `Konsistensi mirip, tapi ${dominantHand} lebih dominan`,
      desc: `UR kiri (${leftUr.toFixed(1)}) dan kanan (${rightUr.toFixed(1)}) beda tipis, namun rasio tap condong ke ${dominantHand.toLowerCase()} (${leftPct.toFixed(1)}% L / ${rightPct.toFixed(1)}% R).`,
    };
  }

  function describeOffsetTendency(avg) {
    if (avg === null) return 'belum ada data';
    if (avg > 12) return `cenderung late (${formatSignedMs(avg)})`;
    if (avg < -12) return `cenderung early (${formatSignedMs(avg)})`;
    return `tepat sasaran (${formatSignedMs(avg)})`;
  }

  function buildLnVerdict({
    leftCount,
    rightCount,
    leftUr,
    rightUr,
    leftAvgOffset,
    rightAvgOffset,
    leftAcc,
    rightAcc,
  }) {
    if (leftCount < 3 || rightCount < 3 || leftUr === null || rightUr === null) {
      return {
        tone: 'neutral',
        badge: 'Data Minim',
        title: 'Release LN per tangan masih terlalu sedikit',
        desc: 'Coba minimal 3+ LN release di tangan kiri dan tangan kanan biar analisis Release UR dan kecenderungan early/late akurat.',
      };
    }

    const urDiff = Math.abs(leftUr - rightUr);
    const leftBetterUr = leftUr < rightUr;
    const tendencyNote = `Kiri ${describeOffsetTendency(leftAvgOffset)}, Kanan ${describeOffsetTendency(rightAvgOffset)}.`;

    if (urDiff <= 15 && Math.abs((leftAcc || 0) - (rightAcc || 0)) <= 8) {
      return {
        tone: 'balanced',
        badge: 'LN Solid',
        title: 'Kontrol release kiri & kanan seimbang!',
        desc: `Release UR beda tipis (${leftUr.toFixed(1)} L vs ${rightUr.toFixed(1)} R) dengan akurasi ${leftAcc.toFixed(0)}% L / ${rightAcc.toFixed(0)}% R. ${tendencyNote}`,
      };
    }

    const winner = leftBetterUr ? 'Tangan Kiri' : 'Tangan Kanan';
    const tone = leftBetterUr ? 'left' : 'right';
    return {
      tone,
      badge: leftBetterUr ? 'Kiri Presisi' : 'Kanan Presisi',
      title: `${winner} lebih konsisten melepas LN (Release UR ${leftBetterUr ? leftUr.toFixed(1) : rightUr.toFixed(1)})`,
      desc: `Selisih Release UR ${urDiff.toFixed(1)} poin (Acc ${leftAcc.toFixed(0)}% L vs ${rightAcc.toFixed(0)}% R). ${tendencyNote}`,
    };
  }

  /* ========================================================================
     Results Rendering (No Overall Duplication)
     ======================================================================== */
  function renderResults(res) {
    el.emptyResults.classList.add('hidden');
    el.resultsContent.classList.remove('hidden');

    if (res.kind === 'ln') {
      renderLnResults(res);
    } else {
      renderStandardResults(res);
    }

    // Balance bar (shared across both modes)
    el.resBalanceLeft.textContent = `${res.leftPct.toFixed(1)}% L`;
    el.resBalanceRight.textContent = `${res.rightPct.toFixed(1)}% R`;
    el.balanceFillLeft.style.width = `${res.leftPct.toFixed(2)}%`;

    // Verdict
    el.verdictBox.dataset.tone = res.verdict.tone;
    el.verdictBadge.textContent = res.verdict.badge;
    el.verdictTitle.textContent = res.verdict.title;
    el.verdictDesc.textContent = res.verdict.desc;

    // Chart
    renderResultChart(res);
  }

  function renderStandardResults(res) {
    el.compareHeading.textContent = 'Komparasi Tangan Kiri vs Kanan';
    el.compareSubheading.textContent = 'Perbandingan kecepatan (KPS) dan kestabilan (UR) antar tangan';

    const modeBadge =
      res.testType === 'time'
        ? `${res.keyMode}K · ${res.target}s · ${res.totalTaps} taps`
        : `${res.keyMode}K · ${res.target} taps · ${res.durationSec.toFixed(2)}s`;
    el.resultMetaBadge.textContent = modeBadge;

    if (res.keyMode % 2 === 1 && res.centerAssign === 'center') {
      const cKps = res.centerKps !== null ? `${res.centerKps.toFixed(2)} KPS` : '—';
      el.centerSummaryBadge.textContent = `Thumb: ${res.centerTaps} taps (${cKps})`;
      el.centerSummaryBadge.classList.remove('hidden');
    } else {
      el.centerSummaryBadge.classList.add('hidden');
    }

    el.leftMetricsGrid.classList.remove('cols-3');
    el.rightMetricsGrid.classList.remove('cols-3');
    el.resLeftMetric3.classList.add('hidden');
    el.resRightMetric3.classList.add('hidden');

    el.resLeftTaps.textContent = `${res.leftTaps} taps`;
    el.resLeftLabel1.textContent = 'KPS Kiri';
    el.resLeftVal1.textContent = res.leftKps !== null ? res.leftKps.toFixed(2) : '—';
    el.resLeftLabel2.textContent = 'UR Kiri';
    el.resLeftVal2.textContent = res.leftUr !== null ? res.leftUr.toFixed(2) : '—';

    el.resRightTaps.textContent = `${res.rightTaps} taps`;
    el.resRightLabel1.textContent = 'KPS Kanan';
    el.resRightVal1.textContent = res.rightKps !== null ? res.rightKps.toFixed(2) : '—';
    el.resRightLabel2.textContent = 'UR Kanan';
    el.resRightVal2.textContent = res.rightUr !== null ? res.rightUr.toFixed(2) : '—';

    el.balanceTitle.textContent = 'Hand Balance';

    el.chartTitle.textContent = 'Grafik Stamina & Speed (KPS)';
    el.chartSubtitle.textContent =
      'KPS Tangan Kiri vs Tangan Kanan sepanjang tes buat lihat kapan stamina mulai turun';
    el.chartWindowBadge.textContent = `Window ${res.series.windowSec.toFixed(1)}s`;

    el.breakdownTitle.textContent = 'Per-Key Breakdown';
    el.breakdownSubtitle.textContent =
      'Jumlah tap & rata-rata hold time (ms) tiap jari buat deteksi jari lemah atau potensi fingerlock';

    renderStandardPerKey(res);
  }

  function renderLnResults(res) {
    el.compareHeading.textContent = 'Komparasi LN Release — Kiri vs Kanan';
    el.compareSubheading.textContent = `Target Hold ${res.targetHold}ms · Toleransi Akurasi ±${LN_ACC_TOLERANCE_MS}ms`;

    const overallAccStr = res.overallAcc !== null ? `${res.overallAcc.toFixed(1)}% Acc` : '—';
    el.resultMetaBadge.textContent = `${res.keyMode}K LN · ${res.targetHold}ms · ${overallAccStr}`;

    if (res.keyMode % 2 === 1 && res.centerAssign === 'center') {
      el.centerSummaryBadge.textContent = `Thumb: ${res.centerCount} LN (${formatSignedMs(res.centerAvgOffset)})`;
      el.centerSummaryBadge.classList.remove('hidden');
    } else {
      el.centerSummaryBadge.classList.add('hidden');
    }

    el.leftMetricsGrid.classList.add('cols-3');
    el.rightMetricsGrid.classList.add('cols-3');
    el.resLeftMetric3.classList.remove('hidden');
    el.resRightMetric3.classList.remove('hidden');

    el.resLeftTaps.textContent = `${res.leftCount} LN`;
    el.resLeftLabel1.textContent = 'Release UR';
    el.resLeftVal1.textContent = res.leftUr !== null ? res.leftUr.toFixed(1) : '—';
    el.resLeftLabel2.textContent = 'Avg Offset';
    el.resLeftVal2.textContent = formatSignedMs(res.leftAvgOffset, 1);
    el.resLeftVal3.textContent = res.leftAcc !== null ? `${res.leftAcc.toFixed(1)}%` : '—';

    el.resRightTaps.textContent = `${res.rightCount} LN`;
    el.resRightLabel1.textContent = 'Release UR';
    el.resRightVal1.textContent = res.rightUr !== null ? res.rightUr.toFixed(1) : '—';
    el.resRightLabel2.textContent = 'Avg Offset';
    el.resRightVal2.textContent = formatSignedMs(res.rightAvgOffset, 1);
    el.resRightVal3.textContent = res.rightAcc !== null ? `${res.rightAcc.toFixed(1)}%` : '—';

    el.balanceTitle.textContent = 'Distribusi LN';

    el.chartTitle.textContent = 'Grafik Release Offset per LN (ms)';
    el.chartSubtitle.textContent =
      'Negatif (-) = Early, Positif (+) = Late. Pantau apakah release makin telat di akhir sesi';
    el.chartWindowBadge.textContent = `Target 0ms (±${LN_ACC_TOLERANCE_MS}ms)`;

    el.breakdownTitle.textContent = 'Per-Key Release Breakdown';
    el.breakdownSubtitle.textContent =
      'Rata-rata release offset (ms) & akurasi tiap jari buat deteksi jari paling lengket (sticky finger)';

    renderLnPerKey(res);
  }

  function renderStandardPerKey(res) {
    const maxKeyTaps = Math.max(1, ...res.perKey.map((k) => k.taps));
    const nonCenterKeys = res.perKey.filter((k) => k.hand !== 'center');
    const avgNonCenterTaps =
      nonCenterKeys.length > 0
        ? nonCenterKeys.reduce((a, k) => a + k.taps, 0) / nonCenterKeys.length
        : 0;

    const validHolds = res.perKey.filter((k) => k.avgHoldMs !== null).map((k) => k.avgHoldMs);
    const avgAllHold = computeAverage(validHolds);

    el.perKeyGrid.innerHTML = res.perKey
      .map((item) => {
        const fillPct = (item.taps / maxKeyTaps) * 100;
        const holdStr = item.avgHoldMs !== null ? `${item.avgHoldMs.toFixed(1)} ms` : '—';

        let flagHtml = '';
        if (res.totalTaps >= 20) {
          if (item.hand !== 'center' && avgNonCenterTaps > 0 && item.taps < avgNonCenterTaps * 0.65) {
            flagHtml = `<span class="key-flag">Tap paling rendah</span>`;
          } else if (
            item.avgHoldMs !== null &&
            avgAllHold !== null &&
            item.avgHoldMs > 70 &&
            item.avgHoldMs > avgAllHold * 1.4
          ) {
            flagHtml = `<span class="key-flag">Hold lama (cek release)</span>`;
          }
        }

        return `
          <div class="key-stat-card" data-hand="${item.hand}">
            <div class="key-stat-top">
              <span class="key-stat-name">${escapeHtml(item.label)}</span>
              <span class="key-stat-hand">${getHandShortLabel(item.hand)}</span>
            </div>
            <div class="key-mini-bar" aria-hidden="true">
              <div class="key-mini-fill" style="width: ${fillPct.toFixed(1)}%"></div>
            </div>
            <div class="key-stat-rows">
              <div class="key-stat-row">
                <span>Taps</span>
                <strong class="mono">${item.taps} (${item.pct.toFixed(1)}%)</strong>
              </div>
              <div class="key-stat-row">
                <span>Avg Hold</span>
                <strong class="mono">${holdStr}</strong>
              </div>
            </div>
            ${flagHtml}
          </div>
        `;
      })
      .join('');
  }

  function renderLnPerKey(res) {
    const maxCount = Math.max(1, ...res.perKey.map((k) => k.count));

    // Find stickiest finger (highest positive avg offset >= 18ms)
    let stickiestLane = -1;
    let maxPosOffset = 18;
    res.perKey.forEach((k) => {
      if (k.count >= 2 && k.avgOffset !== null && k.avgOffset > maxPosOffset) {
        maxPosOffset = k.avgOffset;
        stickiestLane = k.lane;
      }
    });

    el.perKeyGrid.innerHTML = res.perKey
      .map((item) => {
        const fillPct = (item.count / maxCount) * 100;
        const offsetStr = formatSignedMs(item.avgOffset, 1);
        const accStr = item.acc !== null ? `${item.acc.toFixed(0)}%` : '—';
        const urStr = item.ur !== null ? item.ur.toFixed(1) : '—';

        let offsetClass = '';
        if (item.avgOffset !== null) {
          if (Math.abs(item.avgOffset) <= 12) offsetClass = 'offset-ok';
          else if (item.avgOffset > 12) offsetClass = 'offset-pos';
          else offsetClass = 'offset-neg';
        }

        let flagHtml = '';
        if (item.lane === stickiestLane) {
          flagHtml = `<span class="key-flag flag-danger">Sticky finger (paling late)</span>`;
        } else if (item.count >= 2 && item.avgOffset !== null && item.avgOffset > 20) {
          flagHtml = `<span class="key-flag flag-danger">Cenderung late</span>`;
        } else if (item.count >= 2 && item.avgOffset !== null && item.avgOffset < -20) {
          flagHtml = `<span class="key-flag">Cenderung early</span>`;
        }

        return `
          <div class="key-stat-card" data-hand="${item.hand}">
            <div class="key-stat-top">
              <span class="key-stat-name">${escapeHtml(item.label)}</span>
              <span class="key-stat-hand">${getHandShortLabel(item.hand)}</span>
            </div>
            <div class="key-mini-bar" aria-hidden="true">
              <div class="key-mini-fill" style="width: ${fillPct.toFixed(1)}%"></div>
            </div>
            <div class="key-stat-rows">
              <div class="key-stat-row">
                <span>Avg Offset</span>
                <strong class="mono ${offsetClass}">${offsetStr}</strong>
              </div>
              <div class="key-stat-row">
                <span>Acc / LN</span>
                <strong class="mono">${accStr} (${item.count})</strong>
              </div>
              <div class="key-stat-row">
                <span>Rel. UR</span>
                <strong class="mono">${urStr}</strong>
              </div>
            </div>
            ${flagHtml}
          </div>
        `;
      })
      .join('');
  }

  /* ========================================================================
     Result Chart (Chart.js + Lightweight Canvas Fallback)
     ======================================================================== */
  function getThemeColors() {
    const style = getComputedStyle(document.documentElement);
    return {
      left: style.getPropertyValue('--left-color').trim() || '#06b6d4',
      right: style.getPropertyValue('--right-color').trim() || '#a855f7',
      ok: style.getPropertyValue('--ok-color').trim() || '#10b981',
      grid: style.getPropertyValue('--chart-grid').trim() || 'rgba(148,163,184,0.12)',
      tick: style.getPropertyValue('--chart-tick').trim() || '#94a3b8',
      text: style.getPropertyValue('--text').trim() || '#eef2f7',
      surface: style.getPropertyValue('--surface').trim() || '#121620',
    };
  }

  function renderResultChart(res) {
    const colors = getThemeColors();

    if (typeof window.Chart !== 'function') {
      if (res.kind === 'ln') {
        renderFallbackCanvasChart(
          res.series.labels,
          res.series.leftSeries.map((v) => v ?? 0),
          res.series.rightSeries.map((v) => v ?? 0),
          colors,
          true
        );
      } else {
        renderFallbackCanvasChart(
          res.series.labels,
          res.series.leftKps,
          res.series.rightKps,
          colors,
          false
        );
      }
      return;
    }

    if (chartInstance) {
      chartInstance.destroy();
      chartInstance = null;
    }

    const ctx = el.staminaChart.getContext('2d');

    if (res.kind === 'ln') {
      const zeroLine = res.series.labels.map(() => 0);
      chartInstance = new window.Chart(ctx, {
        type: 'line',
        data: {
          labels: res.series.labels,
          datasets: [
            {
              label: 'Target (0ms)',
              data: zeroLine,
              borderColor: hexToRgba(colors.ok, 0.55),
              borderWidth: 1.5,
              borderDash: [5, 5],
              pointRadius: 0,
              fill: false,
            },
            {
              label: 'Tangan Kiri (ms)',
              data: res.series.leftSeries,
              borderColor: colors.left,
              backgroundColor: hexToRgba(colors.left, 0.14),
              borderWidth: 2.3,
              pointRadius: 3.5,
              pointHoverRadius: 5.5,
              spanGaps: true,
              tension: 0.25,
              fill: false,
            },
            {
              label: 'Tangan Kanan (ms)',
              data: res.series.rightSeries,
              borderColor: colors.right,
              backgroundColor: hexToRgba(colors.right, 0.14),
              borderWidth: 2.3,
              pointRadius: 3.5,
              pointHoverRadius: 5.5,
              spanGaps: true,
              tension: 0.25,
              fill: false,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 220 },
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              position: 'top',
              align: 'end',
              labels: {
                color: colors.text,
                usePointStyle: true,
                pointStyle: 'circle',
                boxWidth: 8,
                padding: 14,
                font: { family: "'Inter', sans-serif", size: 12, weight: '600' },
              },
            },
            tooltip: {
              backgroundColor: colors.surface,
              titleColor: colors.text,
              bodyColor: colors.text,
              borderColor: colors.grid,
              borderWidth: 1,
              padding: 10,
              callbacks: {
                label(context) {
                  if (context.datasetIndex === 0) return null;
                  const val = context.parsed.y;
                  if (val === null || val === undefined) return null;
                  const sign = val > 0 ? '+' : '';
                  return ` ${context.dataset.label}: ${sign}${Number(val).toFixed(1)} ms`;
                },
              },
            },
          },
          scales: {
            x: {
              grid: { color: colors.grid },
              ticks: {
                color: colors.tick,
                maxTicksLimit: 12,
                font: { family: "'JetBrains Mono', monospace", size: 11 },
              },
            },
            y: {
              grid: { color: colors.grid },
              ticks: {
                color: colors.tick,
                font: { family: "'JetBrains Mono', monospace", size: 11 },
                callback(val) {
                  return `${val > 0 ? '+' : ''}${val}ms`;
                },
              },
              title: {
                display: true,
                text: 'Offset (ms)',
                color: colors.tick,
                font: { family: "'Inter', sans-serif", size: 11, weight: '600' },
              },
            },
          },
        },
      });
      return;
    }

    // Standard Stamina KPS Chart
    const { labels, leftKps, rightKps } = res.series;
    chartInstance = new window.Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Tangan Kiri (KPS)',
            data: leftKps,
            borderColor: colors.left,
            backgroundColor: hexToRgba(colors.left, 0.12),
            borderWidth: 2.5,
            pointRadius: labels.length > 30 ? 0 : 2.5,
            pointHoverRadius: 5,
            tension: 0.3,
            fill: true,
          },
          {
            label: 'Tangan Kanan (KPS)',
            data: rightKps,
            borderColor: colors.right,
            backgroundColor: hexToRgba(colors.right, 0.12),
            borderWidth: 2.5,
            pointRadius: labels.length > 30 ? 0 : 2.5,
            pointHoverRadius: 5,
            tension: 0.3,
            fill: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 220 },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: {
              color: colors.text,
              usePointStyle: true,
              pointStyle: 'circle',
              boxWidth: 8,
              padding: 16,
              font: { family: "'Inter', sans-serif", size: 12, weight: '600' },
            },
          },
          tooltip: {
            backgroundColor: colors.surface,
            titleColor: colors.text,
            bodyColor: colors.text,
            borderColor: colors.grid,
            borderWidth: 1,
            padding: 10,
            callbacks: {
              label(context) {
                return ` ${context.dataset.label}: ${Number(context.parsed.y).toFixed(2)} KPS`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { color: colors.grid },
            ticks: {
              color: colors.tick,
              maxTicksLimit: 10,
              font: { family: "'JetBrains Mono', monospace", size: 11 },
            },
          },
          y: {
            beginAtZero: true,
            grid: { color: colors.grid },
            ticks: {
              color: colors.tick,
              font: { family: "'JetBrains Mono', monospace", size: 11 },
            },
            title: {
              display: true,
              text: 'KPS',
              color: colors.tick,
              font: { family: "'Inter', sans-serif", size: 11, weight: '600' },
            },
          },
        },
      },
    });
  }

  function renderFallbackCanvasChart(labels, leftData, rightData, colors, signed) {
    const canvas = el.staminaChart;
    const parent = canvas.parentElement;
    const dpr = window.devicePixelRatio || 1;
    const width = parent.clientWidth || 600;
    const height = parent.clientHeight || 260;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const pad = { top: 24, right: 18, bottom: 30, left: 46 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const allVals = [...leftData, ...rightData];
    let minVal = signed ? Math.min(-40, ...allVals) : 0;
    let maxVal = signed ? Math.max(40, ...allVals) : Math.max(2, ...allVals) * 1.12;
    if (maxVal === minVal) maxVal += 10;

    const mapY = (v) => pad.top + plotH - ((v - minVal) / (maxVal - minVal)) * plotH;

    ctx.font = '11px monospace';
    ctx.fillStyle = colors.tick;
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;

    for (let i = 0; i <= 4; i++) {
      const val = minVal + ((maxVal - minVal) * (4 - i)) / 4;
      const y = mapY(val);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      ctx.fillText(val.toFixed(0), 4, y + 4);
    }

    const drawSeries = (data, color) => {
      if (!data.length) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      data.forEach((v, idx) => {
        const x = pad.left + (data.length === 1 ? plotW / 2 : (idx / (data.length - 1)) * plotW);
        const y = mapY(v);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    };

    drawSeries(leftData, colors.left);
    drawSeries(rightData, colors.right);
  }

  function hexToRgba(hex, alpha) {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return `rgba(6, 182, 212, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ========================================================================
     Keyboard Input Handling (High-Precision, Zero-Repeat, Cooldown)
     ======================================================================== */
  function isTypingInInput(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
  }

  function handleKeyDown(e) {
    const now = performance.now();

    if (isTypingInInput(e.target)) {
      if (e.code === 'Escape' || e.code === 'Enter') {
        e.target.blur();
      }
      return;
    }

    // Active key rebinding
    if (appState === 'rebinding') {
      e.preventDefault();
      if (e.repeat) return;
      applyRebind(e.code);
      return;
    }

    // Quick Reset / Retry shortcuts (Esc or Tab) with 800ms post-test cooldown
    if (e.code === 'Escape' || e.code === 'Tab') {
      e.preventDefault();
      if (e.repeat) return;
      if (isInCooldown()) return;
      resetTest(false);
      return;
    }

    // Match against active keybinds
    const binds = getActiveKeybinds();
    const laneIdx = binds.indexOf(e.code);
    if (laneIdx === -1) return;

    // Prevent Space scroll / default browser action
    e.preventDefault();

    // Critical: ignore OS auto-repeat when key is held down
    if (e.repeat) return;

    pressedCodes.add(e.code);

    // If test already finished, flash keycap visually without recording new taps
    if (appState === 'finished') {
      updateKeycapVisual(laneIdx, true);
      return;
    }

    playHitSound('down');

    // Start test automatically on first keypress
    if (appState === 'idle') {
      startTest(now);
    }

    // Guard against late keypresses right after time limit expires
    if (config.testType === 'time' && now - session.startTime >= config.targetTime * 1000) {
      finishTest(session.startTime + config.targetTime * 1000);
      return;
    }

    if (config.testType === 'ln') {
      // LN mode: begin hold tracking; release is recorded on keyup
      activeHolds.set(e.code, { downTime: now, lane: laneIdx });
      updateKeycapVisual(laneIdx, true);
      return;
    }

    // Standard Time / Clicks mode tap recording
    const relTime = now - session.startTime;
    const hand = getHandForLane(laneIdx);

    session.taps.push({ time: relTime, lane: laneIdx, hand });
    session.allTimes.push(relTime);
    session.handTimes[hand].push(relTime);
    session.keyCounts[laneIdx] += 1;
    activeHolds.set(e.code, { downTime: now, lane: laneIdx });

    updateKeycapVisual(laneIdx, true);

    if (config.testType === 'clicks' && session.taps.length >= config.targetClicks) {
      finishTest(now);
    }
  }

  function handleKeyUp(e) {
    const now = performance.now();
    const binds = getActiveKeybinds();
    const laneIdx = binds.indexOf(e.code);

    if (pressedCodes.has(e.code)) {
      pressedCodes.delete(e.code);
      if (laneIdx !== -1) {
        updateKeycapVisual(laneIdx, false);
      }
    }

    if (!activeHolds.has(e.code)) return;

    const hold = activeHolds.get(e.code);
    activeHolds.delete(e.code);

    if (appState !== 'running') return;

    const holdMs = Math.max(0, now - hold.downTime);

    if (config.testType === 'ln') {
      const offsetMs = holdMs - config.lnTargetHold;
      const absOff = Math.abs(offsetMs);
      const rounded = Math.round(offsetMs);

      let fbText = '';
      let fbGrade = 'good';
      if (absOff <= LN_PERFECT_MS) {
        fbText = 'PERFECT';
        fbGrade = 'perfect';
      } else if (absOff <= LN_ACC_TOLERANCE_MS) {
        fbText = `${rounded >= 0 ? '+' : ''}${rounded}ms`;
        fbGrade = 'good';
      } else if (offsetMs < 0) {
        fbText = `${rounded}ms EARLY`;
        fbGrade = 'early';
      } else {
        fbText = `+${rounded}ms LATE`;
        fbGrade = 'late';
      }

      playHitSound(fbGrade === 'perfect' ? 'perfect' : 'up');
      showLaneFeedback(hold.lane, fbText, fbGrade);

      const hand = getHandForLane(hold.lane);
      session.lnReleases.push({
        index: session.lnReleases.length + 1,
        time: now - session.startTime,
        lane: hold.lane,
        hand,
        holdMs,
        offsetMs,
      });
      session.lnOffsetsAll.push(offsetMs);
      session.lnOffsetsHand[hand].push(offsetMs);
      session.keyLnOffsets[hold.lane].push(offsetMs);
      session.keyCounts[hold.lane] += 1;

      updateKeycapVisual(hold.lane, false);
      updateLnLiveHud();

      if (session.lnReleases.length >= config.lnTargetCount) {
        finishTest(now);
      }
      return;
    }

    // Standard mode release tick + hold time tracking
    playHitSound('up');
    session.keyHoldTimes[hold.lane].push(holdMs);
  }

  function handleWindowBlur() {
    const now = performance.now();
    pressedCodes.clear();
    el.keyVisualizer.querySelectorAll('.keycap').forEach((cap) => {
      cap.classList.remove('pressed');
      if (config.testType === 'ln') resetKeycapLnMeter(cap);
    });

    if (appState === 'running' && config.testType !== 'ln') {
      for (const [code, hold] of activeHolds.entries()) {
        session.keyHoldTimes[hold.lane].push(Math.max(0, now - hold.downTime));
        activeHolds.delete(code);
      }
    } else {
      activeHolds.clear();
    }
  }

  /* ========================================================================
     Control Event Listeners
     ======================================================================== */
  function bindEvents() {
    el.soundToggle.addEventListener('click', () => {
      el.soundToggle.blur();
      applySoundSetting(!config.soundEnabled);
      if (config.soundEnabled) {
        playHitSound('down');
      }
    });

    el.themeToggle.addEventListener('click', () => {
      el.themeToggle.blur();
      applyTheme(config.theme === 'dark' ? 'light' : 'dark');
    });

    el.keyModeGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      const newMode = Number(btn.dataset.keys);
      if (newMode === config.keyMode) return;
      config.keyMode = newMode;
      saveConfig();
      renderControls();
      resetTest(false);
    });

    el.testTypeGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      const newType = btn.dataset.type;
      if (newType === config.testType) return;
      config.testType = newType;
      saveConfig();
      renderControls();
      resetTest(false);
    });

    el.presetGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      const val = Number(btn.dataset.target);
      if (config.testType === 'time') config.targetTime = val;
      else config.targetClicks = val;
      saveConfig();
      renderControls();
      resetTest(false);
    });

    const applyCustomTarget = () => {
      const raw = el.customTargetInput.value.trim();
      if (!raw) return;
      if (config.testType === 'time') {
        config.targetTime = clampNumber(raw, 1, 300, config.targetTime);
      } else {
        config.targetClicks = clampNumber(raw, 1, 10000, config.targetClicks);
      }
      saveConfig();
      renderControls();
      resetTest(false);
    };

    el.customTargetInput.addEventListener('change', applyCustomTarget);
    el.customTargetInput.addEventListener('blur', applyCustomTarget);

    // LN Mode Presets & Custom Inputs
    el.lnHoldPresetGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      config.lnTargetHold = Number(btn.dataset.hold);
      saveConfig();
      renderControls();
      resetTest(false);
    });

    const applyCustomLnHold = () => {
      const raw = el.customLnHoldInput.value.trim();
      if (!raw) return;
      config.lnTargetHold = clampNumber(raw, 50, 3000, config.lnTargetHold);
      saveConfig();
      renderControls();
      resetTest(false);
    };

    el.customLnHoldInput.addEventListener('change', applyCustomLnHold);
    el.customLnHoldInput.addEventListener('blur', applyCustomLnHold);

    el.lnCountPresetGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      config.lnTargetCount = Number(btn.dataset.lncount);
      saveConfig();
      renderControls();
      resetTest(false);
    });

    const applyCustomLnCount = () => {
      const raw = el.customLnCountInput.value.trim();
      if (!raw) return;
      config.lnTargetCount = clampNumber(raw, 4, 500, config.lnTargetCount);
      saveConfig();
      renderControls();
      resetTest(false);
    };

    el.customLnCountInput.addEventListener('change', applyCustomLnCount);
    el.customLnCountInput.addEventListener('blur', applyCustomLnCount);

    // Center Key Assignment (5K / 7K)
    el.centerAssignGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      const assign = btn.dataset.assign;
      if (assign === config.centerAssign) return;
      config.centerAssign = assign;
      saveConfig();
      renderControls();
      resetTest(false);
    });

    el.setKeybindBtn.addEventListener('click', () => {
      el.setKeybindBtn.blur();
      startSequentialRebind();
    });

    el.resetKeybindsBtn.addEventListener('click', () => {
      el.resetKeybindsBtn.blur();
      resetCurrentModeKeybinds();
    });

    el.resetBtn.addEventListener('click', () => {
      el.resetBtn.blur();
      if (isInCooldown()) return;
      resetTest(false);
    });

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('resize', () => {
      drawLiveKpsCanvas();
    });
  }

  /* ========================================================================
     Init
     ======================================================================== */
  function init() {
    applyTheme(config.theme);
    applySoundSetting(config.soundEnabled);
    renderControls();
    resetTest(true);
    bindEvents();
  }

  init();
})();
