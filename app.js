(() => {
  'use strict';

  /* ========================================================================
     Constants & Defaults
     ======================================================================== */
  const STORAGE_KEY = 'pelab_pengukuran_v3';
  const COLLAPSE_STORAGE_KEY = 'pelab_pengukuran_collapsed_v1';
  const KPS_TO_BPM = 15; // 1/4 stream standard conversion: BPM = KPS * 15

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

  const LEGACY_LN_SCROLL_MAP = {
    slow: 350,
    medium: 560,
    fast: 750,
  };

  const LN_PATTERN_LABELS = {
    single: 'Single LN',
    alternating: 'Alternating',
    staggered: 'Staggered',
  };

  const SFX_PATHS = {
    hit: './sfx/drum-hitnormal.wav',
    miss: './sfx/combobreak.ogg',
    retry: './sfx/pause-retry.wav',
  };

  const LN_LEAD_IN_MS = 950;
  const LN_HEAD_WINDOW_MS = 160;
  const LN_MISS_CUTOFF_MS = 170;
  const LN_MAX_LATE_HOLD_MS = 185;
  const LN_VISUAL_TOLERANCE_MS = 25;
  const LN_ACC_TOLERANCE_MS = 30;
  const LN_PERFECT_MS = 15;
  const LN_SEVERE_OFFSET_MS = 110;

  const POST_TEST_COOLDOWN_MS = 800;
  const LIVE_CHART_WINDOW_MS = 1000;
  const LIVE_CHART_HISTORY_MS = 12000;
  const LIVE_CHART_SAMPLE_MS = 50;

  const BLOCKED_REBIND_CODES = new Set(['Escape', 'Tab', 'Backquote']);
  const MIN_STAGE_HEIGHT = 140;
  const MAX_STAGE_HEIGHT = 560;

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

  // Stage canvas alignment cache & animation
  let laneRects = []; // [{ x, w }] aligned to keycaps
  let stageRafId = null;

  // Time/Clicks Key Overlay Trail segments
  let trailSegments = []; // { lane, hand, startTime, endTime }
  let activeTrailSegs = new Map(); // code -> segment

  // Vertical LN Receptor Lane state
  let lnNotes = []; // generated notes for current LN session
  let activeLnNotes = new Map(); // code -> note object
  let lnFeedbacks = []; // { lane, text, grade, bornAt }

  let rafId = null;
  let endTimerId = null;
  let toastTimerId = null;
  let cooldownTimerId = null;
  let cooldownUntil = 0;

  let lastLiveSampleMs = -1;
  let liveChartPoints = [];

  let chartInstance = null;
  let lastResult = null;

  // Audio state (Web Audio decoded buffers + HTMLAudio fallback for file://)
  let audioCtx = null;
  const audioBuffers = new Map();
  let sfxLoadStarted = false;
  let useHtmlAudioFallback = false;
  const htmlAudioPools = new Map();

  /* ========================================================================
     DOM Elements
     ======================================================================== */
  const el = {
    guideBtn: document.getElementById('guideBtn'),
    guideModal: document.getElementById('guideModal'),
    guideCloseBtn: document.getElementById('guideCloseBtn'),
    guideTabGroup: document.getElementById('guideTabGroup'),
    guideTabUsage: document.getElementById('guideTabUsage'),
    guideTabGlossary: document.getElementById('guideTabGlossary'),
    guideTabCredits: document.getElementById('guideTabCredits'),
    soundToggle: document.getElementById('soundToggle'),
    soundLabel: document.getElementById('soundLabel'),

    keyModeControlGroup: document.getElementById('keyModeControlGroup'),
    keyModeGroup: document.getElementById('keyModeGroup'),
    testTypeGroup: document.getElementById('testTypeGroup'),
    liveBenchmarkContainer: document.getElementById('liveBenchmarkContainer'),
    replayModeContainer: document.getElementById('replayModeContainer'),
    standardTargetGroup: document.getElementById('standardTargetGroup'),
    targetLabel: document.getElementById('targetLabel'),
    presetGroup: document.getElementById('presetGroup'),
    customTargetInput: document.getElementById('customTargetInput'),
    customTargetUnit: document.getElementById('customTargetUnit'),

    lnSettingsRow: document.getElementById('lnSettingsRow'),
    lnPatternGroup: document.getElementById('lnPatternGroup'),
    lnScrollSpeedSlider: document.getElementById('lnScrollSpeedSlider'),
    lnScrollSpeedVal: document.getElementById('lnScrollSpeedVal'),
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
    hudBpmSub: document.getElementById('hudBpmSub'),
    hudLeftLabel: document.getElementById('hudLeftLabel'),
    hudLeftKps: document.getElementById('hudLeftKps'),
    hudLeftBpmSub: document.getElementById('hudLeftBpmSub'),
    hudRightLabel: document.getElementById('hudRightLabel'),
    hudRightKps: document.getElementById('hudRightKps'),
    hudRightBpmSub: document.getElementById('hudRightBpmSub'),
    hudUrLabel: document.getElementById('hudUrLabel'),
    hudUr: document.getElementById('hudUr'),
    testProgressFill: document.getElementById('testProgressFill'),

    stageModeTitle: document.getElementById('stageModeTitle'),
    trailSpeedControl: document.getElementById('trailSpeedControl'),
    trailSpeedSlider: document.getElementById('trailSpeedSlider'),
    trailSpeedValue: document.getElementById('trailSpeedValue'),
    lnStageBadge: document.getElementById('lnStageBadge'),
    laneCanvasBox: document.getElementById('laneCanvasBox'),
    laneCanvas: document.getElementById('laneCanvas'),
    stageResizeHandle: document.getElementById('stageResizeHandle'),

    keyVisualizer: document.getElementById('keyVisualizer'),
    legendCenter: document.getElementById('legendCenter'),
    legendLnZone: document.getElementById('legendLnZone'),
    rebindHint: document.getElementById('rebindHint'),

    liveChartWrap: document.getElementById('liveChartWrap'),
    liveChartTitle: document.getElementById('liveChartTitle'),
    liveChartUnitGroup: document.getElementById('liveChartUnitGroup'),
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
     SFX Audio Engine (Uses ./sfx/ files via Web Audio API + HTMLAudio Fallback)
     ======================================================================== */
  function initHtmlAudioPools() {
    if (htmlAudioPools.size > 0) return;
    const poolSizes = { hit: 8, miss: 2, retry: 2 };
    for (const [key, src] of Object.entries(SFX_PATHS)) {
      const size = poolSizes[key] || 2;
      const list = [];
      for (let i = 0; i < size; i++) {
        const a = new Audio(src);
        a.preload = 'auto';
        list.push(a);
      }
      htmlAudioPools.set(key, { list, idx: 0 });
    }
  }

  function ensureAudioReady() {
    if (!audioCtx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioCtor) {
        try {
          audioCtx = new AudioCtor();
        } catch {
          useHtmlAudioFallback = true;
        }
      } else {
        useHtmlAudioFallback = true;
      }
    }

    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => { });
    }

    if (!sfxLoadStarted) {
      sfxLoadStarted = true;
      initHtmlAudioPools();
      if (!useHtmlAudioFallback && audioCtx) {
        preloadSfxBuffers();
      }
    }
  }

  async function preloadSfxBuffers() {
    const entries = Object.entries(SFX_PATHS);
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const resp = await fetch(url);
          if (!resp.ok) throw new Error('HTTP error');
          const arrBuf = await resp.arrayBuffer();
          const decoded = await audioCtx.decodeAudioData(arrBuf);
          audioBuffers.set(key, decoded);
        } catch {
          // Likely file:// CORS restriction — seamlessly use HTMLAudio pool
          useHtmlAudioFallback = true;
        }
      })
    );
  }

  function playSfx(kind) {
    if (!config.soundEnabled) return;
    ensureAudioReady();

    let key = 'hit';
    let volume = 0.62;
    let rate = 1.0;

    if (kind === 'hit') {
      key = 'hit';
      volume = 0.62;
      rate = 1.0;
    } else if (kind === 'release') {
      key = 'hit';
      volume = 0.3;
      rate = 1.24;
    } else if (kind === 'perfect') {
      key = 'hit';
      volume = 0.42;
      rate = 1.38;
    } else if (kind === 'miss') {
      key = 'miss';
      volume = 0.48;
      rate = 1.0;
    } else if (kind === 'retry') {
      key = 'retry';
      volume = 0.92;
      rate = 1.0;
    }

    const buf = audioBuffers.get(key);
    if (!useHtmlAudioFallback && audioCtx && buf) {
      try {
        const src = audioCtx.createBufferSource();
        const gain = audioCtx.createGain();
        src.buffer = buf;
        src.playbackRate.value = rate;
        gain.gain.value = volume;
        src.connect(gain);
        gain.connect(audioCtx.destination);
        src.start(0);
        return;
      } catch {
        // Fallback below
      }
    }

    // Fallback via pooled HTMLAudioElement
    initHtmlAudioPools();
    const pool = htmlAudioPools.get(key);
    if (!pool) return;
    const audio = pool.list[pool.idx];
    pool.idx = (pool.idx + 1) % pool.list.length;
    try {
      audio.pause();
      audio.currentTime = 0;
      audio.volume = volume;
      audio.playbackRate = rate;
      audio.play().catch(() => { });
    } catch {
      // Ignore autoplay errors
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
    const fallback = {
      soundEnabled: true,
      keyMode: 4,
      testType: 'time', // 'time' | 'clicks' | 'ln'
      targetTime: 10,
      targetClicks: 100,
      chartUnit: 'kps', // 'kps' | 'bpm'
      trailSpeed: 360,
      trailHeight: 180,
      lnHeight: 260,
      lnPattern: 'single', // 'single' | 'alternating' | 'staggered'
      lnScrollSpeed: 560, // 250 - 1100 px/s (same scale as Replay Viewer)
      lnTargetHold: 250,
      lnTargetCount: 20,
      centerAssign: 'center', // 'left' | 'center' | 'right'
      keybinds: cloneDefaultKeybinds(),
    };

    try {
      const raw =
        localStorage.getItem(STORAGE_KEY) ||
        localStorage.getItem('pelab_pengukuran_v2') ||
        localStorage.getItem('pelab_pengukuran_v1');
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
        soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : fallback.soundEnabled,
        keyMode: [4, 5, 6, 7, 8].includes(parsed.keyMode) ? parsed.keyMode : fallback.keyMode,
        testType: ['time', 'clicks', 'ln', 'replay'].includes(parsed.testType)
          ? parsed.testType
          : fallback.testType,
        targetTime: clampNumber(parsed.targetTime, 1, 300, fallback.targetTime),
        targetClicks: clampNumber(parsed.targetClicks, 1, 10000, fallback.targetClicks),
        chartUnit: parsed.chartUnit === 'bpm' ? 'bpm' : 'kps',
        trailSpeed: clampNumber(parsed.trailSpeed, 180, 700, fallback.trailSpeed),
        trailHeight: clampNumber(parsed.trailHeight, MIN_STAGE_HEIGHT, MAX_STAGE_HEIGHT, fallback.trailHeight),
        lnHeight: clampNumber(parsed.lnHeight, MIN_STAGE_HEIGHT, MAX_STAGE_HEIGHT, fallback.lnHeight),
        lnPattern: ['single', 'alternating', 'staggered'].includes(parsed.lnPattern)
          ? parsed.lnPattern
          : fallback.lnPattern,
        lnScrollSpeed:
          typeof parsed.lnScrollSpeed === 'string' && LEGACY_LN_SCROLL_MAP[parsed.lnScrollSpeed]
            ? LEGACY_LN_SCROLL_MAP[parsed.lnScrollSpeed]
            : clampNumber(parsed.lnScrollSpeed, 250, 1100, fallback.lnScrollSpeed),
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
      taps: [],
      allTimes: [],
      handTimes: { left: [], right: [], center: [] },
      keyCounts: Array(keyCount).fill(0),
      keyHoldTimes: Array.from({ length: keyCount }, () => []),
      // LN Release stats
      lnReleases: [], // { index, time, lane, hand, holdMs, offsetMs }
      lnOffsetsAll: [],
      lnOffsetsHand: { left: [], right: [], center: [] },
      keyLnOffsets: Array.from({ length: keyCount }, () => []),
      lnMisses: 0,
      lnHandMisses: { left: 0, right: 0, center: 0 },
      keyLnMisses: Array(keyCount).fill(0),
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
     Audio Toggle Handling
     ======================================================================== */
  function applySoundSetting(enabled) {
    config.soundEnabled = Boolean(enabled);
    el.soundToggle.setAttribute('aria-pressed', String(config.soundEnabled));
    el.soundLabel.textContent = config.soundEnabled ? 'SFX On' : 'Muted';
    saveConfig();
  }

  /* ========================================================================
     UI Rendering: Controls, Visualizer & Stage Geometry
     ======================================================================== */
  function renderControls() {
    el.keyModeGroup.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.keys) === config.keyMode);
    });

    el.testTypeGroup.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.type === config.testType);
    });

    const isReplay = config.testType === 'replay';
    const isLn = config.testType === 'ln';

    el.liveBenchmarkContainer.classList.toggle('hidden', isReplay);
    el.replayModeContainer.classList.toggle('hidden', !isReplay);
    el.keyModeControlGroup.classList.toggle('hidden', isReplay);

    if (window.PengukuranReplay) {
      window.PengukuranReplay.setActive(isReplay);
    }

    if (isReplay) {
      el.standardTargetGroup.classList.add('hidden');
      el.lnSettingsRow.classList.add('hidden');
      el.centerKeyRow.classList.add('hidden');
      return;
    }

    el.standardTargetGroup.classList.toggle('hidden', isLn);
    el.lnSettingsRow.classList.toggle('hidden', !isLn);
    el.liveChartWrap.classList.toggle('hidden', isLn);
    el.legendLnZone.classList.toggle('hidden', !isLn);

    // Stage toolbar & canvas height mode
    el.laneCanvasBox.classList.toggle('mode-ln', isLn);
    el.laneCanvasBox.classList.toggle('mode-trail', !isLn);
    applyStageHeight(isLn ? config.lnHeight : config.trailHeight);
    el.stageModeTitle.textContent = isLn ? 'Vertical Receptor Lane (Downscroll)' : 'Key Overlay Trail';
    el.trailSpeedControl.classList.toggle('hidden', isLn);
    el.lnStageBadge.classList.toggle('hidden', !isLn);

    el.trailSpeedSlider.value = String(config.trailSpeed);
    el.trailSpeedValue.textContent = `${config.trailSpeed} px/s`;
    syncChartUnitUi();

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
      // Pattern
      el.lnPatternGroup.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.pattern === config.lnPattern);
      });

      // Scroll Speed Slider (same 250-1100 px/s range as Replay)
      el.lnScrollSpeedSlider.value = String(config.lnScrollSpeed);
      el.lnScrollSpeedVal.textContent = `${config.lnScrollSpeed} px/s`;

      // Hold preset & custom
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

      // Count preset & custom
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

      el.lnStageBadge.textContent = `${LN_PATTERN_LABELS[config.lnPattern]} · ${config.lnScrollSpeed} px/s · ${config.lnTargetHold}ms`;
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
    const frag = document.createDocumentFragment();

    binds.forEach((code, idx) => {
      const hand = getHandForLane(idx);
      const slot = document.createElement('div');
      slot.className = 'keycap-slot';
      slot.dataset.lane = String(idx);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'keycap';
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

      btn.innerHTML = `
        <span class="keycap-bar" aria-hidden="true"></span>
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

    // Measure keycap X coordinates after DOM layout so canvas columns stay pixel-aligned
    requestAnimationFrame(() => {
      measureLaneRects();
      drawStageCanvas(performance.now());
    });
  }

  function applyStageHeight(heightPx) {
    const clamped = clampNumber(heightPx, MIN_STAGE_HEIGHT, MAX_STAGE_HEIGHT, 180);
    if (config.testType === 'ln') config.lnHeight = clamped;
    else config.trailHeight = clamped;
    if (el.laneCanvasBox) {
      el.laneCanvasBox.style.height = `${clamped}px`;
    }
  }

  function setupStageResizeHandle() {
    const handle = el.stageResizeHandle;
    if (!handle || !el.laneCanvasBox) return;

    let dragging = false;
    let startY = 0;
    let startHeight = 180;

    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      dragging = true;
      startY = e.clientY;
      startHeight = el.laneCanvasBox.getBoundingClientRect().height || 180;
      handle.classList.add('dragging');
      handle.setPointerCapture(e.pointerId);
    });

    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      applyStageHeight(startHeight + (e.clientY - startY));
      measureLaneRects();
      drawStageCanvas(performance.now());
    });

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      handle.classList.remove('dragging');
      if (handle.hasPointerCapture && handle.hasPointerCapture(e.pointerId)) {
        handle.releasePointerCapture(e.pointerId);
      }
      saveConfig();
      measureLaneRects();
      drawStageCanvas(performance.now());
    };

    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);
  }

  function measureLaneRects() {
    const canvas = el.laneCanvas;
    if (!canvas) return;
    const canvasRect = canvas.getBoundingClientRect();
    if (canvasRect.width <= 0) return;

    const caps = el.keyVisualizer.querySelectorAll('.keycap');
    laneRects = Array.from(caps).map((cap) => {
      const r = cap.getBoundingClientRect();
      return {
        x: r.left - canvasRect.left,
        w: r.width,
      };
    });
  }

  function updateKeycapVisual(laneIndex, isPressed) {
    const cap = el.keyVisualizer.querySelector(`.keycap[data-lane="${laneIndex}"]`);
    if (!cap) return;
    cap.classList.toggle('pressed', isPressed);
    const countEl = cap.querySelector('.keycap-count');
    if (countEl) {
      countEl.textContent = String(session.keyCounts[laneIndex] || 0);
    }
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
     Unified Vertical Stage Canvas (Key Overlay Trail & Vertical LN Receptor)
     ======================================================================== */
  function ensureStageLoopRunning() {
    if (stageRafId !== null) return;
    stageRafId = requestAnimationFrame(stageLoop);
  }

  function stageLoop() {
    const now = performance.now();
    drawStageCanvas(now);

    const needsContinue =
      config.testType === 'ln'
        ? appState === 'running' || lnFeedbacks.length > 0
        : trailSegments.length > 0 || activeTrailSegs.size > 0;

    if (needsContinue) {
      stageRafId = requestAnimationFrame(stageLoop);
    } else {
      stageRafId = null;
    }
  }

  function getHandColor(hand, colors) {
    if (hand === 'left') return colors.left;
    if (hand === 'right') return colors.right;
    return colors.center;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function drawStageCanvas(now) {
    const canvas = el.laneCanvas;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const width = parent.clientWidth || 600;
    const height = parent.clientHeight || (config.testType === 'ln' ? 260 : 180);
    const dpr = window.devicePixelRatio || 1;

    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      measureLaneRects();
    }

    if (laneRects.length !== config.keyMode) {
      measureLaneRects();
    }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const colors = getThemeColors();

    if (config.testType === 'ln') {
      drawLnReceptorLane(ctx, width, height, now, colors);
    } else {
      drawKeyTrailOverlay(ctx, width, height, now, colors);
    }

    ctx.restore();
  }

  function drawKeyTrailOverlay(ctx, width, height, now, colors) {
    const binds = getActiveKeybinds();
    const speed = config.trailSpeed; // px/s

    // Subtle column guides aligned precisely to keycaps
    for (let i = 0; i < laneRects.length; i++) {
      const rect = laneRects[i];
      const hand = getHandForLane(i);
      const colColor = getHandColor(hand, colors);
      const isPressed = pressedCodes.has(binds[i]);

      // Faint lane background strip
      ctx.fillStyle = isPressed ? hexToRgba(colColor, 0.1) : hexToRgba(colors.tick, 0.03);
      ctx.fillRect(rect.x, 0, rect.w, height);

      // Subtle vertical lane border
      ctx.strokeStyle = colors.grid;
      ctx.lineWidth = 1;
      ctx.strokeRect(rect.x + 0.5, 0, rect.w - 1, height);

      // Bright edge at bottom while key is held
      if (isPressed) {
        ctx.fillStyle = colColor;
        ctx.fillRect(rect.x + 4, height - 3, rect.w - 8, 3);
      }
    }

    // Draw scrolling up trail blocks & prune off-screen segments
    const nextSegments = [];
    for (let i = 0; i < trailSegments.length; i++) {
      const seg = trailSegments[i];
      const rect = laneRects[seg.lane];
      if (!rect) continue;

      const yBottom =
        seg.endTime === null
          ? height
          : height - ((now - seg.endTime) / 1000) * speed;
      const rawTop = height - ((now - seg.startTime) / 1000) * speed;
      const yTop = Math.min(rawTop, yBottom - 5);

      if (yBottom < -16) {
        continue; // Off-screen top
      }
      nextSegments.push(seg);

      const drawTop = Math.max(-8, yTop);
      const drawBottom = Math.min(height, yBottom);
      const barH = drawBottom - drawTop;
      if (barH <= 0) continue;

      const padX = Math.max(5, Math.min(10, rect.w * 0.11));
      const bx = rect.x + padX;
      const bw = Math.max(10, rect.w - padX * 2);
      const baseColor = getHandColor(seg.hand, colors);

      const grad = ctx.createLinearGradient(0, drawTop, 0, drawBottom);
      grad.addColorStop(0, hexToRgba(baseColor, 0.55));
      grad.addColorStop(1, hexToRgba(baseColor, 0.94));

      drawRoundedRect(ctx, bx, drawTop, bw, barH, 6);
      ctx.fillStyle = grad;
      ctx.fill();

      // Subtle crisp highlight cap on bottom leading edge of block
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(bx + 3, drawBottom - 2.5, Math.max(4, bw - 6), 2);
    }
    trailSegments = nextSegments;

    // Top fade-out mask so trails dissolve smoothly into stage background
    const fadeGrad = ctx.createLinearGradient(0, 0, 0, 34);
    fadeGrad.addColorStop(0, colors.stageBg);
    fadeGrad.addColorStop(1, hexToRgba(colors.stageBg, 0));
    ctx.fillStyle = fadeGrad;
    ctx.fillRect(0, 0, width, 34);
  }

  function drawLnReceptorLane(ctx, width, height, now, colors) {
    const binds = getActiveKeybinds();
    const judgmentY = height - 28;
    const scrollPxPerSec = Number(config.lnScrollSpeed) || 560;
    const relNow = appState === 'running' ? now - session.startTime : 0;

    // Draw vertical receptor columns
    for (let i = 0; i < laneRects.length; i++) {
      const rect = laneRects[i];
      const hand = getHandForLane(i);
      const colColor = getHandColor(hand, colors);
      const isPressed = pressedCodes.has(binds[i]);

      ctx.fillStyle = isPressed ? hexToRgba(colColor, 0.11) : hexToRgba(colors.tick, 0.03);
      ctx.fillRect(rect.x, 0, rect.w, height);

      ctx.strokeStyle = colors.grid;
      ctx.lineWidth = 1;
      ctx.strokeRect(rect.x + 0.5, 0, rect.w - 1, height);
    }

    // Horizontal Judgment Line across all lanes
    if (laneRects.length > 0) {
      const firstX = laneRects[0].x;
      const last = laneRects[laneRects.length - 1];
      const spanW = last.x + last.w - firstX;

      ctx.strokeStyle = colors.judgmentLine;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(firstX, judgmentY);
      ctx.lineTo(firstX + spanW, judgmentY);
      ctx.stroke();
    }

    // Receptor pads on the Judgment Line
    for (let i = 0; i < laneRects.length; i++) {
      const rect = laneRects[i];
      const hand = getHandForLane(i);
      const colColor = getHandColor(hand, colors);
      const isPressed = pressedCodes.has(binds[i]);
      const padX = Math.max(5, Math.min(10, rect.w * 0.1));
      const rx = rect.x + padX;
      const rw = Math.max(12, rect.w - padX * 2);

      drawRoundedRect(ctx, rx, judgmentY - 6, rw, 12, 4);
      ctx.fillStyle = isPressed ? hexToRgba(colColor, 0.85) : hexToRgba(colColor, 0.16);
      ctx.fill();
      ctx.strokeStyle = isPressed ? '#ffffff' : hexToRgba(colColor, 0.65);
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Draw falling Long Notes (Head + Body + Tail)
    if (appState === 'running' && lnNotes.length > 0) {
      for (let i = 0; i < lnNotes.length; i++) {
        const note = lnNotes[i];
        if (note.state === 'completed' || note.state === 'missed') continue;

        const rect = laneRects[note.lane];
        if (!rect) continue;

        const rawHeadY = judgmentY - ((note.headTime - relNow) / 1000) * scrollPxPerSec;
        const tailY = judgmentY - ((note.tailTime - relNow) / 1000) * scrollPxPerSec;

        // Skip notes completely off-screen
        if (rawHeadY < -20 && tailY < -20) continue;
        if (tailY > height + 30) continue;

        const headY = note.state === 'holding' ? judgmentY : rawHeadY;
        const baseColor = getHandColor(note.hand, colors);
        const tailDiff = relNow - note.tailTime;
        const inReleaseZone = note.state === 'holding' && Math.abs(tailDiff) <= LN_VISUAL_TOLERANCE_MS;
        const isLateHold = note.state === 'holding' && tailDiff > LN_VISUAL_TOLERANCE_MS;

        const activeColor = inReleaseZone
          ? colors.ok
          : isLateHold
            ? colors.danger
            : baseColor;

        const padX = Math.max(6, Math.min(11, rect.w * 0.11));
        const headX = rect.x + padX;
        const headW = Math.max(12, rect.w - padX * 2);
        const bodyInset = Math.max(4, headW * 0.14);
        const bodyX = headX + bodyInset;
        const bodyW = Math.max(6, headW - bodyInset * 2);

        // 1. LN Body (between tailY and headY)
        const bodyTop = Math.max(-6, Math.min(tailY, headY));
        const bodyBottom = Math.min(height + 6, headY);
        if (bodyBottom > bodyTop) {
          const bodyGrad = ctx.createLinearGradient(0, bodyTop, 0, bodyBottom);
          bodyGrad.addColorStop(0, hexToRgba(activeColor, 0.32));
          bodyGrad.addColorStop(1, hexToRgba(activeColor, note.state === 'holding' ? 0.85 : 0.62));
          ctx.fillStyle = bodyGrad;
          ctx.fillRect(bodyX, bodyTop, bodyW, bodyBottom - bodyTop);
        }

        // 2. LN Tail Cap (clear marker for release moment)
        if (tailY >= -10 && tailY <= height + 10) {
          drawRoundedRect(ctx, bodyX - 2, tailY - 4, bodyW + 4, 8, 4);
          ctx.fillStyle = inReleaseZone ? colors.ok : activeColor;
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // 3. LN Head Cap (solid bar at headY or glowing receptor anchor when held)
        if (headY >= -12 && headY <= height + 12) {
          drawRoundedRect(ctx, headX, headY - 6, headW, 12, 4);
          ctx.fillStyle = activeColor;
          ctx.fill();
          ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
          ctx.fillRect(headX + 3, headY - 2, Math.max(4, headW - 6), 3);
        }
      }
    }

    // Idle instruction overlay inside Receptor Lane
    if (appState === 'idle') {
      ctx.fillStyle = colors.textMuted;
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Tekan tombol keybind mana saja untuk mulai simulasi LN', width / 2, height / 2 - 14);
      ctx.fillStyle = colors.tick;
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillText(
        `Tahan saat kepala di garis · Lepas saat ekor menyentuh garis (${config.lnTargetHold}ms)`,
        width / 2,
        height / 2 + 8
      );
    }

    // Floating Release Feedback near Judgment Line
    const activeFbs = [];
    for (let i = 0; i < lnFeedbacks.length; i++) {
      const fb = lnFeedbacks[i];
      const age = now - fb.bornAt;
      if (age > 650) continue;
      activeFbs.push(fb);

      const rect = laneRects[fb.lane];
      if (!rect) continue;

      const progress = age / 650;
      const alpha = progress < 0.7 ? 1 : 1 - (progress - 0.7) / 0.3;
      const yPos = judgmentY - 24 - progress * 22;

      let textColor = colors.left;
      if (fb.grade === 'perfect') textColor = colors.ok;
      else if (fb.grade === 'early') textColor = colors.warn;
      else if (fb.grade === 'late' || fb.grade === 'miss') textColor = colors.danger;

      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = textColor;
      ctx.fillText(fb.text, rect.x + rect.w / 2, yPos);
      ctx.restore();
    }
    lnFeedbacks = activeFbs;

    // Top fade mask so notes appear smoothly
    const topFade = ctx.createLinearGradient(0, 0, 0, 26);
    topFade.addColorStop(0, colors.stageBg);
    topFade.addColorStop(1, hexToRgba(colors.stageBg, 0));
    ctx.fillStyle = topFade;
    ctx.fillRect(0, 0, width, 26);
  }

  /* ========================================================================
     LN Chart Pattern Generator (Single, Alternating, Staggered)
     ======================================================================== */
  function generateLnChart(count, holdMs, pattern) {
    const leftLanes = [];
    const rightLanes = [];
    const centerLanes = [];

    for (let i = 0; i < config.keyMode; i++) {
      const h = getHandForLane(i);
      if (h === 'left') leftLanes.push(i);
      else if (h === 'right') rightLanes.push(i);
      else centerLanes.push(i);
    }

    const pickLane = (pool, lastLane) => {
      if (pool.length === 0) return 0;
      if (pool.length === 1) return pool[0];
      const candidates = pool.filter((l) => l !== lastLane);
      const list = candidates.length ? candidates : pool;
      return list[Math.floor(Math.random() * list.length)];
    };

    const notes = [];
    let currentHead = LN_LEAD_IN_MS;
    let lastLaneByHand = { left: -1, right: -1, center: -1 };
    let nextSide = Math.random() < 0.5 ? 'left' : 'right';

    // Build balanced hand sequence for Single LN so L & R stay ~50/50
    const singleHands = [];
    if (pattern === 'single') {
      const centerQuota = centerLanes.length > 0 ? Math.max(1, Math.round(count / config.keyMode)) : 0;
      const lrQuota = count - centerQuota;
      const leftQuota = Math.floor(lrQuota / 2);
      const rightQuota = lrQuota - leftQuota;
      for (let i = 0; i < leftQuota; i++) singleHands.push('left');
      for (let i = 0; i < rightQuota; i++) singleHands.push('right');
      for (let i = 0; i < centerQuota; i++) singleHands.push('center');
      // Fisher-Yates shuffle
      for (let i = singleHands.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [singleHands[i], singleHands[j]] = [singleHands[j], singleHands[i]];
      }
    }

    for (let i = 0; i < count; i++) {
      let hand;
      if (pattern === 'single') {
        hand = singleHands[i] || 'left';
      } else {
        // Alternating & Staggered strictly alternate Left <-> Right
        hand = nextSide;
        nextSide = nextSide === 'left' ? 'right' : 'left';
      }

      const pool =
        hand === 'left' ? leftLanes : hand === 'right' ? rightLanes : centerLanes;
      const lane = pickLane(pool, lastLaneByHand[hand]);
      lastLaneByHand[hand] = lane;

      const headTime = currentHead;
      const tailTime = headTime + holdMs;

      notes.push({
        id: i + 1,
        lane,
        hand,
        headTime,
        tailTime,
        state: 'upcoming', // 'upcoming' | 'holding' | 'completed' | 'missed'
        holdStartTime: 0,
        headOffsetMs: 0,
        releaseOffsetMs: null,
      });

      if (pattern === 'single') {
        const gap = Math.max(190, Math.min(340, Math.round(holdMs * 0.65)));
        currentHead = tailTime + gap;
      } else if (pattern === 'alternating') {
        const gap = Math.max(110, Math.min(220, Math.round(holdMs * 0.38)));
        currentHead = tailTime + gap;
      } else {
        // Staggered LN: next hand starts while previous hand is still holding (~55% in)
        const staggerStep = Math.max(130, Math.round(holdMs * 0.55));
        currentHead = headTime + staggerStep;
      }
    }

    return notes;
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
      const keyLabel = newCode === 'Backquote' ? '`' : 'Tab';
      showToast(`Tombol ${keyLabel} dipakai buat shortcut Reset/Retry. Pilih tombol lain ya.`);
      return;
    }

    if (rebindMode === 'sequential') {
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
        config.keybinds[config.keyMode] = [...pendingKeybinds];
        saveConfig();
        rebindMode = 'none';
        rebindingLane = -1;
        pendingKeybinds = null;
        el.rebindHint.textContent = 'Klik tombol paling kiri atau "Set Keybind" buat rebind beruntun';
        renderControls();
        resetTest(false, false);
        showToast(`Keybind ${config.keyMode}K berhasil diperbarui!`);
      }
      return;
    }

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
    resetTest(false, false);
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
    resetTest(false, false);
    showToast(`Keybind ${config.keyMode}K dikembalikan ke default.`);
  }

  /* ========================================================================
     Benchmark Engine
     ======================================================================== */
  function getIdleStatusMessage() {
    if (config.testType === 'ln') {
      return `Mode LN (${LN_PATTERN_LABELS[config.lnPattern]} · ${config.lnTargetHold}ms) — tekan keybind mana saja untuk mulai`;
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

  function resetTest(clearResults = false, playRetryAudio = false) {
    if (playRetryAudio) {
      playSfx('retry');
    }

    stopTimers();
    clearCooldown();
    appState = 'idle';
    rebindMode = 'none';
    rebindingLane = -1;
    pendingKeybinds = null;
    activeHolds.clear();
    pressedCodes.clear();
    activeTrailSegs.clear();
    trailSegments = [];
    lnNotes = [];
    activeLnNotes.clear();
    lnFeedbacks = [];

    session = createEmptySession(config.keyMode);
    liveChartPoints = [];
    lastLiveSampleMs = -1;

    el.rebindHint.textContent = 'Klik tombol paling kiri atau "Set Keybind" buat rebind beruntun';
    setStatus('idle', getIdleStatusMessage());
    updateIdleHud();
    renderVisualizer();
    drawLiveKpsCanvas();
    drawStageCanvas(performance.now());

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

  function syncChartUnitUi() {
    const isBpm = config.chartUnit === 'bpm';
    el.liveChartTitle.textContent = isBpm
      ? 'Live BPM (1.0s Window · 1/4 Stream)'
      : 'Live KPS (1.0s Window)';

    el.liveChartUnitGroup.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.unit === config.chartUnit);
    });

    const latest = liveChartPoints.length ? liveChartPoints[liveChartPoints.length - 1] : { left: 0, right: 0 };
    updateLiveChartReadout(latest.left, latest.right);
  }

  function updateLiveChartReadout(lKps, rKps) {
    if (config.chartUnit === 'bpm') {
      el.liveChartLeftVal.textContent = `L ${Math.round(lKps * KPS_TO_BPM)} BPM`;
      el.liveChartRightVal.textContent = `R ${Math.round(rKps * KPS_TO_BPM)} BPM`;
    } else {
      el.liveChartLeftVal.textContent = `L ${lKps.toFixed(1)}`;
      el.liveChartRightVal.textContent = `R ${rKps.toFixed(1)}`;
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
      el.hudBpmSub.classList.add('hidden');
      el.hudLeftBpmSub.classList.add('hidden');
      el.hudRightBpmSub.classList.add('hidden');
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

      el.hudBpmSub.classList.remove('hidden');
      el.hudLeftBpmSub.classList.remove('hidden');
      el.hudRightBpmSub.classList.remove('hidden');
      el.hudBpmSub.textContent = '0 BPM';
      el.hudLeftBpmSub.textContent = '0 BPM';
      el.hudRightBpmSub.textContent = '0 BPM';
      updateLiveChartReadout(0, 0);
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
      lnNotes = generateLnChart(config.lnTargetCount, config.lnTargetHold, config.lnPattern);
      activeLnNotes.clear();
      lnFeedbacks = [];
      setStatus(
        'running',
        `LN berjalan (${LN_PATTERN_LABELS[config.lnPattern]}) — tahan kepala, lepas tepat di ekor!`
      );
      ensureStageLoopRunning();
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
      updateLnSimulation(currentNow, elapsedMs);
      updateLnLiveHud();
      if (appState === 'running') {
        rafId = requestAnimationFrame(tickLiveLoop);
      }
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
      const ovKps = total / elapsedSec;
      const lKps = session.handTimes.left.length / elapsedSec;
      const rKps = session.handTimes.right.length / elapsedSec;
      el.hudKps.textContent = ovKps.toFixed(2);
      el.hudLeftKps.textContent = lKps.toFixed(2);
      el.hudRightKps.textContent = rKps.toFixed(2);
      el.hudBpmSub.textContent = `${Math.round(ovKps * KPS_TO_BPM)} BPM`;
      el.hudLeftBpmSub.textContent = `${Math.round(lKps * KPS_TO_BPM)} BPM`;
      el.hudRightBpmSub.textContent = `${Math.round(rKps * KPS_TO_BPM)} BPM`;
    }

    const liveUr = computeIntervalUnstableRate(session.allTimes);
    el.hudUr.textContent = liveUr !== null ? liveUr.toFixed(1) : '—';

    if (elapsedMs - lastLiveSampleMs >= LIVE_CHART_SAMPLE_MS) {
      sampleLiveKpsChart(elapsedMs);
    }

    rafId = requestAnimationFrame(tickLiveLoop);
  }

  function updateLnSimulation(now, relNow) {
    let finishedCount = 0;

    for (let i = 0; i < lnNotes.length; i++) {
      const note = lnNotes[i];

      if (note.state === 'upcoming' && relNow > note.headTime + LN_MISS_CUTOFF_MS) {
        note.state = 'missed';
        session.lnMisses += 1;
        session.lnHandMisses[note.hand] += 1;
        session.keyLnMisses[note.lane] += 1;
        lnFeedbacks.push({ lane: note.lane, text: 'MISS', grade: 'miss', bornAt: now });
        playSfx('miss');
      } else if (note.state === 'holding' && relNow > note.tailTime + LN_MAX_LATE_HOLD_MS) {
        // Held way past tail — auto-cutoff as late release
        const offsetMs = LN_MAX_LATE_HOLD_MS;
        note.state = 'completed';
        note.releaseOffsetMs = offsetMs;
        for (const [code, heldNote] of activeLnNotes.entries()) {
          if (heldNote === note) {
            activeLnNotes.delete(code);
            break;
          }
        }
        recordLnRelease(note, offsetMs, relNow, now, true);
      }

      if (note.state === 'completed' || note.state === 'missed') {
        finishedCount += 1;
      }
    }

    if (finishedCount >= lnNotes.length && lnNotes.length > 0) {
      finishTest(now);
    }
  }

  function recordLnRelease(note, offsetMs, relNow, now, forcedLate = false) {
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

    if (forcedLate || absOff > LN_SEVERE_OFFSET_MS) {
      playSfx('miss');
    } else if (fbGrade === 'perfect') {
      playSfx('perfect');
    } else {
      playSfx('release');
    }

    lnFeedbacks.push({ lane: note.lane, text: fbText, grade: fbGrade, bornAt: now });
    ensureStageLoopRunning();

    const holdMs = Math.max(0, relNow - note.holdStartTime);
    session.lnReleases.push({
      index: note.id,
      time: relNow,
      lane: note.lane,
      hand: note.hand,
      holdMs,
      offsetMs,
    });
    session.lnOffsetsAll.push(offsetMs);
    session.lnOffsetsHand[note.hand].push(offsetMs);
    session.keyLnOffsets[note.lane].push(offsetMs);
    session.keyCounts[note.lane] += 1;
    updateKeycapVisual(note.lane, pressedCodes.has(getActiveKeybinds()[note.lane]));
  }

  function updateLnLiveHud() {
    const resolved = session.lnReleases.length + session.lnMisses;
    const rem = Math.max(0, config.lnTargetCount - resolved);
    el.hudProgressValue.textContent = String(rem);
    el.hudTaps.textContent = String(session.lnReleases.length);
    el.testProgressFill.style.width = `${Math.min(100, (resolved / config.lnTargetCount) * 100)}%`;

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

    if (config.testType !== 'ln') {
      for (const [code, hold] of activeHolds.entries()) {
        const holdMs = Math.max(0, endTimestamp - hold.downTime);
        session.keyHoldTimes[hold.lane].push(holdMs);
        activeHolds.delete(code);
      }
      sampleLiveKpsChart(Math.max(0, endTimestamp - session.startTime));
    } else {
      activeLnNotes.clear();
      activeHolds.clear();
    }

    el.testProgressFill.style.width = '100%';
    el.hudProgressValue.textContent = config.testType === 'time' ? '0.00s' : '0';

    startPostTestCooldown();

    const result = config.testType === 'ln' ? analyzeLnSession() : analyzeStandardSession();
    lastResult = result;

    if (result.kind === 'ln') {
      el.hudTaps.textContent = String(result.completedLn);
      el.hudKps.textContent = formatSignedMs(result.overallAvgOffset, 1);
      el.hudLeftKps.textContent = formatSignedMs(result.leftAvgOffset, 1);
      el.hudRightKps.textContent = formatSignedMs(result.rightAvgOffset, 1);
      el.hudUr.textContent = result.overallUr !== null ? result.overallUr.toFixed(1) : '—';
    } else {
      el.hudTaps.textContent = String(result.totalTaps);
      el.hudKps.textContent = result.overallKps !== null ? result.overallKps.toFixed(2) : '—';
      el.hudLeftKps.textContent = result.leftKps !== null ? result.leftKps.toFixed(2) : '—';
      el.hudRightKps.textContent = result.rightKps !== null ? result.rightKps.toFixed(2) : '—';
      el.hudBpmSub.textContent =
        result.overallKps !== null ? `${Math.round(result.overallKps * KPS_TO_BPM)} BPM` : '—';
      el.hudLeftBpmSub.textContent =
        result.leftKps !== null ? `${Math.round(result.leftKps * KPS_TO_BPM)} BPM` : '—';
      el.hudRightBpmSub.textContent =
        result.rightKps !== null ? `${Math.round(result.rightKps * KPS_TO_BPM)} BPM` : '—';
      el.hudUr.textContent = result.overallUr !== null ? result.overallUr.toFixed(1) : '—';
    }

    renderResults(result);
  }

  /* ========================================================================
     Live Real-Time KPS Mini Chart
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

    const cutoff = relNowMs - LIVE_CHART_HISTORY_MS - 500;
    while (liveChartPoints.length > 2 && liveChartPoints[0].t < cutoff) {
      liveChartPoints.shift();
    }

    updateLiveChartReadout(lKps, rKps);
    drawLiveKpsCanvas();
  }

  function drawLiveKpsCanvas() {
    if (config.testType === 'ln') return;
    const canvas = el.liveKpsCanvas;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const width = parent.clientWidth || 500;
    const height = parent.clientHeight || 148;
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
    const isBpm = config.chartUnit === 'bpm';
    const scaleMult = isBpm ? KPS_TO_BPM : 1;

    const padTop = 14;
    const padBottom = 14;
    const padLeft = 10;
    const padRight = isBpm ? 48 : 40;
    const plotW = Math.max(10, width - padLeft - padRight);
    const plotH = Math.max(10, height - padTop - padBottom);

    let peak = isBpm ? 90 : 6;
    for (let i = 0; i < liveChartPoints.length; i++) {
      const p = liveChartPoints[i];
      const lv = p.left * scaleMult;
      const rv = p.right * scaleMult;
      if (lv > peak) peak = lv;
      if (rv > peak) peak = rv;
    }
    const stepUnit = isBpm ? 40 : 4;
    const maxVal = Math.ceil((peak * 1.18) / stepUnit) * stepUnit;

    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillStyle = colors.tick;
    ctx.textAlign = 'right';

    [0, 0.25, 0.5, 0.75, 1].forEach((ratio) => {
      const y = padTop + plotH * (1 - ratio);
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();
      ctx.fillText((maxVal * ratio).toFixed(0), width - 8, y + 3);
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
        const y = mapY(pt[key] * scaleMult);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      if (!started) return;

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();

      const lastPt = liveChartPoints[liveChartPoints.length - 1];
      const firstVisible = liveChartPoints.find((p) => p.t >= minT) || liveChartPoints[0];
      ctx.lineTo(mapX(lastPt.t), padTop + plotH);
      ctx.lineTo(mapX(firstVisible.t), padTop + plotH);
      ctx.closePath();
      ctx.fillStyle = hexToRgba(strokeColor, 0.14);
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
    if (!timestampsMs || timestampsMs.length < 3) return null;
    const intervals = [];
    for (let i = 1; i < timestampsMs.length; i++) {
      intervals.push(timestampsMs[i] - timestampsMs[i - 1]);
    }
    return computeValueUnstableRate(intervals);
  }

  function computeValueUnstableRate(valuesMs) {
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

  function computeReleaseAccuracy(offsets, misses = 0) {
    const total = (offsets ? offsets.length : 0) + misses;
    if (total === 0) return null;
    let hits = 0;
    for (let i = 0; i < offsets.length; i++) {
      if (Math.abs(offsets[i]) <= LN_ACC_TOLERANCE_MS) hits += 1;
    }
    return (hits / total) * 100;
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
    const completedLn = session.lnReleases.length;
    const totalMisses = session.lnMisses;
    const durationSec = Math.max(0, (session.endTime - session.startTime) / 1000);

    const leftOffsets = session.lnOffsetsHand.left;
    const rightOffsets = session.lnOffsetsHand.right;
    const centerOffsets = session.lnOffsetsHand.center;

    const leftCount = leftOffsets.length;
    const rightCount = rightOffsets.length;
    const centerCount = centerOffsets.length;

    const leftMisses = session.lnHandMisses.left;
    const rightMisses = session.lnHandMisses.right;

    const overallUr = computeValueUnstableRate(session.lnOffsetsAll);
    const overallAvgOffset = computeAverage(session.lnOffsetsAll);
    const overallAcc = computeReleaseAccuracy(session.lnOffsetsAll, totalMisses);

    const leftUr = computeValueUnstableRate(leftOffsets);
    const rightUr = computeValueUnstableRate(rightOffsets);
    const leftAvgOffset = computeAverage(leftOffsets);
    const rightAvgOffset = computeAverage(rightOffsets);
    const leftAcc = computeReleaseAccuracy(leftOffsets, leftMisses);
    const rightAcc = computeReleaseAccuracy(rightOffsets, rightMisses);
    const centerAvgOffset = computeAverage(centerOffsets);

    const lrTotal = leftCount + rightCount;
    const leftPct = lrTotal > 0 ? (leftCount / lrTotal) * 100 : 50;
    const rightPct = lrTotal > 0 ? 100 - leftPct : 50;

    const perKey = binds.map((code, idx) => {
      const offsets = session.keyLnOffsets[idx];
      const misses = session.keyLnMisses[idx];
      return {
        lane: idx,
        code,
        label: formatKeyCode(code),
        hand: getHandForLane(idx),
        count: offsets.length,
        misses,
        avgOffset: computeAverage(offsets),
        acc: computeReleaseAccuracy(offsets, misses),
        ur: computeValueUnstableRate(offsets),
      };
    });

    const sortedReleases = [...session.lnReleases].sort((a, b) => a.index - b.index);
    const labels = sortedReleases.map((r) => `#${r.index}`);
    const leftSeries = sortedReleases.map((r) =>
      r.hand === 'left' ? Number(r.offsetMs.toFixed(1)) : null
    );
    const rightSeries = sortedReleases.map((r) =>
      r.hand === 'right' ? Number(r.offsetMs.toFixed(1)) : null
    );

    const verdict = buildLnVerdict({
      leftCount,
      rightCount,
      leftMisses,
      rightMisses,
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
      pattern: config.lnPattern,
      targetHold: config.lnTargetHold,
      targetCount: config.lnTargetCount,
      centerAssign: config.centerAssign,
      completedLn,
      totalMisses,
      durationSec,
      overallUr,
      overallAvgOffset,
      overallAcc,
      leftCount,
      rightCount,
      centerCount,
      leftMisses,
      rightMisses,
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
    leftMisses,
    rightMisses,
    leftUr,
    rightUr,
    leftAvgOffset,
    rightAvgOffset,
    leftAcc,
    rightAcc,
  }) {
    if (leftCount < 2 || rightCount < 2 || leftUr === null || rightUr === null) {
      return {
        tone: 'neutral',
        badge: 'Data Minim',
        title: 'Release LN yang masuk per tangan masih terlalu sedikit',
        desc: 'Coba tangkap & lepas minimal 2+ LN di masing-masing tangan supaya Release UR dan akurasi bisa dibandingkan.',
      };
    }

    const urDiff = Math.abs(leftUr - rightUr);
    const leftBetterUr = leftUr < rightUr;
    const tendencyNote = `Kiri ${describeOffsetTendency(leftAvgOffset)}, Kanan ${describeOffsetTendency(rightAvgOffset)}.`;
    const missNote =
      leftMisses + rightMisses > 0 ? ` (Miss: ${leftMisses} L / ${rightMisses} R)` : '';

    if (urDiff <= 15 && Math.abs((leftAcc || 0) - (rightAcc || 0)) <= 8) {
      return {
        tone: 'balanced',
        badge: 'LN Solid',
        title: 'Kontrol release kiri & kanan seimbang!',
        desc: `Release UR beda tipis (${leftUr.toFixed(1)} L vs ${rightUr.toFixed(1)} R) dengan akurasi ${leftAcc.toFixed(0)}% L / ${rightAcc.toFixed(0)}% R. ${tendencyNote}${missNote}`,
      };
    }

    const winner = leftBetterUr ? 'Tangan Kiri' : 'Tangan Kanan';
    const tone = leftBetterUr ? 'left' : 'right';
    return {
      tone,
      badge: leftBetterUr ? 'Kiri Presisi' : 'Kanan Presisi',
      title: `${winner} lebih konsisten melepas LN (Release UR ${leftBetterUr ? leftUr.toFixed(1) : rightUr.toFixed(1)})`,
      desc: `Selisih Release UR ${urDiff.toFixed(1)} poin (Acc ${leftAcc.toFixed(0)}% L vs ${rightAcc.toFixed(0)}% R). ${tendencyNote}${missNote}`,
    };
  }

  /* ========================================================================
     Results Rendering
     ======================================================================== */
  function renderResults(res) {
    el.emptyResults.classList.add('hidden');
    el.resultsContent.classList.remove('hidden');

    if (res.kind === 'ln') {
      renderLnResults(res);
    } else {
      renderStandardResults(res);
    }

    el.resBalanceLeft.textContent = `${res.leftPct.toFixed(1)}% L`;
    el.resBalanceRight.textContent = `${res.rightPct.toFixed(1)}% R`;
    el.balanceFillLeft.style.width = `${res.leftPct.toFixed(2)}%`;

    el.verdictBox.dataset.tone = res.verdict.tone;
    el.verdictBadge.textContent = res.verdict.badge;
    el.verdictTitle.textContent = res.verdict.title;
    el.verdictDesc.textContent = res.verdict.desc;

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

    const unitLabel = config.chartUnit === 'bpm' ? 'BPM' : 'KPS';
    el.chartTitle.textContent = `Grafik Stamina & Speed (${unitLabel})`;
    el.chartSubtitle.textContent = `${unitLabel} Tangan Kiri vs Tangan Kanan sepanjang tes buat lihat kapan stamina mulai turun`;
    el.chartWindowBadge.textContent = `Window ${res.series.windowSec.toFixed(1)}s`;

    el.breakdownTitle.textContent = 'Per-Key Breakdown';
    el.breakdownSubtitle.textContent =
      'Jumlah tap & rata-rata hold time (ms) tiap jari buat deteksi jari lemah atau potensi fingerlock';

    renderStandardPerKey(res);
  }

  function renderLnResults(res) {
    el.compareHeading.textContent = 'Komparasi LN Release — Kiri vs Kanan';
    el.compareSubheading.textContent = `${LN_PATTERN_LABELS[res.pattern]} · Target Hold ${res.targetHold}ms · Toleransi ±${LN_ACC_TOLERANCE_MS}ms`;

    const overallAccStr = res.overallAcc !== null ? `${res.overallAcc.toFixed(1)}% Acc` : '—';
    const missPart = res.totalMisses > 0 ? ` · ${res.totalMisses} Miss` : '';
    el.resultMetaBadge.textContent = `${res.keyMode}K LN · ${overallAccStr}${missPart}`;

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

    el.resLeftTaps.textContent =
      res.leftMisses > 0 ? `${res.leftCount} LN · ${res.leftMisses} miss` : `${res.leftCount} LN`;
    el.resLeftLabel1.textContent = 'Release UR';
    el.resLeftVal1.textContent = res.leftUr !== null ? res.leftUr.toFixed(1) : '—';
    el.resLeftLabel2.textContent = 'Avg Offset';
    el.resLeftVal2.textContent = formatSignedMs(res.leftAvgOffset, 1);
    el.resLeftVal3.textContent = res.leftAcc !== null ? `${res.leftAcc.toFixed(1)}%` : '—';

    el.resRightTaps.textContent =
      res.rightMisses > 0 ? `${res.rightCount} LN · ${res.rightMisses} miss` : `${res.rightCount} LN`;
    el.resRightLabel1.textContent = 'Release UR';
    el.resRightVal1.textContent = res.rightUr !== null ? res.rightUr.toFixed(1) : '—';
    el.resRightLabel2.textContent = 'Avg Offset';
    el.resRightVal2.textContent = formatSignedMs(res.rightAvgOffset, 1);
    el.resRightVal3.textContent = res.rightAcc !== null ? `${res.rightAcc.toFixed(1)}%` : '—';

    el.balanceTitle.textContent = 'LN Hits Balance';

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
    const maxCount = Math.max(1, ...res.perKey.map((k) => k.count + k.misses));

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
        const fillPct = ((item.count + item.misses) / maxCount) * 100;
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
        } else if (item.misses > 0) {
          flagHtml = `<span class="key-flag flag-danger">${item.misses} miss</span>`;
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
      left: style.getPropertyValue('--left-color').trim() || '#5cc8ff',
      right: style.getPropertyValue('--right-color').trim() || '#d57bff',
      center: style.getPropertyValue('--center-color').trim() || '#ffcc22',
      ok: style.getPropertyValue('--ok-color').trim() || '#7ed957',
      warn: style.getPropertyValue('--warn-color').trim() || '#ffcc22',
      danger: style.getPropertyValue('--danger-color').trim() || '#ed4956',
      grid: style.getPropertyValue('--chart-grid').trim() || 'rgba(255,255,255,0.08)',
      tick: style.getPropertyValue('--chart-tick').trim() || '#c7b8bf',
      text: style.getPropertyValue('--text').trim() || '#ffffff',
      textMuted: style.getPropertyValue('--text-muted').trim() || '#c7b8bf',
      surface: style.getPropertyValue('--surface').trim() || '#382e32',
      stageBg: style.getPropertyValue('--stage-bg').trim() || '#1c1719',
      judgmentLine: style.getPropertyValue('--judgment-line').trim() || 'rgba(255,255,255,0.56)',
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
                font: { family: "'Plus Jakarta Sans', sans-serif", size: 12, weight: '600' },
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
                font: { family: "'Plus Jakarta Sans', sans-serif", size: 11, weight: '600' },
              },
            },
          },
        },
      });
      return;
    }

    const isBpm = config.chartUnit === 'bpm';
    const unitLabel = isBpm ? 'BPM' : 'KPS';
    const mult = isBpm ? KPS_TO_BPM : 1;
    const { labels, leftKps, rightKps } = res.series;
    const leftPlot = isBpm ? leftKps.map((v) => Math.round(v * mult)) : leftKps;
    const rightPlot = isBpm ? rightKps.map((v) => Math.round(v * mult)) : rightKps;

    chartInstance = new window.Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: `Tangan Kiri (${unitLabel})`,
            data: leftPlot,
            borderColor: colors.left,
            backgroundColor: hexToRgba(colors.left, 0.12),
            borderWidth: 2.5,
            pointRadius: labels.length > 30 ? 0 : 2.5,
            pointHoverRadius: 5,
            tension: 0.3,
            fill: true,
          },
          {
            label: `Tangan Kanan (${unitLabel})`,
            data: rightPlot,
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
              font: { family: "'Plus Jakarta Sans', sans-serif", size: 12, weight: '600' },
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
                const val = Number(context.parsed.y);
                return ` ${context.dataset.label}: ${isBpm ? Math.round(val) : val.toFixed(2)} ${unitLabel}`;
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
              text: unitLabel,
              color: colors.tick,
              font: { family: "'Plus Jakarta Sans', sans-serif", size: 11, weight: '600' },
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
    if (tag === 'TEXTAREA' || target.isContentEditable) return true;
    if (tag === 'INPUT') {
      return target.type !== 'range';
    }
    return false;
  }

  function isGuideOpen() {
    return el.guideModal && !el.guideModal.classList.contains('hidden');
  }

  function openGuideModal() {
    if (!el.guideModal) return;
    el.guideModal.classList.remove('hidden');
    el.guideCloseBtn.focus();
  }

  function closeGuideModal() {
    if (!el.guideModal) return;
    el.guideModal.classList.add('hidden');
    el.guideBtn.focus();
  }

  function setGuideTab(tabName) {
    el.guideTabUsage.classList.toggle('hidden', tabName !== 'usage');
    el.guideTabGlossary.classList.toggle('hidden', tabName !== 'glossary');
    if (el.guideTabCredits) {
      el.guideTabCredits.classList.toggle('hidden', tabName !== 'credits');
    }
    el.guideTabGroup.querySelectorAll('.seg-btn').forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  function handleKeyDown(e) {
    if (isGuideOpen()) {
      if (e.code === 'Escape') {
        e.preventDefault();
        closeGuideModal();
      }
      return;
    }

    if (config.testType === 'replay') return;
    const now = performance.now();

    if (isTypingInInput(e.target)) {
      if (e.code === 'Escape' || e.code === 'Enter') {
        e.target.blur();
      }
      return;
    }

    if (appState === 'rebinding') {
      e.preventDefault();
      if (e.repeat) return;
      applyRebind(e.code);
      return;
    }

    // Quick Reset / Retry shortcuts (Esc, Tab, or Backquote `) with 800ms post-test cooldown
    if (e.code === 'Escape' || e.code === 'Tab' || e.code === 'Backquote') {
      e.preventDefault();
      if (e.repeat) return;
      if (isInCooldown()) return;
      resetTest(false, appState !== 'idle');
      return;
    }

    const binds = getActiveKeybinds();
    const laneIdx = binds.indexOf(e.code);
    if (laneIdx === -1) return;

    e.preventDefault();

    // Critical: ignore OS auto-repeat when key is held down
    if (e.repeat) return;

    pressedCodes.add(e.code);
    const hand = getHandForLane(laneIdx);

    // Key Overlay Trail runs even in idle/finished on Time & Clicks mode for instant feel
    if (config.testType !== 'ln') {
      const seg = { lane: laneIdx, hand, startTime: now, endTime: null };
      trailSegments.push(seg);
      activeTrailSegs.set(e.code, seg);
      ensureStageLoopRunning();
    }

    if (appState === 'finished') {
      updateKeycapVisual(laneIdx, true);
      return;
    }

    playSfx('hit');

    if (config.testType === 'ln') {
      updateKeycapVisual(laneIdx, true);

      // Start Vertical LN session on first keypress (lead-in begins, first note falls down)
      if (appState === 'idle') {
        startTest(now);
        return;
      }

      // Match against nearest upcoming LN head in this lane within hit window
      const relNow = now - session.startTime;
      let targetNote = null;
      let bestDist = Infinity;
      for (let i = 0; i < lnNotes.length; i++) {
        const n = lnNotes[i];
        if (n.lane !== laneIdx || n.state !== 'upcoming') continue;
        const dist = Math.abs(relNow - n.headTime);
        if (dist <= LN_HEAD_WINDOW_MS && dist < bestDist) {
          bestDist = dist;
          targetNote = n;
        }
      }

      if (targetNote) {
        targetNote.state = 'holding';
        targetNote.holdStartTime = relNow;
        targetNote.headOffsetMs = relNow - targetNote.headTime;
        activeLnNotes.set(e.code, targetNote);
      }
      return;
    }

    // Standard Time / Clicks mode
    if (appState === 'idle') {
      startTest(now);
    }

    if (config.testType === 'time' && now - session.startTime >= config.targetTime * 1000) {
      finishTest(session.startTime + config.targetTime * 1000);
      return;
    }

    const relTime = now - session.startTime;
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
    if (isGuideOpen()) return;
    if (config.testType === 'replay') return;
    const now = performance.now();
    const binds = getActiveKeybinds();
    const laneIdx = binds.indexOf(e.code);

    if (activeTrailSegs.has(e.code)) {
      const seg = activeTrailSegs.get(e.code);
      seg.endTime = now;
      activeTrailSegs.delete(e.code);
    }

    if (pressedCodes.has(e.code)) {
      pressedCodes.delete(e.code);
      if (laneIdx !== -1) {
        updateKeycapVisual(laneIdx, false);
      }
    }

    if (config.testType === 'ln') {
      if (activeLnNotes.has(e.code)) {
        const note = activeLnNotes.get(e.code);
        activeLnNotes.delete(e.code);
        if (appState === 'running' && note.state === 'holding') {
          const relNow = now - session.startTime;
          const offsetMs = relNow - note.tailTime;
          note.state = 'completed';
          note.releaseOffsetMs = offsetMs;
          recordLnRelease(note, offsetMs, relNow, now, false);
          updateLnLiveHud();
        }
      }
      return;
    }

    if (!activeHolds.has(e.code)) return;

    const hold = activeHolds.get(e.code);
    activeHolds.delete(e.code);

    if (appState === 'running') {
      playSfx('release');
      const holdMs = Math.max(0, now - hold.downTime);
      session.keyHoldTimes[hold.lane].push(holdMs);
    }
  }

  function handleWindowBlur() {
    const now = performance.now();
    pressedCodes.clear();

    for (const seg of activeTrailSegs.values()) {
      seg.endTime = now;
    }
    activeTrailSegs.clear();

    el.keyVisualizer.querySelectorAll('.keycap').forEach((cap) => {
      cap.classList.remove('pressed');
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
    el.guideBtn.addEventListener('click', () => {
      el.guideBtn.blur();
      openGuideModal();
    });

    el.guideCloseBtn.addEventListener('click', closeGuideModal);

    el.guideModal.addEventListener('click', (e) => {
      if (e.target === el.guideModal) {
        closeGuideModal();
      }
    });

    el.guideTabGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      setGuideTab(btn.dataset.tab);
    });

    el.soundToggle.addEventListener('click', () => {
      el.soundToggle.blur();
      applySoundSetting(!config.soundEnabled);
      if (config.soundEnabled) {
        playSfx('hit');
      }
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
      resetTest(false, false);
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
      resetTest(false, false);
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
      resetTest(false, false);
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
      resetTest(false, false);
    };

    el.customTargetInput.addEventListener('change', applyCustomTarget);
    el.customTargetInput.addEventListener('blur', applyCustomTarget);

    // Trail Speed Slider
    el.trailSpeedSlider.addEventListener('input', () => {
      config.trailSpeed = clampNumber(el.trailSpeedSlider.value, 180, 700, 360);
      el.trailSpeedValue.textContent = `${config.trailSpeed} px/s`;
      saveConfig();
    });
    el.trailSpeedSlider.addEventListener('change', () => {
      el.trailSpeedSlider.blur();
    });

    // Live Chart Unit Toggle (KPS / BPM)
    el.liveChartUnitGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      const unit = btn.dataset.unit === 'bpm' ? 'bpm' : 'kps';
      if (unit === config.chartUnit) return;
      config.chartUnit = unit;
      saveConfig();
      syncChartUnitUi();
      drawLiveKpsCanvas();
      if (lastResult && lastResult.kind === 'standard') {
        const unitLabel = unit === 'bpm' ? 'BPM' : 'KPS';
        el.chartTitle.textContent = `Grafik Stamina & Speed (${unitLabel})`;
        el.chartSubtitle.textContent = `${unitLabel} Tangan Kiri vs Tangan Kanan sepanjang tes buat lihat kapan stamina mulai turun`;
        renderResultChart(lastResult);
      }
    });

    // LN Pattern & Scroll Speed
    el.lnPatternGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      const pat = btn.dataset.pattern;
      if (pat === config.lnPattern) return;
      config.lnPattern = pat;
      saveConfig();
      renderControls();
      resetTest(false, false);
    });

    el.lnScrollSpeedSlider.addEventListener('input', () => {
      config.lnScrollSpeed = clampNumber(el.lnScrollSpeedSlider.value, 250, 1100, 560);
      el.lnScrollSpeedVal.textContent = `${config.lnScrollSpeed} px/s`;
      el.lnStageBadge.textContent = `${LN_PATTERN_LABELS[config.lnPattern]} · ${config.lnScrollSpeed} px/s · ${config.lnTargetHold}ms`;
      saveConfig();
      drawStageCanvas(performance.now());
    });
    el.lnScrollSpeedSlider.addEventListener('change', () => {
      el.lnScrollSpeedSlider.blur();
    });

    // LN Hold & Count
    el.lnHoldPresetGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      config.lnTargetHold = Number(btn.dataset.hold);
      saveConfig();
      renderControls();
      resetTest(false, false);
    });

    const applyCustomLnHold = () => {
      const raw = el.customLnHoldInput.value.trim();
      if (!raw) return;
      config.lnTargetHold = clampNumber(raw, 50, 3000, config.lnTargetHold);
      saveConfig();
      renderControls();
      resetTest(false, false);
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
      resetTest(false, false);
    });

    const applyCustomLnCount = () => {
      const raw = el.customLnCountInput.value.trim();
      if (!raw) return;
      config.lnTargetCount = clampNumber(raw, 4, 500, config.lnTargetCount);
      saveConfig();
      renderControls();
      resetTest(false, false);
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
      resetTest(false, false);
      if (window.PengukuranReplay) {
        window.PengukuranReplay.onCenterAssignChanged();
      }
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
      resetTest(false, appState !== 'idle');
    });

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('resize', () => {
      measureLaneRects();
      drawStageCanvas(performance.now());
      drawLiveKpsCanvas();
    });
  }

  /* ========================================================================
     Collapsible Statistic Cards (Persistent in localStorage)
     ======================================================================== */
  function loadCollapsedMap() {
    try {
      const raw = localStorage.getItem(COLLAPSE_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveCollapsedMap(map) {
    try {
      localStorage.setItem(COLLAPSE_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage errors
    }
  }

  function setupCollapsibleCards() {
    const collapsedMap = loadCollapsedMap();
    const cards = document.querySelectorAll('.collapsible-card[data-collapse-id]');

    const applyCardState = (card, isCollapsed) => {
      card.classList.toggle('is-collapsed', isCollapsed);
      const head = card.querySelector('.collapsible-head');
      const chev = card.querySelector('.collapse-chevron');
      if (head) head.setAttribute('aria-expanded', String(!isCollapsed));
      if (chev) chev.textContent = isCollapsed ? '▸' : '▾';
    };

    cards.forEach((card) => {
      const id = card.dataset.collapseId;
      const head = card.querySelector('.collapsible-head');
      if (!id || !head) return;

      applyCardState(card, Boolean(collapsedMap[id]));

      const toggle = () => {
        const nextCollapsed = !card.classList.contains('is-collapsed');
        applyCardState(card, nextCollapsed);
        collapsedMap[id] = nextCollapsed;
        saveCollapsedMap(collapsedMap);

        // Refresh Chart.js / Canvas dimensions cleanly when a chart card is expanded
        if (!nextCollapsed) {
          setTimeout(() => {
            if (id === 'live-chart' && chartInstance) {
              chartInstance.resize();
            } else if (id === 'replay-chart' && window.PengukuranReplay && window.PengukuranReplay.onChartExpanded) {
              window.PengukuranReplay.onChartExpanded();
            } else if (id === 'replay-scatter' && window.PengukuranReplay && window.PengukuranReplay.onScatterExpanded) {
              window.PengukuranReplay.onScatterExpanded();
            }
          }, 230);
        }
      };

      head.addEventListener('click', (e) => {
        if (e.target.closest('button, input, select, a, .info-tip')) return;
        toggle();
      });

      head.addEventListener('keydown', (e) => {
        if (e.code === 'Enter' || e.code === 'Space') {
          if (e.target.closest('button, input, select, a')) return;
          e.preventDefault();
          toggle();
        }
      });
    });
  }

  /* ========================================================================
     Global Fixed-Portal Tooltip (Prevents Clipping inside overflow:hidden Cards)
     ======================================================================== */
  function setupGlobalTooltips() {
    const tipBox = document.createElement('div');
    tipBox.id = 'globalTooltip';
    tipBox.className = 'global-tooltip';
    tipBox.setAttribute('role', 'tooltip');
    document.body.appendChild(tipBox);

    let activeTrigger = null;

    const ensureHost = () => {
      const targetHost = document.fullscreenElement || document.body;
      if (tipBox.parentElement !== targetHost) {
        targetHost.appendChild(tipBox);
      }
    };

    const positionTooltip = (trigger) => {
      const rect = trigger.getBoundingClientRect();
      const pad = 12;
      const gap = 8;

      tipBox.style.left = '0px';
      tipBox.style.top = '0px';
      const boxRect = tipBox.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      let left = rect.left + rect.width / 2 - boxRect.width / 2;
      left = Math.max(pad, Math.min(vw - boxRect.width - pad, left));

      // Prefer above icon; automatically flip below if clipped by top edge
      let top = rect.top - boxRect.height - gap;
      if (top < pad) {
        top = Math.min(vh - boxRect.height - pad, rect.bottom + gap);
      }

      tipBox.style.left = `${Math.round(left)}px`;
      tipBox.style.top = `${Math.round(top)}px`;
    };

    const showTip = (trigger) => {
      const text = trigger.getAttribute('data-tip');
      if (!text) return;
      activeTrigger = trigger;
      ensureHost();
      tipBox.textContent = text;
      tipBox.classList.add('visible');
      positionTooltip(trigger);
    };

    const hideTip = () => {
      activeTrigger = null;
      tipBox.classList.remove('visible');
    };

    document.addEventListener('mouseover', (e) => {
      const trigger = e.target.closest('.info-tip[data-tip]');
      if (trigger) {
        showTip(trigger);
      } else if (activeTrigger && !e.target.closest('.info-tip[data-tip]')) {
        hideTip();
      }
    });

    document.addEventListener('mouseout', (e) => {
      if (!activeTrigger) return;
      const related = e.relatedTarget;
      if (!related || !activeTrigger.contains(related)) {
        hideTip();
      }
    });

    document.addEventListener('focusin', (e) => {
      const trigger = e.target.closest('.info-tip[data-tip]');
      if (trigger) showTip(trigger);
    });

    document.addEventListener('focusout', (e) => {
      if (activeTrigger && e.target === activeTrigger) hideTip();
    });

    window.addEventListener('scroll', hideTip, true);
    window.addEventListener('resize', () => {
      if (activeTrigger) positionTooltip(activeTrigger);
    });
    document.addEventListener('fullscreenchange', hideTip);
  }

  /* ========================================================================
     Init
     ======================================================================== */
  function init() {
    if (window.PengukuranReplay) {
      window.PengukuranReplay.init({
        getCenterAssign: () => config.centerAssign,
      });
    }
    setupGlobalTooltips();
    setupCollapsibleCards();
    applySoundSetting(config.soundEnabled);
    setupStageResizeHandle();
    renderControls();
    resetTest(true, false);
    bindEvents();
  }

  init();
})();
