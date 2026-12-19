(() => {
  'use strict';

  /* ========================================================================
     Constants
     ======================================================================== */
  const REPLAY_STORAGE_KEY = 'pelab_pengukuran_replay_prefs_v2';
  const HIT_MATCH_WINDOW_MS = 185;
  const LN_DROPPED_THRESHOLD_MS = -100;
  const MIN_LN_VISUAL_PX = 20;
  const MIN_CANVAS_HEIGHT = 260;
  const MAX_CANVAS_HEIGHT = 750;
  const MIN_JUMPLIST_HEIGHT = 140;
  const MAX_JUMPLIST_HEIGHT = 640;
  const MAX_COL_WIDTH = 160;
  const FOCUS_COL_BASE_HEIGHT = 520; // Reference height (px) for Focus Mode proportional Col Width scaling
  const OSU_SCROLL_BASE_MS = 13720; // Official osu!mania travel time formula: 13720 / speed (ms)
  const DEFAULT_OSU_SCROLL_SPEED = 28; // Speed 28 ≈ 490ms
  const JUMP_BURST_WINDOW_MS = 1500; // Auto-group misses/drops within 1.5s into 1 burst cluster
  const JUMP_LIST_PAGE_SIZE = 50;
  const LIVE_PP_THROTTLE_MS = 120;
  const FOCUS_IDLE_DIM_MS = 2400;
  const ROSU_MANIA_MOD_MASK =
    1 | 2 | 8 | 16 | 32 | 64 | 256 | 512 | 1024 | 16384 | 1048576 | 1073741824;

  const ETTERNA_JUDGES = {
    j4: { label: 'Etterna J4', max: 22.5, j300: 45, j200: 90, j100: 135, j50: 180 },
    j5: { label: 'Etterna J5', max: 18.9, j300: 37.8, j200: 75.6, j100: 113.4, j50: 151.2 },
    j6: { label: 'Etterna J6', max: 14.85, j300: 29.7, j200: 59.4, j100: 89.1, j50: 118.8 },
  };

  const MOD_FLAGS = [
    [1, 'NF'],
    [2, 'EZ'],
    [8, 'HD'],
    [16, 'HR'],
    [32, 'SD'],
    [64, 'DT'],
    [256, 'HT'],
    [512, 'NC'],
    [1024, 'FL'],
    [2048, 'AT'],
    [16384, 'PF'],
    [32768, '4K'],
    [65536, '5K'],
    [131072, '6K'],
    [262144, '7K'],
    [524288, '8K'],
    [1048576, 'FI'],
    [2097152, 'RD'],
    [4194304, 'CN'],
    [16777216, '9K'],
    [67108864, '1K'],
    [134217728, '3K'],
    [268435456, '2K'],
    [536870912, 'SV2'],
    [1073741824, 'MR'],
  ];

  // Official osu! Mod Badges (Local ./Asset/Mod/mod-icon.svg + mod-*.svg)
  const MOD_BADGE_META = {
    // Reduction (Green #88b300)
    EZ: { file: 'mod-easy.svg', color: '#88b300', name: 'Easy' },
    NF: { file: 'mod-no-fail.svg', color: '#88b300', name: 'No Fail' },
    HT: { file: 'mod-half-time.svg', color: '#88b300', name: 'Half Time' },
    // Difficulty Increase (Red #ff6666 / Orange #ffaa00)
    HR: { file: 'mod-hard-rock.svg', color: '#ff6666', name: 'Hard Rock' },
    SD: { file: 'mod-sudden-death.svg', color: '#ff6666', name: 'Sudden Death' },
    PF: { file: 'mod-perfect.svg', color: '#ff6666', name: 'Perfect' },
    FL: { file: 'mod-flashlight.svg', color: '#ff6666', name: 'Flashlight' },
    DT: { file: 'mod-double-time.svg', color: '#ffaa00', name: 'Double Time' },
    NC: { file: 'mod-nightcore.svg', color: '#ffaa00', name: 'Nightcore' },
    HD: { file: 'mod-hidden.svg', color: '#ffaa00', name: 'Hidden' },
    FI: { file: 'mod-fade-in.svg', color: '#ffaa00', name: 'Fade-In' },
    // Conversion (Purple #aa88ff)
    MR: { file: 'mod-mirror.svg', color: '#aa88ff', name: 'Mirror' },
    RD: { file: 'mod-random.svg', color: '#aa88ff', name: 'Random' },
    '1K': { file: 'mod-one-key.svg', color: '#aa88ff', name: '1 Key' },
    '2K': { file: 'mod-two-keys.svg', color: '#aa88ff', name: '2 Keys' },
    '3K': { file: 'mod-three-keys.svg', color: '#aa88ff', name: '3 Keys' },
    '4K': { file: 'mod-four-keys.svg', color: '#aa88ff', name: '4 Keys' },
    '5K': { file: 'mod-five-keys.svg', color: '#aa88ff', name: '5 Keys' },
    '6K': { file: 'mod-six-keys.svg', color: '#aa88ff', name: '6 Keys' },
    '7K': { file: 'mod-seven-keys.svg', color: '#aa88ff', name: '7 Keys' },
    '8K': { file: 'mod-eight-keys.svg', color: '#aa88ff', name: '8 Keys' },
    '9K': { file: 'mod-nine-keys.svg', color: '#aa88ff', name: '9 Keys' },
    '10K': { file: 'mod-ten-keys.svg', color: '#aa88ff', name: '10 Keys' },
    // System / Other (Blue #66ccff)
    SV2: { file: 'mod-score-v2.svg', color: '#66ccff', name: 'ScoreV2' },
    V2: { file: 'mod-score-v2.svg', color: '#66ccff', name: 'ScoreV2' },
    AT: { file: 'mod-autoplay.svg', color: '#66ccff', name: 'Autoplay' },
    CN: { file: 'mod-cinema.svg', color: '#66ccff', name: 'Cinema' },
    NM: { file: 'mod-no-mod.svg', color: '#66ccff', name: 'No Mod' },
    NoMod: { file: 'mod-no-mod.svg', color: '#66ccff', name: 'No Mod' },
  };

  // Official osu! Web Star Rating Difficulty Spectrum (Linear RGB Interpolation)
  const SR_COLOR_STOPS = [
    [0.1, [0x42, 0x90, 0xfb]],
    [1.25, [0x4f, 0xc0, 0xff]],
    [2.0, [0x4f, 0xff, 0xd5]],
    [2.5, [0x7c, 0xff, 0x4f]],
    [3.3, [0xf6, 0xf0, 0x5c]],
    [4.2, [0xff, 0x80, 0x68]],
    [4.9, [0xff, 0x4e, 0x6f]],
    [5.8, [0xc6, 0x45, 0xb8]],
    [6.5, [0x65, 0x63, 0xde]],
    [7.7, [0x18, 0x15, 0x8e]],
    [9.0, [0x00, 0x00, 0x00]],
  ];

  // Official osu! Rank Icons (Local ./Asset/Rank/)
  const RANK_ICON_PATHS = {
    D: './Asset/Rank/ranking-D-small@2x.png',
    C: './Asset/Rank/ranking-C-small@2x.png',
    B: './Asset/Rank/ranking-B-small@2x.png',
    A: './Asset/Rank/ranking-A-small@2x.png',
    S: './Asset/Rank/ranking-S-small@2x.png',
    SH: './Asset/Rank/ranking-SH-small@2x.png',
    X: './Asset/Rank/ranking-X-small@2x.png',
    XH: './Asset/Rank/ranking-XH-small@2x.png',
  };

  const KEY_MOD_MAP = [
    [32768, 4],
    [65536, 5],
    [131072, 6],
    [262144, 7],
    [524288, 8],
  ];

  /* ========================================================================
     State
     ======================================================================== */
  const prefs = loadReplayPrefs();

  let isActiveMode = false;
  let getCenterAssignFn = () => 'center';

  let parsedOsr = null;
  let parsedOsu = null;
  let oszContext = null; // { zip, fileName, difficulties: [{ path, md5, osuData }] }
  let selectedDiffIndex = -1;
  let matchedDiffIndex = -1; // True MD5-matched difficulty index inside .osz
  let diffMatchType = ''; // 'md5' | 'keys' | 'manual' | ''

  let activeKeyCount = 4;
  let manualKeyOverride = null;
  let analysis = null;

  // Judgement / OD Simulator state
  let simMode = 'od'; // 'od' | 'j4' | 'j5' | 'j6'
  let simOd = 8.0;

  // Audio & Background assets extracted from .osz
  let replayAudio = null;
  let audioObjectUrl = null;
  let bgImage = null;
  let bgObjectUrl = null;

  // Custom Skin (.osk) state
  let oskContext = null; // { zip, fileName, skinName, author, maniaBlocks, fileIndex, baseIndex }
  let activeOskSkin = null; // { keyCount, hasManiaBlock, lanes: [{ note, head, body, tail, key, keyD }] }
  let oskObjectUrls = [];
  let oskImageCache = new Map(); // zipEntryName -> HTMLImageElement | null

  // Playback state
  let isPlaying = false;
  let playbackTimeMs = 0;
  let minTimeMs = 0;
  let maxTimeMs = 0;
  let playbackRate = 1.0;
  let lastFrameWallMs = 0;
  let playbackRafId = null;

  let kpsChartInstance = null;

  // rosu-pp-js (WASM) Star Rating & Live PP state
  let rosuModule = null;
  let rosuInitPromise = null;
  let rosuLoadFailed = false;
  let rosuContext = null; // { starRating, finalPp, ifFcPp, ssPp, hasMisses, safeMods, diffList, beatmap, fullDiff }
  let rosuCalcGen = 0;
  let lastLivePpWallMs = 0;
  let lastLivePpPassed = -1;
  let cachedLivePp = null; // { livePp, ifFcPp, isSsLabel }

  // Fullscreen / Focus Mode Observational HUD state
  let isFocusMode = false;
  let focusIdleTimerId = null;
  let focusKeyTiles = []; // cached DOM refs [{ tile, countEl }]
  let lastCurrentlyPressed = null;
  let lastFocusRankKey = '';

  // Visual Mod Simulation (HD / FI / FL) — defaults to Off for unobstructed analysis
  let visualModEnabled = false;

  // Miss & Dropped LN Jump-List + Hit Error Scatter Plot + Canvas Editor Scrubbing state
  let jumpListFilter = 'all'; // 'all' | 'miss' | 'dropped'
  let jumpListVisibleCount = JUMP_LIST_PAGE_SIZE;
  let scatterPlotGeom = null; // { padLeft, plotW, firstMs, spanMs }
  let lastReplayPxPerMs = 1.0;

  /* ========================================================================
     DOM References
     ======================================================================== */
  const el = {
    clearBtn: document.getElementById('replayClearBtn'),
    osrDropzone: document.getElementById('osrDropzone'),
    osrFileInput: document.getElementById('osrFileInput'),
    osrFileStatus: document.getElementById('osrFileStatus'),
    osuDropzone: document.getElementById('osuDropzone'),
    osuFileInput: document.getElementById('osuFileInput'),
    osuFileStatus: document.getElementById('osuFileStatus'),
    errorBanner: document.getElementById('replayErrorBanner'),

    workspace: document.getElementById('replayWorkspace'),
    heroBanner: document.getElementById('replayHeroBanner'),
    heroBg: document.getElementById('replayHeroBg'),
    titleHeading: document.getElementById('replayTitleHeading'),
    heroArtistCreator: document.getElementById('heroArtistCreator'),
    heroDiffPill: document.getElementById('heroDiffPill'),
    heroMetaLine: document.getElementById('heroMetaLine'),
    modsBadge: document.getElementById('replayModsBadge'),
    keysBadge: document.getElementById('replayKeysBadge'),
    srBadge: document.getElementById('replaySrBadge'),
    osuBadge: document.getElementById('replayOsuBadge'),

    diffRow: document.getElementById('replayDiffRow'),
    diffMatchBadge: document.getElementById('replayDiffMatchBadge'),
    diffSelect: document.getElementById('replayDiffSelect'),
    diffMismatchBanner: document.getElementById('replayDiffMismatchBanner'),
    diffMismatchText: document.getElementById('replayDiffMismatchText'),
    restoreDiffBtn: document.getElementById('replayRestoreDiffBtn'),

    bmInfoOd: document.getElementById('bmInfoOd'),
    bmInfoHp: document.getElementById('bmInfoHp'),
    bmInfoBpm: document.getElementById('bmInfoBpm'),
    bmInfoDuration: document.getElementById('bmInfoDuration'),

    scrollDirGroup: document.getElementById('replayScrollDirGroup'),
    skinGroup: document.getElementById('replaySkinGroup'),
    oskFileInput: document.getElementById('oskFileInput'),
    uploadOskBtn: document.getElementById('replayUploadOskBtn'),
    oskBadgeWrap: document.getElementById('replayOskBadgeWrap'),
    oskName: document.getElementById('replayOskName'),
    clearOskBtn: document.getElementById('replayClearOskBtn'),
    toggleInputBtn: document.getElementById('replayToggleInputBtn'),
    visualModBtn: document.getElementById('replayVisualModBtn'),
    focusBtn: document.getElementById('replayFocusBtn'),
    canvasFocusBtn: document.getElementById('replayCanvasFocusBtn'),
    playPulse: document.getElementById('replayPlayPulse'),
    livePpInline: document.getElementById('replayLivePpInline'),
    keyOverrideWrap: document.getElementById('replayKeyOverrideWrap'),
    keyOverrideGroup: document.getElementById('replayKeyOverrideGroup'),
    scrollSpeedSlider: document.getElementById('replayScrollSpeedSlider'),
    scrollSpeedVal: document.getElementById('replayScrollSpeedVal'),
    hitPosSlider: document.getElementById('replayHitPosSlider'),
    hitPosVal: document.getElementById('replayHitPosVal'),
    colWidthSlider: document.getElementById('replayColWidthSlider'),
    colWidthVal: document.getElementById('replayColWidthVal'),
    bgDimWrap: document.getElementById('replayBgDimWrap'),
    bgDimSlider: document.getElementById('replayBgDimSlider'),
    bgDimVal: document.getElementById('replayBgDimVal'),
    audioOffsetSlider: document.getElementById('replayAudioOffsetSlider'),
    audioOffsetVal: document.getElementById('replayAudioOffsetVal'),
    audioOffsetResetBtn: document.getElementById('replayAudioOffsetResetBtn'),

    canvasBox: document.getElementById('replayCanvasBox'),
    canvas: document.getElementById('replayCanvas'),
    resizeHandle: document.getElementById('replayResizeHandle'),
    legendCenter: document.getElementById('replayLegendCenter'),
    legendOsu: document.getElementById('replayLegendOsu'),

    backBtn: document.getElementById('replayBackBtn'),
    playBtn: document.getElementById('replayPlayBtn'),
    playBtnLabel: document.getElementById('replayPlayBtnLabel'),
    fwdBtn: document.getElementById('replayFwdBtn'),
    timeCurrent: document.getElementById('replayTimeCurrent'),
    scrubberMarks: document.getElementById('replayScrubberMarks'),
    scrubber: document.getElementById('replayScrubber'),
    timeTotal: document.getElementById('replayTimeTotal'),

    audioControls: document.getElementById('replayAudioControls'),
    audioMuteBtn: document.getElementById('replayAudioMuteBtn'),
    volumeSlider: document.getElementById('replayVolumeSlider'),
    volumeVal: document.getElementById('replayVolumeVal'),

    speedGroup: document.getElementById('replaySpeedGroup'),

    repPlayerName: document.getElementById('repPlayerName'),
    repReplayDate: document.getElementById('repReplayDate'),
    gradeBadge: document.getElementById('repGradeBadge'),
    statAccuracy: document.getElementById('repStatAccuracy'),
    statMaRatio: document.getElementById('repStatMaRatio'),
    ppBlock: document.getElementById('repPpBlock'),
    statPp: document.getElementById('repStatPp'),
    statIfFcPp: document.getElementById('repStatIfFcPp'),
    statScore: document.getElementById('repStatScore'),
    statCombo: document.getElementById('repStatCombo'),
    statMods: document.getElementById('repStatMods'),
    statTotalNotes: document.getElementById('repStatTotalNotes'),
    judgeMax: document.getElementById('repJudgeMax'),
    judge300: document.getElementById('repJudge300'),
    judge200: document.getElementById('repJudge200'),
    judge100: document.getElementById('repJudge100'),
    judge50: document.getElementById('repJudge50'),
    judgeMiss: document.getElementById('repJudgeMiss'),
    barMax: document.getElementById('repBarMax'),
    bar300: document.getElementById('repBar300'),
    bar200: document.getElementById('repBar200'),
    bar100: document.getElementById('repBar100'),
    bar50: document.getElementById('repBar50'),
    barMiss: document.getElementById('repBarMiss'),

    patternPanel: document.getElementById('patternDensityPanel'),
    patAvgNps: document.getElementById('patAvgNps'),
    patPeakNps: document.getElementById('patPeakNps'),
    patSinglePct: document.getElementById('patSinglePct'),
    patSingleBar: document.getElementById('patSingleBar'),
    patJumpPct: document.getElementById('patJumpPct'),
    patJumpBar: document.getElementById('patJumpBar'),
    patHandPct: document.getElementById('patHandPct'),
    patHandBar: document.getElementById('patHandBar'),
    patLnPct: document.getElementById('patLnPct'),
    patLnBar: document.getElementById('patLnBar'),
    patJackPct: document.getElementById('patJackPct'),
    patJackBar: document.getElementById('patJackBar'),

    odSimPanel: document.getElementById('odSimulatorPanel'),
    odSimWindowDesc: document.getElementById('odSimWindowDesc'),
    odSimCompareMeta: document.getElementById('odSimCompareMeta'),
    odSimResetBtn: document.getElementById('odSimResetBtn'),
    odSimSlider: document.getElementById('odSimSlider'),
    odSimPrefix: document.getElementById('odSimPrefix'),
    odSimNumberInput: document.getElementById('odSimNumberInput'),
    odSimPresetGroup: document.getElementById('odSimPresetGroup'),
    simGradeBadge: document.getElementById('simGradeBadge'),
    simAccuracyVal: document.getElementById('simAccuracyVal'),
    simAccDelta: document.getElementById('simAccDelta'),
    simMaRatio: document.getElementById('simMaRatio'),
    simJudgeMax: document.getElementById('simJudgeMax'),
    simJudge300: document.getElementById('simJudge300'),
    simJudge200: document.getElementById('simJudge200'),
    simJudge100: document.getElementById('simJudge100'),
    simJudge50: document.getElementById('simJudge50'),
    simJudgeMiss: document.getElementById('simJudgeMiss'),
    simBarMax: document.getElementById('simBarMax'),
    simBar300: document.getElementById('simBar300'),
    simBar200: document.getElementById('simBar200'),
    simBar100: document.getElementById('simBar100'),
    simBar50: document.getElementById('simBar50'),
    simBarMiss: document.getElementById('simBarMiss'),

    peakJumpBadge: document.getElementById('replayPeakJumpBadge'),
    statOverallKps: document.getElementById('repStatOverallKps'),
    statPeakKps: document.getElementById('repStatPeakKps'),
    statTotalPresses: document.getElementById('repStatTotalPresses'),
    statAvgHold: document.getElementById('repStatAvgHold'),

    compareSub: document.getElementById('repCompareSub'),
    centerSummaryBadge: document.getElementById('repCenterSummaryBadge'),
    leftCount: document.getElementById('repLeftCount'),
    leftMetricsGrid: document.getElementById('repLeftMetricsGrid'),
    leftKps: document.getElementById('repLeftKps'),
    leftHold: document.getElementById('repLeftHold'),
    leftHitErrWrap: document.getElementById('repLeftHitErrWrap'),
    leftHitErr: document.getElementById('repLeftHitErr'),
    leftLnErrWrap: document.getElementById('repLeftLnErrWrap'),
    leftLnErr: document.getElementById('repLeftLnErr'),

    rightCount: document.getElementById('repRightCount'),
    rightMetricsGrid: document.getElementById('repRightMetricsGrid'),
    rightKps: document.getElementById('repRightKps'),
    rightHold: document.getElementById('repRightHold'),
    rightHitErrWrap: document.getElementById('repRightHitErrWrap'),
    rightHitErr: document.getElementById('repRightHitErr'),
    rightLnErrWrap: document.getElementById('repRightLnErrWrap'),
    rightLnErr: document.getElementById('repRightLnErr'),

    balanceLeft: document.getElementById('repBalanceLeft'),
    balanceRight: document.getElementById('repBalanceRight'),
    balanceFillLeft: document.getElementById('repBalanceFillLeft'),

    verdictBox: document.getElementById('repVerdictBox'),
    verdictBadge: document.getElementById('repVerdictBadge'),
    verdictTitle: document.getElementById('repVerdictTitle'),
    verdictDesc: document.getElementById('repVerdictDesc'),

    kpsChartCanvas: document.getElementById('replayKpsChart'),
    scatterPanel: document.getElementById('hitErrorScatterPanel'),
    scatterStatsBadge: document.getElementById('scatterStatsBadge'),
    scatterCanvas: document.getElementById('hitErrorScatterCanvas'),

    missJumpPanel: document.getElementById('missJumpListPanel'),
    missJumpSubtitle: document.getElementById('missJumpSubtitle'),
    missJumpSummaryBadge: document.getElementById('missJumpSummaryBadge'),
    missJumpFilterGroup: document.getElementById('missJumpFilterGroup'),
    jfCountAll: document.getElementById('jfCountAll'),
    jfCountMiss: document.getElementById('jfCountMiss'),
    jfCountDrop: document.getElementById('jfCountDrop'),
    missJumpClusterHint: document.getElementById('missJumpClusterHint'),
    missJumpFcBanner: document.getElementById('missJumpFcBanner'),
    missJumpResizable: document.getElementById('missJumpResizable'),
    missJumpScrollBox: document.getElementById('missJumpScrollBox'),
    missJumpList: document.getElementById('missJumpList'),
    missJumpResizeHandle: document.getElementById('missJumpResizeHandle'),
    missJumpLoadMoreBtn: document.getElementById('missJumpLoadMoreBtn'),

    breakdownSub: document.getElementById('repBreakdownSub'),
    perKeyGrid: document.getElementById('replayPerKeyGrid'),

    // Focus Mode Observational HUD
    focusOverlay: document.getElementById('replayFocusOverlay'),
    focusBgLayer: document.getElementById('focusBgLayer'),
    focusBgDim: document.getElementById('focusBgDim'),
    focusKeysBadge: document.getElementById('focusKeysBadge'),
    focusModsBadge: document.getElementById('focusModsBadge'),
    focusSrBadge: document.getElementById('focusSrBadge'),
    focusMapTitle: document.getElementById('focusMapTitle'),
    focusMapDiff: document.getElementById('focusMapDiff'),
    focusLiveRank: document.getElementById('focusLiveRank'),
    focusLiveAcc: document.getElementById('focusLiveAcc'),
    focusTimeProgress: document.getElementById('focusTimeProgress'),
    focusExitTopBtn: document.getElementById('focusExitTopBtn'),
    focusLiveCombo: document.getElementById('focusLiveCombo'),
    focusMaxCombo: document.getElementById('focusMaxCombo'),
    focusLivePp: document.getElementById('focusLivePp'),
    focusIfFcPp: document.getElementById('focusIfFcPp'),
    focusLiveKps: document.getElementById('focusLiveKps'),
    focusLiveKpsLeft: document.getElementById('focusLiveKpsLeft'),
    focusLiveKpsRight: document.getElementById('focusLiveKpsRight'),
    focusJudgeMax: document.getElementById('focusJudgeMax'),
    focusJudge300: document.getElementById('focusJudge300'),
    focusJudge200: document.getElementById('focusJudge200'),
    focusJudge100: document.getElementById('focusJudge100'),
    focusJudge50: document.getElementById('focusJudge50'),
    focusJudgeMiss: document.getElementById('focusJudgeMiss'),
    focusCanvasHost: document.getElementById('focusCanvasHost'),
    focusTotalTaps: document.getElementById('focusTotalTaps'),
    focusKeyViewer: document.getElementById('focusKeyViewer'),
    focusLiveUr: document.getElementById('focusLiveUr'),
    focusHitErrorCanvas: document.getElementById('focusHitErrorCanvas'),
    focusHitErrorEmpty: document.getElementById('focusHitErrorEmpty'),
    focusLiveAvgErr: document.getElementById('focusLiveAvgErr'),
    focusControlBar: document.getElementById('focusControlBar'),
    focusTimeCurrent: document.getElementById('focusTimeCurrent'),
    focusScrubberMarks: document.getElementById('focusScrubberMarks'),
    focusScrubber: document.getElementById('focusScrubber'),
    focusTimeTotal: document.getElementById('focusTimeTotal'),
    focusBackBtn: document.getElementById('focusBackBtn'),
    focusPlayBtn: document.getElementById('focusPlayBtn'),
    focusPlayBtnLabel: document.getElementById('focusPlayBtnLabel'),
    focusFwdBtn: document.getElementById('focusFwdBtn'),
    focusSpeedGroup: document.getElementById('focusSpeedGroup'),
    focusAudioControls: document.getElementById('focusAudioControls'),
    focusAudioMuteBtn: document.getElementById('focusAudioMuteBtn'),
    focusVolumeSlider: document.getElementById('focusVolumeSlider'),
    focusVolumeVal: document.getElementById('focusVolumeVal'),
    focusToggleInputBtn: document.getElementById('focusToggleInputBtn'),
    focusSettingsBtn: document.getElementById('focusSettingsBtn'),
    focusSettingsPopover: document.getElementById('focusSettingsPopover'),
    focusScrollSpeedSlider: document.getElementById('focusScrollSpeedSlider'),
    focusScrollSpeedVal: document.getElementById('focusScrollSpeedVal'),
    focusColWidthSlider: document.getElementById('focusColWidthSlider'),
    focusColWidthVal: document.getElementById('focusColWidthVal'),
    focusHitPosSlider: document.getElementById('focusHitPosSlider'),
    focusHitPosVal: document.getElementById('focusHitPosVal'),
    focusBgDimSlider: document.getElementById('focusBgDimSlider'),
    focusBgDimVal: document.getElementById('focusBgDimVal'),
    focusAudioOffsetSlider: document.getElementById('focusAudioOffsetSlider'),
    focusAudioOffsetVal: document.getElementById('focusAudioOffsetVal'),
    focusAudioOffsetResetBtn: document.getElementById('focusAudioOffsetResetBtn'),
    focusVisualModRow: document.getElementById('focusVisualModRow'),
    focusVisualModBtn: document.getElementById('focusVisualModBtn'),
    focusExitBtn: document.getElementById('focusExitBtn'),
  };

  /* ========================================================================
     Preferences Persistence
     ======================================================================== */
  function clampNum(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  }

  function loadReplayPrefs() {
    const fallback = {
      scrollDir: 'down',
      scrollSpeed: DEFAULT_OSU_SCROLL_SPEED, // osu!mania 1 - 40 scale (default 28 ≈ 490ms)
      hitPos: 14, // 5% - 45%
      columnWidth: 68, // 35px - 160px
      skin: 'bar', // 'bar' | 'circle'
      showInputs: true,
      bgDim: 80,
      audioVolume: 50,
      audioMuted: false,
      audioOffset: 0, // -150ms to +150ms (step 5ms)
      canvasHeight: 360,
      jumpListHeight: 230,
    };
    try {
      const raw =
        localStorage.getItem(REPLAY_STORAGE_KEY) ||
        localStorage.getItem('pelab_pengukuran_replay_prefs_v1');
      if (!raw) return fallback;
      const p = JSON.parse(raw);
      // Gracefully migrate legacy px/s values (> 40) to osu!mania default 28
      const rawSpeed = Number(p.scrollSpeed);
      const migratedSpeed =
        Number.isFinite(rawSpeed) && rawSpeed >= 1 && rawSpeed <= 40
          ? Math.round(rawSpeed)
          : fallback.scrollSpeed;
      return {
        scrollDir: p.scrollDir === 'up' ? 'up' : 'down',
        scrollSpeed: migratedSpeed,
        hitPos: clampNum(p.hitPos, 5, 45, fallback.hitPos),
        columnWidth: clampNum(p.columnWidth, 35, MAX_COL_WIDTH, fallback.columnWidth),
        skin: p.skin === 'circle' ? 'circle' : 'bar',
        showInputs: typeof p.showInputs === 'boolean' ? p.showInputs : fallback.showInputs,
        bgDim: clampNum(p.bgDim, 0, 100, fallback.bgDim),
        audioVolume: clampNum(p.audioVolume, 0, 100, fallback.audioVolume),
        audioMuted: Boolean(p.audioMuted),
        audioOffset: clampNum(p.audioOffset, -150, 150, fallback.audioOffset),
        canvasHeight: clampNum(p.canvasHeight, MIN_CANVAS_HEIGHT, MAX_CANVAS_HEIGHT, fallback.canvasHeight),
        jumpListHeight: clampNum(p.jumpListHeight, MIN_JUMPLIST_HEIGHT, MAX_JUMPLIST_HEIGHT, fallback.jumpListHeight),
      };
    } catch {
      return fallback;
    }
  }

  function formatOsuSpeedLabel(speed) {
    const s = clampNum(speed, 1, 40, DEFAULT_OSU_SCROLL_SPEED);
    const ms = Math.round(OSU_SCROLL_BASE_MS / s);
    return `${s} (~${ms}ms)`;
  }

  function syncPlayfieldSlidersUi() {
    const speedVal = clampNum(prefs.scrollSpeed, 1, 40, DEFAULT_OSU_SCROLL_SPEED);
    const speedText = formatOsuSpeedLabel(speedVal);
    if (el.scrollSpeedSlider) el.scrollSpeedSlider.value = String(speedVal);
    if (el.scrollSpeedVal) el.scrollSpeedVal.textContent = speedText;
    if (el.focusScrollSpeedSlider) el.focusScrollSpeedSlider.value = String(speedVal);
    if (el.focusScrollSpeedVal) el.focusScrollSpeedVal.textContent = speedText;

    const hitText = `${prefs.hitPos}%`;
    if (el.hitPosSlider) el.hitPosSlider.value = String(prefs.hitPos);
    if (el.hitPosVal) el.hitPosVal.textContent = hitText;
    if (el.focusHitPosSlider) el.focusHitPosSlider.value = String(prefs.hitPos);
    if (el.focusHitPosVal) el.focusHitPosVal.textContent = hitText;

    const colText = `${prefs.columnWidth}px`;
    if (el.colWidthSlider) el.colWidthSlider.value = String(prefs.columnWidth);
    if (el.colWidthVal) el.colWidthVal.textContent = colText;
    if (el.focusColWidthSlider) el.focusColWidthSlider.value = String(prefs.columnWidth);
    if (el.focusColWidthVal) el.focusColWidthVal.textContent = colText;

    const dimText = `${prefs.bgDim}%`;
    if (el.bgDimSlider) el.bgDimSlider.value = String(prefs.bgDim);
    if (el.bgDimVal) el.bgDimVal.textContent = dimText;
    if (el.focusBgDimSlider) el.focusBgDimSlider.value = String(prefs.bgDim);
    if (el.focusBgDimVal) el.focusBgDimVal.textContent = dimText;

    const offsetNum = clampNum(prefs.audioOffset, -150, 150, 0);
    const offsetText = `${offsetNum > 0 ? '+' : ''}${offsetNum}ms`;
    if (el.audioOffsetSlider) el.audioOffsetSlider.value = String(offsetNum);
    if (el.audioOffsetVal) el.audioOffsetVal.textContent = offsetText;
    if (el.focusAudioOffsetSlider) el.focusAudioOffsetSlider.value = String(offsetNum);
    if (el.focusAudioOffsetVal) el.focusAudioOffsetVal.textContent = offsetText;
  }

  function saveReplayPrefs() {
    try {
      localStorage.setItem(REPLAY_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage errors
    }
  }

  /* ========================================================================
     Pure-JS RFC 1321 MD5 (For Exact .osr beatmapMd5 Auto-Matching in .osz)
     ======================================================================== */
  const MD5_S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const MD5_K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  function computeMd5Hex(bytes) {
    const len = bytes.length;
    const bitLenLo = (len << 3) >>> 0;
    const bitLenHi = (len >>> 29) >>> 0;

    const paddedLen = (((len + 8) >>> 6) + 1) << 6;
    const buf = new Uint8Array(paddedLen);
    buf.set(bytes);
    buf[len] = 0x80;

    const dv = new DataView(buf.buffer);
    dv.setUint32(paddedLen - 8, bitLenLo, true);
    dv.setUint32(paddedLen - 4, bitLenHi, true);

    let a0 = 0x67452301 >>> 0;
    let b0 = 0xefcdab89 >>> 0;
    let c0 = 0x98badcfe >>> 0;
    let d0 = 0x10325476 >>> 0;

    const M = new Uint32Array(16);

    for (let offset = 0; offset < paddedLen; offset += 64) {
      for (let j = 0; j < 16; j++) {
        M[j] = dv.getUint32(offset + j * 4, true);
      }

      let A = a0;
      let B = b0;
      let C = c0;
      let D = d0;

      for (let i = 0; i < 64; i++) {
        let F;
        let g;
        if (i < 16) {
          F = (B & C) | (~B & D);
          g = i;
        } else if (i < 32) {
          F = (D & B) | (~D & C);
          g = (5 * i + 1) & 15;
        } else if (i < 48) {
          F = B ^ C ^ D;
          g = (3 * i + 5) & 15;
        } else {
          F = C ^ (B | ~D);
          g = (7 * i) & 15;
        }

        const sum = (A + F + MD5_K[i] + M[g]) >>> 0;
        const rot = ((sum << MD5_S[i]) | (sum >>> (32 - MD5_S[i]))) >>> 0;
        A = D;
        D = C;
        C = B;
        B = (B + rot) >>> 0;
      }

      a0 = (a0 + A) >>> 0;
      b0 = (b0 + B) >>> 0;
      c0 = (c0 + C) >>> 0;
      d0 = (d0 + D) >>> 0;
    }

    const out = new Uint8Array(16);
    const outDv = new DataView(out.buffer);
    outDv.setUint32(0, a0, true);
    outDv.setUint32(4, b0, true);
    outDv.setUint32(8, c0, true);
    outDv.setUint32(12, d0, true);

    let hex = '';
    for (let i = 0; i < 16; i++) {
      hex += out[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  /* ========================================================================
     Binary .osr Parser + LZMA Decompression
     ======================================================================== */
  function createBinaryReader(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    const bytes = new Uint8Array(arrayBuffer);
    const decoder = new TextDecoder('utf-8');
    let offset = 0;

    const ensure = (n) => {
      if (offset + n > bytes.length) {
        throw new Error('File .osr terpotong atau format binary tidak valid.');
      }
    };

    const readByte = () => {
      ensure(1);
      return view.getUint8(offset++);
    };

    const readUInt16 = () => {
      ensure(2);
      const val = view.getUint16(offset, true);
      offset += 2;
      return val;
    };

    const readUInt32 = () => {
      ensure(4);
      const val = view.getUint32(offset, true);
      offset += 4;
      return val;
    };

    const readInt64TicksToDate = () => {
      ensure(8);
      let date = null;
      try {
        if (typeof view.getBigInt64 === 'function') {
          const ticks = view.getBigInt64(offset, true);
          const EPOCH_TICKS = 621355968000000000n;
          const unixMs = Number((ticks - EPOCH_TICKS) / 10000n);
          if (unixMs > 946684800000 && unixMs < 4102444800000) {
            date = new Date(unixMs);
          }
        }
      } catch {
        date = null;
      }
      offset += 8;
      return date;
    };

    const skip = (n) => {
      ensure(n);
      offset += n;
    };

    const readULEB128 = () => {
      let result = 0;
      let shift = 0;
      while (true) {
        const b = readByte();
        result |= (b & 0x7f) << shift;
        if ((b & 0x80) === 0) break;
        shift += 7;
        if (shift > 35) throw new Error('ULEB128 overflow pada string .osr.');
      }
      return result;
    };

    const readOsuString = () => {
      const indicator = readByte();
      if (indicator === 0x00) return '';
      if (indicator !== 0x0b) {
        throw new Error(`Indicator string .osr tidak dikenal (0x${indicator.toString(16)}).`);
      }
      const len = readULEB128();
      ensure(len);
      const str = decoder.decode(bytes.subarray(offset, offset + len));
      offset += len;
      return str;
    };

    const readBytes = (len) => {
      ensure(len);
      const slice = bytes.slice(offset, offset + len);
      offset += len;
      return slice;
    };

    return { readByte, readUInt16, readUInt32, readInt64TicksToDate, skip, readOsuString, readBytes };
  }

  function decompressLzma(compressedBytes) {
    return new Promise((resolve, reject) => {
      if (!window.LZMA || typeof window.LZMA.decompress !== 'function') {
        reject(
          new Error(
            'Library LZMA belum termuat (cek koneksi internet CDN jsDelivr atau refresh halaman).'
          )
        );
        return;
      }

      try {
        window.LZMA.decompress(compressedBytes, (result, error) => {
          if (error) {
            reject(new Error('Gagal mendekompresi stream LZMA di file .osr.'));
            return;
          }
          if (typeof result === 'string') {
            resolve(result);
            return;
          }
          if (result && typeof result.length === 'number') {
            const out = new Uint8Array(result.length);
            for (let i = 0; i < result.length; i++) {
              out[i] = result[i] & 0xff;
            }
            resolve(new TextDecoder('utf-8').decode(out));
            return;
          }
          reject(new Error('Output dekompresi LZMA kosong atau tidak dikenali.'));
        });
      } catch (err) {
        reject(new Error(`Error dekompresi LZMA: ${err.message || err}`));
      }
    });
  }

  function decodeMods(modsMask) {
    const names = [];
    for (const [bit, label] of MOD_FLAGS) {
      if ((modsMask & bit) !== 0) names.push(label);
    }
    const cleaned = names.filter((m) => {
      if (m === 'DT' && names.includes('NC')) return false;
      if (m === 'SD' && names.includes('PF')) return false;
      if (m === 'AT' && names.includes('CN')) return false;
      return true;
    });
    return cleaned.length ? cleaned : ['NoMod'];
  }

  /* ========================================================================
     Official osu! Mod Badges, Rank Icons, Star Rating Spectrum & Mod Physics
     ======================================================================== */
  function getModHitWindowScale(osr) {
    if (!osr) return 1.0;
    if (osr.isHr) return 1 / 1.4;
    if (osr.isEz) return 1.4;
    return 1.0;
  }

  function computeManiaHitWindows(od, modScale = 1.0) {
    const safeOd = Math.max(0, Math.min(10, Number.isFinite(od) ? od : 8));
    return {
      max: 16 * modScale,
      j300: (64 - 3 * safeOd + 0.5) * modScale,
      j200: (97 - 3 * safeOd + 0.5) * modScale,
      j100: (127 - 3 * safeOd + 0.5) * modScale,
      j50: (151 - 3 * safeOd + 0.5) * modScale,
    };
  }

  function applyAudioPitchSetting(audioEl) {
    if (!audioEl) return;
    // Nightcore (NC) disables pitch preservation so pitch shifts up naturally with 1.5x speed; DT keeps pitch preserved
    const preserve = !(parsedOsr && parsedOsr.isNc);
    if ('preservesPitch' in audioEl) audioEl.preservesPitch = preserve;
    if ('mozPreservesPitch' in audioEl) audioEl.mozPreservesPitch = preserve;
    if ('webkitPreservesPitch' in audioEl) audioEl.webkitPreservesPitch = preserve;
  }

  function getStarRatingStyle(stars) {
    const sr = Number.isFinite(stars) ? Math.max(0, stars) : 0;
    let rgb = SR_COLOR_STOPS[0][1];

    if (sr >= SR_COLOR_STOPS[SR_COLOR_STOPS.length - 1][0]) {
      rgb = SR_COLOR_STOPS[SR_COLOR_STOPS.length - 1][1];
    } else if (sr > SR_COLOR_STOPS[0][0]) {
      for (let i = 0; i < SR_COLOR_STOPS.length - 1; i++) {
        const [s0, c0] = SR_COLOR_STOPS[i];
        const [s1, c1] = SR_COLOR_STOPS[i + 1];
        if (sr >= s0 && sr <= s1) {
          const t = (sr - s0) / (s1 - s0);
          rgb = [
            Math.round(c0[0] + (c1[0] - c0[0]) * t),
            Math.round(c0[1] + (c1[1] - c0[1]) * t),
            Math.round(c0[2] + (c1[2] - c0[2]) * t),
          ];
          break;
        }
      }
    }

    const bg = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    const color = sr < 6.5 ? '#1a1d21' : '#ffd966';
    return { bg, color };
  }

  function applyStarRatingBadge(badgeEl, stars) {
    if (!badgeEl) return;
    if (!Number.isFinite(stars)) {
      badgeEl.classList.add('hidden');
      return;
    }
    const { bg, color } = getStarRatingStyle(stars);
    badgeEl.textContent = `★ ${stars.toFixed(2)}`;
    badgeEl.style.backgroundColor = bg;
    badgeEl.style.color = color;
    badgeEl.classList.remove('hidden');
  }

  function renderModBadgesHtml(modList) {
    const list = Array.isArray(modList) && modList.length ? modList : ['NoMod'];
    return list
      .map((rawCode) => {
        const meta = MOD_BADGE_META[rawCode];
        if (meta && meta.file) {
          const shortCode = rawCode === 'NoMod' ? 'NM' : rawCode;
          return `<span class="osu-mod-badge" style="--mod-bg:${meta.color}" title="${escapeHtml(
            meta.name
          )} (${escapeHtml(shortCode)})" aria-label="${escapeHtml(
            meta.name
          )}"><span class="osu-mod-shape" aria-hidden="true"></span><span class="osu-mod-glyph" style="--mod-icon-url:url('./Asset/Mod/${
            meta.file
          }')" aria-hidden="true"></span><span class="osu-mod-sr-text">${escapeHtml(
            shortCode
          )}</span></span>`;
        }
        return `<span class="osu-mod-fallback" style="--mod-bg:#66ccff" title="${escapeHtml(
          rawCode
        )}">${escapeHtml(rawCode)}</span>`;
      })
      .join('');
  }

  function resolveRankKey(grade, isSilver) {
    if (grade === 'SS') return isSilver ? 'XH' : 'X';
    if (grade === 'S') return isSilver ? 'SH' : 'S';
    if (grade === 'A' || grade === 'B' || grade === 'C' || grade === 'D') return grade;
    return 'D';
  }

  function renderRankBadge(containerEl, grade, isSilver) {
    if (!containerEl) return;
    const key = resolveRankKey(grade, isSilver);
    const src = RANK_ICON_PATHS[key];
    const displayLabel =
      key === 'XH' ? 'Silver SS' : key === 'X' ? 'SS' : key === 'SH' ? 'Silver S' : key;

    containerEl.dataset.grade = grade;
    containerEl.dataset.rankKey = key;

    if (!src) {
      containerEl.classList.remove('has-rank-img');
      containerEl.textContent = grade;
      return;
    }

    containerEl.classList.add('has-rank-img');
    containerEl.innerHTML = '';
    const img = document.createElement('img');
    img.className = 'rank-icon-img';
    img.src = src;
    img.alt = `Rank ${displayLabel}`;
    img.title = `Rank ${displayLabel}`;
    img.onerror = () => {
      containerEl.classList.remove('has-rank-img');
      containerEl.textContent = grade;
    };
    containerEl.appendChild(img);
  }

  function syncVisualModToggleUi() {
    const hasVis = Boolean(parsedOsr && parsedOsr.hasVisualMod);
    const modTag = hasVis ? ` (${parsedOsr.visualModLabels.join('+')})` : '';
    const stateText = visualModEnabled ? 'On' : 'Off';

    if (el.visualModBtn) {
      el.visualModBtn.classList.toggle('hidden', !hasVis);
      el.visualModBtn.classList.toggle('active', visualModEnabled);
      el.visualModBtn.setAttribute('aria-pressed', String(visualModEnabled));
      el.visualModBtn.textContent = `Visual Mod${modTag}: ${stateText}`;
    }

    if (el.focusVisualModRow) {
      el.focusVisualModRow.classList.toggle('hidden', !hasVis);
    }
    if (el.focusVisualModBtn) {
      el.focusVisualModBtn.classList.toggle('active', visualModEnabled);
      el.focusVisualModBtn.setAttribute('aria-pressed', String(visualModEnabled));
      el.focusVisualModBtn.textContent = stateText;
    }
  }

  function triggerPlayPausePulse(action) {
    if (!el.playPulse || !el.canvas || !el.canvas.parentElement) return;
    const host = el.canvas.parentElement;
    if (el.playPulse.parentElement !== host) {
      host.appendChild(el.playPulse);
    }
    el.playPulse.dataset.action = action;
    el.playPulse.classList.remove('animate');
    void el.playPulse.offsetWidth;
    el.playPulse.classList.add('animate');
  }

  function drawVisualModMasks(ctx, startX, totalW, height, judgmentY, isDown) {
    if (!visualModEnabled || !parsedOsr || !parsedOsr.hasVisualMod) return;

    const maskX = startX - 4;
    const maskW = totalW + 8;

    ctx.save();
    ctx.beginPath();
    ctx.rect(maskX, 0, maskW, height);
    ctx.clip();

    // Travel span from incoming screen edge to judgment line
    const travelH = Math.max(80, isDown ? judgmentY : height - judgmentY);

    // HD (Hidden): Fades to black near the judgment line
    if (parsedOsr.isHd) {
      const grad = isDown
        ? ctx.createLinearGradient(0, judgmentY - travelH * 0.52, 0, judgmentY + 24)
        : ctx.createLinearGradient(0, judgmentY + travelH * 0.52, 0, judgmentY - 24);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(0.42, 'rgba(0, 0, 0, 0.94)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 1)');
      ctx.fillStyle = grad;
      if (isDown) {
        ctx.fillRect(maskX, Math.max(0, judgmentY - travelH * 0.52), maskW, height);
      } else {
        ctx.fillRect(maskX, 0, maskW, Math.min(height, judgmentY + travelH * 0.52));
      }
    }

    // FI (Fade-In): Fades in from black at the incoming edge
    if (parsedOsr.isFi) {
      const grad = isDown
        ? ctx.createLinearGradient(0, 0, 0, travelH * 0.56)
        : ctx.createLinearGradient(0, height, 0, height - travelH * 0.56);
      grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
      grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.92)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      if (isDown) {
        ctx.fillRect(maskX, 0, maskW, travelH * 0.56);
      } else {
        ctx.fillRect(maskX, Math.max(0, height - travelH * 0.56), maskW, travelH * 0.56);
      }
    }

    // FL (Flashlight): Covers both top & bottom, leaving a narrow visible window in the middle
    if (parsedOsr.isFl) {
      const centerY = isDown ? judgmentY * 0.52 : judgmentY + (height - judgmentY) * 0.48;
      const halfOpen = Math.max(44, travelH * 0.16);
      const fadeSpan = Math.max(32, travelH * 0.14);

      const topFadeEnd = centerY - halfOpen;
      const topFadeStart = Math.max(0, topFadeEnd - fadeSpan);
      const topGrad = ctx.createLinearGradient(0, topFadeStart, 0, topFadeEnd);
      topGrad.addColorStop(0, 'rgba(0, 0, 0, 0.99)');
      topGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = 'rgba(0, 0, 0, 0.99)';
      if (topFadeStart > 0) ctx.fillRect(maskX, 0, maskW, topFadeStart);
      ctx.fillStyle = topGrad;
      ctx.fillRect(maskX, topFadeStart, maskW, Math.max(0, topFadeEnd - topFadeStart));

      const botFadeStart = centerY + halfOpen;
      const botFadeEnd = Math.min(height, botFadeStart + fadeSpan);
      const botGrad = ctx.createLinearGradient(0, botFadeStart, 0, botFadeEnd);
      botGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      botGrad.addColorStop(1, 'rgba(0, 0, 0, 0.99)');
      ctx.fillStyle = botGrad;
      ctx.fillRect(maskX, botFadeStart, maskW, Math.max(0, botFadeEnd - botFadeStart));
      ctx.fillStyle = 'rgba(0, 0, 0, 0.99)';
      if (botFadeEnd < height) ctx.fillRect(maskX, botFadeEnd, maskW, height - botFadeEnd);
    }

    ctx.restore();
  }

  function detectKeyCountFromMods(modsMask) {
    for (const [bit, keys] of KEY_MOD_MAP) {
      if ((modsMask & bit) !== 0) return keys;
    }
    return null;
  }

  async function parseOsrFile(file) {
    const buffer = await file.arrayBuffer();
    const r = createBinaryReader(buffer);

    const gameMode = r.readByte();
    if (gameMode !== 3) {
      const modeNames = { 0: 'osu!standard', 1: 'osu!taiko', 2: 'osu!catch' };
      throw new Error(
        `Replay ini bukan mode osu!mania (terdeteksi: ${modeNames[gameMode] || `mode ${gameMode}`}).`
      );
    }

    const version = r.readUInt32();
    const beatmapMd5 = r.readOsuString().toLowerCase();
    const playerName = r.readOsuString() || 'Unknown Player';
    const replayMd5 = r.readOsuString();

    const n300 = r.readUInt16();
    const n100 = r.readUInt16();
    const n50 = r.readUInt16();
    const nGeki = r.readUInt16();
    const nKatu = r.readUInt16();
    const nMiss = r.readUInt16();

    const score = r.readUInt32();
    const maxCombo = r.readUInt16();
    const perfect = r.readByte() === 1;
    const mods = r.readUInt32();
    r.readOsuString(); // lifebar
    const replayDate = r.readInt64TicksToDate();

    const lzmaLen = r.readUInt32();
    if (lzmaLen === 0) {
      throw new Error('File .osr ini tidak mengandung data frame replay (kosong).');
    }

    const compressed = r.readBytes(lzmaLen);
    const streamText = await decompressLzma(compressed);
    const frames = parseManiaReplayStream(streamText);

    if (frames.length === 0) {
      throw new Error('Tidak ditemukan frame input osu!mania pada replay ini.');
    }

    let highestBit = -1;
    for (let i = 0; i < frames.length; i++) {
      const m = frames[i].mask;
      if (m <= 0) continue;
      for (let b = 0; b < 10; b++) {
        if ((m & (1 << b)) !== 0 && b > highestBit) highestBit = b;
      }
    }

    const modKeys = detectKeyCountFromMods(mods);
    const bitKeys = highestBit >= 0 ? Math.min(8, Math.max(4, highestBit + 1)) : 4;
    const rawKeyCount = modKeys || bitKeys;

    const isNc = (mods & 512) !== 0;
    const isDt = (mods & 64) !== 0 || isNc;
    const isHt = (mods & 256) !== 0;
    const isHr = (mods & 16) !== 0;
    const isEz = (mods & 2) !== 0;
    const isHd = (mods & 8) !== 0;
    const isFi = (mods & 1048576) !== 0;
    const isFl = (mods & 1024) !== 0;
    const visualModLabels = [];
    if (isHd) visualModLabels.push('HD');
    if (isFi) visualModLabels.push('FI');
    if (isFl) visualModLabels.push('FL');

    return {
      fileName: file.name,
      gameMode,
      version,
      beatmapMd5,
      playerName,
      replayMd5,
      n300,
      n100,
      n50,
      nGeki,
      nKatu,
      nMiss,
      score,
      maxCombo,
      perfect,
      mods,
      replayDate,
      modList: decodeMods(mods),
      isMirror: (mods & 1073741824) !== 0,
      isNc,
      isDt,
      isHt,
      isHr,
      isEz,
      isHd,
      isFi,
      isFl,
      hasVisualMod: visualModLabels.length > 0,
      hasSilverRankMod: isHd || isFi || isFl,
      visualModLabels,
      frames,
      rawKeyCount,
    };
  }

  function parseManiaReplayStream(text) {
    const rawParts = text.split(',');
    const frames = [];
    let currentTime = 0;

    for (let i = 0; i < rawParts.length; i++) {
      const seg = rawParts[i].trim();
      if (!seg) continue;
      const cols = seg.split('|');
      if (cols.length < 4) continue;

      const w = parseInt(cols[0], 10);
      const x = Math.round(parseFloat(cols[1]));
      const y = parseFloat(cols[2]);

      if (!Number.isFinite(w) || !Number.isFinite(x)) continue;
      if (w === -12345) continue;

      currentTime += w;

      if (i < 3 && (y === -500 || (w === 0 && x === 256 && y < 0))) {
        continue;
      }

      const mask = x > 0 ? x : 0;
      frames.push({ time: currentTime, mask });
    }

    return frames;
  }

  /* ========================================================================
     Beatmap .osu & Archive .osz Parser (JSZip + Audio & Background Extract)
     ======================================================================== */
  function parseOsuText(text, fileName) {
    const lines = text.split(/\r?\n/);

    let section = '';
    const meta = { title: '', artist: '', version: '', creator: '' };
    let audioFilename = '';
    let bgFilename = '';
    let circleSize = 4;
    let od = 8;
    let hp = 8;
    const redTimingPoints = [];
    const rawHitObjects = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('//')) continue;

      if (line.startsWith('[') && line.endsWith(']')) {
        section = line.slice(1, -1);
        continue;
      }

      if (section === 'General') {
        const sep = line.indexOf(':');
        if (sep === -1) continue;
        const k = line.slice(0, sep).trim();
        const v = line.slice(sep + 1).trim();
        if (k === 'AudioFilename') audioFilename = v;
      } else if (section === 'Metadata') {
        const sep = line.indexOf(':');
        if (sep === -1) continue;
        const k = line.slice(0, sep).trim();
        const v = line.slice(sep + 1).trim();
        if (k === 'Title') meta.title = v;
        else if (k === 'Artist') meta.artist = v;
        else if (k === 'Version') meta.version = v;
        else if (k === 'Creator') meta.creator = v;
      } else if (section === 'Difficulty') {
        const sep = line.indexOf(':');
        if (sep === -1) continue;
        const k = line.slice(0, sep).trim();
        const v = parseFloat(line.slice(sep + 1).trim());
        if (k === 'CircleSize' && Number.isFinite(v)) circleSize = Math.round(v);
        else if (k === 'OverallDifficulty' && Number.isFinite(v)) od = v;
        else if (k === 'HPDrainRate' && Number.isFinite(v)) hp = v;
      } else if (section === 'Events') {
        if (!bgFilename) {
          const match = line.match(/^0\s*,\s*0\s*,\s*"?([^",\r\n]+)"?/);
          if (match && /\.(jpe?g|png|webp|bmp)$/i.test(match[1].trim())) {
            bgFilename = match[1].trim();
          }
        }
      } else if (section === 'TimingPoints') {
        const parts = line.split(',');
        if (parts.length < 2) continue;
        const time = parseFloat(parts[0]);
        const beatLength = parseFloat(parts[1]);
        const uninherited = parts.length >= 7 ? parseInt(parts[6], 10) : 1;
        if (
          uninherited === 1 &&
          Number.isFinite(time) &&
          Number.isFinite(beatLength) &&
          beatLength > 0
        ) {
          const bpm = 60000 / beatLength;
          if (bpm >= 10 && bpm <= 2000) {
            redTimingPoints.push({ time, bpm });
          }
        }
      } else if (section === 'HitObjects') {
        const parts = line.split(',');
        if (parts.length < 5) continue;
        const x = parseFloat(parts[0]);
        const time = parseInt(parts[2], 10);
        const type = parseInt(parts[3], 10);
        if (!Number.isFinite(x) || !Number.isFinite(time) || !Number.isFinite(type)) continue;

        const isLn = (type & 128) !== 0;
        let endTime = time;
        if (isLn && parts.length >= 6) {
          const parsedEnd = parseInt(parts[5].split(':')[0], 10);
          if (Number.isFinite(parsedEnd) && parsedEnd > time) {
            endTime = parsedEnd;
          }
        }

        rawHitObjects.push({ x, time, isLn, endTime });
      }
    }

    if (rawHitObjects.length === 0) {
      throw new Error(`Tidak ditemukan [HitObjects] valid pada file ${fileName}.`);
    }

    let firstObjTime = Infinity;
    let lastObjEndTime = 0;
    let lnCount = 0;
    for (let i = 0; i < rawHitObjects.length; i++) {
      const o = rawHitObjects[i];
      if (o.time < firstObjTime) firstObjTime = o.time;
      if (o.endTime > lastObjEndTime) lastObjEndTime = o.endTime;
      if (o.isLn) lnCount += 1;
    }
    const mapDurationMs = Math.max(0, lastObjEndTime - (Number.isFinite(firstObjTime) ? firstObjTime : 0));
    const lnRatioPct = (lnCount / rawHitObjects.length) * 100;
    const bpmStats = computeBpmStats(redTimingPoints, firstObjTime, lastObjEndTime);

    const keyCount = Math.min(8, Math.max(4, circleSize));
    return {
      fileName,
      title: meta.title || fileName.replace(/\.osu$/i, ''),
      artist: meta.artist,
      version: meta.version,
      creator: meta.creator,
      audioFilename,
      bgFilename,
      keyCount,
      od,
      hp,
      bpmStats,
      lnCount,
      lnRatioPct,
      mapDurationMs,
      rawHitObjects,
      rawText: text,
    };
  }

  function computeBpmStats(redPoints, startMs, endMs) {
    if (!redPoints || redPoints.length === 0) {
      return { mainBpm: null, minBpm: null, maxBpm: null };
    }
    const sorted = [...redPoints].sort((a, b) => a.time - b.time);
    let minBpm = Infinity;
    let maxBpm = 0;
    const durByRoundedBpm = new Map();

    for (let i = 0; i < sorted.length; i++) {
      const cur = sorted[i];
      const nextTime = i + 1 < sorted.length ? sorted[i + 1].time : endMs;
      const segStart = Math.max(cur.time, Number.isFinite(startMs) ? startMs : cur.time);
      const segDur = Math.max(1, nextTime - segStart);

      if (cur.bpm < minBpm) minBpm = cur.bpm;
      if (cur.bpm > maxBpm) maxBpm = cur.bpm;

      const rounded = Math.round(cur.bpm);
      durByRoundedBpm.set(rounded, (durByRoundedBpm.get(rounded) || 0) + segDur);
    }

    let mainBpm = Math.round(sorted[0].bpm);
    let bestDur = -1;
    for (const [bpmKey, dur] of durByRoundedBpm.entries()) {
      if (dur > bestDur) {
        bestDur = dur;
        mainBpm = bpmKey;
      }
    }

    return {
      mainBpm,
      minBpm: Math.round(minBpm),
      maxBpm: Math.round(maxBpm),
    };
  }

  async function parseSingleOsuFile(file) {
    const rawBytes = new Uint8Array(await file.arrayBuffer());
    const text = new TextDecoder('utf-8').decode(rawBytes);
    const osuData = parseOsuText(text, file.name);
    osuData.md5 = computeMd5Hex(rawBytes);
    return osuData;
  }

  async function parseOszArchive(file) {
    if (typeof window.JSZip !== 'function') {
      throw new Error(
        'Library JSZip belum termuat (cek koneksi internet CDN jsDelivr atau refresh halaman).'
      );
    }

    const zip = await window.JSZip.loadAsync(file);
    const osuEntries = [];
    zip.forEach((relPath, entry) => {
      if (!entry.dir && relPath.toLowerCase().endsWith('.osu')) {
        osuEntries.push({ relPath, entry });
      }
    });

    if (osuEntries.length === 0) {
      throw new Error('Tidak ditemukan file .osu di dalam arsip .osz ini.');
    }

    const decoder = new TextDecoder('utf-8');
    const difficulties = [];

    for (const item of osuEntries) {
      try {
        const rawBytes = await item.entry.async('uint8array');
        const md5 = computeMd5Hex(rawBytes);
        const text = decoder.decode(rawBytes);
        const osuData = parseOsuText(text, item.relPath);
        osuData.md5 = md5;
        difficulties.push({ path: item.relPath, md5, osuData });
      } catch {
        // Skip invalid or non-playable .osu files inside archive
      }
    }

    if (difficulties.length === 0) {
      throw new Error('Semua file .osu di dalam .osz gagal dibaca atau kosong.');
    }

    // Sort difficulties nicely by keyCount then version name
    difficulties.sort(
      (a, b) =>
        a.osuData.keyCount - b.osuData.keyCount ||
        (a.osuData.version || a.path).localeCompare(b.osuData.version || b.path)
    );

    return {
      zip,
      fileName: file.name,
      difficulties,
    };
  }

  function findZipEntry(zip, targetFilename) {
    if (!zip || !targetFilename) return null;
    const normalized = targetFilename.replace(/\\/g, '/').trim().toLowerCase();
    const baseName = normalized.split('/').pop();

    let exact = null;
    let baseMatch = null;
    zip.forEach((relPath, entry) => {
      if (entry.dir) return;
      const p = relPath.replace(/\\/g, '/').toLowerCase();
      if (p === normalized) exact = entry;
      else if (!baseMatch && p.split('/').pop() === baseName) baseMatch = entry;
    });

    return exact || baseMatch;
  }

  /* ========================================================================
     Custom Skin (.osk) Extractor, skin.ini Parser & Asset Manager
     ======================================================================== */
  function revokeOskAssets() {
    for (let i = 0; i < oskObjectUrls.length; i++) {
      URL.revokeObjectURL(oskObjectUrls[i]);
    }
    oskObjectUrls = [];
    oskImageCache.clear();
    activeOskSkin = null;
  }

  function clearOskSkin(fallbackToBar = true) {
    revokeOskAssets();
    oskContext = null;
    if (el.oskFileInput) el.oskFileInput.value = '';
    if (fallbackToBar && prefs.skin === 'custom') {
      prefs.skin = 'bar';
      saveReplayPrefs();
    }
    syncOskUi();
    drawReplayCanvas();
  }

  function parseSkinIni(text, fallbackName) {
    const lines = text.split(/\r?\n/);
    let section = '';
    let skinName = fallbackName;
    let author = '';
    const maniaBlocks = new Map();
    let currentMania = null;

    for (let i = 0; i < lines.length; i++) {
      // Strip inline // comments while preserving content before //
      const rawLine = lines[i];
      const commentIdx = rawLine.indexOf('//');
      const line = (commentIdx !== -1 ? rawLine.slice(0, commentIdx) : rawLine).trim();
      if (!line) continue;

      if (line.startsWith('[') && line.endsWith(']')) {
        section = line.slice(1, -1).trim().toLowerCase();
        if (section === 'mania') {
          currentMania = {
            keys: null,
            hitPosition: null,
            columnWidth: null,
            flipWhenUpsideDown: true, // osu!mania default is 1
            props: {},
          };
        } else {
          currentMania = null;
        }
        continue;
      }

      const sep = line.indexOf(':');
      if (sep === -1) continue;
      const keyLower = line.slice(0, sep).trim().toLowerCase();
      const val = line.slice(sep + 1).trim();

      if (section === 'general') {
        if (keyLower === 'name' && val) skinName = val;
        else if (keyLower === 'author' && val) author = val;
      } else if (section === 'mania' && currentMania) {
        currentMania.props[keyLower] = val;

        if (keyLower === 'keys') {
          const k = parseInt(val, 10);
          if (Number.isFinite(k) && k >= 1 && k <= 18) {
            currentMania.keys = k;
            maniaBlocks.set(k, currentMania);
          }
        } else if (keyLower === 'hitposition') {
          const hp = parseFloat(val);
          if (Number.isFinite(hp)) currentMania.hitPosition = hp;
        } else if (keyLower === 'flipwhenupsidedown') {
          const fl = parseInt(val, 10);
          if (Number.isFinite(fl)) currentMania.flipWhenUpsideDown = fl !== 0;
        } else if (keyLower === 'columnwidth') {
          const nums = val
            .split(',')
            .map((s) => parseFloat(s.trim()))
            .filter((n) => Number.isFinite(n) && n > 0);
          if (nums.length > 0) {
            const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
            currentMania.columnWidth = avg;
          }
        }
      }
    }

    return { skinName, author, maniaBlocks };
  }

  function buildZipIndices(zip) {
    const fileIndex = new Map();
    const baseIndex = new Map();
    zip.forEach((relPath, entry) => {
      if (entry.dir) return;
      const norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
      fileIndex.set(norm, entry);
      const base = norm.split('/').pop();
      if (base && !baseIndex.has(base)) {
        baseIndex.set(base, entry);
      }
    });
    return { fileIndex, baseIndex };
  }

  function resolveSkinImageEntry(ctx, rawName) {
    if (!ctx || !rawName) return null;
    const norm = rawName
      .trim()
      .replace(/\\/g, '/')
      .replace(/^\.?\//, '')
      .toLowerCase();
    if (!norm) return null;

    const stem = norm.replace(/\.(png|jpe?g|webp)$/i, '');
    const candidates = [
      `${stem}@2x.png`,
      `${stem}.png`,
      `${stem}-0@2x.png`,
      `${stem}-0.png`,
      `${stem}@2x.jpg`,
      `${stem}.jpg`,
      `${stem}.jpeg`,
      `${stem}.webp`,
      norm,
    ];

    for (let i = 0; i < candidates.length; i++) {
      const hit = ctx.fileIndex.get(candidates[i]);
      if (hit) return hit;
    }

    // Fallback: match by basename if .osk archive wraps files inside a root folder
    for (let i = 0; i < candidates.length; i++) {
      const base = candidates[i].split('/').pop();
      const hit = ctx.baseIndex.get(base);
      if (hit) return hit;
    }

    return null;
  }

  function getDefaultManiaAssetName(laneIdx, keyCount, kind) {
    // Standard osu!mania fallback asset naming when skin.ini omits explicit entries
    const isOdd = keyCount % 2 === 1;
    const mid = Math.floor(keyCount / 2);
    let slot = '1';
    if (isOdd && laneIdx === mid) {
      slot = 'S';
    } else {
      const distFromEdge = laneIdx < keyCount / 2 ? laneIdx : keyCount - 1 - laneIdx;
      slot = distFromEdge % 2 === 0 ? '1' : '2';
    }

    if (kind === 'note') return `mania-note${slot}`;
    if (kind === 'head') return `mania-note${slot}H`;
    if (kind === 'body') return `mania-note${slot}L`;
    if (kind === 'tail') return `mania-note${slot}T`;
    if (kind === 'key') return `mania-key${slot}`;
    if (kind === 'keyD') return `mania-key${slot}D`;
    return '';
  }

  async function loadZipImageCached(entry) {
    if (!entry) return null;
    if (oskImageCache.has(entry.name)) {
      return oskImageCache.get(entry.name);
    }

    try {
      const blob = await entry.async('blob');
      const url = URL.createObjectURL(blob);
      oskObjectUrls.push(url);
      const img = await new Promise((resolve) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => resolve(null);
        image.src = url;
      });
      oskImageCache.set(entry.name, img);
      return img;
    } catch {
      oskImageCache.set(entry.name, null);
      return null;
    }
  }

  async function parseOskArchive(file) {
    if (typeof window.JSZip !== 'function') {
      throw new Error(
        'Library JSZip belum termuat (cek koneksi internet CDN jsDelivr atau refresh halaman).'
      );
    }

    const zip = await window.JSZip.loadAsync(file);
    const { fileIndex, baseIndex } = buildZipIndices(zip);
    const fallbackName = file.name.replace(/\.(osk|zip)$/i, '');

    const skinIniEntry = fileIndex.get('skin.ini') || baseIndex.get('skin.ini') || null;
    let parsedIni = { skinName: fallbackName, author: '', maniaBlocks: new Map() };

    if (skinIniEntry) {
      try {
        const iniText = await skinIniEntry.async('string');
        parsedIni = parseSkinIni(iniText, fallbackName);
      } catch {
        // Fallback safely if skin.ini cannot be decoded
      }
    }

    return {
      zip,
      fileName: file.name,
      skinName: parsedIni.skinName || fallbackName,
      author: parsedIni.author,
      maniaBlocks: parsedIni.maniaBlocks,
      fileIndex,
      baseIndex,
    };
  }

  async function prepareOskSkinForKeyCount(keyCount, applyIniLayout = false) {
    if (!oskContext) {
      activeOskSkin = null;
      return;
    }

    const block = oskContext.maniaBlocks.get(keyCount) || null;
    const props = block ? block.props : {};

    // Apply HitPosition & ColumnWidth from skin.ini when skin is loaded
    if (applyIniLayout && block) {
      if (block.hitPosition !== null) {
        prefs.hitPos = clampNum(((480 - block.hitPosition) / 480) * 100, 5, 45, prefs.hitPos);
      }
      if (block.columnWidth !== null) {
        prefs.columnWidth = clampNum(block.columnWidth, 35, MAX_COL_WIDTH, prefs.columnWidth);
      }
      syncPlayfieldSlidersUi();
      saveReplayPrefs();
    }

    const lanes = [];
    for (let i = 0; i < keyCount; i++) {
      const noteName = props[`noteimage${i}`] || getDefaultManiaAssetName(i, keyCount, 'note');
      const headName = props[`noteimage${i}h`] || getDefaultManiaAssetName(i, keyCount, 'head');
      const bodyName = props[`noteimage${i}l`] || getDefaultManiaAssetName(i, keyCount, 'body');
      const tailName = props[`noteimage${i}t`] || getDefaultManiaAssetName(i, keyCount, 'tail');
      const keyName = props[`keyimage${i}`] || getDefaultManiaAssetName(i, keyCount, 'key');
      const keyDName = props[`keyimage${i}d`] || getDefaultManiaAssetName(i, keyCount, 'keyD');

      const [noteImg, headImgRaw, bodyImg, tailImgRaw, keyImg, keyDImgRaw] = await Promise.all([
        loadZipImageCached(resolveSkinImageEntry(oskContext, noteName)),
        loadZipImageCached(resolveSkinImageEntry(oskContext, headName)),
        loadZipImageCached(resolveSkinImageEntry(oskContext, bodyName)),
        loadZipImageCached(resolveSkinImageEntry(oskContext, tailName)),
        loadZipImageCached(resolveSkinImageEntry(oskContext, keyName)),
        loadZipImageCached(resolveSkinImageEntry(oskContext, keyDName)),
      ]);

      const headImg = headImgRaw || noteImg;
      const tailImg = tailImgRaw || headImg || noteImg;
      const keyDImg = keyDImgRaw || keyImg;

      lanes.push({
        note: noteImg,
        head: headImg,
        body: bodyImg,
        tail: tailImg,
        key: keyImg,
        keyD: keyDImg,
      });
    }

    activeOskSkin = {
      keyCount,
      hasManiaBlock: Boolean(block),
      flipWhenUpsideDown: block ? block.flipWhenUpsideDown : true,
      lanes,
    };

    syncOskUi();
    drawReplayCanvas();
  }

  function syncOskUi() {
    el.skinGroup.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.skin === prefs.skin);
    });

    if (oskContext) {
      el.oskBadgeWrap.classList.remove('hidden');
      el.oskName.textContent = oskContext.skinName;
      el.oskName.title = oskContext.author
        ? `${oskContext.skinName} by ${oskContext.author}`
        : oskContext.skinName;
    } else {
      el.oskBadgeWrap.classList.add('hidden');
    }
  }

  async function handleOskSelected(file) {
    if (!file) return;
    clearError();
    const prevLabel = el.uploadOskBtn.textContent;
    el.uploadOskBtn.textContent = 'Loading...';

    try {
      const parsed = await parseOskArchive(file);
      revokeOskAssets();
      oskContext = parsed;
      prefs.skin = 'custom';
      saveReplayPrefs();
      await prepareOskSkinForKeyCount(activeKeyCount, true);
    } catch (err) {
      showError(err.message || 'Gagal membaca file skin .osk.');
    } finally {
      el.uploadOskBtn.textContent = prevLabel;
      if (el.oskFileInput) el.oskFileInput.value = '';
    }
  }

  function revokeMediaAssets() {
    if (replayAudio) {
      replayAudio.pause();
      replayAudio.removeAttribute('src');
      replayAudio.load();
      replayAudio = null;
    }
    if (audioObjectUrl) {
      URL.revokeObjectURL(audioObjectUrl);
      audioObjectUrl = null;
    }
    if (bgObjectUrl) {
      URL.revokeObjectURL(bgObjectUrl);
      bgObjectUrl = null;
    }
    bgImage = null;
    if (el.heroBanner && el.heroBg) {
      el.heroBanner.dataset.hasBg = 'false';
      el.heroBg.style.backgroundImage = '';
    }
    if (el.focusOverlay && el.focusBgLayer) {
      el.focusOverlay.dataset.hasBg = 'false';
      el.focusBgLayer.style.backgroundImage = '';
    }
    el.audioControls.classList.add('hidden');
    if (el.focusAudioControls) el.focusAudioControls.classList.add('hidden');
    el.bgDimWrap.classList.add('hidden');
  }

  async function loadOszMediaForDifficulty(osuData) {
    revokeMediaAssets();
    if (!oszContext || !osuData) return;

    // 1. Extract & wire AudioFilename
    if (osuData.audioFilename) {
      const audioEntry = findZipEntry(oszContext.zip, osuData.audioFilename);
      if (audioEntry) {
        try {
          const blob = await audioEntry.async('blob');
          audioObjectUrl = URL.createObjectURL(blob);
          const audio = new Audio();
          audio.src = audioObjectUrl;
          audio.preload = 'auto';
          applyAudioPitchSetting(audio);
          audio.volume = prefs.audioVolume / 100;
          audio.muted = prefs.audioMuted;
          replayAudio = audio;
          el.audioControls.classList.remove('hidden');
          if (el.focusAudioControls) el.focusAudioControls.classList.remove('hidden');
          syncAudioControlsUi();
        } catch {
          // Audio failed to decode — viewer still works cleanly without audio
        }
      }
    }

    // 2. Extract & load Background Image from [Events]
    if (osuData.bgFilename) {
      const bgEntry = findZipEntry(oszContext.zip, osuData.bgFilename);
      if (bgEntry) {
        try {
          const blob = await bgEntry.async('blob');
          bgObjectUrl = URL.createObjectURL(blob);
          const img = new Image();
          img.onload = () => {
            bgImage = img;
            el.bgDimWrap.classList.remove('hidden');
            if (el.heroBanner && el.heroBg) {
              el.heroBg.style.backgroundImage = `url("${bgObjectUrl}")`;
              el.heroBanner.dataset.hasBg = 'true';
            }
            syncFocusBgAndDim();
            drawReplayCanvas();
          };
          img.src = bgObjectUrl;
        } catch {
          // Ignore invalid image files
        }
      }
    }
  }

  function pickBestOszDifficultyIndex() {
    matchedDiffIndex = -1;
    if (!oszContext || !oszContext.difficulties.length) {
      return { index: -1, matchType: '' };
    }
    const diffs = oszContext.difficulties;

    if (parsedOsr) {
      // Priority 1: Exact beatmap MD5 hash match
      if (parsedOsr.beatmapMd5) {
        const md5Idx = diffs.findIndex((d) => d.md5 === parsedOsr.beatmapMd5);
        if (md5Idx !== -1) {
          matchedDiffIndex = md5Idx;
          return { index: md5Idx, matchType: 'md5' };
        }
      }

      // Priority 2: Difficulty name hint inside .osr filename + keyCount
      const lowerOsrName = parsedOsr.fileName.toLowerCase();
      const nameIdx = diffs.findIndex(
        (d) =>
          d.osuData.version &&
          d.osuData.version.length >= 2 &&
          lowerOsrName.includes(d.osuData.version.toLowerCase())
      );
      if (nameIdx !== -1) return { index: nameIdx, matchType: 'name' };

      // Priority 3: Key count match
      const keyIdx = diffs.findIndex((d) => d.osuData.keyCount === parsedOsr.rawKeyCount);
      if (keyIdx !== -1) return { index: keyIdx, matchType: 'keys' };
    }

    return { index: 0, matchType: 'default' };
  }

  async function activateOszDifficulty(index, matchType = 'manual', resetPos = false) {
    if (!oszContext || index < 0 || index >= oszContext.difficulties.length) return;
    selectedDiffIndex = index;
    diffMatchType = matchedDiffIndex !== -1 && index === matchedDiffIndex ? 'md5' : matchType;
    parsedOsu = oszContext.difficulties[index].osuData;

    renderDifficultySelector();
    await loadOszMediaForDifficulty(parsedOsu);

    if (parsedOsr) {
      renderAllReplayViews(resetPos);
    }
  }

  function renderDifficultySelector() {
    if (!oszContext || !oszContext.difficulties.length) {
      el.diffRow.classList.add('hidden');
      el.diffRow.classList.remove('is-mismatch');
      if (el.diffMismatchBanner) el.diffMismatchBanner.classList.add('hidden');
      return;
    }

    el.diffRow.classList.remove('hidden');

    // Place the MD5-matched difficulty at the very top with an explicit "★ [Match]" prefix
    const orderedIndices = oszContext.difficulties.map((_, idx) => idx);
    if (matchedDiffIndex >= 0 && matchedDiffIndex < orderedIndices.length) {
      const pos = orderedIndices.indexOf(matchedDiffIndex);
      if (pos > 0) {
        orderedIndices.splice(pos, 1);
        orderedIndices.unshift(matchedDiffIndex);
      }
    }

    el.diffSelect.innerHTML = orderedIndices
      .map((idx) => {
        const d = oszContext.difficulties[idx];
        const prefix = idx === matchedDiffIndex ? '★ [Match] ' : '';
        const label = `${prefix}[${d.osuData.keyCount}K] ${d.osuData.version || d.path} (${d.osuData.rawHitObjects.length} notes)`;
        const sel = idx === selectedDiffIndex ? ' selected' : '';
        return `<option value="${idx}"${sel}>${escapeHtml(label)}</option>`;
      })
      .join('');

    const isMismatch =
      Boolean(parsedOsr) && matchedDiffIndex !== -1 && selectedDiffIndex !== matchedDiffIndex;
    el.diffRow.classList.toggle('is-mismatch', isMismatch);

    if (isMismatch) {
      const trueDiff = oszContext.difficulties[matchedDiffIndex];
      const trueName = trueDiff ? trueDiff.osuData.version || trueDiff.path : 'Diff Asli';
      el.diffMatchBadge.textContent = '⚠ Diff Beda';
      el.diffMatchBadge.classList.remove('hidden', 'tag-match');
      el.diffMatchBadge.classList.add('tag-mismatch');

      if (el.diffMismatchBanner && el.diffMismatchText) {
        el.diffMismatchText.innerHTML = `<strong>Mode Eksperimen:</strong> Difficulty ini tidak cocok dengan replay <code>.osr</code> (asli: <strong>[${escapeHtml(
          trueName
        )}]</strong>). Hasil re-judge, miss, dan akurasi simulasi tidak mencerminkan skor asli.`;
        el.diffMismatchBanner.classList.remove('hidden');
      }
      return;
    }

    if (el.diffMismatchBanner) el.diffMismatchBanner.classList.add('hidden');
    el.diffMatchBadge.classList.remove('tag-mismatch');
    el.diffMatchBadge.classList.add('tag-match');

    if (diffMatchType === 'md5') {
      el.diffMatchBadge.textContent = 'MD5 Match';
      el.diffMatchBadge.classList.remove('hidden');
    } else if (diffMatchType === 'name') {
      el.diffMatchBadge.textContent = 'Name Match';
      el.diffMatchBadge.classList.remove('hidden');
    } else if (diffMatchType === 'keys') {
      el.diffMatchBadge.textContent = 'Key Match';
      el.diffMatchBadge.classList.remove('hidden');
    } else {
      el.diffMatchBadge.classList.add('hidden');
    }
  }

  /* ========================================================================
     Replay Extraction, .osu Matching & Statistics
     ======================================================================== */
  function getHandForLane(laneIndex, keyCount) {
    if (keyCount % 2 === 0) {
      return laneIndex < keyCount / 2 ? 'left' : 'right';
    }
    const mid = Math.floor(keyCount / 2);
    if (laneIndex < mid) return 'left';
    if (laneIndex > mid) return 'right';
    return getCenterAssignFn();
  }

  function getHandShortLabel(hand) {
    if (hand === 'left') return 'L';
    if (hand === 'right') return 'R';
    return 'THUMB';
  }

  function extractReplayInputs(frames, keyCount) {
    const inputs = [];
    const activeStart = Array(keyCount).fill(null);
    let prevMask = 0;
    let lastTime = 0;

    for (let i = 0; i < frames.length; i++) {
      const { time, mask } = frames[i];
      lastTime = Math.max(lastTime, time);

      for (let lane = 0; lane < keyCount; lane++) {
        const bit = 1 << lane;
        const wasDown = (prevMask & bit) !== 0;
        const isDown = (mask & bit) !== 0;

        if (!wasDown && isDown) {
          activeStart[lane] = time;
        } else if (wasDown && !isDown && activeStart[lane] !== null) {
          const startTime = activeStart[lane];
          const endTime = Math.max(startTime, time);
          inputs.push({
            lane,
            hand: getHandForLane(lane, keyCount),
            startTime,
            endTime,
            holdMs: endTime - startTime,
            hitError: null,
            releaseError: null,
            droppedLn: false,
          });
          activeStart[lane] = null;
        }
      }
      prevMask = mask;
    }

    for (let lane = 0; lane < keyCount; lane++) {
      if (activeStart[lane] !== null) {
        const startTime = activeStart[lane];
        const endTime = Math.max(startTime, lastTime);
        inputs.push({
          lane,
          hand: getHandForLane(lane, keyCount),
          startTime,
          endTime,
          holdMs: endTime - startTime,
          hitError: null,
          releaseError: null,
          droppedLn: false,
        });
      }
    }

    inputs.sort((a, b) => a.startTime - b.startTime || a.lane - b.lane);
    return inputs;
  }

  function buildBeatmapNotes(osu, keyCount, isMirror) {
    return osu.rawHitObjects
      .map((obj) => {
        let lane = Math.floor((obj.x * keyCount) / 512);
        lane = Math.max(0, Math.min(keyCount - 1, lane));
        if (isMirror) lane = keyCount - 1 - lane;
        return {
          lane,
          hand: getHandForLane(lane, keyCount),
          time: obj.time,
          endTime: obj.endTime,
          isLn: obj.isLn,
          matched: false,
          hitError: null,
          releaseError: null,
        };
      })
      .sort((a, b) => a.time - b.time || a.lane - b.lane);
  }

  function matchInputsToBeatmap(inputs, notes, keyCount) {
    const hitErrorsHand = { left: [], right: [], center: [] };
    const lnErrorsHand = { left: [], right: [], center: [] };
    const keyHitErrors = Array.from({ length: keyCount }, () => []);
    const keyLnErrors = Array.from({ length: keyCount }, () => []);
    let matchedNotesCount = 0;
    let matchedLnCount = 0;
    let droppedLnCount = 0;

    for (let lane = 0; lane < keyCount; lane++) {
      const laneNotes = notes.filter((n) => n.lane === lane);
      const laneInputs = inputs.filter((inp) => inp.lane === lane);
      const usedInput = new Uint8Array(laneInputs.length);

      let searchStart = 0;

      for (let ni = 0; ni < laneNotes.length; ni++) {
        const note = laneNotes[ni];

        while (
          searchStart < laneInputs.length &&
          laneInputs[searchStart].startTime < note.time - HIT_MATCH_WINDOW_MS
        ) {
          searchStart += 1;
        }

        let bestIdx = -1;
        let bestAbs = Infinity;

        for (let ii = searchStart; ii < laneInputs.length; ii++) {
          const inp = laneInputs[ii];
          if (inp.startTime > note.time + HIT_MATCH_WINDOW_MS) break;
          if (usedInput[ii]) continue;

          const absErr = Math.abs(inp.startTime - note.time);
          if (absErr < bestAbs) {
            bestAbs = absErr;
            bestIdx = ii;
          }
        }

        if (bestIdx !== -1) {
          usedInput[bestIdx] = 1;
          const inp = laneInputs[bestIdx];
          const hitErr = inp.startTime - note.time;

          note.matched = true;
          note.hitError = hitErr;
          inp.hitError = hitErr;

          hitErrorsHand[note.hand].push(hitErr);
          keyHitErrors[lane].push(hitErr);
          matchedNotesCount += 1;

          if (note.isLn) {
            const relErr = inp.endTime - note.endTime;
            note.releaseError = relErr;
            inp.releaseError = relErr;
            if (relErr < LN_DROPPED_THRESHOLD_MS) {
              inp.droppedLn = true;
              droppedLnCount += 1;
            }
            lnErrorsHand[note.hand].push(relErr);
            keyLnErrors[lane].push(relErr);
            matchedLnCount += 1;
          }
        }
      }
    }

    return {
      hitErrorsHand,
      lnErrorsHand,
      keyHitErrors,
      keyLnErrors,
      matchedNotesCount,
      matchedLnCount,
      droppedLnCount,
    };
  }

  function computeMean(arr) {
    if (!arr || !arr.length) return null;
    let sum = 0;
    for (let i = 0; i < arr.length; i++) sum += arr[i];
    return sum / arr.length;
  }

  function computeUR(arr) {
    if (!arr || arr.length < 2) return null;
    const mean = computeMean(arr);
    let sq = 0;
    for (let i = 0; i < arr.length; i++) {
      const d = arr[i] - mean;
      sq += d * d;
    }
    return 10 * Math.sqrt(sq / arr.length);
  }

  function buildReplayAnalysis() {
    if (!parsedOsr) return null;

    activeKeyCount = parsedOsu
      ? parsedOsu.keyCount
      : manualKeyOverride || parsedOsr.rawKeyCount;

    const inputs = extractReplayInputs(parsedOsr.frames, activeKeyCount);
    const notes = parsedOsu
      ? buildBeatmapNotes(parsedOsu, activeKeyCount, parsedOsr.isMirror)
      : null;

    const allStartTimes = inputs.map((i) => i.startTime);
    const allEndTimes = inputs.map((i) => i.endTime);
    if (notes && notes.length) {
      allStartTimes.push(notes[0].time);
      allEndTimes.push(notes[notes.length - 1].endTime);
    }

    const firstMs = allStartTimes.length ? Math.max(0, Math.min(...allStartTimes)) : 0;
    const lastMs = allEndTimes.length ? Math.max(...allEndTimes) : 1000;

    const timeRate = parsedOsr.isDt ? 1.5 : parsedOsr.isHt ? 0.75 : 1.0;
    const activeSpanSec = Math.max(0.5, (lastMs - firstMs) / 1000 / timeRate);

    const leftInputs = [];
    const rightInputs = [];
    const centerInputs = [];
    const keyCounts = Array(activeKeyCount).fill(0);
    const keyHolds = Array.from({ length: activeKeyCount }, () => []);

    for (let i = 0; i < inputs.length; i++) {
      const inp = inputs[i];
      if (inp.hand === 'left') leftInputs.push(inp);
      else if (inp.hand === 'right') rightInputs.push(inp);
      else centerInputs.push(inp);
      keyCounts[inp.lane] += 1;
      keyHolds[inp.lane].push(inp.holdMs);
    }

    const startSec = Math.floor(firstMs / 1000);
    const endSec = Math.max(startSec + 1, Math.ceil(lastMs / 1000));
    const bucketCount = endSec - startSec;
    const leftBuckets = new Array(bucketCount).fill(0);
    const rightBuckets = new Array(bucketCount).fill(0);
    const totalBuckets = new Array(bucketCount).fill(0);

    for (let i = 0; i < inputs.length; i++) {
      const idx = Math.floor(inputs[i].startTime / 1000) - startSec;
      if (idx < 0 || idx >= bucketCount) continue;
      totalBuckets[idx] += 1;
      if (inputs[i].hand === 'left') leftBuckets[idx] += 1;
      else if (inputs[i].hand === 'right') rightBuckets[idx] += 1;
    }

    const timelineLabels = [];
    const timelineSecondsMs = [];
    const timelineLeftKps = [];
    const timelineRightKps = [];
    let peakKps = 0;
    let peakTimeMs = firstMs;

    for (let b = 0; b < bucketCount; b++) {
      const sec = startSec + b;
      const totKps = totalBuckets[b] * timeRate;
      if (totKps > peakKps) {
        peakKps = totKps;
        peakTimeMs = sec * 1000;
      }
      timelineLabels.push(formatClock(sec * 1000, false));
      timelineSecondsMs.push(sec * 1000);
      timelineLeftKps.push(Number((leftBuckets[b] * timeRate).toFixed(2)));
      timelineRightKps.push(Number((rightBuckets[b] * timeRate).toFixed(2)));
    }

    const overallKps = inputs.length / activeSpanSec;
    const leftKps = leftInputs.length / activeSpanSec;
    const rightKps = rightInputs.length / activeSpanSec;

    const avgHoldAll = computeMean(inputs.map((i) => i.holdMs));
    const leftAvgHold = computeMean(leftInputs.map((i) => i.holdMs));
    const rightAvgHold = computeMean(rightInputs.map((i) => i.holdMs));

    const lrTotal = leftInputs.length + rightInputs.length;
    const leftPct = lrTotal > 0 ? (leftInputs.length / lrTotal) * 100 : 50;
    const rightPct = lrTotal > 0 ? 100 - leftPct : 50;

    let matchStats = null;
    if (notes && notes.length > 0) {
      matchStats = matchInputsToBeatmap(inputs, notes, activeKeyCount);
    }

    const leftHitAvg = matchStats ? computeMean(matchStats.hitErrorsHand.left) : null;
    const rightHitAvg = matchStats ? computeMean(matchStats.hitErrorsHand.right) : null;
    const leftHitUr = matchStats ? computeUR(matchStats.hitErrorsHand.left) : null;
    const rightHitUr = matchStats ? computeUR(matchStats.hitErrorsHand.right) : null;

    const hasLnStats = Boolean(
      matchStats &&
        (matchStats.lnErrorsHand.left.length > 0 || matchStats.lnErrorsHand.right.length > 0)
    );
    const leftLnAvg = hasLnStats ? computeMean(matchStats.lnErrorsHand.left) : null;
    const rightLnAvg = hasLnStats ? computeMean(matchStats.lnErrorsHand.right) : null;
    const leftLnUr = hasLnStats ? computeUR(matchStats.lnErrorsHand.left) : null;
    const rightLnUr = hasLnStats ? computeUR(matchStats.lnErrorsHand.right) : null;

    const perKey = Array.from({ length: activeKeyCount }, (_, lane) => ({
      lane,
      hand: getHandForLane(lane, activeKeyCount),
      count: keyCounts[lane],
      pct: inputs.length > 0 ? (keyCounts[lane] / inputs.length) * 100 : 0,
      avgHoldMs: computeMean(keyHolds[lane]),
      avgHitErr: matchStats ? computeMean(matchStats.keyHitErrors[lane]) : null,
      avgLnErr: hasLnStats ? computeMean(matchStats.keyLnErrors[lane]) : null,
    }));

    const verdict = buildReplayVerdict({
      leftPct,
      rightPct,
      leftAvgHold,
      rightAvgHold,
      leftHitUr,
      rightHitUr,
      leftHitAvg,
      rightHitAvg,
      hasOsu: Boolean(matchStats),
      droppedLnCount: matchStats ? matchStats.droppedLnCount : 0,
    });

    const laneInputStarts = Array.from({ length: activeKeyCount }, () => []);
    const leftInputStarts = [];
    const rightInputStarts = [];
    for (let i = 0; i < inputs.length; i++) {
      const inp = inputs[i];
      laneInputStarts[inp.lane].push(inp.startTime);
      if (inp.hand === 'left') leftInputStarts.push(inp.startTime);
      else if (inp.hand === 'right') rightInputStarts.push(inp.startTime);
    }

    const mapOd = parsedOsu && Number.isFinite(parsedOsu.od) ? parsedOsu.od : 8;
    const modScale = getModHitWindowScale(parsedOsr);
    const liveData =
      notes && notes.length > 0 ? buildLiveTimeline(notes, mapOd, timeRate, modScale) : null;
    const missJumpData =
      notes && notes.length > 0 ? buildMissJumpData(notes, mapOd, timeRate, modScale) : null;

    return {
      keyCount: activeKeyCount,
      inputs,
      notes,
      timeRate,
      mapOd,
      laneInputStarts,
      leftInputStarts,
      rightInputStarts,
      liveTimeline: liveData ? liveData.events : null,
      liveHitErrors: liveData ? liveData.hitErrors : null,
      liveWindows: liveData ? liveData.windows : null,
      missJumpData,
      firstMs,
      lastMs,
      totalPresses: inputs.length,
      overallKps,
      peakKps,
      peakTimeMs,
      avgHoldAll,
      leftCount: leftInputs.length,
      rightCount: rightInputs.length,
      centerCount: centerInputs.length,
      leftKps,
      rightKps,
      leftAvgHold,
      rightAvgHold,
      leftPct,
      rightPct,
      hasOsu: Boolean(matchStats),
      hasLnStats,
      leftHitAvg,
      rightHitAvg,
      leftHitUr,
      rightHitUr,
      leftLnAvg,
      rightLnAvg,
      leftLnUr,
      rightLnUr,
      droppedLnCount: matchStats ? matchStats.droppedLnCount : 0,
      timeline: {
        labels: timelineLabels,
        secondsMs: timelineSecondsMs,
        leftKps: timelineLeftKps,
        rightKps: timelineRightKps,
      },
      perKey,
      verdict,
    };
  }

  /* ========================================================================
     Live Timeline Builder (Prefix-Sum Judgments, Combo, Accuracy & Hit Errors)
     ======================================================================== */
  function buildLiveTimeline(notes, mapOd, timeRate, modScale = 1.0) {
    const windows = computeManiaHitWindows(mapOd, modScale);

    const rawEvents = [];
    const hitErrors = [];

    for (let i = 0; i < notes.length; i++) {
      const note = notes[i];
      let judge = 'miss';
      let evalTime = note.time + windows.j50 * timeRate;

      if (note.matched && note.hitError !== null) {
        const h = Math.abs(note.hitError) / timeRate;
        const hitTime = note.time + note.hitError;
        hitErrors.push({
          time: hitTime,
          errMs: note.hitError / timeRate,
          lane: note.lane,
          hand: note.hand,
        });

        if (note.isLn) {
          if (note.releaseError !== null) {
            evalTime = note.endTime + note.releaseError;
            const signedTail = note.releaseError / timeRate;
            const t = Math.abs(signedTail);
            const total = h + t;

            if (signedTail < -windows.j50 * 1.5) {
              judge = 'miss';
            } else if (signedTail < -windows.j50) {
              judge = h <= windows.j50 && total <= windows.j50 * 2.0 ? '50' : 'miss';
            } else if (h <= windows.max * 1.2 && total <= windows.max * 2.4) {
              judge = 'max';
            } else if (h <= windows.j300 * 1.1 && total <= windows.j300 * 2.2) {
              judge = '300';
            } else if (h <= windows.j200 && total <= windows.j200 * 2.0) {
              judge = '200';
            } else if (h <= windows.j100 && total <= windows.j100 * 2.0) {
              judge = '100';
            } else if (h <= windows.j50 && total <= windows.j50 * 2.0) {
              judge = '50';
            } else {
              judge = 'miss';
            }
          }
        } else {
          evalTime = hitTime;
          if (h <= windows.max) judge = 'max';
          else if (h <= windows.j300) judge = '300';
          else if (h <= windows.j200) judge = '200';
          else if (h <= windows.j100) judge = '100';
          else if (h <= windows.j50) judge = '50';
          else judge = 'miss';
        }
      }

      rawEvents.push({ evalTime, judge });
    }

    rawEvents.sort((a, b) => a.evalTime - b.evalTime);
    hitErrors.sort((a, b) => a.time - b.time);

    let nMax = 0;
    let n300 = 0;
    let n200 = 0;
    let n100 = 0;
    let n50 = 0;
    let nMiss = 0;
    let combo = 0;
    let maxCombo = 0;

    const events = rawEvents.map((ev, idx) => {
      if (ev.judge === 'max') {
        nMax += 1;
        combo += 1;
      } else if (ev.judge === '300') {
        n300 += 1;
        combo += 1;
      } else if (ev.judge === '200') {
        n200 += 1;
        combo += 1;
      } else if (ev.judge === '100') {
        n100 += 1;
        combo += 1;
      } else if (ev.judge === '50') {
        n50 += 1;
        combo += 1;
      } else {
        nMiss += 1;
        combo = 0;
      }
      if (combo > maxCombo) maxCombo = combo;

      const passed = idx + 1;
      const accuracy =
        ((300 * (nMax + n300) + 200 * n200 + 100 * n100 + 50 * n50) / (300 * passed)) * 100;

      return {
        evalTime: ev.evalTime,
        passed,
        nMax,
        n300,
        n200,
        n100,
        n50,
        nMiss,
        combo,
        maxCombo,
        accuracy,
      };
    });

    return { events, hitErrors, windows };
  }

  /* ========================================================================
     Miss & Dropped LN Auto-Grouping (NoFail-Safe Burst Clusters <= 1500ms)
     ======================================================================== */
  function clusterErrorEvents(rawEvents) {
    if (!rawEvents || rawEvents.length === 0) return [];
    const clusters = [];
    let cur = null;

    for (let i = 0; i < rawEvents.length; i++) {
      const ev = rawEvents[i];
      if (!cur || ev.time - cur.endTime > JUMP_BURST_WINDOW_MS) {
        if (cur) clusters.push(cur);
        cur = {
          startTime: ev.time,
          endTime: ev.time,
          count: 1,
          missCount: ev.isMiss ? 1 : 0,
          dropCount: ev.isDropped ? 1 : 0,
          lanes: new Set([ev.lane]),
          sampleRelErr: ev.relErr,
        };
      } else {
        cur.endTime = ev.time;
        cur.count += 1;
        if (ev.isMiss) cur.missCount += 1;
        if (ev.isDropped) cur.dropCount += 1;
        cur.lanes.add(ev.lane);
      }
    }
    if (cur) clusters.push(cur);
    return clusters;
  }

  function buildMissJumpData(notes, mapOd, timeRate, modScale = 1.0) {
    const windows = computeManiaHitWindows(mapOd, modScale);

    const rawEvents = [];
    let rawMissCount = 0;
    let rawDropCount = 0;

    for (let i = 0; i < notes.length; i++) {
      const note = notes[i];

      if (!note.matched || note.hitError === null) {
        rawMissCount += 1;
        rawEvents.push({
          time: note.time,
          lane: note.lane,
          isMiss: true,
          isDropped: false,
          relErr: null,
        });
        continue;
      }

      const h = Math.abs(note.hitError) / timeRate;

      if (note.isLn) {
        if (note.releaseError === null) {
          rawMissCount += 1;
          rawEvents.push({
            time: note.time,
            lane: note.lane,
            isMiss: true,
            isDropped: false,
            relErr: null,
          });
          continue;
        }
        const signedTail = note.releaseError / timeRate;
        const t = Math.abs(signedTail);
        const total = h + t;
        const isDropped = signedTail < LN_DROPPED_THRESHOLD_MS;

        let isMiss = false;
        if (signedTail < -windows.j50 * 1.5) {
          isMiss = true;
        } else if (signedTail < -windows.j50) {
          isMiss = !(h <= windows.j50 && total <= windows.j50 * 2.0);
        } else if (!(h <= windows.j50 && total <= windows.j50 * 2.0)) {
          isMiss = true;
        }

        if (isMiss || isDropped) {
          if (isMiss) rawMissCount += 1;
          if (isDropped) rawDropCount += 1;
          rawEvents.push({
            time: isDropped ? note.endTime : note.time,
            lane: note.lane,
            isMiss,
            isDropped,
            relErr: Math.round(signedTail),
          });
        }
      } else if (h > windows.j50) {
        rawMissCount += 1;
        rawEvents.push({
          time: note.time,
          lane: note.lane,
          isMiss: true,
          isDropped: false,
          relErr: null,
        });
      }
    }

    rawEvents.sort((a, b) => a.time - b.time || a.lane - b.lane);

    return {
      rawTotal: rawEvents.length,
      rawMissCount,
      rawDropCount,
      clustersAll: clusterErrorEvents(rawEvents),
      clustersMiss: clusterErrorEvents(rawEvents.filter((e) => e.isMiss)),
      clustersDrop: clusterErrorEvents(rawEvents.filter((e) => e.isDropped)),
    };
  }

  /* ========================================================================
     rosu-pp-js (WASM) Star Rating & Live PP Calculator (100% Client-Side)
     ======================================================================== */
  async function ensureRosuReady() {
    if (rosuModule) return rosuModule;
    if (rosuLoadFailed) return null;
    if (!rosuInitPromise) {
      rosuInitPromise = (async () => {
        try {
          const mod = await import('./vendor/rosu-pp-js/rosu_pp_js.js');
          if (typeof mod.default === 'function') {
            await mod.default();
          }
          rosuModule = mod;
          return mod;
        } catch (err) {
          console.warn('[Pengukuran] rosu-pp-js WASM unavailable, continuing cleanly without SR/PP:', err);
          rosuLoadFailed = true;
          return null;
        }
      })();
    }
    return rosuInitPromise;
  }

  function freeRosuContext() {
    if (!rosuContext) return;
    try {
      if (Array.isArray(rosuContext.diffList)) {
        for (let i = 0; i < rosuContext.diffList.length; i++) {
          if (rosuContext.diffList[i] && typeof rosuContext.diffList[i].free === 'function') {
            rosuContext.diffList[i].free();
          }
        }
      }
      if (rosuContext.fullDiff && typeof rosuContext.fullDiff.free === 'function') {
        rosuContext.fullDiff.free();
      }
      if (rosuContext.beatmap && typeof rosuContext.beatmap.free === 'function') {
        rosuContext.beatmap.free();
      }
    } catch {
      // Ignore already-freed WASM handles
    }
    rosuContext = null;
    lastLivePpPassed = -1;
    cachedLivePp = null;
  }

  function sanitizeModsForRosu(osr) {
    if (!osr) return 0;
    const masked = (osr.mods || 0) & ROSU_MANIA_MOD_MASK;
    return masked;
  }

  function hideSrAndPpUi() {
    if (el.srBadge) el.srBadge.classList.add('hidden');
    if (el.focusSrBadge) el.focusSrBadge.classList.add('hidden');
    if (el.ppBlock) el.ppBlock.classList.add('hidden');
    if (el.livePpInline) el.livePpInline.classList.add('hidden');
    if (el.focusLivePp) el.focusLivePp.textContent = '— pp';
    if (el.focusIfFcPp) el.focusIfFcPp.textContent = 'If-FC: —';
  }

  async function computeRosuForCurrentReplay() {
    rosuCalcGen += 1;
    const gen = rosuCalcGen;
    freeRosuContext();

    if (!parsedOsu || !parsedOsu.rawText || !parsedOsr) {
      hideSrAndPpUi();
      return;
    }

    // Show non-intrusive loading indicator while WASM initializes
    if (el.srBadge) {
      el.srBadge.textContent = '★ ...';
      el.srBadge.style.backgroundColor = '#46393f';
      el.srBadge.style.color = '#c7b8bf';
      el.srBadge.classList.remove('hidden');
    }

    const rosu = await ensureRosuReady();
    if (!rosu || gen !== rosuCalcGen || !parsedOsu || !parsedOsu.rawText || !parsedOsr) {
      if (gen === rosuCalcGen) hideSrAndPpUi();
      return;
    }

    let map = null;
    let diffCalc = null;
    try {
      map = new rosu.Beatmap(parsedOsu.rawText);
      if (typeof map.isSuspicious === 'function' && map.isSuspicious()) {
        map.free();
        hideSrAndPpUi();
        return;
      }

      // Pass full .osr mods bitmask to rosu-pp-js first; fall back cleanly if any exotic bit is rejected
      let safeMods = parsedOsr.mods >>> 0;
      if (map.mode !== rosu.GameMode.Mania) {
        try {
          map.convert(rosu.GameMode.Mania, safeMods);
        } catch {
          safeMods = sanitizeModsForRosu(parsedOsr);
          map.convert(rosu.GameMode.Mania, safeMods);
        }
      }

      try {
        diffCalc = new rosu.Difficulty({ mods: safeMods, lazer: false });
      } catch {
        try {
          safeMods = sanitizeModsForRosu(parsedOsr);
          diffCalc = new rosu.Difficulty({ mods: safeMods, lazer: false });
        } catch {
          safeMods = parsedOsr.isDt ? 64 : parsedOsr.isHt ? 256 : 0;
          diffCalc = new rosu.Difficulty({ mods: safeMods, lazer: false });
        }
      }

      const fullDiff = diffCalc.calculate(map);
      const starRating = Number.isFinite(fullDiff.stars) ? fullDiff.stars : 0;

      // Final PP from actual .osr header judgments
      const finalPerf = new rosu.Performance({
        mods: safeMods,
        lazer: false,
        nGeki: parsedOsr.nGeki || 0,
        n300: parsedOsr.n300 || 0,
        nKatu: parsedOsr.nKatu || 0,
        n100: parsedOsr.n100 || 0,
        n50: parsedOsr.n50 || 0,
        misses: parsedOsr.nMiss || 0,
      }).calculate(fullDiff);
      const finalPp = Number.isFinite(finalPerf.pp) ? finalPerf.pp : 0;
      finalPerf.free();

      // If-FC PP (if misses > 0, convert misses to 300s) & 100% SS PP
      const hasMisses = (parsedOsr.nMiss || 0) > 0;
      let ifFcPp = finalPp;
      if (hasMisses) {
        const fcPerf = new rosu.Performance({
          mods: safeMods,
          lazer: false,
          nGeki: parsedOsr.nGeki || 0,
          n300: (parsedOsr.n300 || 0) + (parsedOsr.nMiss || 0),
          nKatu: parsedOsr.nKatu || 0,
          n100: parsedOsr.n100 || 0,
          n50: parsedOsr.n50 || 0,
          misses: 0,
        }).calculate(fullDiff);
        ifFcPp = Number.isFinite(fcPerf.pp) ? fcPerf.pp : finalPp;
        fcPerf.free();
      }

      const ssPerf = new rosu.Performance({
        mods: safeMods,
        lazer: false,
        accuracy: 100,
      }).calculate(fullDiff);
      const ssPp = Number.isFinite(ssPerf.pp) ? ssPerf.pp : finalPp;
      ssPerf.free();

      // Pre-collect gradual difficulty attributes for O(1) zero-lag Live PP on playback/scrubbing
      let diffList = null;
      let keepMap = null;
      if (map.nObjects <= 8000) {
        diffList = diffCalc.gradualDifficulty(map).collect();
        map.free();
        map = null;
      } else {
        keepMap = map;
        map = null;
      }
      diffCalc.free();
      diffCalc = null;

      if (gen !== rosuCalcGen) {
        if (diffList) diffList.forEach((d) => d.free());
        if (keepMap) keepMap.free();
        fullDiff.free();
        return;
      }

      rosuContext = {
        starRating,
        finalPp,
        ifFcPp,
        ssPp,
        hasMisses,
        safeMods,
        diffList,
        beatmap: keepMap,
        fullDiff,
      };

      // Update Hero Banner & Focus SR solid dynamic pill badge
      applyStarRatingBadge(el.srBadge, starRating);
      applyStarRatingBadge(el.focusSrBadge, starRating);

      // Update Score Summary Card PP block
      if (el.ppBlock && el.statPp && el.statIfFcPp) {
        el.ppBlock.classList.remove('hidden');
        el.statPp.textContent = `${Math.round(finalPp)} pp`;
        el.statIfFcPp.textContent = hasMisses
          ? `If-FC: ${Math.round(ifFcPp)} pp`
          : `SS (100%): ${Math.round(ssPp)} pp`;
      }

      if (el.livePpInline) {
        el.livePpInline.classList.remove('hidden');
      }

      lastLivePpPassed = -1;
      cachedLivePp = null;
      updateLiveTelemetry(true);
    } catch (err) {
      console.warn('[Pengukuran] rosu-pp-js calculation error:', err);
      try {
        if (diffCalc) diffCalc.free();
        if (map) map.free();
      } catch {
        // Ignore cleanup errors
      }
      if (gen === rosuCalcGen) hideSrAndPpUi();
    }
  }

  function computeLivePpAtState(liveState, force = false) {
    if (!rosuModule || !rosuContext) return null;

    const nowWall = performance.now();
    const passed = liveState ? liveState.passed : 0;

    if (!force) {
      if (passed === lastLivePpPassed && cachedLivePp) return cachedLivePp;
      if (nowWall - lastLivePpWallMs < LIVE_PP_THROTTLE_MS && cachedLivePp) return cachedLivePp;
    }

    lastLivePpWallMs = nowWall;
    lastLivePpPassed = passed;

    if (!liveState || passed <= 0) {
      cachedLivePp = {
        livePp: 0,
        ifFcPp: rosuContext.ssPp,
        isSsLabel: true,
      };
      return cachedLivePp;
    }

    try {
      let perfAttrs = null;
      if (rosuContext.diffList && rosuContext.diffList.length > 0) {
        const idx = Math.max(0, Math.min(rosuContext.diffList.length - 1, passed - 1));
        perfAttrs = new rosuModule.Performance({
          mods: rosuContext.safeMods,
          lazer: false,
          nGeki: liveState.nMax,
          n300: liveState.n300,
          nKatu: liveState.n200,
          n100: liveState.n100,
          n50: liveState.n50,
          misses: liveState.nMiss,
        }).calculate(rosuContext.diffList[idx]);
      } else if (rosuContext.beatmap) {
        perfAttrs = new rosuModule.Performance({
          mods: rosuContext.safeMods,
          lazer: false,
          passedObjects: passed,
          nGeki: liveState.nMax,
          n300: liveState.n300,
          nKatu: liveState.n200,
          n100: liveState.n100,
          n50: liveState.n50,
          misses: liveState.nMiss,
        }).calculate(rosuContext.beatmap);
      }

      const livePp = perfAttrs && Number.isFinite(perfAttrs.pp) ? perfAttrs.pp : 0;
      if (perfAttrs) perfAttrs.free();

      // Dynamic Full-Map If-FC PP at current live accuracy
      let ifFcPp = rosuContext.ifFcPp;
      if (rosuContext.fullDiff) {
        const fcAttrs = new rosuModule.Performance({
          mods: rosuContext.safeMods,
          lazer: false,
          accuracy: liveState.accuracy,
          misses: 0,
        }).calculate(rosuContext.fullDiff);
        if (fcAttrs && Number.isFinite(fcAttrs.pp)) {
          ifFcPp = fcAttrs.pp;
        }
        if (fcAttrs) fcAttrs.free();
      }

      cachedLivePp = {
        livePp,
        ifFcPp,
        isSsLabel: false,
      };
      return cachedLivePp;
    } catch {
      return cachedLivePp;
    }
  }

  /* ========================================================================
     Live Telemetry Queries & Focus Mode Observational HUD
     ======================================================================== */
  function countUpTo(sortedNums, threshold) {
    let lo = 0;
    let hi = sortedNums.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sortedNums[mid] <= threshold) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function findLastEventIndex(events, key, threshold) {
    let lo = 0;
    let hi = events.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (events[mid][key] <= threshold) lo = mid + 1;
      else hi = mid;
    }
    return lo - 1;
  }

  function getLiveStateAtTime(timeMs) {
    if (!analysis) return null;

    const rate = analysis.timeRate || 1.0;
    const winSongMs = 1000 * rate;
    const winStart = timeMs - winSongMs;

    // 1.0s rolling Live KPS (Overall, Left, Right)
    const endAll = findFirstIndex(analysis.inputs, 'startTime', timeMs + 0.001);
    const startAll = findFirstIndex(analysis.inputs, 'startTime', winStart);
    const liveKps = Math.max(0, endAll - startAll);

    const liveLeftKps =
      countUpTo(analysis.leftInputStarts, timeMs) -
      countUpTo(analysis.leftInputStarts, winStart);
    const liveRightKps =
      countUpTo(analysis.rightInputStarts, timeMs) -
      countUpTo(analysis.rightInputStarts, winStart);

    // Cumulative tap count per key up to timeMs
    const laneCounts = new Array(analysis.keyCount);
    let totalTapsSoFar = 0;
    for (let l = 0; l < analysis.keyCount; l++) {
      const c = countUpTo(analysis.laneInputStarts[l], timeMs);
      laneCounts[l] = c;
      totalTapsSoFar += c;
    }

    let judgeState = null;
    if (analysis.liveTimeline && analysis.liveTimeline.length > 0) {
      const idx = findLastEventIndex(analysis.liveTimeline, 'evalTime', timeMs);
      if (idx >= 0) {
        judgeState = analysis.liveTimeline[idx];
      } else {
        judgeState = {
          passed: 0,
          nMax: 0,
          n300: 0,
          n200: 0,
          n100: 0,
          n50: 0,
          nMiss: 0,
          combo: 0,
          maxCombo: 0,
          accuracy: 100,
        };
      }
    }

    return {
      liveKps,
      liveLeftKps,
      liveRightKps,
      laneCounts,
      totalTapsSoFar,
      judgeState,
    };
  }

  function syncFocusBgAndDim() {
    if (!el.focusOverlay || !el.focusBgLayer || !el.focusBgDim) return;
    const dimPct = clampNum(prefs.bgDim, 0, 100, 80);
    el.focusOverlay.dataset.pureBlack = dimPct >= 100 ? 'true' : 'false';
    if (dimPct >= 100) {
      // Pure 100% pitch black BG Dim — matches in-game osu! 100% dim
      el.focusOverlay.dataset.hasBg = 'false';
      el.focusBgDim.style.background = '#000000';
      return;
    }
    if (bgImage && bgObjectUrl) {
      el.focusBgLayer.style.backgroundImage = `url("${bgObjectUrl}")`;
      el.focusOverlay.dataset.hasBg = 'true';
      const dimAlpha = dimPct / 100;
      el.focusBgDim.style.background = `rgba(0, 0, 0, ${dimAlpha.toFixed(2)})`;
    } else {
      el.focusOverlay.dataset.hasBg = 'false';
      el.focusBgLayer.style.backgroundImage = '';
      el.focusBgDim.style.background = 'rgba(28, 23, 25, 0.94)';
    }
  }

  function buildFocusKeyViewer() {
    if (!el.focusKeyViewer || !analysis) return;
    const keyCount = analysis.keyCount;
    const frag = document.createDocumentFragment();
    focusKeyTiles = [];

    for (let lane = 0; lane < keyCount; lane++) {
      const hand = getHandForLane(lane, keyCount);
      const tile = document.createElement('div');
      tile.className = 'focus-key-tile';
      tile.dataset.hand = hand;
      tile.innerHTML = `
        <span class="fkt-bar" aria-hidden="true"></span>
        <span class="fkt-name">K${lane + 1}</span>
        <span class="fkt-count">0</span>
      `;
      frag.appendChild(tile);
      focusKeyTiles.push({
        tile,
        countEl: tile.querySelector('.fkt-count'),
      });
    }

    el.focusKeyViewer.innerHTML = '';
    el.focusKeyViewer.appendChild(frag);
  }

  function drawFocusHitErrorBar(timeMs) {
    const canvas = el.focusHitErrorCanvas;
    if (!canvas || !analysis) return;

    const hasHits = Boolean(analysis.liveHitErrors && analysis.liveHitErrors.length > 0);
    if (el.focusHitErrorEmpty) {
      el.focusHitErrorEmpty.classList.toggle('hidden', hasHits);
    }

    const parent = canvas.parentElement;
    if (!parent) return;
    const width = parent.clientWidth || 240;
    const height = parent.clientHeight || 64;
    const dpr = window.devicePixelRatio || 1;

    const tw = Math.round(width * dpr);
    const th = Math.round(height * dpr);
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    if (!hasHits) {
      if (el.focusLiveAvgErr) el.focusLiveAvgErr.textContent = '—';
      if (el.focusLiveUr) el.focusLiveUr.textContent = 'UR —';
      ctx.restore();
      return;
    }

    const win = analysis.liveWindows || { max: 16, j300: 40.5, j200: 73.5, j100: 103.5, j50: 127.5 };
    const maxRange = Math.max(100, Math.min(160, win.j50 + 8));
    const midX = width / 2;
    const barY = Math.round(height * 0.56);
    const mapX = (errMs) => {
      const clamped = Math.max(-maxRange, Math.min(maxRange, errMs));
      return midX + (clamped / maxRange) * (width / 2 - 8);
    };

    // Colored osu!mania judgment zones along horizontal bar
    const drawZone = (msBound, color) => {
      const x1 = mapX(-msBound);
      const x2 = mapX(msBound);
      ctx.fillStyle = color;
      ctx.fillRect(x1, barY - 3, x2 - x1, 6);
    };
    drawZone(win.j50, 'rgba(199, 184, 191, 0.25)');
    drawZone(win.j100, 'rgba(86, 204, 242, 0.32)');
    drawZone(win.j200, 'rgba(126, 217, 87, 0.42)');
    drawZone(win.j300, 'rgba(255, 204, 34, 0.58)');
    drawZone(win.max, 'rgba(102, 204, 255, 0.85)');

    // Center 0ms marker line
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillRect(midX - 1, 8, 2, height - 16);

    // Recent hit error ticks (last 1800ms in song time scaled by rate)
    const rate = analysis.timeRate || 1.0;
    const fadeWindowMs = 1800 * rate;
    const errors = analysis.liveHitErrors;
    const endIdx = findLastEventIndex(errors, 'time', timeMs);

    if (endIdx >= 0) {
      const colors = getThemeColors();
      for (let i = endIdx; i >= 0; i--) {
        const ev = errors[i];
        const age = timeMs - ev.time;
        if (age > fadeWindowMs) break;
        const alpha = Math.max(0.08, 1 - age / fadeWindowMs);
        const x = mapX(ev.errMs);
        const absErr = Math.abs(ev.errMs);

        let tickColor = colors.danger;
        if (absErr <= win.max) tickColor = '#66ccff';
        else if (absErr <= win.j300) tickColor = '#ffcc22';
        else if (absErr <= win.j200) tickColor = '#7ed957';
        else if (absErr <= win.j100) tickColor = '#56ccf2';

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = tickColor;
        ctx.fillRect(x - 1.25, barY - 14, 2.5, 28);
        ctx.restore();
      }

      // Rolling avg & UR across recent up to 60 hits
      const startRoll = Math.max(0, endIdx - 59);
      const sample = [];
      let sum = 0;
      for (let i = startRoll; i <= endIdx; i++) {
        sample.push(errors[i].errMs);
        sum += errors[i].errMs;
      }
      const avg = sum / sample.length;
      const liveUr = computeUR(sample);

      // Moving average pointer caret above the bar
      const avgX = mapX(avg);
      ctx.fillStyle = '#ff66ab';
      ctx.beginPath();
      ctx.moveTo(avgX, barY - 11);
      ctx.lineTo(avgX - 5, barY - 19);
      ctx.lineTo(avgX + 5, barY - 19);
      ctx.closePath();
      ctx.fill();

      if (el.focusLiveAvgErr) el.focusLiveAvgErr.textContent = formatSignedMs(avg);
      if (el.focusLiveUr) {
        el.focusLiveUr.textContent = liveUr !== null ? `UR ${liveUr.toFixed(1)}` : 'UR —';
      }
    } else {
      if (el.focusLiveAvgErr) el.focusLiveAvgErr.textContent = '0.0ms';
      if (el.focusLiveUr) el.focusLiveUr.textContent = 'UR —';
    }

    ctx.restore();
  }

  function updateLiveTelemetry(forcePp = false) {
    if (!analysis) return;

    const live = getLiveStateAtTime(playbackTimeMs);
    if (!live) return;

    const js = live.judgeState;
    const ppInfo = js ? computeLivePpAtState(js, forcePp) : null;

    // Inline Live PP badge (normal Replay Viewer mode)
    if (el.livePpInline && rosuContext && ppInfo) {
      el.livePpInline.textContent = `Live PP: ${Math.round(ppInfo.livePp)} pp`;
      el.livePpInline.classList.remove('hidden');
    }

    if (!isFocusMode) return;

    // Top-Center Live Accuracy & Clock Progress
    if (el.focusTimeProgress) {
      el.focusTimeProgress.textContent = `${formatClock(playbackTimeMs, false)} / ${formatClock(maxTimeMs, false)}`;
    }

    if (js) {
      if (el.focusLiveAcc) el.focusLiveAcc.textContent = `${js.accuracy.toFixed(2)}%`;
      if (el.focusLiveRank) {
        let liveGrade = 'D';
        if (js.passed === 0 || (js.n200 === 0 && js.n100 === 0 && js.n50 === 0 && js.nMiss === 0)) {
          liveGrade = 'SS';
        } else if (js.accuracy >= 95) liveGrade = 'S';
        else if (js.accuracy >= 90) liveGrade = 'A';
        else if (js.accuracy >= 80) liveGrade = 'B';
        else if (js.accuracy >= 70) liveGrade = 'C';
        const isSilver = Boolean(parsedOsr && parsedOsr.hasSilverRankMod);
        const rk = resolveRankKey(liveGrade, isSilver);
        if (rk !== lastFocusRankKey) {
          lastFocusRankKey = rk;
          renderRankBadge(el.focusLiveRank, liveGrade, isSilver);
        }
      }
      if (el.focusLiveCombo) el.focusLiveCombo.textContent = `${js.combo.toLocaleString()}x`;
      if (el.focusMaxCombo) el.focusMaxCombo.textContent = `Max ${js.maxCombo.toLocaleString()}x`;
      if (el.focusJudgeMax) el.focusJudgeMax.textContent = js.nMax.toLocaleString();
      if (el.focusJudge300) el.focusJudge300.textContent = js.n300.toLocaleString();
      if (el.focusJudge200) el.focusJudge200.textContent = js.n200.toLocaleString();
      if (el.focusJudge100) el.focusJudge100.textContent = js.n100.toLocaleString();
      if (el.focusJudge50) el.focusJudge50.textContent = js.n50.toLocaleString();
      if (el.focusJudgeMiss) el.focusJudgeMiss.textContent = js.nMiss.toLocaleString();
    } else {
      const s = parsedOsr ? computeManiaScoreSummary(parsedOsr) : null;
      if (el.focusLiveAcc) el.focusLiveAcc.textContent = s ? `${s.accuracy.toFixed(2)}%` : '—';
      if (el.focusLiveRank && s) {
        const isSilver = Boolean(parsedOsr && parsedOsr.hasSilverRankMod);
        const rk = resolveRankKey(s.grade, isSilver);
        if (rk !== lastFocusRankKey) {
          lastFocusRankKey = rk;
          renderRankBadge(el.focusLiveRank, s.grade, isSilver);
        }
      }
      if (el.focusLiveCombo) el.focusLiveCombo.textContent = '—';
      if (el.focusMaxCombo) {
        el.focusMaxCombo.textContent = parsedOsr ? `Max ${parsedOsr.maxCombo.toLocaleString()}x` : 'Max —';
      }
      if (el.focusJudgeMax) el.focusJudgeMax.textContent = s ? s.nMax.toLocaleString() : '—';
      if (el.focusJudge300) el.focusJudge300.textContent = s ? s.n300.toLocaleString() : '—';
      if (el.focusJudge200) el.focusJudge200.textContent = s ? s.n200.toLocaleString() : '—';
      if (el.focusJudge100) el.focusJudge100.textContent = s ? s.n100.toLocaleString() : '—';
      if (el.focusJudge50) el.focusJudge50.textContent = s ? s.n50.toLocaleString() : '—';
      if (el.focusJudgeMiss) el.focusJudgeMiss.textContent = s ? s.nMiss.toLocaleString() : '—';
    }

    // Live PP Counter (Left HUD)
    if (ppInfo) {
      if (el.focusLivePp) el.focusLivePp.textContent = `${Math.round(ppInfo.livePp)} pp`;
      if (el.focusIfFcPp) {
        el.focusIfFcPp.textContent = ppInfo.isSsLabel
          ? `SS (100%): ${Math.round(ppInfo.ifFcPp)} pp`
          : `If-FC: ${Math.round(ppInfo.ifFcPp)} pp`;
      }
    } else {
      if (el.focusLivePp) el.focusLivePp.textContent = '— pp';
      if (el.focusIfFcPp) {
        el.focusIfFcPp.textContent = analysis.hasOsu ? 'If-FC: —' : 'Upload .osu/.osz untuk PP';
      }
    }

    // Live KPS (Left HUD)
    if (el.focusLiveKps) el.focusLiveKps.textContent = live.liveKps.toFixed(1);
    if (el.focusLiveKpsLeft) el.focusLiveKpsLeft.textContent = `L ${live.liveLeftKps.toFixed(1)}`;
    if (el.focusLiveKpsRight) el.focusLiveKpsRight.textContent = `R ${live.liveRightKps.toFixed(1)}`;

    // Live Key Viewer (Right HUD)
    if (el.focusTotalTaps) {
      el.focusTotalTaps.textContent = `${live.totalTapsSoFar.toLocaleString()} taps`;
    }
    if (focusKeyTiles.length === analysis.keyCount) {
      for (let lane = 0; lane < analysis.keyCount; lane++) {
        const entry = focusKeyTiles[lane];
        const isDown = Boolean(lastCurrentlyPressed && lastCurrentlyPressed[lane] === 1);
        entry.tile.classList.toggle('active', isDown);
        entry.countEl.textContent = String(live.laneCounts[lane] || 0);
      }
    }

    // Live Hit Error / UR Bar (Right HUD)
    drawFocusHitErrorBar(playbackTimeMs);
  }

  function isFocusSettingsOpen() {
    return Boolean(el.focusSettingsPopover && !el.focusSettingsPopover.classList.contains('hidden'));
  }

  function setFocusSettingsOpen(open) {
    if (!el.focusSettingsPopover || !el.focusSettingsBtn) return;
    el.focusSettingsPopover.classList.toggle('hidden', !open);
    el.focusSettingsBtn.setAttribute('aria-expanded', String(open));
    if (el.focusControlBar) {
      el.focusControlBar.classList.toggle('settings-open', open);
      if (open) el.focusControlBar.classList.remove('idle-dim');
    }
    if (open) {
      clearFocusIdleTimer();
      syncPlayfieldSlidersUi();
    } else {
      pokeFocusActivity();
    }
  }

  function clearFocusIdleTimer() {
    if (focusIdleTimerId !== null) {
      clearTimeout(focusIdleTimerId);
      focusIdleTimerId = null;
    }
  }

  function pokeFocusActivity() {
    if (!isFocusMode || !el.focusControlBar) return;
    el.focusControlBar.classList.remove('idle-dim');
    clearFocusIdleTimer();
    if (isPlaying && !isFocusSettingsOpen()) {
      focusIdleTimerId = setTimeout(() => {
        if (isFocusMode && isPlaying && !isFocusSettingsOpen() && el.focusControlBar) {
          el.focusControlBar.classList.add('idle-dim');
        }
      }, FOCUS_IDLE_DIM_MS);
    }
  }

  function syncFocusHeaderMeta() {
    if (!parsedOsr || !analysis) return;
    if (el.focusKeysBadge) el.focusKeysBadge.textContent = `${analysis.keyCount}K`;
    if (el.focusModsBadge) el.focusModsBadge.innerHTML = renderModBadgesHtml(parsedOsr.modList);
    if (el.focusMapTitle) {
      el.focusMapTitle.textContent = parsedOsu
        ? parsedOsu.title || parsedOsr.playerName
        : `${parsedOsr.playerName} — Replay`;
    }
    if (el.focusMapDiff) {
      el.focusMapDiff.textContent = parsedOsu && parsedOsu.version ? `[${parsedOsu.version}]` : '';
    }
    if (el.focusSrBadge) {
      if (rosuContext && Number.isFinite(rosuContext.starRating)) {
        applyStarRatingBadge(el.focusSrBadge, rosuContext.starRating);
      } else {
        el.focusSrBadge.classList.add('hidden');
      }
    }
  }

  function enterFocusMode() {
    if (isFocusMode || !analysis || !el.focusOverlay || !el.focusCanvasHost) return;
    isFocusMode = true;

    document.body.classList.add('focus-mode-active');
    el.focusOverlay.classList.remove('hidden');

    // Seamlessly move the single Replay Canvas & Play/Pause pulse into the full-height Focus center host
    el.focusCanvasHost.appendChild(el.canvas);
    if (el.playPulse) el.focusCanvasHost.appendChild(el.playPulse);
    lastFocusRankKey = '';

    syncFocusBgAndDim();
    syncFocusHeaderMeta();
    buildFocusKeyViewer();
    syncScrubberUi();
    syncAudioControlsUi();
    syncInputToggleUi();
    syncVisualModToggleUi();
    syncPlayfieldSlidersUi();
    setFocusSettingsOpen(false);

    if (el.focusScrubber) {
      el.focusScrubber.min = String(Math.round(minTimeMs));
      el.focusScrubber.max = String(Math.round(maxTimeMs));
      el.focusScrubber.value = String(Math.round(playbackTimeMs));
    }
    if (el.focusTimeTotal) el.focusTimeTotal.textContent = formatClock(maxTimeMs, true);
    if (el.focusPlayBtnLabel) el.focusPlayBtnLabel.textContent = isPlaying ? 'Pause' : 'Play';
    if (el.focusSpeedGroup) {
      el.focusSpeedGroup.querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.rate) === playbackRate);
      });
    }

    // Request native Browser Fullscreen API gracefully (still works as 100vwx100vh overlay if declined)
    if (document.fullscreenElement !== el.focusOverlay && el.focusOverlay.requestFullscreen) {
      el.focusOverlay.requestFullscreen().catch(() => {});
    }

    pokeFocusActivity();
    requestAnimationFrame(() => {
      drawReplayCanvas();
      updateLiveTelemetry(true);
    });
  }

  function exitFocusMode() {
    if (!isFocusMode) return;
    setFocusSettingsOpen(false);
    isFocusMode = false;
    clearFocusIdleTimer();

    if (el.focusControlBar) el.focusControlBar.classList.remove('idle-dim');
    document.body.classList.remove('focus-mode-active');
    if (el.focusOverlay) el.focusOverlay.classList.add('hidden');

    // Return Replay Canvas & Play/Pause pulse cleanly to normal viewer box
    if (el.canvasBox && el.canvas && el.canvas.parentElement !== el.canvasBox) {
      el.canvasBox.appendChild(el.canvas);
    }
    if (el.canvasBox && el.playPulse && el.playPulse.parentElement !== el.canvasBox) {
      el.canvasBox.appendChild(el.playPulse);
    }

    if (document.fullscreenElement === el.focusOverlay && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }

    requestAnimationFrame(() => {
      drawReplayCanvas();
      updateLiveTelemetry(true);
    });
  }

  function toggleFocusMode() {
    if (isFocusMode) exitFocusMode();
    else enterFocusMode();
  }

  function buildReplayVerdict({
    leftPct,
    rightPct,
    leftAvgHold,
    rightAvgHold,
    leftHitUr,
    rightHitUr,
    leftHitAvg,
    rightHitAvg,
    hasOsu,
    droppedLnCount,
  }) {
    if (hasOsu && leftHitUr !== null && rightHitUr !== null) {
      const urDiff = Math.abs(leftHitUr - rightHitUr);
      const leftBetter = leftHitUr < rightHitUr;
      const dropNote = droppedLnCount > 0 ? ` Terdeteksi ${droppedLnCount} dropped LN.` : '';

      if (urDiff <= 10) {
        return {
          tone: 'balanced',
          badge: 'Akurasi Seimbang',
          title: 'UR Tangan Kiri & Kanan sangat seimbang!',
          desc: `Hit UR ${leftHitUr.toFixed(1)} L vs ${rightHitUr.toFixed(1)} R (Avg Error ${formatSignedMs(leftHitAvg)} L / ${formatSignedMs(rightHitAvg)} R).${dropNote}`,
        };
      }

      return {
        tone: leftBetter ? 'left' : 'right',
        badge: leftBetter ? 'Kiri Lebih Stabil' : 'Kanan Lebih Stabil',
        title: `${leftBetter ? 'Tangan Kiri' : 'Tangan Kanan'} lebih stabil (UR lebih rendah ${urDiff.toFixed(1)} poin)`,
        desc: `Hit UR ${leftHitUr.toFixed(1)} L vs ${rightHitUr.toFixed(1)} R dengan rata-rata hit error ${formatSignedMs(leftHitAvg)} L / ${formatSignedMs(rightHitAvg)} R.${dropNote}`,
      };
    }

    const balDiff = Math.abs(leftPct - rightPct);
    const holdDiff =
      leftAvgHold !== null && rightAvgHold !== null ? Math.abs(leftAvgHold - rightAvgHold) : 0;

    if (balDiff <= 4 && holdDiff <= 12) {
      return {
        tone: 'balanced',
        badge: 'Balance Solid',
        title: 'Distribusi tap & hold time kiri-kanan seimbang!',
        desc: `Balance ${leftPct.toFixed(1)}% L / ${rightPct.toFixed(1)}% R. Upload file .osu / .osz opsional untuk melihat Hit Error, LN Release Error, dan UR per tangan.`,
      };
    }

    const dominant = leftPct > rightPct ? 'Tangan Kiri' : 'Tangan Kanan';
    return {
      tone: leftPct > rightPct ? 'left' : 'right',
      badge: 'Dominansi Terdeteksi',
      title: `${dominant} memproses beban tap lebih banyak (${leftPct.toFixed(1)}% L / ${rightPct.toFixed(1)}% R)`,
      desc: `Avg Hold ${leftAvgHold !== null ? leftAvgHold.toFixed(1) : '—'}ms L vs ${rightAvgHold !== null ? rightAvgHold.toFixed(1) : '—'}ms R. Tambahkan file .osu / .osz untuk analisis Hit Error & UR.`,
    };
  }

  /* ========================================================================
     Interactive Replay Viewer Canvas
     - Background Image (Cover) + BG Dim
     - Bar & Circle Skins
     - Clear Distinction: Tap Note vs Short LN (Min Visual Body + Rails + Tail Cap)
     - High-Contrast .osr Overlay with Sharp Press & Release Ticks
     ======================================================================== */
  function getThemeColors() {
    const s = getComputedStyle(document.documentElement);
    return {
      left: s.getPropertyValue('--left-color').trim() || '#5cc8ff',
      right: s.getPropertyValue('--right-color').trim() || '#d57bff',
      center: s.getPropertyValue('--center-color').trim() || '#ffcc22',
      // Crisp high-contrast accents for .osr player input overlay on osu! plum stage
      inputLeft: '#66ccff',
      inputRight: '#d57bff',
      inputCenter: '#ffcc22',
      ok: s.getPropertyValue('--ok-color').trim() || '#7ed957',
      warn: s.getPropertyValue('--warn-color').trim() || '#ffcc22',
      danger: s.getPropertyValue('--danger-color').trim() || '#ed4956',
      grid: s.getPropertyValue('--chart-grid').trim() || 'rgba(255,255,255,0.08)',
      tick: s.getPropertyValue('--chart-tick').trim() || '#c7b8bf',
      text: s.getPropertyValue('--text').trim() || '#ffffff',
      surface: s.getPropertyValue('--surface').trim() || '#382e32',
      stageBg: s.getPropertyValue('--stage-bg').trim() || '#1c1719',
      judgmentLine: s.getPropertyValue('--judgment-line').trim() || 'rgba(255,255,255,0.56)',
      isLight: false,
    };
  }

  function getHandColor(hand, colors, highContrast = false) {
    if (highContrast) {
      if (hand === 'left') return colors.inputLeft;
      if (hand === 'right') return colors.inputRight;
      return colors.inputCenter;
    }
    if (hand === 'left') return colors.left;
    if (hand === 'right') return colors.right;
    return colors.center;
  }

  function hexToRgba(hex, alpha) {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return `rgba(6, 182, 212, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function findFirstIndex(arr, key, threshold) {
    let lo = 0;
    let hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid][key] < threshold) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function drawBackgroundCover(ctx, width, height) {
    if (!bgImage || !bgImage.complete || !bgImage.naturalWidth) return false;

    const dimAlpha = Math.max(0, Math.min(1, prefs.bgDim / 100));
    if (dimAlpha >= 1) {
      // Pure 100% pitch black BG Dim — exact in-game osu! feel
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
      return true;
    }

    const imgRatio = bgImage.naturalWidth / bgImage.naturalHeight;
    const canvasRatio = width / height;
    let drawW;
    let drawH;
    let drawX;
    let drawY;

    if (canvasRatio > imgRatio) {
      drawW = width;
      drawH = width / imgRatio;
      drawX = 0;
      drawY = (height - drawH) / 2;
    } else {
      drawH = height;
      drawW = height * imgRatio;
      drawX = (width - drawW) / 2;
      drawY = 0;
    }

    ctx.drawImage(bgImage, drawX, drawY, drawW, drawH);

    // Apply pure black BG Dim overlay (0% to 99%)
    if (dimAlpha > 0) {
      ctx.fillStyle = `rgba(0, 0, 0, ${dimAlpha.toFixed(2)})`;
      ctx.fillRect(0, 0, width, height);
    }

    return true;
  }

  function drawReplayCanvas() {
    if (!analysis || !el.canvas) return;
    const canvas = el.canvas;
    const parent = canvas.parentElement;
    if (!parent) return;

    const width = parent.clientWidth || 640;
    const height = parent.clientHeight || prefs.canvasHeight;
    const dpr = window.devicePixelRatio || 1;

    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const colors = getThemeColors();
    // In Focus Mode, full-screen blurred BG + BG Dim is rendered by #focusBgLayer / #focusBgDim
    const hasBg = isFocusMode ? false : drawBackgroundCover(ctx, width, height);
    // When background image is visible, use dark-friendly neutral strokes inside the playfield
    const darkPlayfield = hasBg || !colors.isLight;

    const keyCount = analysis.keyCount;
    const isDown = prefs.scrollDir === 'down';
    const isCircle = prefs.skin === 'circle';
    const isCustom = Boolean(
      prefs.skin === 'custom' && activeOskSkin && activeOskSkin.keyCount === keyCount
    );

    // Centered playfield columns: auto-scale proportionally to canvas height in Focus Mode
    // while auto-clamping safely within 95% of available canvas width so columns never overflow
    const colScaleFactor = isFocusMode ? Math.max(0.85, Math.min(2.2, height / FOCUS_COL_BASE_HEIGHT)) : 1;
    const effectiveColWidth = prefs.columnWidth * colScaleFactor;
    const laneGap = isFocusMode ? Math.max(4, Math.round(6 * Math.min(colScaleFactor, 1.35))) : 6;
    const maxPlayfieldW = Math.floor(width * 0.95);
    const maxFitLaneW = Math.floor((maxPlayfieldW - laneGap * (keyCount - 1)) / keyCount);
    const laneW = Math.max(24, Math.min(Math.round(effectiveColWidth), maxFitLaneW));
    const totalW = laneW * keyCount + laneGap * (keyCount - 1);
    const startX = Math.floor((width - totalW) / 2);
    // Perfect 1:1 circle radius & proportional bar thickness scaled to effective laneW
    const circleRadius = Math.max(8, Math.min(laneW * 0.42, laneW / 2 - 2));
    const barHeightScale = isFocusMode ? Math.max(1, Math.min(1.85, laneW / 68)) : 1;
    const barHeadH = Math.round(11 * barHeightScale);
    const barRecH = Math.round(13 * barHeightScale);
    const barTailH = Math.round(6 * barHeightScale);

    // Vertical Judgment Line driven by Hit Position preference (5%–45%, auto-adapts to Upscroll)
    const hitPosRatio = Math.max(0.05, Math.min(0.45, prefs.hitPos / 100));
    const judgmentY = isDown
      ? Math.round(height * (1 - hitPosRatio))
      : Math.round(height * hitPosRatio);

    // Official osu!mania Scroll Speed (1–40): height-adaptive travel time (13720 / speed ms)
    const osuSpeed = Math.max(1, Math.min(40, Number(prefs.scrollSpeed) || DEFAULT_OSU_SCROLL_SPEED));
    const scrollTimeMs = OSU_SCROLL_BASE_MS / osuSpeed;
    const travelHeight = Math.max(120, isDown ? judgmentY : height - judgmentY);
    const pxPerMs = travelHeight / scrollTimeMs;
    lastReplayPxPerMs = pxPerMs;

    const timeToY = (targetMs) => {
      const dtMs = targetMs - playbackTimeMs;
      return isDown ? judgmentY - dtMs * pxPerMs : judgmentY + dtMs * pxPerMs;
    };

    const aheadPx = isDown ? judgmentY + 56 : height - judgmentY + 56;
    const behindPx = isDown ? height - judgmentY + 56 : judgmentY + 56;
    const aheadMs = aheadPx / pxPerMs + 250;
    const behindMs = behindPx / pxPerMs + 250;
    const windowMinMs = playbackTimeMs - behindMs;
    const windowMaxMs = playbackTimeMs + aheadMs;

    // Currently pressed lanes at playbackTimeMs
    const currentlyPressed = new Uint8Array(keyCount);
    const inpCheckStart = Math.max(
      0,
      findFirstIndex(analysis.inputs, 'startTime', playbackTimeMs - 6000)
    );
    for (let i = inpCheckStart; i < analysis.inputs.length; i++) {
      const inp = analysis.inputs[i];
      if (inp.startTime > playbackTimeMs) break;
      if (inp.endTime >= playbackTimeMs) currentlyPressed[inp.lane] = 1;
    }
    lastCurrentlyPressed = currentlyPressed;

    // Playfield subtle backing when BG image is active or in Focus Mode so lanes stay crisp
    if (hasBg || isFocusMode) {
      const pureBlack = prefs.bgDim >= 100;
      ctx.fillStyle = pureBlack
        ? 'rgba(0, 0, 0, 0.85)'
        : isFocusMode
          ? 'rgba(28, 23, 25, 0.56)'
          : 'rgba(28, 23, 25, 0.58)';
      ctx.fillRect(startX - 8, 0, totalW + 16, height);
    }

    // 1. Lane Columns
    for (let lane = 0; lane < keyCount; lane++) {
      const lx = startX + lane * (laneW + laneGap);
      const hand = getHandForLane(lane, keyCount);
      const colColor = getHandColor(hand, colors, true);
      const active = currentlyPressed[lane] === 1;

      ctx.fillStyle = active
        ? hexToRgba(colColor, 0.14)
        : darkPlayfield
          ? 'rgba(255, 255, 255, 0.024)'
          : 'rgba(15, 23, 42, 0.03)';
      ctx.fillRect(lx, 0, laneW, height);

      ctx.strokeStyle = darkPlayfield ? 'rgba(255, 255, 255, 0.08)' : colors.grid;
      ctx.lineWidth = 1;
      ctx.strokeRect(lx + 0.5, 0, laneW - 1, height);
    }

    // 2. Judgment Line & Receptors (1:1 Circle or Bar)
    ctx.strokeStyle = darkPlayfield ? 'rgba(241, 245, 249, 0.48)' : colors.judgmentLine;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(startX - 6, judgmentY);
    ctx.lineTo(startX + totalW + 6, judgmentY);
    ctx.stroke();

    for (let lane = 0; lane < keyCount; lane++) {
      const lx = startX + lane * (laneW + laneGap);
      const cx = lx + laneW / 2;
      const hand = getHandForLane(lane, keyCount);
      const colColor = getHandColor(hand, colors, true);
      const active = currentlyPressed[lane] === 1;
      const laneSkin = isCustom ? activeOskSkin.lanes[lane] : null;
      const recImg = laneSkin ? (active ? laneSkin.keyD || laneSkin.key : laneSkin.key) : null;

      if (isCustom && recImg && recImg.complete && recImg.naturalWidth > 0) {
        const aspect = recImg.naturalHeight / recImg.naturalWidth;
        const drawW = laneW;
        const drawH = Math.min(height * 0.48, Math.max(12, drawW * aspect));

        ctx.save();
        if (aspect > 1.35) {
          // Tall classic osu!mania key panel anchored at judgment line
          if (isDown) {
            ctx.drawImage(recImg, lx, judgmentY - 4, drawW, drawH);
          } else {
            ctx.translate(cx, judgmentY + 4);
            ctx.scale(1, -1);
            ctx.drawImage(recImg, -drawW / 2, 0, drawW, drawH);
          }
        } else {
          // Compact pad / ring / bar receptor centered on judgment line
          ctx.drawImage(recImg, cx - drawW / 2, judgmentY - drawH / 2, drawW, drawH);
        }
        ctx.restore();

        // Subtle highlight if key is pressed and skin has no distinct KeyImageD
        if (active && laneSkin.keyD === laneSkin.key) {
          ctx.fillStyle = hexToRgba(colColor, 0.28);
          ctx.fillRect(lx, judgmentY - 7, laneW, 14);
        }
      } else if (isCircle) {
        ctx.beginPath();
        ctx.arc(cx, judgmentY, circleRadius, 0, Math.PI * 2);
        ctx.fillStyle = active ? hexToRgba(colColor, 0.28) : 'rgba(148, 163, 184, 0.07)';
        ctx.fill();
        ctx.strokeStyle = active
          ? colColor
          : darkPlayfield
            ? 'rgba(255, 255, 255, 0.45)'
            : 'rgba(15, 23, 42, 0.42)';
        ctx.lineWidth = active ? 2.4 : 1.5;
        ctx.stroke();
      } else {
        const recW = laneW * 0.85;
        drawRoundedRect(ctx, cx - recW / 2, judgmentY - barRecH / 2, recW, barRecH, Math.max(3, barRecH * 0.25));
        ctx.fillStyle = active ? hexToRgba(colColor, 0.78) : hexToRgba(colColor, 0.12);
        ctx.fill();
        ctx.strokeStyle = active ? '#ffffff' : hexToRgba(colColor, 0.6);
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Column label
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = darkPlayfield ? 'rgba(203, 213, 225, 0.72)' : colors.tick;
      const labelY = isDown ? height - 10 : 15;
      ctx.fillText(`K${lane + 1}`, cx, labelY);
    }

    // 3. Layer 1: Original Beatmap Target Notes & LNs (.osu)
    //    Supports Custom (.osk) sprites (with safe Bar fallback), Circle, and Bar skins
    if (analysis.notes && analysis.notes.length > 0) {
      const headFill = darkPlayfield ? '#f8fafc' : '#ffffff';
      const headStroke = darkPlayfield ? '#52525b' : '#475569';
      const bodyFill = darkPlayfield ? '#74747c' : '#94a3b8';
      const bodyEdge = darkPlayfield ? '#dcdce2' : '#475569';

      const drawFallbackBarNote = (cx, yHead, isLn, endTime) => {
        const nw = laneW * 0.85;
        const nx = cx - nw / 2;
        if (isLn) {
          const rawTailY = timeToY(endTime);
          const yTail = isDown
            ? Math.min(rawTailY, yHead - MIN_LN_VISUAL_PX)
            : Math.max(rawTailY, yHead + MIN_LN_VISUAL_PX);
          const bodyW = nw * 0.92;
          const bodyX = cx - bodyW / 2;
          const topY = Math.min(yHead, yTail);
          const botY = Math.max(yHead, yTail);

          ctx.fillStyle = bodyFill;
          ctx.fillRect(bodyX, topY, bodyW, Math.max(2, botY - topY));

          ctx.strokeStyle = bodyEdge;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(bodyX + 1, yHead);
          ctx.lineTo(bodyX + 1, yTail);
          ctx.lineTo(bodyX + bodyW - 1, yTail);
          ctx.lineTo(bodyX + bodyW - 1, yHead);
          ctx.stroke();

          drawRoundedRect(ctx, bodyX, yTail - barTailH / 2, bodyW, barTailH, 2.5);
          ctx.fillStyle = bodyEdge;
          ctx.fill();
        }
        drawRoundedRect(ctx, nx, yHead - barHeadH / 2, nw, barHeadH, Math.max(3, barHeadH * 0.27));
        ctx.fillStyle = headFill;
        ctx.fill();
        ctx.strokeStyle = headStroke;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      };

      const startIdx = Math.max(0, findFirstIndex(analysis.notes, 'time', windowMinMs - 8000));
      for (let i = startIdx; i < analysis.notes.length; i++) {
        const n = analysis.notes[i];
        if (n.time > windowMaxMs) break;
        if (n.endTime < windowMinMs) continue;

        const lx = startX + n.lane * (laneW + laneGap);
        const cx = lx + laneW / 2;
        const yHead = timeToY(n.time);

        if (isCustom) {
          const laneSkin = activeOskSkin.lanes[n.lane];
          const drawW = laneW * 0.96;

          if (n.isLn) {
            const rawTailY = timeToY(n.endTime);
            const yTail = isDown
              ? Math.min(rawTailY, yHead - MIN_LN_VISUAL_PX)
              : Math.max(rawTailY, yHead + MIN_LN_VISUAL_PX);
            const topY = Math.min(yHead, yTail);
            const botY = Math.max(yHead, yTail);

            const bodyImg = laneSkin && laneSkin.body;
            const tailImg = laneSkin && laneSkin.tail;
            const headImg = laneSkin && laneSkin.head;

            // Body
            if (bodyImg && bodyImg.complete && bodyImg.naturalWidth > 0) {
              ctx.drawImage(bodyImg, cx - drawW / 2, topY, drawW, Math.max(3, botY - topY));
            } else {
              const fbW = laneW * 0.85 * 0.92;
              ctx.fillStyle = bodyFill;
              ctx.fillRect(cx - fbW / 2, topY, fbW, Math.max(3, botY - topY));
            }

            // Tail (Flip vertically on Downscroll when FlipWhenUpsideDown == 1; normal on Upscroll)
            if (tailImg && tailImg.complete && tailImg.naturalWidth > 0) {
              const tailH = Math.min(
                laneW * 1.5,
                Math.max(6, drawW * (tailImg.naturalHeight / tailImg.naturalWidth))
              );
              const shouldFlipTail = isDown && activeOskSkin.flipWhenUpsideDown;
              ctx.save();
              if (shouldFlipTail) {
                ctx.translate(cx, yTail);
                ctx.scale(1, -1);
                ctx.drawImage(tailImg, -drawW / 2, -tailH / 2, drawW, tailH);
              } else {
                ctx.drawImage(tailImg, cx - drawW / 2, yTail - tailH / 2, drawW, tailH);
              }
              ctx.restore();
            } else {
              const fbW = laneW * 0.85 * 0.92;
              drawRoundedRect(ctx, cx - fbW / 2, yTail - 3, fbW, 6, 2.5);
              ctx.fillStyle = bodyEdge;
              ctx.fill();
            }

            // Head
            if (headImg && headImg.complete && headImg.naturalWidth > 0) {
              const headH = Math.min(
                laneW * 1.5,
                Math.max(8, drawW * (headImg.naturalHeight / headImg.naturalWidth))
              );
              ctx.drawImage(headImg, cx - drawW / 2, yHead - headH / 2, drawW, headH);
            } else {
              const nw = laneW * 0.85;
              drawRoundedRect(ctx, cx - nw / 2, yHead - 5.5, nw, 11, 3);
              ctx.fillStyle = headFill;
              ctx.fill();
              ctx.strokeStyle = headStroke;
              ctx.lineWidth = 1.8;
              ctx.stroke();
            }
          } else {
            const noteImg = laneSkin && laneSkin.note;
            if (noteImg && noteImg.complete && noteImg.naturalWidth > 0) {
              const noteH = Math.min(
                laneW * 1.5,
                Math.max(8, drawW * (noteImg.naturalHeight / noteImg.naturalWidth))
              );
              ctx.drawImage(noteImg, cx - drawW / 2, yHead - noteH / 2, drawW, noteH);
            } else {
              drawFallbackBarNote(cx, yHead, false, n.endTime);
            }
          }
        } else if (isCircle) {
          if (n.isLn) {
            const rawTailY = timeToY(n.endTime);
            const yTail = isDown
              ? Math.min(rawTailY, yHead - MIN_LN_VISUAL_PX)
              : Math.max(rawTailY, yHead + MIN_LN_VISUAL_PX);

            const bodyW = circleRadius * 1.78;
            const bodyHalf = bodyW / 2;
            const bx = cx - bodyHalf;

            ctx.beginPath();
            if (isDown) {
              ctx.arc(cx, yTail, bodyHalf, Math.PI, 0, false);
              ctx.lineTo(bx + bodyW, yHead);
              ctx.lineTo(bx, yHead);
            } else {
              ctx.moveTo(bx, yHead);
              ctx.lineTo(bx + bodyW, yHead);
              ctx.arc(cx, yTail, bodyHalf, 0, Math.PI, false);
            }
            ctx.closePath();
            ctx.fillStyle = bodyFill;
            ctx.fill();

            ctx.beginPath();
            if (isDown) {
              ctx.moveTo(bx, yHead);
              ctx.lineTo(bx, yTail);
              ctx.arc(cx, yTail, bodyHalf, Math.PI, 0, false);
              ctx.lineTo(bx + bodyW, yHead);
            } else {
              ctx.moveTo(bx, yHead);
              ctx.lineTo(bx, yTail);
              ctx.arc(cx, yTail, bodyHalf, Math.PI, 0, true);
              ctx.lineTo(bx + bodyW, yHead);
            }
            ctx.strokeStyle = bodyEdge;
            ctx.lineWidth = 2.6;
            ctx.lineJoin = 'round';
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(cx, yHead, circleRadius, 0, Math.PI * 2);
            ctx.fillStyle = headFill;
            ctx.fill();
            ctx.strokeStyle = headStroke;
            ctx.lineWidth = 2;
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.arc(cx, yHead, circleRadius, 0, Math.PI * 2);
            ctx.fillStyle = headFill;
            ctx.fill();
            ctx.strokeStyle = headStroke;
            ctx.lineWidth = 2;
            ctx.stroke();
          }
        } else {
          drawFallbackBarNote(cx, yHead, n.isLn, n.endTime);
        }
      }
    }

    // 3.5. Optional Visual Mod Gradient Mask (HD / FI / FL) — above notes, below Player Input Overlay
    drawVisualModMasks(ctx, startX, totalW, height, judgmentY, isDown);

    // 4. Layer 2: Actual Player Input (.osr) — Extra-Slim Neon Ribbon (Toggleable)
    if (prefs.showInputs) {
      const inputStartIdx = Math.max(
        0,
        findFirstIndex(analysis.inputs, 'startTime', windowMinMs - 8000)
      );
      for (let i = inputStartIdx; i < analysis.inputs.length; i++) {
        const inp = analysis.inputs[i];
        if (inp.startTime > windowMaxMs) break;
        if (inp.endTime < windowMinMs) continue;

        const lx = startX + inp.lane * (laneW + laneGap);
        const cx = lx + laneW / 2;
        const yPress = timeToY(inp.startTime);
        const yRel = timeToY(inp.endTime);

        const topY = Math.min(yPress, yRel);
        const botY = Math.max(yPress, yRel);
        const barH = Math.max(5, botY - topY);

        const vividColor = getHandColor(inp.hand, colors, true);
        const ribbonColor = inp.droppedLn ? colors.danger : vividColor;
        const tickColor = '#ffffff';

        // Slimmer ribbon so opaque white/gray notes stay clearly visible behind
        const pw = isCircle ? Math.max(5.5, circleRadius * 0.44) : Math.max(6, laneW * 0.24);
        const px = cx - pw / 2;

        // Crisp flat ribbon without neon glow
        drawRoundedRect(ctx, px, topY, pw, barH, 3);
        ctx.fillStyle = hexToRgba(ribbonColor, 0.94);
        ctx.fill();

        // Subtle dark border on ribbon for edge separation
        drawRoundedRect(ctx, px, topY, pw, barH, 3);
        ctx.strokeStyle = inp.droppedLn ? '#ffffff' : 'rgba(28, 23, 25, 0.65)';
        ctx.lineWidth = 1;
        ctx.stroke();

        if (isCircle) {
          // Circle Skin: crisp start & release dots + subtle horizontal press tick
          const tickHalf = circleRadius * 0.54;
          ctx.strokeStyle = ribbonColor;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx - tickHalf, yPress);
          ctx.lineTo(cx + tickHalf, yPress);
          ctx.stroke();

          // Press Dot
          ctx.beginPath();
          ctx.arc(cx, yPress, 3.3, 0, Math.PI * 2);
          ctx.fillStyle = tickColor;
          ctx.fill();
          ctx.strokeStyle = ribbonColor;
          ctx.lineWidth = 1.4;
          ctx.stroke();

          // Release Dot
          ctx.beginPath();
          ctx.arc(cx, yRel, 2.7, 0, Math.PI * 2);
          ctx.fillStyle = inp.droppedLn ? colors.danger : tickColor;
          ctx.fill();
          ctx.strokeStyle = ribbonColor;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else {
          // Bar Skin: crisp horizontal Press & Release Ticks (52% lane width)
          const tickHalf = (laneW * 0.52) / 2;

          // Press Tick (Start / KeyDown)
          ctx.strokeStyle = ribbonColor;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(cx - tickHalf, yPress);
          ctx.lineTo(cx + tickHalf, yPress);
          ctx.stroke();

          ctx.strokeStyle = tickColor;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(cx - tickHalf + 1, yPress);
          ctx.lineTo(cx + tickHalf - 1, yPress);
          ctx.stroke();

          // Release Tick (End / KeyUp)
          ctx.strokeStyle = inp.droppedLn ? colors.danger : ribbonColor;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(cx - tickHalf, yRel);
          ctx.lineTo(cx + tickHalf, yRel);
          ctx.stroke();

          ctx.strokeStyle = tickColor;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(cx - tickHalf + 2, yRel);
          ctx.lineTo(cx + tickHalf - 2, yRel);
          ctx.stroke();
        }

        // Compact live hit error readout near judgment line
        if (inp.hitError !== null && Math.abs(inp.startTime - playbackTimeMs) <= 220) {
          const errText = `${inp.hitError >= 0 ? '+' : ''}${Math.round(inp.hitError)}`;
          const errColor =
            Math.abs(inp.hitError) <= 18
              ? colors.ok
              : inp.hitError < 0
                ? colors.warn
                : colors.danger;
          ctx.font = '700 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = errColor;
          const textY = isDown
            ? judgmentY - (isCircle ? circleRadius + 10 : 16)
            : judgmentY + (isCircle ? circleRadius + 16 : 24);
          ctx.fillText(errText, cx, textY);
        }
      }
    }

    // Incoming edge soft fade when no BG image (keep BG crisp when BG is enabled)
    if (!hasBg) {
      const fadeH = 26;
      const fadeGrad = isDown
        ? ctx.createLinearGradient(0, 0, 0, fadeH)
        : ctx.createLinearGradient(0, height, 0, height - fadeH);
      fadeGrad.addColorStop(0, colors.stageBg);
      fadeGrad.addColorStop(1, hexToRgba(colors.stageBg, 0));
      ctx.fillStyle = fadeGrad;
      ctx.fillRect(0, isDown ? 0 : height - fadeH, width, fadeH);
    }

    // Current clock & speed readout top-right
    ctx.fillStyle = darkPlayfield ? 'rgba(226, 232, 240, 0.78)' : colors.tick;
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(
      `${formatClock(playbackTimeMs, true)} · ${playbackRate.toFixed(2)}x`,
      width - 12,
      20
    );

    ctx.restore();
  }

  /* ========================================================================
     Playback Loop, Audio Sync & Transport Controls
     ======================================================================== */
  function getEffectiveRate() {
    const modRate = parsedOsr && parsedOsr.isDt ? 1.5 : parsedOsr && parsedOsr.isHt ? 0.75 : 1.0;
    return Math.min(4.0, Math.max(0.25, playbackRate * modRate));
  }

  function syncAudioControlsUi() {
    const volText = prefs.audioMuted ? '0%' : `${prefs.audioVolume}%`;
    el.volumeSlider.value = String(prefs.audioVolume);
    el.volumeVal.textContent = volText;
    el.audioMuteBtn.setAttribute('aria-pressed', String(prefs.audioMuted));
    if (el.focusVolumeSlider) el.focusVolumeSlider.value = String(prefs.audioVolume);
    if (el.focusVolumeVal) el.focusVolumeVal.textContent = volText;
    if (el.focusAudioMuteBtn) el.focusAudioMuteBtn.setAttribute('aria-pressed', String(prefs.audioMuted));
    if (replayAudio) {
      replayAudio.volume = prefs.audioVolume / 100;
      replayAudio.muted = prefs.audioMuted;
    }
  }

  function getAudioTargetSec(ms) {
    return Math.max(0, (ms + (prefs.audioOffset || 0)) / 1000);
  }

  function syncAudioToPlayback(shouldPlay) {
    if (!replayAudio) return;
    const rate = getEffectiveRate();
    applyAudioPitchSetting(replayAudio);
    try {
      replayAudio.playbackRate = rate;
    } catch {
      // Some browsers restrict extreme playback rates
    }

    const sec = getAudioTargetSec(playbackTimeMs);
    if (Number.isFinite(replayAudio.duration)) {
      if (sec >= replayAudio.duration) {
        replayAudio.pause();
        return;
      }
      replayAudio.currentTime = sec;
    } else {
      replayAudio.currentTime = sec;
    }

    if (shouldPlay) {
      replayAudio.play().catch(() => {});
    } else {
      replayAudio.pause();
    }
  }

  function startPlayback() {
    if (!analysis) return;
    if (playbackTimeMs >= maxTimeMs) {
      playbackTimeMs = minTimeMs;
    }
    isPlaying = true;
    lastFrameWallMs = performance.now();
    el.playBtnLabel.textContent = 'Pause';
    if (el.focusPlayBtnLabel) el.focusPlayBtnLabel.textContent = 'Pause';
    syncAudioToPlayback(true);
    pokeFocusActivity();
    playbackRafId = requestAnimationFrame(playbackTick);
  }

  function pausePlayback() {
    isPlaying = false;
    el.playBtnLabel.textContent = 'Play';
    if (el.focusPlayBtnLabel) el.focusPlayBtnLabel.textContent = 'Play';
    clearFocusIdleTimer();
    if (el.focusControlBar) el.focusControlBar.classList.remove('idle-dim');
    if (replayAudio) {
      replayAudio.pause();
    }
    if (playbackRafId !== null) {
      cancelAnimationFrame(playbackRafId);
      playbackRafId = null;
    }
    drawReplayCanvas();
    updateLiveTelemetry(true);
  }

  function togglePlayback(showPulse = false) {
    if (!analysis) return;
    if (isPlaying) {
      pausePlayback();
      if (showPulse) triggerPlayPausePulse('pause');
    } else {
      startPlayback();
      if (showPulse) triggerPlayPausePulse('play');
    }
  }

  function playbackTick(now) {
    if (!isPlaying || !analysis) return;

    const dtWall = Math.max(0, Math.min(100, now - lastFrameWallMs));
    lastFrameWallMs = now;

    const effectiveRate = getEffectiveRate();
    playbackTimeMs += dtWall * effectiveRate;

    // Gentle drift correction against HTMLAudioElement (accounting for Audio Offset)
    if (replayAudio && !replayAudio.paused && replayAudio.readyState >= 2) {
      const audioMs = replayAudio.currentTime * 1000;
      const expectedAudioMs = playbackTimeMs + (prefs.audioOffset || 0);
      const drift = audioMs - expectedAudioMs;
      if (Math.abs(drift) > 150) {
        playbackTimeMs = Math.max(minTimeMs, audioMs - (prefs.audioOffset || 0));
      } else if (Math.abs(drift) > 18) {
        playbackTimeMs += drift * 0.16;
      }
    }

    if (playbackTimeMs >= maxTimeMs) {
      playbackTimeMs = maxTimeMs;
      syncScrubberUi();
      pausePlayback();
      return;
    }

    syncScrubberUi();
    drawReplayCanvas();
    updateLiveTelemetry(false);
    playbackRafId = requestAnimationFrame(playbackTick);
  }

  function seekTo(ms) {
    if (!analysis) return;
    playbackTimeMs = Math.min(maxTimeMs, Math.max(minTimeMs, ms));
    syncScrubberUi();
    if (replayAudio) {
      const sec = getAudioTargetSec(playbackTimeMs);
      if (!Number.isFinite(replayAudio.duration) || sec < replayAudio.duration) {
        try {
          replayAudio.currentTime = sec;
        } catch {
          // Ignore seek before metadata loaded
        }
        if (isPlaying && replayAudio.paused) {
          replayAudio.play().catch(() => {});
        }
      } else {
        replayAudio.pause();
      }
    }
    drawReplayCanvas();
    updateLiveTelemetry(true);
    if (!isFocusMode && analysis.hasOsu) {
      drawHitErrorScatterPlot();
    }
  }

  function syncScrubberUi() {
    const valStr = String(Math.round(playbackTimeMs));
    const clkStr = formatClock(playbackTimeMs, true);
    el.scrubber.value = valStr;
    el.timeCurrent.textContent = clkStr;
    if (el.focusScrubber) el.focusScrubber.value = valStr;
    if (el.focusTimeCurrent) el.focusTimeCurrent.textContent = clkStr;
  }

  function formatClock(ms, withTenths = true) {
    const safe = Math.max(0, ms);
    const totalSec = safe / 1000;
    const mins = Math.floor(totalSec / 60);
    const secs = Math.floor(totalSec % 60);
    const tenths = Math.floor((safe % 1000) / 100);
    const secStr = String(secs).padStart(2, '0');
    return withTenths ? `${mins}:${secStr}.${tenths}` : `${mins}:${secStr}`;
  }

  function formatSignedMs(val) {
    if (val === null || !Number.isFinite(val)) return '—';
    const sign = val > 0.05 ? '+' : '';
    return `${sign}${val.toFixed(1)}ms`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ========================================================================
     Render Replay UI & Analytics
     ======================================================================== */
  function showError(msg) {
    el.errorBanner.textContent = msg;
    el.errorBanner.classList.remove('hidden');
  }

  function clearError() {
    el.errorBanner.textContent = '';
    el.errorBanner.classList.add('hidden');
  }

  function syncInputToggleUi() {
    const label = prefs.showInputs ? 'Input: On' : 'Input: Off';
    const pressed = String(prefs.showInputs);
    if (el.toggleInputBtn) {
      el.toggleInputBtn.textContent = label;
      el.toggleInputBtn.setAttribute('aria-pressed', pressed);
      el.toggleInputBtn.classList.toggle('active', prefs.showInputs);
    }
    if (el.focusToggleInputBtn) {
      el.focusToggleInputBtn.textContent = label;
      el.focusToggleInputBtn.setAttribute('aria-pressed', pressed);
      el.focusToggleInputBtn.classList.toggle('active', prefs.showInputs);
    }
  }

  function applyCanvasHeight(heightPx) {
    const clamped = clampNum(heightPx, MIN_CANVAS_HEIGHT, MAX_CANVAS_HEIGHT, 360);
    prefs.canvasHeight = clamped;
    el.canvasBox.style.height = `${clamped}px`;
  }

  function applyJumpListHeight(heightPx) {
    const clamped = clampNum(heightPx, MIN_JUMPLIST_HEIGHT, MAX_JUMPLIST_HEIGHT, 230);
    prefs.jumpListHeight = clamped;
    if (el.missJumpScrollBox) {
      el.missJumpScrollBox.style.height = `${clamped}px`;
    }
  }

  function renderAllReplayViews(resetPosition = true) {
    if (!parsedOsr) {
      el.workspace.classList.add('hidden');
      el.clearBtn.classList.add('hidden');
      return;
    }

    analysis = buildReplayAnalysis();
    if (!analysis) return;

    el.clearBtn.classList.remove('hidden');
    el.workspace.classList.remove('hidden');

    applyCanvasHeight(prefs.canvasHeight);

    minTimeMs = Math.max(0, analysis.firstMs - 600);
    maxTimeMs = analysis.lastMs + 600;
    el.scrubber.min = String(Math.round(minTimeMs));
    el.scrubber.max = String(Math.round(maxTimeMs));
    el.timeTotal.textContent = formatClock(maxTimeMs, true);
    if (el.focusScrubber) {
      el.focusScrubber.min = String(Math.round(minTimeMs));
      el.focusScrubber.max = String(Math.round(maxTimeMs));
    }
    if (el.focusTimeTotal) el.focusTimeTotal.textContent = formatClock(maxTimeMs, true);

    if (resetPosition) {
      pausePlayback();
      playbackTimeMs = minTimeMs;
      if (replayAudio) {
        try {
          replayAudio.currentTime = getAudioTargetSec(minTimeMs);
        } catch {
          // Ignore before metadata
        }
      }
    } else {
      playbackTimeMs = Math.min(maxTimeMs, Math.max(minTimeMs, playbackTimeMs));
    }
    syncScrubberUi();

    // Hero Banner Metadata (Song Title, Artist, Creator, Difficulty, Chips)
    renderBeatmapHeroBanner();
    renderDifficultySelector();

    const isOddCenter = analysis.keyCount % 2 === 1 && getCenterAssignFn() === 'center';
    el.legendCenter.classList.toggle('hidden', !isOddCenter);

    // Viewer preference UI
    el.scrollDirGroup.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.dir === prefs.scrollDir);
    });
    syncOskUi();
    syncInputToggleUi();
    syncVisualModToggleUi();
    applyAudioPitchSetting(replayAudio);

    // If a custom .osk is loaded and keyCount changed (e.g. 4K -> 7K diff), re-map its [Mania] block
    if (oskContext && (!activeOskSkin || activeOskSkin.keyCount !== analysis.keyCount)) {
      prepareOskSkinForKeyCount(analysis.keyCount, false);
    }
    syncPlayfieldSlidersUi();
    syncAudioControlsUi();

    // Render Score Summary, Jump-List, Pattern Density Breakdown & OD Simulator
    renderScoreSummaryCard();
    jumpListFilter = 'all';
    jumpListVisibleCount = JUMP_LIST_PAGE_SIZE;
    renderMissJumpList();
    renderScrubberMissMarks();
    renderPatternDensityPanel();
    resetOdSimulatorToMap(false);
    renderOdSimulator();

    // Overall Replay Stats
    el.statOverallKps.textContent = analysis.overallKps.toFixed(2);
    el.statPeakKps.textContent = analysis.peakKps.toFixed(2);
    el.statTotalPresses.textContent = analysis.totalPresses.toLocaleString();
    el.statAvgHold.textContent =
      analysis.avgHoldAll !== null ? `${analysis.avgHoldAll.toFixed(1)} ms` : '—';
    el.peakJumpBadge.textContent = `Peak @ ${formatClock(analysis.peakTimeMs, false)}`;

    // Left vs Right Comparison
    el.leftCount.textContent = `${analysis.leftCount} presses`;
    el.rightCount.textContent = `${analysis.rightCount} presses`;
    el.leftKps.textContent = analysis.leftKps.toFixed(2);
    el.rightKps.textContent = analysis.rightKps.toFixed(2);
    el.leftHold.textContent =
      analysis.leftAvgHold !== null ? `${analysis.leftAvgHold.toFixed(1)}ms` : '—';
    el.rightHold.textContent =
      analysis.rightAvgHold !== null ? `${analysis.rightAvgHold.toFixed(1)}ms` : '—';

    if (isOddCenter) {
      el.centerSummaryBadge.textContent = `Thumb: ${analysis.centerCount} presses`;
      el.centerSummaryBadge.classList.remove('hidden');
    } else {
      el.centerSummaryBadge.classList.add('hidden');
    }

    const showHit = analysis.hasOsu;
    const showLn = analysis.hasLnStats;

    el.leftHitErrWrap.classList.toggle('hidden', !showHit);
    el.rightHitErrWrap.classList.toggle('hidden', !showHit);
    el.leftLnErrWrap.classList.toggle('hidden', !showLn);
    el.rightLnErrWrap.classList.toggle('hidden', !showLn);

    el.leftMetricsGrid.classList.toggle('cols-2x2', showHit);
    el.rightMetricsGrid.classList.toggle('cols-2x2', showHit);

    if (showHit) {
      el.compareSub.textContent = showLn
        ? 'Termasuk Hit Error, LN Release Error & Unstable Rate (UR) Kiri vs Kanan dari beatmap'
        : 'Termasuk Hit Error (Early/Late ms) & Unstable Rate (UR) Kiri vs Kanan dari beatmap';

      const lUrStr = analysis.leftHitUr !== null ? `${analysis.leftHitUr.toFixed(1)} UR` : '—';
      const rUrStr = analysis.rightHitUr !== null ? `${analysis.rightHitUr.toFixed(1)} UR` : '—';
      el.leftHitErr.textContent = `${formatSignedMs(analysis.leftHitAvg)} · ${lUrStr}`;
      el.rightHitErr.textContent = `${formatSignedMs(analysis.rightHitAvg)} · ${rUrStr}`;
    } else {
      el.compareSub.textContent = 'Perbandingan distribusi input dan rata-rata hold time Kiri vs Kanan';
    }

    if (showLn) {
      const lLnUrStr = analysis.leftLnUr !== null ? `${analysis.leftLnUr.toFixed(1)} UR` : '—';
      const rLnUrStr = analysis.rightLnUr !== null ? `${analysis.rightLnUr.toFixed(1)} UR` : '—';
      el.leftLnErr.textContent = `${formatSignedMs(analysis.leftLnAvg)} · ${lLnUrStr}`;
      el.rightLnErr.textContent = `${formatSignedMs(analysis.rightLnAvg)} · ${rLnUrStr}`;
    }

    // Hand Balance
    el.balanceLeft.textContent = `${analysis.leftPct.toFixed(1)}% L`;
    el.balanceRight.textContent = `${analysis.rightPct.toFixed(1)}% R`;
    el.balanceFillLeft.style.width = `${analysis.leftPct.toFixed(2)}%`;

    // Verdict
    el.verdictBox.dataset.tone = analysis.verdict.tone;
    el.verdictBadge.textContent = analysis.verdict.badge;
    el.verdictTitle.textContent = analysis.verdict.title;
    el.verdictDesc.textContent = analysis.verdict.desc;

    renderReplayKpsChart();
    drawHitErrorScatterPlot();
    renderReplayPerKey();
    syncFocusHeaderMeta();
    if (isFocusMode) {
      buildFocusKeyViewer();
      syncFocusBgAndDim();
    }
    computeRosuForCurrentReplay();
    requestAnimationFrame(() => {
      drawReplayCanvas();
      drawHitErrorScatterPlot();
      updateLiveTelemetry(true);
    });
  }

  function computeManiaScoreSummary(osr) {
    const nMax = osr.nGeki || 0;
    const n300 = osr.n300 || 0;
    const n200 = osr.nKatu || 0;
    const n100 = osr.n100 || 0;
    const n50 = osr.n50 || 0;
    const nMiss = osr.nMiss || 0;
    const totalNotes = nMax + n300 + n200 + n100 + n50 + nMiss;

    const accuracy =
      totalNotes > 0
        ? ((300 * (nMax + n300) + 200 * n200 + 100 * n100 + 50 * n50) / (300 * totalNotes)) * 100
        : 0;

    let grade = 'D';
    if (totalNotes > 0 && n200 === 0 && n100 === 0 && n50 === 0 && nMiss === 0) {
      grade = 'SS';
    } else if (accuracy >= 95) {
      grade = 'S';
    } else if (accuracy >= 90) {
      grade = 'A';
    } else if (accuracy >= 80) {
      grade = 'B';
    } else if (accuracy >= 70) {
      grade = 'C';
    }

    let maRatioStr = '—';
    if (n300 === 0 && nMax > 0) {
      maRatioStr = '∞ : 1';
    } else if (n300 > 0) {
      maRatioStr = `${(nMax / n300).toFixed(2)} : 1`;
    }

    return { nMax, n300, n200, n100, n50, nMiss, totalNotes, accuracy, grade, maRatioStr };
  }

  function formatReplayDate(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return 'Tanggal tidak tercatat';
    try {
      return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(date);
    } catch {
      return date.toLocaleString();
    }
  }

  function renderScoreSummaryCard() {
    if (!parsedOsr) return;
    const s = computeManiaScoreSummary(parsedOsr);

    el.repPlayerName.textContent = parsedOsr.playerName;
    el.repReplayDate.textContent = formatReplayDate(parsedOsr.replayDate);

    const isSilver = Boolean(parsedOsr && parsedOsr.hasSilverRankMod);
    renderRankBadge(el.gradeBadge, s.grade, isSilver);
    el.statAccuracy.textContent = `${s.accuracy.toFixed(2)}%`;
    el.statMaRatio.textContent = s.maRatioStr;

    el.statScore.textContent = parsedOsr.score.toLocaleString();
    el.statCombo.textContent = `${parsedOsr.maxCombo.toLocaleString()}x`;
    el.statMods.innerHTML = renderModBadgesHtml(parsedOsr.modList);
    el.statTotalNotes.textContent = s.totalNotes.toLocaleString();

    el.judgeMax.textContent = s.nMax.toLocaleString();
    el.judge300.textContent = s.n300.toLocaleString();
    el.judge200.textContent = s.n200.toLocaleString();
    el.judge100.textContent = s.n100.toLocaleString();
    el.judge50.textContent = s.n50.toLocaleString();
    el.judgeMiss.textContent = s.nMiss.toLocaleString();

    const pct = (v) => (s.totalNotes > 0 ? (v / s.totalNotes) * 100 : 0);
    const setBar = (node, label, count) => {
      const p = pct(count);
      node.style.width = `${p.toFixed(2)}%`;
      node.title = `${label}: ${count.toLocaleString()} (${p.toFixed(1)}%)`;
    };

    setBar(el.barMax, 'MAX (300g)', s.nMax);
    setBar(el.bar300, '300', s.n300);
    setBar(el.bar200, '200', s.n200);
    setBar(el.bar100, '100', s.n100);
    setBar(el.bar50, '50', s.n50);
    setBar(el.barMiss, 'Miss', s.nMiss);
  }

  /* ========================================================================
     Beatmap Hero Banner, Pattern & Density Breakdown, and OD Simulator
     ======================================================================== */
  function formatOdHp(val) {
    if (!Number.isFinite(val)) return '—';
    return Number.isInteger(val) ? String(val) : val.toFixed(1);
  }

  function renderBeatmapHeroBanner() {
    if (!parsedOsr || !analysis) return;

    el.keysBadge.textContent = `${analysis.keyCount}K`;
    el.modsBadge.innerHTML = renderModBadgesHtml(parsedOsr.modList);

    if (parsedOsu) {
      el.titleHeading.textContent = parsedOsu.title || parsedOsr.playerName;

      const subParts = [];
      if (parsedOsu.artist) subParts.push(parsedOsu.artist);
      if (parsedOsu.creator) subParts.push(`mapped by ${parsedOsu.creator}`);
      el.heroArtistCreator.textContent = subParts.length ? subParts.join(' · ') : 'osu!mania Beatmap';

      if (parsedOsu.version) {
        el.heroDiffPill.textContent = `[${parsedOsu.version}]`;
        el.heroDiffPill.classList.remove('hidden');
      } else {
        el.heroDiffPill.classList.add('hidden');
      }

      el.bmInfoOd.textContent = `OD ${formatOdHp(parsedOsu.od)}`;
      el.bmInfoHp.textContent = `HP ${formatOdHp(parsedOsu.hp)}`;
      el.heroMetaLine.classList.remove('hidden');

      const rate = parsedOsr.isDt ? 1.5 : parsedOsr.isHt ? 0.75 : 1.0;
      const b = parsedOsu.bpmStats;
      if (b && b.mainBpm !== null) {
        const mainScaled = Math.round(b.mainBpm * rate);
        const minScaled = Math.round(b.minBpm * rate);
        const maxScaled = Math.round(b.maxBpm * rate);
        el.bmInfoBpm.textContent =
          minScaled === maxScaled
            ? `${mainScaled} BPM`
            : `${mainScaled} BPM (${minScaled}–${maxScaled})`;
      } else {
        el.bmInfoBpm.textContent = '— BPM';
      }

      const durScaled = (parsedOsu.mapDurationMs || 0) / rate;
      el.bmInfoDuration.textContent = formatClock(durScaled, false);

      const sourceTag = oszContext ? '.osz' : '.osu';
      el.osuBadge.textContent = parsedOsr.isMirror ? `${sourceTag} + MR` : sourceTag;
      el.osuBadge.classList.remove('hidden');
      el.legendOsu.classList.remove('hidden');
      el.keyOverrideWrap.classList.add('hidden');
    } else {
      el.titleHeading.textContent = `${parsedOsr.playerName} — Replay`;
      el.heroArtistCreator.textContent = 'Upload file .osu / .osz untuk info beatmap, pattern density & OD simulator';
      el.heroDiffPill.classList.add('hidden');
      el.heroMetaLine.classList.add('hidden');
      el.osuBadge.classList.add('hidden');
      el.legendOsu.classList.add('hidden');
      el.keyOverrideWrap.classList.remove('hidden');
      el.keyOverrideGroup.querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.rkeys) === analysis.keyCount);
      });
    }
  }

  function computePatternDensity(notes, timeRate) {
    if (!notes || notes.length === 0) return null;

    const totalNotes = notes.length;
    let lnCount = 0;

    // Group simultaneous notes into chord rows (tolerance <= 3ms for osu! timing rounding)
    const rows = [];
    let currentRowTime = notes[0].time;
    let currentRowSize = 0;

    // Track last note time per lane for fast same-column jack detection (< 180ms real-time)
    const lastTimeByLane = new Map();
    let jackHits = 0;

    for (let i = 0; i < totalNotes; i++) {
      const n = notes[i];
      if (n.isLn) lnCount += 1;

      if (Math.abs(n.time - currentRowTime) <= 3) {
        currentRowSize += 1;
      } else {
        rows.push(currentRowSize);
        currentRowTime = n.time;
        currentRowSize = 1;
      }

      const prevLaneTime = lastTimeByLane.get(n.lane);
      if (prevLaneTime !== undefined) {
        const dtReal = (n.time - prevLaneTime) / timeRate;
        if (dtReal > 0 && dtReal < 180) {
          jackHits += 1;
        }
      }
      lastTimeByLane.set(n.lane, n.time);
    }
    if (currentRowSize > 0) rows.push(currentRowSize);

    let singleRows = 0;
    let jumpRows = 0;
    let handRows = 0;
    for (let i = 0; i < rows.length; i++) {
      if (rows[i] <= 1) singleRows += 1;
      else if (rows[i] === 2) jumpRows += 1;
      else handRows += 1;
    }

    const totalRows = Math.max(1, rows.length);
    const singlePct = (singleRows / totalRows) * 100;
    const jumpPct = (jumpRows / totalRows) * 100;
    const handPct = (handRows / totalRows) * 100;
    const lnPct = (lnCount / totalNotes) * 100;
    const jackPct = (jackHits / totalNotes) * 100;

    // Avg NPS & Peak NPS (1.0s real-time sliding window via O(N) two-pointer)
    const firstT = notes[0].time;
    const lastT = notes[totalNotes - 1].time;
    const spanSec = Math.max(0.5, (lastT - firstT) / 1000 / timeRate);
    const avgNps = totalNotes / spanSec;

    const winSongMs = 1000 * timeRate;
    let peakCount = 0;
    let left = 0;
    for (let right = 0; right < totalNotes; right++) {
      while (notes[right].time - notes[left].time > winSongMs) {
        left += 1;
      }
      const c = right - left + 1;
      if (c > peakCount) peakCount = c;
    }

    return {
      singlePct,
      jumpPct,
      handPct,
      lnPct,
      jackPct,
      avgNps,
      peakNps: peakCount,
    };
  }

  function renderPatternDensityPanel() {
    if (!analysis || !analysis.hasOsu || !analysis.notes || !parsedOsr) {
      el.patternPanel.classList.add('hidden');
      return;
    }

    const rate = parsedOsr.isDt ? 1.5 : parsedOsr.isHt ? 0.75 : 1.0;
    const pd = computePatternDensity(analysis.notes, rate);
    if (!pd) {
      el.patternPanel.classList.add('hidden');
      return;
    }

    el.patternPanel.classList.remove('hidden');
    el.patAvgNps.textContent = pd.avgNps.toFixed(1);
    el.patPeakNps.textContent = pd.peakNps.toFixed(1);

    const setRow = (pctEl, barEl, val) => {
      const clamped = Math.min(100, Math.max(0, val));
      pctEl.textContent = `${clamped.toFixed(1)}%`;
      barEl.style.width = `${clamped.toFixed(1)}%`;
    };

    setRow(el.patSinglePct, el.patSingleBar, pd.singlePct);
    setRow(el.patJumpPct, el.patJumpBar, pd.jumpPct);
    setRow(el.patHandPct, el.patHandBar, pd.handPct);
    setRow(el.patLnPct, el.patLnBar, pd.lnPct);
    setRow(el.patJackPct, el.patJackBar, pd.jackPct);
  }

  function getActiveSimWindows() {
    if (simMode !== 'od' && ETTERNA_JUDGES[simMode]) {
      return ETTERNA_JUDGES[simMode];
    }
    const od = Math.max(0, Math.min(10, Math.round(simOd * 10) / 10));
    const modScale = getModHitWindowScale(parsedOsr);
    const modTag =
      parsedOsr && parsedOsr.isHr ? ' +HR (÷1.4)' : parsedOsr && parsedOsr.isEz ? ' +EZ (×1.4)' : '';
    const w = computeManiaHitWindows(od, modScale);
    return {
      label: `OD ${od.toFixed(1)}${modTag}`,
      max: w.max,
      j300: w.j300,
      j200: w.j200,
      j100: w.j100,
      j50: w.j50,
    };
  }

  function resetOdSimulatorToMap(shouldRender = true) {
    const mapOd = parsedOsu && Number.isFinite(parsedOsu.od) ? parsedOsu.od : 8;
    simMode = 'od';
    simOd = Math.min(10, Math.max(0, Math.round(mapOd * 10) / 10));
    if (shouldRender) {
      renderOdSimulator();
    }
  }

  function computeReJudgeSimulation(notes, windows, timeRate) {
    let nMax = 0;
    let n300 = 0;
    let n200 = 0;
    let n100 = 0;
    let n50 = 0;
    let nMiss = 0;

    for (let i = 0; i < notes.length; i++) {
      const note = notes[i];
      if (!note.matched || note.hitError === null) {
        nMiss += 1;
        continue;
      }

      const h = Math.abs(note.hitError) / timeRate;

      if (note.isLn) {
        if (note.releaseError === null) {
          nMiss += 1;
          continue;
        }
        const signedTail = note.releaseError / timeRate;
        const t = Math.abs(signedTail);
        const total = h + t;

        // Early LN drop penalty: releasing way before tail drops to Miss or capped at 50
        if (signedTail < -windows.j50 * 1.5) {
          nMiss += 1;
          continue;
        }
        if (signedTail < -windows.j50) {
          if (h <= windows.j50 && total <= windows.j50 * 2.0) n50 += 1;
          else nMiss += 1;
          continue;
        }

        // Official osu!mania ScoreV1 Combined Head + Tail evaluation
        if (h <= windows.max * 1.2 && total <= windows.max * 2.4) nMax += 1;
        else if (h <= windows.j300 * 1.1 && total <= windows.j300 * 2.2) n300 += 1;
        else if (h <= windows.j200 && total <= windows.j200 * 2.0) n200 += 1;
        else if (h <= windows.j100 && total <= windows.j100 * 2.0) n100 += 1;
        else if (h <= windows.j50 && total <= windows.j50 * 2.0) n50 += 1;
        else nMiss += 1;
      } else {
        // Tap Note (Rice) — pure |headErr| against hit windows
        if (h <= windows.max) nMax += 1;
        else if (h <= windows.j300) n300 += 1;
        else if (h <= windows.j200) n200 += 1;
        else if (h <= windows.j100) n100 += 1;
        else if (h <= windows.j50) n50 += 1;
        else nMiss += 1;
      }
    }

    const total = nMax + n300 + n200 + n100 + n50 + nMiss;
    const accuracy =
      total > 0
        ? ((300 * (nMax + n300) + 200 * n200 + 100 * n100 + 50 * n50) / (300 * total)) * 100
        : 0;

    let grade = 'D';
    if (total > 0 && n200 === 0 && n100 === 0 && n50 === 0 && nMiss === 0) {
      grade = 'SS';
    } else if (accuracy >= 95) {
      grade = 'S';
    } else if (accuracy >= 90) {
      grade = 'A';
    } else if (accuracy >= 80) {
      grade = 'B';
    } else if (accuracy >= 70) {
      grade = 'C';
    }

    let maRatioStr = '—';
    if (n300 === 0 && nMax > 0) {
      maRatioStr = '∞ : 1';
    } else if (n300 > 0) {
      maRatioStr = `${(nMax / n300).toFixed(2)} : 1`;
    }

    return { nMax, n300, n200, n100, n50, nMiss, total, accuracy, grade, maRatioStr };
  }

  function renderOdSimulator() {
    if (!analysis || !analysis.hasOsu || !analysis.notes || !parsedOsr) {
      el.odSimPanel.classList.add('hidden');
      return;
    }

    el.odSimPanel.classList.remove('hidden');

    const windows = getActiveSimWindows();
    const timeRate = parsedOsr.isDt ? 1.5 : parsedOsr.isHt ? 0.75 : 1.0;
    const sim = computeReJudgeSimulation(analysis.notes, windows, timeRate);
    const orig = computeManiaScoreSummary(parsedOsr);
    const delta = sim.accuracy - orig.accuracy;

    // Sync slider & numeric input bidirectionally without interrupting typing
    el.odSimSlider.value = simOd.toFixed(1);
    const numBox = el.odSimNumberInput.closest('.od-num-box');
    if (simMode === 'od') {
      el.odSimPrefix.textContent = 'OD';
      if (numBox) numBox.classList.remove('etterna-active');
      if (document.activeElement !== el.odSimNumberInput) {
        el.odSimNumberInput.value = simOd.toFixed(1);
      }
    } else {
      el.odSimPrefix.textContent = simMode.toUpperCase();
      if (numBox) numBox.classList.add('etterna-active');
      if (document.activeElement !== el.odSimNumberInput) {
        el.odSimNumberInput.value = '';
        el.odSimNumberInput.placeholder = '—';
      }
    }

    el.odSimWindowDesc.textContent = `${windows.label} · MAX ±${Number(windows.max.toFixed(1))}ms · 300 ±${windows.j300.toFixed(1)}ms · 200 ±${windows.j200.toFixed(1)}ms · LN ScoreV1 Combined`;
    if (el.odSimCompareMeta) {
      const origOdStr = parsedOsu && Number.isFinite(parsedOsu.od) ? formatOdHp(parsedOsu.od) : '—';
      el.odSimCompareMeta.textContent = `OD Asli Map: ${origOdStr} → Simulasi: ${windows.label}`;
    }

    el.odSimPresetGroup.querySelectorAll('.seg-btn').forEach((btn) => {
      const p = btn.dataset.preset;
      const active =
        (simMode === 'od' && p === `od${simOd}` && Number.isInteger(simOd)) ||
        (simMode !== 'od' && p === simMode);
      btn.classList.toggle('active', active);
    });

    // Grade (Official Rank Icon w/ Silver S/SS support), Accuracy, Delta & MA Ratio
    const isSilver = Boolean(parsedOsr && parsedOsr.hasSilverRankMod);
    renderRankBadge(el.simGradeBadge, sim.grade, isSilver);
    el.simAccuracyVal.textContent = `${sim.accuracy.toFixed(2)}%`;

    const deltaSign = delta > 0.005 ? '+' : '';
    el.simAccDelta.textContent = `${deltaSign}${delta.toFixed(2)}%`;
    el.simAccDelta.dataset.dir = delta > 0.005 ? 'up' : delta < -0.005 ? 'down' : 'flat';

    el.simMaRatio.textContent = sim.maRatioStr;

    // Judgement breakdown
    el.simJudgeMax.textContent = sim.nMax.toLocaleString();
    el.simJudge300.textContent = sim.n300.toLocaleString();
    el.simJudge200.textContent = sim.n200.toLocaleString();
    el.simJudge100.textContent = sim.n100.toLocaleString();
    el.simJudge50.textContent = sim.n50.toLocaleString();
    el.simJudgeMiss.textContent = sim.nMiss.toLocaleString();

    const pct = (v) => (sim.total > 0 ? (v / sim.total) * 100 : 0);
    const setBar = (node, label, count) => {
      const p = pct(count);
      node.style.width = `${p.toFixed(2)}%`;
      node.title = `${label}: ${count.toLocaleString()} (${p.toFixed(1)}%)`;
    };

    setBar(el.simBarMax, 'MAX', sim.nMax);
    setBar(el.simBar300, '300', sim.n300);
    setBar(el.simBar200, '200', sim.n200);
    setBar(el.simBar100, '100', sim.n100);
    setBar(el.simBar50, '50', sim.n50);
    setBar(el.simBarMiss, 'Miss', sim.nMiss);
  }

  /* ========================================================================
     Miss & Dropped LN Jump-List Renderer + Scrubber Red Vertical Markers
     ======================================================================== */
  function renderScrubberMissMarks() {
    const targets = [el.scrubberMarks, el.focusScrubberMarks].filter(Boolean);
    if (!targets.length) return;

    if (!analysis || !analysis.missJumpData || analysis.missJumpData.clustersAll.length === 0) {
      targets.forEach((container) => {
        container.innerHTML = '';
      });
      return;
    }

    const span = Math.max(1, maxTimeMs - minTimeMs);
    const clusters = analysis.missJumpData.clustersAll;

    // Deduplicate marks closer than 0.45% of timeline width so NoFail replays stay crisp & fast
    const placed = [];
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      const pct = Math.max(0, Math.min(100, ((c.startTime - minTimeMs) / span) * 100));
      if (placed.length > 0 && pct - placed[placed.length - 1].pct < 0.45) {
        placed[placed.length - 1].isBurst = true;
      } else {
        placed.push({ pct, isBurst: c.count > 1 });
      }
    }

    const html = placed
      .map(
        (m) =>
          `<span class="scrubber-miss-tick${m.isBurst ? ' is-burst' : ''}" style="left:${m.pct.toFixed(2)}%"></span>`
      )
      .join('');

    targets.forEach((container) => {
      container.innerHTML = html;
    });
  }

  function formatJumpClusterText(cluster, filter) {
    const timeStr = formatClock(cluster.startTime, false);
    const laneList = Array.from(cluster.lanes)
      .sort((a, b) => a - b)
      .map((l) => `K${l + 1}`);

    if (cluster.count === 1) {
      const laneTag = laneList[0] || 'K?';
      if (cluster.dropCount > 0 && (filter === 'dropped' || !cluster.missCount)) {
        const relTxt = cluster.sampleRelErr !== null ? ` · ${cluster.sampleRelErr}ms` : '';
        return {
          timeStr,
          label: `Dropped LN (${laneTag}${relTxt})`,
          kind: 'dropped',
          badge: 'Drop',
        };
      }
      if (cluster.dropCount > 0 && cluster.missCount > 0) {
        return {
          timeStr,
          label: `Miss + Dropped LN (${laneTag})`,
          kind: 'mixed',
          badge: 'Miss/Drop',
        };
      }
      return {
        timeStr,
        label: `Miss (${laneTag})`,
        kind: 'miss',
        badge: 'Miss',
      };
    }

    // Burst cluster (count > 1)
    const spanSec = ((cluster.endTime - cluster.startTime) / 1000).toFixed(1);
    if (filter === 'dropped' || (cluster.dropCount > 0 && cluster.missCount === 0)) {
      return {
        timeStr,
        label: `${cluster.count} Dropped LNs (Burst · ${spanSec}s)`,
        kind: 'dropped',
        badge: `${cluster.count}x Drop`,
      };
    }
    if (filter === 'miss' || (cluster.missCount > 0 && cluster.dropCount === 0)) {
      return {
        timeStr,
        label: `${cluster.count} Misses (Burst · ${spanSec}s)`,
        kind: 'miss',
        badge: `${cluster.count}x Miss`,
      };
    }
    return {
      timeStr,
      label: `${cluster.missCount} Miss, ${cluster.dropCount} Drop (Burst · ${spanSec}s)`,
      kind: 'mixed',
      badge: `${cluster.count}x Burst`,
    };
  }

  function renderMissJumpList() {
    if (!el.missJumpPanel) return;
    if (!analysis || !analysis.hasOsu || !analysis.missJumpData) {
      el.missJumpPanel.classList.add('hidden');
      return;
    }

    el.missJumpPanel.classList.remove('hidden');
    const data = analysis.missJumpData;

    if (el.jfCountAll) el.jfCountAll.textContent = `(${data.rawTotal})`;
    if (el.jfCountMiss) el.jfCountMiss.textContent = `(${data.rawMissCount})`;
    if (el.jfCountDrop) el.jfCountDrop.textContent = `(${data.rawDropCount})`;

    if (el.missJumpFilterGroup) {
      el.missJumpFilterGroup.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.jfilter === jumpListFilter);
      });
    }

    const activeClusters =
      jumpListFilter === 'miss'
        ? data.clustersMiss
        : jumpListFilter === 'dropped'
          ? data.clustersDrop
          : data.clustersAll;

    if (el.missJumpSummaryBadge) {
      el.missJumpSummaryBadge.textContent =
        data.rawTotal === 0
          ? '0 Miss · FC'
          : `${data.rawTotal} events · ${activeClusters.length} clusters`;
    }

    const listBoxWrap = el.missJumpResizable || el.missJumpScrollBox;

    if (data.rawTotal === 0) {
      el.missJumpFcBanner.classList.remove('hidden');
      if (listBoxWrap) listBoxWrap.classList.add('hidden');
      el.missJumpLoadMoreBtn.classList.add('hidden');
      return;
    }

    el.missJumpFcBanner.classList.add('hidden');
    if (listBoxWrap) listBoxWrap.classList.remove('hidden');

    if (activeClusters.length === 0) {
      el.missJumpList.innerHTML = `<div class="hint-inline" style="padding: 12px; text-align: center;">Tidak ada event untuk filter ini.</div>`;
      el.missJumpLoadMoreBtn.classList.add('hidden');
      return;
    }

    const slice = activeClusters.slice(0, jumpListVisibleCount);
    el.missJumpList.innerHTML = slice
      .map((cluster, idx) => {
        const info = formatJumpClusterText(cluster, jumpListFilter);
        const pillClass = info.kind === 'dropped' ? ' pill-drop' : '';
        return `
          <button type="button" class="jumplist-item" data-jump-idx="${idx}" data-jump-time="${Math.round(cluster.startTime)}">
            <span class="jumplist-item-left">
              <span class="jumplist-dot kind-${info.kind}" aria-hidden="true"></span>
              <span class="jumplist-time mono">${info.timeStr}</span>
              <span class="jumplist-label">${escapeHtml(info.label)}</span>
            </span>
            <span class="jumplist-item-right">
              <span class="jumplist-pill${pillClass}">${escapeHtml(info.badge)}</span>
              <span class="jumplist-jump-hint mono">-2s ▸</span>
            </span>
          </button>
        `;
      })
      .join('');

    const remaining = activeClusters.length - slice.length;
    if (remaining > 0) {
      el.missJumpLoadMoreBtn.textContent = `Muat lebih banyak (sisa ${remaining} cluster)`;
      el.missJumpLoadMoreBtn.classList.remove('hidden');
    } else {
      el.missJumpLoadMoreBtn.classList.add('hidden');
    }
  }

  /* ========================================================================
     Hit Error Scatter Plot (HTML5 Canvas — Early/Late Drift & Click-to-Seek)
     ======================================================================== */
  function drawHitErrorScatterPlot() {
    if (!el.scatterPanel || !el.scatterCanvas) return;
    if (!analysis || !analysis.hasOsu || !analysis.liveHitErrors || analysis.liveHitErrors.length === 0) {
      el.scatterPanel.classList.add('hidden');
      scatterPlotGeom = null;
      return;
    }

    el.scatterPanel.classList.remove('hidden');

    const canvas = el.scatterCanvas;
    const parent = canvas.parentElement;
    if (!parent) return;

    const width = parent.clientWidth || 640;
    const height = parent.clientHeight || 240;
    if (width <= 10 || height <= 10) return;
    const dpr = window.devicePixelRatio || 1;

    const tw = Math.round(width * dpr);
    const th = Math.round(height * dpr);
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const errors = analysis.liveHitErrors;
    const win = analysis.liveWindows || { max: 16, j300: 40.5, j200: 73.5, j100: 103.5, j50: 127.5 };

    // Update header stats badge (Avg Error + Overall UR)
    const errVals = errors.map((e) => e.errMs);
    const overallAvg = computeMean(errVals);
    const overallUr = computeUR(errVals);
    if (el.scatterStatsBadge) {
      el.scatterStatsBadge.textContent = `Avg ${formatSignedMs(overallAvg)} · UR ${
        overallUr !== null ? overallUr.toFixed(1) : '—'
      }`;
    }

    const pad = { top: 18, right: 16, bottom: 26, left: 52 };
    const plotW = Math.max(40, width - pad.left - pad.right);
    const plotH = Math.max(40, height - pad.top - pad.bottom);

    const firstMs = analysis.firstMs;
    const spanMs = Math.max(1000, analysis.lastMs - firstMs);
    const yLimit = 100; // -100ms Early to +100ms Late

    scatterPlotGeom = { padLeft: pad.left, plotW, firstMs, spanMs };

    const mapX = (t) => pad.left + Math.max(0, Math.min(1, (t - firstMs) / spanMs)) * plotW;
    const mapY = (errMs) => {
      const clamped = Math.max(-yLimit, Math.min(yLimit, errMs));
      // +100ms (Late) at top, 0ms center, -100ms (Early) at bottom
      return pad.top + ((yLimit - clamped) / (yLimit * 2)) * plotH;
    };

    // Horizontal reference grid (-100, -50, 0, +50, +100ms)
    const yTicks = [100, 50, 0, -50, -100];
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';

    for (let i = 0; i < yTicks.length; i++) {
      const val = yTicks[i];
      const y = Math.round(mapY(val)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.strokeStyle = val === 0 ? 'rgba(255, 255, 255, 0.34)' : 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = val === 0 ? 1.5 : 1;
      ctx.stroke();

      ctx.fillStyle = val === 0 ? '#ffffff' : '#96838c';
      const label = val === 0 ? '0ms' : `${val > 0 ? '+' : ''}${val}`;
      ctx.fillText(label, pad.left - 8, y + 3.5);
    }

    // Subtle Early / Late corner hints
    ctx.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(237, 73, 86, 0.72)';
    ctx.fillText('LATE (+)', pad.left + 6, pad.top + 11);
    ctx.fillStyle = 'rgba(92, 200, 255, 0.72)';
    ctx.fillText('EARLY (-)', pad.left + 6, pad.top + plotH - 5);

    // X-axis time ticks
    const tickCount = Math.max(4, Math.min(8, Math.floor(plotW / 95)));
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#96838c';
    for (let i = 0; i <= tickCount; i++) {
      const frac = i / tickCount;
      const x = pad.left + frac * plotW;
      const tMs = firstMs + frac * spanMs;
      ctx.beginPath();
      ctx.moveTo(x, pad.top);
      ctx.lineTo(x, pad.top + plotH);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillText(formatClock(tMs, false), x, height - 8);
    }

    // Plot all Hit Error scatter points colored by judgment
    const dotRadius = errors.length > 2500 ? 1.65 : 2.15;
    for (let i = 0; i < errors.length; i++) {
      const ev = errors[i];
      const absErr = Math.abs(ev.errMs);
      let color = '#9aa4b2'; // 50
      if (absErr <= win.max) color = '#66ccff'; // MAX
      else if (absErr <= win.j300) color = '#f2c94c'; // 300
      else if (absErr <= win.j200) color = '#6fcf97'; // 200
      else if (absErr <= win.j100) color = '#56ccf2'; // 100

      const x = mapX(ev.time);
      const y = mapY(ev.errMs);
      ctx.fillStyle = hexToRgba(color, 0.62);
      ctx.beginPath();
      ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Smooth Moving Average Trend Line (shows Early/Late stamina drift)
    if (errors.length >= 6) {
      const n = errors.length;
      const winSize = Math.max(6, Math.min(45, Math.round(n * 0.035)));
      const halfWin = Math.floor(winSize / 2);
      const step = Math.max(1, Math.floor(n / 180));

      // Prefix sums for O(N) moving average
      const pref = new Float64Array(n + 1);
      for (let i = 0; i < n; i++) pref[i + 1] = pref[i] + errors[i].errMs;

      const trendPts = [];
      for (let i = 0; i < n; i += step) {
        const lo = Math.max(0, i - halfWin);
        const hi = Math.min(n - 1, i + halfWin);
        const avg = (pref[hi + 1] - pref[lo]) / (hi - lo + 1);
        trendPts.push({ x: mapX(errors[i].time), y: mapY(avg) });
      }
      if (n - 1 > 0 && (n - 1) % step !== 0) {
        const lo = Math.max(0, n - 1 - halfWin);
        const avg = (pref[n] - pref[lo]) / (n - lo);
        trendPts.push({ x: mapX(errors[n - 1].time), y: mapY(avg) });
      }

      if (trendPts.length >= 2) {
        // Soft dark halo so trend line stays super crisp over dense dots
        ctx.beginPath();
        ctx.moveTo(trendPts[0].x, trendPts[0].y);
        for (let i = 1; i < trendPts.length; i++) ctx.lineTo(trendPts[i].x, trendPts[i].y);
        ctx.strokeStyle = 'rgba(28, 23, 25, 0.85)';
        ctx.lineWidth = 4.5;
        ctx.lineJoin = 'round';
        ctx.stroke();

        // Crisp osu! pink moving average curve
        ctx.beginPath();
        ctx.moveTo(trendPts[0].x, trendPts[0].y);
        for (let i = 1; i < trendPts.length; i++) ctx.lineTo(trendPts[i].x, trendPts[i].y);
        ctx.strokeStyle = '#ff66ab';
        ctx.lineWidth = 2.2;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
    }

    // Current playback position indicator
    if (playbackTimeMs >= firstMs && playbackTimeMs <= analysis.lastMs) {
      const curX = mapX(playbackTimeMs);
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(curX, pad.top);
      ctx.lineTo(curX, pad.top + plotH);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  function renderReplayPerKey() {
    if (!analysis) return;
    const maxCount = Math.max(1, ...analysis.perKey.map((k) => k.count));

    el.breakdownSub.textContent = analysis.hasOsu
      ? 'Jumlah input, rata-rata hold time, dan Hit / LN Release Error (ms) tiap jari'
      : 'Distribusi input dan rata-rata hold time (ms) tiap jari';

    el.perKeyGrid.innerHTML = analysis.perKey
      .map((item) => {
        const fillPct = (item.count / maxCount) * 100;
        const holdStr = item.avgHoldMs !== null ? `${item.avgHoldMs.toFixed(1)} ms` : '—';

        const hitRow = analysis.hasOsu
          ? `
            <div class="key-stat-row">
              <span>Hit Err</span>
              <strong class="mono">${formatSignedMs(item.avgHitErr)}</strong>
            </div>
          `
          : '';

        const lnRow = analysis.hasLnStats
          ? `
            <div class="key-stat-row">
              <span>LN Rel.</span>
              <strong class="mono">${formatSignedMs(item.avgLnErr)}</strong>
            </div>
          `
          : '';

        return `
          <div class="key-stat-card" data-hand="${item.hand}">
            <div class="key-stat-top">
              <span class="key-stat-name">K${item.lane + 1}</span>
              <span class="key-stat-hand">${getHandShortLabel(item.hand)}</span>
            </div>
            <div class="key-mini-bar" aria-hidden="true">
              <div class="key-mini-fill" style="width: ${fillPct.toFixed(1)}%"></div>
            </div>
            <div class="key-stat-rows">
              <div class="key-stat-row">
                <span>Presses</span>
                <strong class="mono">${item.count} (${item.pct.toFixed(1)}%)</strong>
              </div>
              <div class="key-stat-row">
                <span>Avg Hold</span>
                <strong class="mono">${holdStr}</strong>
              </div>
              ${hitRow}
              ${lnRow}
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderReplayKpsChart() {
    if (!analysis || !el.kpsChartCanvas) return;
    const colors = getThemeColors();
    const { labels, secondsMs, leftKps, rightKps } = analysis.timeline;

    if (typeof window.Chart !== 'function') return;

    if (kpsChartInstance) {
      kpsChartInstance.destroy();
      kpsChartInstance = null;
    }

    const ctx = el.kpsChartCanvas.getContext('2d');
    kpsChartInstance = new window.Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Tangan Kiri (KPS)',
            data: leftKps,
            borderColor: colors.left,
            backgroundColor: hexToRgba(colors.left, 0.14),
            borderWidth: 2,
            pointRadius: 0,
            pointHoverRadius: 4.5,
            tension: 0.28,
            fill: true,
          },
          {
            label: 'Tangan Kanan (KPS)',
            data: rightKps,
            borderColor: colors.right,
            backgroundColor: hexToRgba(colors.right, 0.14),
            borderWidth: 2,
            pointRadius: 0,
            pointHoverRadius: 4.5,
            tension: 0.28,
            fill: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 180 },
        interaction: { mode: 'index', intersect: false },
        onClick(event, elements, chart) {
          let idx = -1;
          if (elements && elements.length > 0) {
            idx = elements[0].index;
          } else if (chart && chart.scales && chart.scales.x) {
            const xVal = chart.scales.x.getValueForPixel(event.x);
            if (Number.isFinite(xVal)) {
              idx = Math.max(0, Math.min(secondsMs.length - 1, Math.round(xVal)));
            }
          }
          if (idx >= 0 && idx < secondsMs.length) {
            seekTo(secondsMs[idx]);
          }
        },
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
              title(items) {
                return items.length ? `Waktu ${items[0].label} (klik untuk lompat)` : '';
              },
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
              maxTicksLimit: 12,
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
              font: { family: "'Plus Jakarta Sans', sans-serif", size: 11, weight: '600' },
            },
          },
        },
      },
    });
  }

  /* ========================================================================
     File Upload & Drag-Drop Handlers (.osr & .osu / .osz)
     ======================================================================== */
  async function handleOsrSelected(file) {
    if (!file) return;
    clearError();
    el.osrFileStatus.textContent = `Membaca & dekompresi ${file.name}...`;

    try {
      parsedOsr = await parseOsrFile(file);
      manualKeyOverride = null;
      visualModEnabled = false;
      lastFocusRankKey = '';
      el.osrDropzone.classList.add('loaded');
      el.osrFileStatus.textContent = `✓ ${parsedOsr.fileName} (${parsedOsr.playerName} · ${parsedOsr.rawKeyCount}K)`;

      // Re-run auto-match if an .osz archive was already uploaded earlier
      if (oszContext && oszContext.difficulties.length > 0) {
        const best = pickBestOszDifficultyIndex();
        await activateOszDifficulty(best.index, best.matchType, true);
      } else {
        renderAllReplayViews(true);
      }
    } catch (err) {
      parsedOsr = null;
      el.osrDropzone.classList.remove('loaded');
      el.osrFileStatus.textContent = 'Drag & drop atau klik untuk pilih file .osr (osu!mania)';
      showError(err.message || 'Gagal membaca file .osr.');
      renderAllReplayViews(true);
    }
  }

  async function handleBeatmapFileSelected(file) {
    if (!file) return;
    clearError();
    const lower = file.name.toLowerCase();

    if (lower.endsWith('.osz')) {
      el.osuFileStatus.textContent = `Mengekstrak arsip ${file.name}...`;
      try {
        oszContext = await parseOszArchive(file);
        const best = pickBestOszDifficultyIndex();
        el.osuDropzone.classList.add('loaded');
        const chosen = oszContext.difficulties[best.index];
        const matchLabel = best.matchType === 'md5' ? ' · MD5 Match!' : '';
        el.osuFileStatus.textContent = `✓ ${oszContext.fileName} (${oszContext.difficulties.length} diff${matchLabel})`;
        await activateOszDifficulty(best.index, best.matchType, false);
        if (!parsedOsr && chosen) {
          el.osuFileStatus.textContent = `✓ ${chosen.osuData.title} (${oszContext.difficulties.length} diff) — sekarang upload file .osr`;
        }
      } catch (err) {
        oszContext = null;
        selectedDiffIndex = -1;
        matchedDiffIndex = -1;
        diffMatchType = '';
        parsedOsu = null;
        revokeMediaAssets();
        el.osuDropzone.classList.remove('loaded');
        el.osuFileStatus.textContent =
          'Upload .osu atau .osz (otomatis ekstrak diff, lagu audio & background)';
        showError(err.message || 'Gagal mengekstrak file .osz.');
        if (parsedOsr) renderAllReplayViews(false);
      }
      return;
    }

    // Standalone .osu file
    el.osuFileStatus.textContent = `Memproses ${file.name}...`;
    try {
      oszContext = null;
      selectedDiffIndex = -1;
      matchedDiffIndex = -1;
      diffMatchType = '';
      revokeMediaAssets();
      parsedOsu = await parseSingleOsuFile(file);
      el.osuDropzone.classList.add('loaded');
      el.osuFileStatus.textContent = `✓ ${parsedOsu.title} [${parsedOsu.version || `${parsedOsu.keyCount}K`}] (${parsedOsu.rawHitObjects.length} notes)`;
      if (parsedOsr) renderAllReplayViews(false);
    } catch (err) {
      parsedOsu = null;
      el.osuDropzone.classList.remove('loaded');
      el.osuFileStatus.textContent =
        'Upload .osu atau .osz (otomatis ekstrak diff, lagu audio & background)';
      showError(err.message || 'Gagal membaca file .osu.');
      if (parsedOsr) renderAllReplayViews(false);
    }
  }

  function clearFiles() {
    exitFocusMode();
    pausePlayback();
    revokeMediaAssets();
    rosuCalcGen += 1;
    freeRosuContext();
    hideSrAndPpUi();
    parsedOsr = null;
    parsedOsu = null;
    oszContext = null;
    selectedDiffIndex = -1;
    matchedDiffIndex = -1;
    diffMatchType = '';
    analysis = null;
    manualKeyOverride = null;

    el.osrFileInput.value = '';
    el.osuFileInput.value = '';
    el.osrDropzone.classList.remove('loaded');
    el.osuDropzone.classList.remove('loaded');
    el.osrFileStatus.textContent = 'Drag & drop atau klik untuk pilih file .osr (osu!mania)';
    el.osuFileStatus.textContent =
      'Upload .osu atau .osz (otomatis ekstrak diff, lagu audio & background)';
    el.diffRow.classList.add('hidden');
    el.diffRow.classList.remove('is-mismatch');
    if (el.diffMismatchBanner) el.diffMismatchBanner.classList.add('hidden');
    if (el.missJumpPanel) el.missJumpPanel.classList.add('hidden');
    if (el.scatterPanel) el.scatterPanel.classList.add('hidden');
    if (el.scrubberMarks) el.scrubberMarks.innerHTML = '';
    if (el.focusScrubberMarks) el.focusScrubberMarks.innerHTML = '';
    el.patternPanel.classList.add('hidden');
    el.odSimPanel.classList.add('hidden');
    clearError();
    el.workspace.classList.add('hidden');
    el.clearBtn.classList.add('hidden');
  }

  function setupDropzone(zoneEl, inputEl, allowedExts, onFile) {
    zoneEl.addEventListener('click', () => inputEl.click());
    zoneEl.addEventListener('keydown', (e) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        inputEl.click();
      }
    });

    inputEl.addEventListener('change', () => {
      if (inputEl.files && inputEl.files[0]) {
        onFile(inputEl.files[0]);
      }
    });

    const prevent = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };

    ['dragenter', 'dragover'].forEach((ev) => {
      zoneEl.addEventListener(ev, (e) => {
        prevent(e);
        zoneEl.classList.add('drag-over');
      });
    });

    ['dragleave', 'drop'].forEach((ev) => {
      zoneEl.addEventListener(ev, (e) => {
        prevent(e);
        zoneEl.classList.remove('drag-over');
      });
    });

    zoneEl.addEventListener('drop', (e) => {
      const files = e.dataTransfer && e.dataTransfer.files;
      if (!files || !files.length) return;
      const file = files[0];
      const lower = file.name.toLowerCase();
      if (!allowedExts.some((ext) => lower.endsWith(ext))) {
        showError(`Format file tidak cocok — dropzone ini menerima ${allowedExts.join(' / ')}.`);
        return;
      }
      onFile(file);
    });
  }

  /* ========================================================================
     DaVinci-Style Vertical Canvas Resize Handle
     ======================================================================== */
  function setupVerticalResizeHandle() {
    const handle = el.resizeHandle;
    if (!handle) return;

    let dragging = false;
    let startY = 0;
    let startHeight = prefs.canvasHeight;

    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      dragging = true;
      startY = e.clientY;
      startHeight = el.canvasBox.getBoundingClientRect().height || prefs.canvasHeight;
      handle.classList.add('dragging');
      handle.setPointerCapture(e.pointerId);
    });

    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const deltaY = e.clientY - startY;
      applyCanvasHeight(startHeight + deltaY);
      drawReplayCanvas();
    });

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      handle.classList.remove('dragging');
      if (handle.hasPointerCapture && handle.hasPointerCapture(e.pointerId)) {
        handle.releasePointerCapture(e.pointerId);
      }
      saveReplayPrefs();
      drawReplayCanvas();
    };

    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);
  }

  function setupJumpListResizeHandle() {
    const handle = el.missJumpResizeHandle;
    const box = el.missJumpScrollBox;
    if (!handle || !box) return;

    let dragging = false;
    let startY = 0;
    let startHeight = prefs.jumpListHeight;

    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      dragging = true;
      startY = e.clientY;
      startHeight = box.getBoundingClientRect().height || prefs.jumpListHeight;
      handle.classList.add('dragging');
      handle.setPointerCapture(e.pointerId);
    });

    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      applyJumpListHeight(startHeight + (e.clientY - startY));
    });

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      handle.classList.remove('dragging');
      if (handle.hasPointerCapture && handle.hasPointerCapture(e.pointerId)) {
        handle.releasePointerCapture(e.pointerId);
      }
      saveReplayPrefs();
    };

    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);
  }

  /* ========================================================================
     Editor-Style Hand Tool (Mouse 3 Middle-Click Drag) & Wheel Micro-Scrubbing
     ======================================================================== */
  function setupCanvasEditorScrubbing() {
    const canvas = el.canvas;
    if (!canvas) return;

    let handDragging = false;
    let dragStartY = 0;
    let dragStartTimeMs = 0;
    let dragPxPerMs = 1.0;

    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 1 || !analysis) return;
      e.preventDefault(); // Prevent browser middle-click auto-scroll circle
      if (isPlaying) pausePlayback();
      handDragging = true;
      dragStartY = e.clientY;
      dragStartTimeMs = playbackTimeMs;
      dragPxPerMs = Math.max(0.15, lastReplayPxPerMs || 1.0);
      canvas.classList.add('is-grabbing');
      document.body.classList.add('canvas-hand-dragging');
      pokeFocusActivity();
    });

    // Prevent middle-click auxclick default action
    canvas.addEventListener('auxclick', (e) => {
      if (e.button === 1) e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
      if (!handDragging || !analysis) return;
      const deltaY = e.clientY - dragStartY;
      // Downscroll: drag down (+deltaY) = backward (-ms), drag up (-deltaY) = forward (+ms); reversed on Upscroll
      const dirSign = prefs.scrollDir === 'down' ? -1 : 1;
      const dtMs = (dirSign * deltaY) / dragPxPerMs;
      seekTo(dragStartTimeMs + dtMs);
      pokeFocusActivity();
    });

    const stopHandDrag = () => {
      if (!handDragging) return;
      handDragging = false;
      canvas.classList.remove('is-grabbing');
      document.body.classList.remove('canvas-hand-dragging');
    };

    window.addEventListener('mouseup', stopHandDrag);
    window.addEventListener('blur', stopHandDrag);

    // Mouse Wheel Micro-Scrubbing over Canvas
    // Focus Mode: Wheel = ±100ms, Shift+Wheel = ±15ms
    // Normal Mode: Shift+Wheel = ±100ms (plain Wheel scrolls page normally)
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!analysis) return;
        if (!isFocusMode && !e.shiftKey) return;
        e.preventDefault();
        if (e.deltaY === 0) return;

        const stepMs = isFocusMode ? (e.shiftKey ? 15 : 100) : 100;
        const dirSign = (prefs.scrollDir === 'down' ? -1 : 1) * Math.sign(e.deltaY);
        seekTo(playbackTimeMs + dirSign * stepMs);
        pokeFocusActivity();
      },
      { passive: false }
    );
  }

  /* ========================================================================
     Keyboard Shortcuts & Event Wiring
     ======================================================================== */
  function handleReplayKeyDown(e) {
    if (!isActiveMode || !analysis) return;

    const modal = document.getElementById('guideModal');
    if (modal && !modal.classList.contains('hidden')) return;

    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' && e.target.type !== 'range') return;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.code === 'Escape' && isFocusMode) {
      e.preventDefault();
      if (isFocusSettingsOpen()) {
        setFocusSettingsOpen(false);
      } else {
        exitFocusMode();
      }
      return;
    }

    if (e.code === 'KeyF') {
      e.preventDefault();
      if (e.repeat) return;
      toggleFocusMode();
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      if (e.repeat) return;
      togglePlayback(true);
      pokeFocusActivity();
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      seekTo(playbackTimeMs - (e.shiftKey ? 50 : 5000));
      pokeFocusActivity();
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      seekTo(playbackTimeMs + (e.shiftKey ? 50 : 5000));
      pokeFocusActivity();
    } else if (e.code === 'Comma') {
      e.preventDefault();
      seekTo(playbackTimeMs - 50);
      pokeFocusActivity();
    } else if (e.code === 'Period') {
      e.preventDefault();
      seekTo(playbackTimeMs + 50);
      pokeFocusActivity();
    }
  }

  function bindReplayEvents() {
    setupDropzone(el.osrDropzone, el.osrFileInput, ['.osr'], handleOsrSelected);
    setupDropzone(el.osuDropzone, el.osuFileInput, ['.osu', '.osz'], handleBeatmapFileSelected);
    setupVerticalResizeHandle();
    setupJumpListResizeHandle();
    setupCanvasEditorScrubbing();

    el.clearBtn.addEventListener('click', () => {
      el.clearBtn.blur();
      clearFiles();
    });

    el.diffSelect.addEventListener('change', async () => {
      const idx = Number(el.diffSelect.value);
      el.diffSelect.blur();
      if (Number.isInteger(idx)) {
        await activateOszDifficulty(idx, 'manual', false);
      }
    });

    if (el.restoreDiffBtn) {
      el.restoreDiffBtn.addEventListener('click', async () => {
        el.restoreDiffBtn.blur();
        if (matchedDiffIndex !== -1) {
          await activateOszDifficulty(matchedDiffIndex, 'md5', false);
        }
      });
    }

    el.scrollDirGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      prefs.scrollDir = btn.dataset.dir === 'up' ? 'up' : 'down';
      saveReplayPrefs();
      el.scrollDirGroup.querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.dir === prefs.scrollDir);
      });
      drawReplayCanvas();
    });

    el.skinGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      const targetSkin = btn.dataset.skin;
      if (targetSkin === 'custom') {
        if (!oskContext) {
          el.oskFileInput.click();
          return;
        }
        prefs.skin = 'custom';
      } else {
        prefs.skin = targetSkin === 'circle' ? 'circle' : 'bar';
      }
      saveReplayPrefs();
      syncOskUi();
      drawReplayCanvas();
    });

    el.uploadOskBtn.addEventListener('click', () => {
      el.uploadOskBtn.blur();
      el.oskFileInput.click();
    });

    el.oskFileInput.addEventListener('change', () => {
      if (el.oskFileInput.files && el.oskFileInput.files[0]) {
        handleOskSelected(el.oskFileInput.files[0]);
      }
    });

    el.clearOskBtn.addEventListener('click', () => {
      el.clearOskBtn.blur();
      clearOskSkin(true);
    });

    const toggleInputsOverlay = () => {
      prefs.showInputs = !prefs.showInputs;
      saveReplayPrefs();
      syncInputToggleUi();
      drawReplayCanvas();
    };

    el.toggleInputBtn.addEventListener('click', () => {
      el.toggleInputBtn.blur();
      toggleInputsOverlay();
    });

    if (el.focusToggleInputBtn) {
      el.focusToggleInputBtn.addEventListener('click', () => {
        el.focusToggleInputBtn.blur();
        toggleInputsOverlay();
      });
    }

    // Visual Mod (HD / FI / FL) mid-replay toggle
    const toggleVisualMod = () => {
      if (!parsedOsr || !parsedOsr.hasVisualMod) return;
      visualModEnabled = !visualModEnabled;
      syncVisualModToggleUi();
      drawReplayCanvas();
    };

    if (el.visualModBtn) {
      el.visualModBtn.addEventListener('click', () => {
        el.visualModBtn.blur();
        toggleVisualMod();
      });
    }

    if (el.focusVisualModBtn) {
      el.focusVisualModBtn.addEventListener('click', () => {
        el.focusVisualModBtn.blur();
        toggleVisualMod();
      });
    }

    // Click directly on Replay Canvas to Play / Pause with YouTube-style center animation
    if (el.canvas) {
      el.canvas.addEventListener('click', () => {
        if (!analysis) return;
        if (isFocusMode && isFocusSettingsOpen()) {
          setFocusSettingsOpen(false);
          return;
        }
        togglePlayback(true);
        pokeFocusActivity();
      });
    }

    if (el.focusBtn) {
      el.focusBtn.addEventListener('click', () => {
        el.focusBtn.blur();
        enterFocusMode();
      });
    }

    if (el.canvasFocusBtn) {
      el.canvasFocusBtn.addEventListener('click', () => {
        el.canvasFocusBtn.blur();
        enterFocusMode();
      });
    }

    if (el.focusSettingsBtn) {
      el.focusSettingsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        el.focusSettingsBtn.blur();
        setFocusSettingsOpen(!isFocusSettingsOpen());
      });
    }

    if (el.focusOverlay) {
      el.focusOverlay.addEventListener('click', (e) => {
        if (isFocusSettingsOpen() && !e.target.closest('.focus-settings-wrap')) {
          setFocusSettingsOpen(false);
        }
      });
    }

    if (el.focusExitTopBtn) {
      el.focusExitTopBtn.addEventListener('click', () => {
        el.focusExitTopBtn.blur();
        exitFocusMode();
      });
    }

    if (el.focusExitBtn) {
      el.focusExitBtn.addEventListener('click', () => {
        el.focusExitBtn.blur();
        exitFocusMode();
      });
    }

    if (el.focusOverlay) {
      el.focusOverlay.addEventListener('mousemove', pokeFocusActivity);
      el.focusOverlay.addEventListener('pointerdown', pokeFocusActivity);
    }

    document.addEventListener('fullscreenchange', () => {
      if (isFocusMode && document.fullscreenElement !== el.focusOverlay) {
        exitFocusMode();
      }
    });

    el.keyOverrideGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      manualKeyOverride = Number(btn.dataset.rkeys);
      renderAllReplayViews(false);
    });

    const handleScrollSpeedChange = (val) => {
      prefs.scrollSpeed = clampNum(val, 1, 40, DEFAULT_OSU_SCROLL_SPEED);
      syncPlayfieldSlidersUi();
      saveReplayPrefs();
      drawReplayCanvas();
    };

    const handleHitPosChange = (val) => {
      prefs.hitPos = clampNum(val, 5, 45, 14);
      syncPlayfieldSlidersUi();
      saveReplayPrefs();
      drawReplayCanvas();
    };

    const handleColWidthChange = (val) => {
      prefs.columnWidth = clampNum(val, 35, MAX_COL_WIDTH, 68);
      syncPlayfieldSlidersUi();
      saveReplayPrefs();
      drawReplayCanvas();
    };

    const handleBgDimChange = (val) => {
      prefs.bgDim = clampNum(val, 0, 100, 80);
      syncPlayfieldSlidersUi();
      saveReplayPrefs();
      syncFocusBgAndDim();
      drawReplayCanvas();
    };

    const handleAudioOffsetChange = (val) => {
      prefs.audioOffset = clampNum(val, -150, 150, 0);
      syncPlayfieldSlidersUi();
      saveReplayPrefs();
      // Apply offset in real-time without restarting playback
      if (replayAudio) {
        const sec = getAudioTargetSec(playbackTimeMs);
        if (!Number.isFinite(replayAudio.duration) || sec < replayAudio.duration) {
          try {
            replayAudio.currentTime = sec;
          } catch {
            // Ignore before metadata loaded
          }
        }
      }
    };

    if (el.audioOffsetSlider) {
      el.audioOffsetSlider.addEventListener('input', () => handleAudioOffsetChange(el.audioOffsetSlider.value));
      el.audioOffsetSlider.addEventListener('change', () => el.audioOffsetSlider.blur());
    }
    if (el.audioOffsetResetBtn) {
      el.audioOffsetResetBtn.addEventListener('click', () => {
        el.audioOffsetResetBtn.blur();
        handleAudioOffsetChange(0);
      });
    }
    if (el.focusAudioOffsetSlider) {
      el.focusAudioOffsetSlider.addEventListener('input', () => handleAudioOffsetChange(el.focusAudioOffsetSlider.value));
      el.focusAudioOffsetSlider.addEventListener('change', () => el.focusAudioOffsetSlider.blur());
    }
    if (el.focusAudioOffsetResetBtn) {
      el.focusAudioOffsetResetBtn.addEventListener('click', () => {
        el.focusAudioOffsetResetBtn.blur();
        handleAudioOffsetChange(0);
      });
    }

    // Miss & Dropped LN Jump-List Interactions
    if (el.missJumpFilterGroup) {
      el.missJumpFilterGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('.seg-btn');
        if (!btn) return;
        btn.blur();
        const nextFilter = btn.dataset.jfilter || 'all';
        if (nextFilter === jumpListFilter) return;
        jumpListFilter = nextFilter;
        jumpListVisibleCount = JUMP_LIST_PAGE_SIZE;
        renderMissJumpList();
      });
    }

    if (el.missJumpList) {
      el.missJumpList.addEventListener('click', (e) => {
        const btn = e.target.closest('.jumplist-item');
        if (!btn || !analysis) return;
        btn.blur();
        const evTime = Number(btn.dataset.jumpTime);
        if (!Number.isFinite(evTime)) return;
        const targetMs = Math.max(minTimeMs, evTime - 2000);
        seekTo(targetMs);
        if (!isPlaying) startPlayback();
        if (!isFocusMode && el.canvasBox) {
          el.canvasBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    }

    if (el.missJumpLoadMoreBtn) {
      el.missJumpLoadMoreBtn.addEventListener('click', () => {
        el.missJumpLoadMoreBtn.blur();
        jumpListVisibleCount += JUMP_LIST_PAGE_SIZE;
        renderMissJumpList();
      });
    }

    // Hit Error Scatter Plot Click-to-Seek
    if (el.scatterCanvas) {
      el.scatterCanvas.addEventListener('click', (e) => {
        if (!analysis || !scatterPlotGeom) return;
        const rect = el.scatterCanvas.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const frac = Math.max(0, Math.min(1, (clickX - scatterPlotGeom.padLeft) / scatterPlotGeom.plotW));
        const targetMs = scatterPlotGeom.firstMs + frac * scatterPlotGeom.spanMs;
        seekTo(targetMs);
      });
    }

    el.scrollSpeedSlider.addEventListener('input', () => handleScrollSpeedChange(el.scrollSpeedSlider.value));
    el.scrollSpeedSlider.addEventListener('change', () => el.scrollSpeedSlider.blur());

    el.hitPosSlider.addEventListener('input', () => handleHitPosChange(el.hitPosSlider.value));
    el.hitPosSlider.addEventListener('change', () => el.hitPosSlider.blur());

    el.colWidthSlider.addEventListener('input', () => handleColWidthChange(el.colWidthSlider.value));
    el.colWidthSlider.addEventListener('change', () => el.colWidthSlider.blur());

    if (el.focusScrollSpeedSlider) {
      el.focusScrollSpeedSlider.addEventListener('input', () => handleScrollSpeedChange(el.focusScrollSpeedSlider.value));
      el.focusScrollSpeedSlider.addEventListener('change', () => el.focusScrollSpeedSlider.blur());
    }
    if (el.focusHitPosSlider) {
      el.focusHitPosSlider.addEventListener('input', () => handleHitPosChange(el.focusHitPosSlider.value));
      el.focusHitPosSlider.addEventListener('change', () => el.focusHitPosSlider.blur());
    }
    if (el.focusColWidthSlider) {
      el.focusColWidthSlider.addEventListener('input', () => handleColWidthChange(el.focusColWidthSlider.value));
      el.focusColWidthSlider.addEventListener('change', () => el.focusColWidthSlider.blur());
    }
    if (el.focusBgDimSlider) {
      el.focusBgDimSlider.addEventListener('input', () => handleBgDimChange(el.focusBgDimSlider.value));
      el.focusBgDimSlider.addEventListener('change', () => el.focusBgDimSlider.blur());
    }

    // OD / Judgement Simulator Listeners (0.1 precision slider <-> numeric input)
    el.odSimSlider.addEventListener('input', () => {
      simMode = 'od';
      simOd = Math.min(10, Math.max(0, Math.round(Number(el.odSimSlider.value) * 10) / 10));
      renderOdSimulator();
    });
    el.odSimSlider.addEventListener('change', () => el.odSimSlider.blur());

    el.odSimNumberInput.addEventListener('input', () => {
      const raw = el.odSimNumberInput.value.trim();
      if (raw === '') return;
      const num = parseFloat(raw);
      if (!Number.isFinite(num)) return;
      simMode = 'od';
      simOd = Math.min(10, Math.max(0, Math.round(num * 10) / 10));
      renderOdSimulator();
    });

    const finalizeOdNumberInput = () => {
      const raw = el.odSimNumberInput.value.trim();
      const num = parseFloat(raw);
      if (Number.isFinite(num)) {
        simMode = 'od';
        simOd = Math.min(10, Math.max(0, Math.round(num * 10) / 10));
      }
      el.odSimNumberInput.value = simMode === 'od' ? simOd.toFixed(1) : '';
      renderOdSimulator();
    };

    el.odSimNumberInput.addEventListener('blur', finalizeOdNumberInput);
    el.odSimNumberInput.addEventListener('keydown', (e) => {
      if (e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        el.odSimNumberInput.blur();
      }
    });

    el.odSimResetBtn.addEventListener('click', () => {
      el.odSimResetBtn.blur();
      resetOdSimulatorToMap(true);
    });

    el.odSimPresetGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      const preset = btn.dataset.preset;
      if (preset === 'od7') {
        simMode = 'od';
        simOd = 7;
      } else if (preset === 'od8') {
        simMode = 'od';
        simOd = 8;
      } else if (preset === 'od9') {
        simMode = 'od';
        simOd = 9;
      } else if (ETTERNA_JUDGES[preset]) {
        simMode = preset;
      }
      renderOdSimulator();
    });

    el.bgDimSlider.addEventListener('input', () => handleBgDimChange(el.bgDimSlider.value));
    el.bgDimSlider.addEventListener('change', () => el.bgDimSlider.blur());

    // Audio Volume & Mute (Normal + Focus Mode synced)
    const toggleAudioMute = () => {
      prefs.audioMuted = !prefs.audioMuted;
      saveReplayPrefs();
      syncAudioControlsUi();
    };

    const handleVolumeInput = (val) => {
      prefs.audioVolume = clampNum(val, 0, 100, 50);
      if (prefs.audioVolume > 0 && prefs.audioMuted) {
        prefs.audioMuted = false;
      }
      saveReplayPrefs();
      syncAudioControlsUi();
    };

    el.audioMuteBtn.addEventListener('click', () => {
      el.audioMuteBtn.blur();
      toggleAudioMute();
    });

    if (el.focusAudioMuteBtn) {
      el.focusAudioMuteBtn.addEventListener('click', () => {
        el.focusAudioMuteBtn.blur();
        toggleAudioMute();
      });
    }

    el.volumeSlider.addEventListener('input', () => handleVolumeInput(el.volumeSlider.value));
    el.volumeSlider.addEventListener('change', () => el.volumeSlider.blur());

    if (el.focusVolumeSlider) {
      el.focusVolumeSlider.addEventListener('input', () => handleVolumeInput(el.focusVolumeSlider.value));
      el.focusVolumeSlider.addEventListener('change', () => el.focusVolumeSlider.blur());
    }

    el.playBtn.addEventListener('click', () => {
      el.playBtn.blur();
      togglePlayback();
    });

    if (el.focusPlayBtn) {
      el.focusPlayBtn.addEventListener('click', () => {
        el.focusPlayBtn.blur();
        togglePlayback();
      });
    }

    el.backBtn.addEventListener('click', () => {
      el.backBtn.blur();
      seekTo(playbackTimeMs - 5000);
    });

    if (el.focusBackBtn) {
      el.focusBackBtn.addEventListener('click', () => {
        el.focusBackBtn.blur();
        seekTo(playbackTimeMs - 5000);
      });
    }

    el.fwdBtn.addEventListener('click', () => {
      el.fwdBtn.blur();
      seekTo(playbackTimeMs + 5000);
    });

    if (el.focusFwdBtn) {
      el.focusFwdBtn.addEventListener('click', () => {
        el.focusFwdBtn.blur();
        seekTo(playbackTimeMs + 5000);
      });
    }

    el.scrubber.addEventListener('input', () => {
      seekTo(Number(el.scrubber.value));
    });
    el.scrubber.addEventListener('change', () => el.scrubber.blur());

    if (el.focusScrubber) {
      el.focusScrubber.addEventListener('input', () => {
        seekTo(Number(el.focusScrubber.value));
        pokeFocusActivity();
      });
      el.focusScrubber.addEventListener('change', () => el.focusScrubber.blur());
    }

    const applyPlaybackSpeed = (rateVal) => {
      playbackRate = Number(rateVal) || 1.0;
      el.speedGroup.querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.rate) === playbackRate);
      });
      if (el.focusSpeedGroup) {
        el.focusSpeedGroup.querySelectorAll('.seg-btn').forEach((b) => {
          b.classList.toggle('active', Number(b.dataset.rate) === playbackRate);
        });
      }
      if (replayAudio) {
        applyAudioPitchSetting(replayAudio);
        try {
          replayAudio.playbackRate = getEffectiveRate();
        } catch {
          // Ignore unsupported rate
        }
      }
      drawReplayCanvas();
    };

    el.speedGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      applyPlaybackSpeed(btn.dataset.rate);
    });

    if (el.focusSpeedGroup) {
      el.focusSpeedGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('.seg-btn');
        if (!btn) return;
        btn.blur();
        applyPlaybackSpeed(btn.dataset.rate);
      });
    }

    el.peakJumpBadge.addEventListener('click', () => {
      if (!analysis) return;
      seekTo(analysis.peakTimeMs);
    });

    window.addEventListener('keydown', handleReplayKeyDown);
    window.addEventListener('resize', () => {
      if (isActiveMode && analysis) {
        drawReplayCanvas();
        if (isFocusMode) {
          drawFocusHitErrorBar(playbackTimeMs);
        } else if (analysis.hasOsu) {
          drawHitErrorScatterPlot();
        }
      }
    });
  }

  /* ========================================================================
     Public Bridge for app.js
     ======================================================================== */
  window.PengukuranReplay = {
    init(options = {}) {
      if (typeof options.getCenterAssign === 'function') {
        getCenterAssignFn = options.getCenterAssign;
      }
      applyCanvasHeight(prefs.canvasHeight);
      applyJumpListHeight(prefs.jumpListHeight);
      syncAudioControlsUi();
      bindReplayEvents();
    },
    setActive(active) {
      isActiveMode = Boolean(active);
      if (!isActiveMode) {
        exitFocusMode();
        pausePlayback();
      } else if (analysis) {
        requestAnimationFrame(() => {
          drawReplayCanvas();
          if (analysis.hasOsu) drawHitErrorScatterPlot();
        });
      }
    },
    onCenterAssignChanged() {
      if (parsedOsr) {
        renderAllReplayViews(false);
      }
    },
    onChartExpanded() {
      if (kpsChartInstance) {
        kpsChartInstance.resize();
      }
    },
    onScatterExpanded() {
      if (analysis && analysis.hasOsu) {
        drawHitErrorScatterPlot();
      }
    },
  };
})();
