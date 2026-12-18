(() => {
  'use strict';

  /* ========================================================================
     Constants
     ======================================================================== */
  const REPLAY_STORAGE_KEY = 'pelab_pengukuran_replay_prefs_v1';
  const HIT_MATCH_WINDOW_MS = 180;
  const LN_DROPPED_THRESHOLD_MS = -100;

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
    [16384, 'PF'],
    [32768, '4K'],
    [65536, '5K'],
    [131072, '6K'],
    [262144, '7K'],
    [524288, '8K'],
    [1048576, 'FI'],
    [2097152, 'RD'],
    [536870912, 'SV2'],
    [1073741824, 'MR'],
  ];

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

  let parsedOsr = null;   // { fileName, playerName, score, maxCombo, mods, modList, n300, nGeki, nKatu, n100, n50, nMiss, frames, rawKeyCount }
  let parsedOsu = null;   // { fileName, title, artist, version, creator, keyCount, od, rawHitObjects }
  let activeKeyCount = 4;
  let manualKeyOverride = null;

  let analysis = null;    // Computed replay inputs, matched notes, stats, KPS timeline

  // Playback state
  let isPlaying = false;
  let playbackTimeMs = 0; // Current song time (ms)
  let minTimeMs = 0;
  let maxTimeMs = 0;
  let playbackRate = 1.0;
  let lastFrameWallMs = 0;
  let playbackRafId = null;

  let kpsChartInstance = null;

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
    titleHeading: document.getElementById('replayTitleHeading'),
    metaSubtitle: document.getElementById('replayMetaSubtitle'),
    modsBadge: document.getElementById('replayModsBadge'),
    keysBadge: document.getElementById('replayKeysBadge'),
    osuBadge: document.getElementById('replayOsuBadge'),

    scrollDirGroup: document.getElementById('replayScrollDirGroup'),
    keyOverrideWrap: document.getElementById('replayKeyOverrideWrap'),
    keyOverrideGroup: document.getElementById('replayKeyOverrideGroup'),
    scrollSpeedSlider: document.getElementById('replayScrollSpeedSlider'),
    scrollSpeedVal: document.getElementById('replayScrollSpeedVal'),

    canvas: document.getElementById('replayCanvas'),
    legendCenter: document.getElementById('replayLegendCenter'),
    legendOsu: document.getElementById('replayLegendOsu'),

    backBtn: document.getElementById('replayBackBtn'),
    playBtn: document.getElementById('replayPlayBtn'),
    playBtnLabel: document.getElementById('replayPlayBtnLabel'),
    fwdBtn: document.getElementById('replayFwdBtn'),
    timeCurrent: document.getElementById('replayTimeCurrent'),
    scrubber: document.getElementById('replayScrubber'),
    timeTotal: document.getElementById('replayTimeTotal'),
    speedGroup: document.getElementById('replaySpeedGroup'),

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
    breakdownSub: document.getElementById('repBreakdownSub'),
    perKeyGrid: document.getElementById('replayPerKeyGrid'),
  };

  /* ========================================================================
     Preferences Persistence
     ======================================================================== */
  function loadReplayPrefs() {
    const fallback = { scrollDir: 'down', scrollSpeed: 560 };
    try {
      const raw = localStorage.getItem(REPLAY_STORAGE_KEY);
      if (!raw) return fallback;
      const p = JSON.parse(raw);
      return {
        scrollDir: p.scrollDir === 'up' ? 'up' : 'down',
        scrollSpeed: Number.isFinite(Number(p.scrollSpeed))
          ? Math.min(1100, Math.max(250, Math.round(Number(p.scrollSpeed))))
          : fallback.scrollSpeed,
      };
    } catch {
      return fallback;
    }
  }

  function saveReplayPrefs() {
    try {
      localStorage.setItem(REPLAY_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage errors
    }
  }

  /* ========================================================================
     Binary .osr Parser + LZMA Decompression (100% Client-Side)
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

    return { readByte, readUInt16, readUInt32, skip, readOsuString, readBytes };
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
      if ((modsMask & bit) !== 0) {
        names.push(label);
      }
    }
    // NC implies DT, PF implies SD — keep clean display
    const cleaned = names.filter((m) => {
      if (m === 'DT' && names.includes('NC')) return false;
      if (m === 'SD' && names.includes('PF')) return false;
      return true;
    });
    return cleaned.length ? cleaned : ['NoMod'];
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
    const beatmapMd5 = r.readOsuString();
    const playerName = r.readOsuString() || 'Unknown Player';
    const replayMd5 = r.readOsuString();

    const n300 = r.readUInt16();
    const n100 = r.readUInt16();
    const n50 = r.readUInt16();
    const nGeki = r.readUInt16(); // MAX / 300g
    const nKatu = r.readUInt16(); // 200
    const nMiss = r.readUInt16();

    const score = r.readUInt32();
    const maxCombo = r.readUInt16();
    const perfect = r.readByte() === 1;
    const mods = r.readUInt32();
    /* lifebar */ r.readOsuString();
    /* timestamp (int64 Windows ticks) */ r.skip(8);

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

    // Detect highest key bit used in the stream
    let highestBit = -1;
    for (let i = 0; i < frames.length; i++) {
      const m = frames[i].mask;
      if (m <= 0) continue;
      for (let b = 0; b < 10; b++) {
        if ((m & (1 << b)) !== 0 && b > highestBit) {
          highestBit = b;
        }
      }
    }

    const modKeys = detectKeyCountFromMods(mods);
    const bitKeys = highestBit >= 0 ? Math.min(8, Math.max(4, highestBit + 1)) : 4;
    const rawKeyCount = modKeys || bitKeys;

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
      modList: decodeMods(mods),
      isMirror: (mods & 1073741824) !== 0,
      isDt: (mods & 64) !== 0 || (mods & 512) !== 0,
      isHt: (mods & 256) !== 0,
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

      // Skip osu! RNG seed trailer frame (-12345|0|0|seed)
      if (w === -12345) continue;

      currentTime += w;

      // Skip osu! stable initial cursor sentinel frame (0|256|-500|0)
      if (i < 3 && (y === -500 || (w === 0 && x === 256 && y < 0))) {
        continue;
      }

      const mask = x > 0 ? x : 0;
      frames.push({ time: currentTime, mask });
    }

    return frames;
  }

  /* ========================================================================
     Beatmap .osu Parser (Optional Overlay & Error Analysis)
     ======================================================================== */
  async function parseOsuFile(file) {
    const text = await file.text();
    const lines = text.split(/\r?\n/);

    let section = '';
    const meta = { title: '', artist: '', version: '', creator: '' };
    let circleSize = 4;
    let od = 8;
    const rawHitObjects = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('//')) continue;

      if (line.startsWith('[') && line.endsWith(']')) {
        section = line.slice(1, -1);
        continue;
      }

      if (section === 'Metadata') {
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
      throw new Error('Tidak ditemukan [HitObjects] valid pada file .osu ini.');
    }

    const keyCount = Math.min(8, Math.max(4, circleSize));
    return {
      fileName: file.name,
      title: meta.title || file.name.replace(/\.osu$/i, ''),
      artist: meta.artist,
      version: meta.version,
      creator: meta.creator,
      keyCount,
      od,
      rawHitObjects,
    };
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

    // Close any keys still held at end of stream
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
        if (isMirror) {
          lane = keyCount - 1 - lane;
        }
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

    // Group indices per lane for O(N) greedy matching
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

    // Song time bounds
    const allStartTimes = inputs.map((i) => i.startTime);
    const allEndTimes = inputs.map((i) => i.endTime);
    if (notes && notes.length) {
      allStartTimes.push(notes[0].time);
      allEndTimes.push(notes[notes.length - 1].endTime);
    }

    const firstMs = allStartTimes.length ? Math.max(0, Math.min(...allStartTimes)) : 0;
    const lastMs = allEndTimes.length ? Math.max(...allEndTimes) : 1000;

    // Rate multiplier for real-world KPS display if DT / HT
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

    // Build 1-second KPS timeline buckets across the map (for clickable chart & peak KPS)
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

    // Scale bucket counts by timeRate so DT/HT shows real-world KPS while labels keep song time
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

    // Optional .osu matching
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

    return {
      keyCount: activeKeyCount,
      inputs,
      notes,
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
        desc: `Balance ${leftPct.toFixed(1)}% L / ${rightPct.toFixed(1)}% R. Masukkan file .osu opsional untuk melihat Hit Error, LN Release Error, dan UR per tangan.`,
      };
    }

    const dominant = leftPct > rightPct ? 'Tangan Kiri' : 'Tangan Kanan';
    return {
      tone: leftPct > rightPct ? 'left' : 'right',
      badge: 'Dominansi Terdeteksi',
      title: `${dominant} memproses beban tap lebih banyak (${leftPct.toFixed(1)}% L / ${rightPct.toFixed(1)}% R)`,
      desc: `Avg Hold ${leftAvgHold !== null ? leftAvgHold.toFixed(1) : '—'}ms L vs ${rightAvgHold !== null ? rightAvgHold.toFixed(1) : '—'}ms R. Tambahkan file .osu untuk analisis Hit Error & UR.`,
    };
  }

  /* ========================================================================
     Interactive Replay Viewer Canvas (Downscroll / Upscroll + Overlay)
     ======================================================================== */
  function getThemeColors() {
    const s = getComputedStyle(document.documentElement);
    return {
      left: s.getPropertyValue('--left-color').trim() || '#06b6d4',
      right: s.getPropertyValue('--right-color').trim() || '#a855f7',
      center: s.getPropertyValue('--center-color').trim() || '#f59e0b',
      ok: s.getPropertyValue('--ok-color').trim() || '#10b981',
      warn: s.getPropertyValue('--warn-color').trim() || '#f59e0b',
      danger: s.getPropertyValue('--danger-color').trim() || '#ef4444',
      grid: s.getPropertyValue('--chart-grid').trim() || 'rgba(148,163,184,0.12)',
      tick: s.getPropertyValue('--chart-tick').trim() || '#94a3b8',
      text: s.getPropertyValue('--text').trim() || '#eef2f7',
      surface: s.getPropertyValue('--surface').trim() || '#121620',
      stageBg: s.getPropertyValue('--stage-bg').trim() || '#0a0d14',
      judgmentLine: s.getPropertyValue('--judgment-line').trim() || 'rgba(238,242,247,0.55)',
      isLight: document.documentElement.getAttribute('data-theme') === 'light',
    };
  }

  function getHandColor(hand, colors) {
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

  function drawReplayCanvas() {
    if (!analysis || !el.canvas) return;
    const canvas = el.canvas;
    const parent = canvas.parentElement;
    if (!parent) return;

    const width = parent.clientWidth || 640;
    const height = parent.clientHeight || 340;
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
    const keyCount = analysis.keyCount;
    const isDown = prefs.scrollDir === 'down';
    const scrollPx = prefs.scrollSpeed;

    // Centered playfield columns
    const maxLaneW = 74;
    const laneGap = 6;
    const laneW = Math.min(maxLaneW, Math.floor((width - 40 - laneGap * (keyCount - 1)) / keyCount));
    const totalW = laneW * keyCount + laneGap * (keyCount - 1);
    const startX = Math.floor((width - totalW) / 2);

    const judgmentY = isDown ? height - 42 : 42;
    const timeToY = (targetMs) => {
      const dtSec = (targetMs - playbackTimeMs) / 1000;
      return isDown ? judgmentY - dtSec * scrollPx : judgmentY + dtSec * scrollPx;
    };

    // Visible time range
    const aheadPx = isDown ? judgmentY + 40 : height - judgmentY + 40;
    const behindPx = isDown ? height - judgmentY + 40 : judgmentY + 40;
    const aheadMs = (aheadPx / scrollPx) * 1000 + 250;
    const behindMs = (behindPx / scrollPx) * 1000 + 250;
    const windowMinMs = playbackTimeMs - behindMs;
    const windowMaxMs = playbackTimeMs + aheadMs;

    // Determine currently held lanes at playbackTimeMs
    const currentlyPressed = new Uint8Array(keyCount);
    const inpCheckStart = Math.max(0, findFirstIndex(analysis.inputs, 'startTime', playbackTimeMs - 5000));
    for (let i = inpCheckStart; i < analysis.inputs.length; i++) {
      const inp = analysis.inputs[i];
      if (inp.startTime > playbackTimeMs) break;
      if (inp.endTime >= playbackTimeMs) {
        currentlyPressed[inp.lane] = 1;
      }
    }

    // 1. Lane Backgrounds & Receptor Columns
    for (let lane = 0; lane < keyCount; lane++) {
      const lx = startX + lane * (laneW + laneGap);
      const hand = getHandForLane(lane, keyCount);
      const colColor = getHandColor(hand, colors);
      const active = currentlyPressed[lane] === 1;

      ctx.fillStyle = active ? hexToRgba(colColor, 0.13) : hexToRgba(colors.tick, 0.035);
      ctx.fillRect(lx, 0, laneW, height);

      ctx.strokeStyle = colors.grid;
      ctx.lineWidth = 1;
      ctx.strokeRect(lx + 0.5, 0, laneW - 1, height);
    }

    // 2. Judgment Line & Receptors
    ctx.strokeStyle = colors.judgmentLine;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(startX - 4, judgmentY);
    ctx.lineTo(startX + totalW + 4, judgmentY);
    ctx.stroke();

    for (let lane = 0; lane < keyCount; lane++) {
      const lx = startX + lane * (laneW + laneGap);
      const hand = getHandForLane(lane, keyCount);
      const colColor = getHandColor(hand, colors);
      const active = currentlyPressed[lane] === 1;

      drawRoundedRect(ctx, lx + 4, judgmentY - 7, laneW - 8, 14, 4);
      ctx.fillStyle = active ? hexToRgba(colColor, 0.85) : hexToRgba(colColor, 0.14);
      ctx.fill();
      ctx.strokeStyle = active ? '#ffffff' : hexToRgba(colColor, 0.65);
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Lane label near edge
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = colors.tick;
      const labelY = isDown ? height - 12 : 16;
      ctx.fillText(`K${lane + 1}`, lx + laneW / 2, labelY);
    }

    // 3. Layer 1: Original Beatmap Notes & LNs (from .osu, if provided)
    if (analysis.notes && analysis.notes.length > 0) {
      const noteFill = colors.isLight ? 'rgba(71, 85, 105, 0.28)' : 'rgba(226, 232, 240, 0.32)';
      const noteStroke = colors.isLight ? 'rgba(15, 23, 42, 0.65)' : 'rgba(226, 232, 240, 0.82)';
      const bodyFill = colors.isLight ? 'rgba(71, 85, 105, 0.16)' : 'rgba(203, 213, 225, 0.18)';

      const startIdx = Math.max(0, findFirstIndex(analysis.notes, 'time', windowMinMs - 8000));
      for (let i = startIdx; i < analysis.notes.length; i++) {
        const n = analysis.notes[i];
        if (n.time > windowMaxMs) break;
        if (n.endTime < windowMinMs) continue;

        const lx = startX + n.lane * (laneW + laneGap);
        const yHead = timeToY(n.time);
        const nx = lx + 4;
        const nw = laneW - 8;

        if (n.isLn) {
          const yTail = timeToY(n.endTime);
          const topY = Math.min(yHead, yTail);
          const botY = Math.max(yHead, yTail);
          const bodyX = nx + 5;
          const bodyW = Math.max(6, nw - 10);

          // Beatmap LN body
          ctx.fillStyle = bodyFill;
          ctx.fillRect(bodyX, topY, bodyW, Math.max(2, botY - topY));
          ctx.strokeStyle = noteStroke;
          ctx.lineWidth = 1;
          ctx.strokeRect(bodyX + 0.5, topY, bodyW - 1, Math.max(2, botY - topY));

          // Beatmap LN tail marker
          ctx.fillStyle = noteStroke;
          ctx.fillRect(bodyX - 1, yTail - 2, bodyW + 2, 4);
        }

        // Beatmap note head
        drawRoundedRect(ctx, nx, yHead - 5, nw, 10, 3);
        ctx.fillStyle = noteFill;
        ctx.fill();
        ctx.strokeStyle = noteStroke;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }

    // 4. Layer 2: Actual Player Inputs (from .osr, Cyan Left / Purple Right semi-transparent + crisp border)
    const inputStartIdx = Math.max(0, findFirstIndex(analysis.inputs, 'startTime', windowMinMs - 8000));
    for (let i = inputStartIdx; i < analysis.inputs.length; i++) {
      const inp = analysis.inputs[i];
      if (inp.startTime > windowMaxMs) break;
      if (inp.endTime < windowMinMs) continue;

      const lx = startX + inp.lane * (laneW + laneGap);
      const yPress = timeToY(inp.startTime);
      const yRel = timeToY(inp.endTime);

      const topY = Math.min(yPress, yRel);
      const botY = Math.max(yPress, yRel);
      const barH = Math.max(7, botY - topY);

      const colColor = getHandColor(inp.hand, colors);
      const px = lx + 7;
      const pw = Math.max(10, laneW - 14);

      drawRoundedRect(ctx, px, topY, pw, barH, 4);
      ctx.fillStyle = hexToRgba(colColor, 0.44);
      ctx.fill();
      ctx.strokeStyle = inp.droppedLn ? colors.danger : colColor;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Sharp press-start cap so early/late alignment against beatmap head is crystal clear
      ctx.fillStyle = colColor;
      ctx.fillRect(px + 1, yPress - 2, pw - 2, 4);

      // Show tiny hit error badge right near judgment line when .osu is matched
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
        const textY = isDown ? judgmentY - 16 : judgmentY + 24;
        ctx.fillText(errText, lx + laneW / 2, textY);
      }
    }

    // Edge fade mask on incoming side
    const fadeH = 26;
    const fadeGrad = isDown
      ? ctx.createLinearGradient(0, 0, 0, fadeH)
      : ctx.createLinearGradient(0, height, 0, height - fadeH);
    fadeGrad.addColorStop(0, colors.stageBg);
    fadeGrad.addColorStop(1, hexToRgba(colors.stageBg, 0));
    ctx.fillStyle = fadeGrad;
    ctx.fillRect(0, isDown ? 0 : height - fadeH, width, fadeH);

    // Current time overlay pill in top-right corner of canvas
    ctx.fillStyle = colors.tick;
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
     Playback Loop & Transport Controls
     ======================================================================== */
  function startPlayback() {
    if (!analysis) return;
    if (playbackTimeMs >= maxTimeMs) {
      playbackTimeMs = minTimeMs;
    }
    isPlaying = true;
    lastFrameWallMs = performance.now();
    el.playBtnLabel.textContent = 'Pause';
    playbackRafId = requestAnimationFrame(playbackTick);
  }

  function pausePlayback() {
    isPlaying = false;
    el.playBtnLabel.textContent = 'Play';
    if (playbackRafId !== null) {
      cancelAnimationFrame(playbackRafId);
      playbackRafId = null;
    }
    drawReplayCanvas();
  }

  function togglePlayback() {
    if (!analysis) return;
    if (isPlaying) pausePlayback();
    else startPlayback();
  }

  function playbackTick(now) {
    if (!isPlaying || !analysis) return;

    const dtWall = Math.max(0, Math.min(100, now - lastFrameWallMs));
    lastFrameWallMs = now;

    // Respect DT/HT base speed multiplied by user slow-motion selector
    const modRate = parsedOsr && parsedOsr.isDt ? 1.5 : parsedOsr && parsedOsr.isHt ? 0.75 : 1.0;
    playbackTimeMs += dtWall * playbackRate * modRate;

    if (playbackTimeMs >= maxTimeMs) {
      playbackTimeMs = maxTimeMs;
      syncScrubberUi();
      pausePlayback();
      return;
    }

    syncScrubberUi();
    drawReplayCanvas();
    playbackRafId = requestAnimationFrame(playbackTick);
  }

  function seekTo(ms) {
    if (!analysis) return;
    playbackTimeMs = Math.min(maxTimeMs, Math.max(minTimeMs, ms));
    syncScrubberUi();
    drawReplayCanvas();
  }

  function syncScrubberUi() {
    el.scrubber.value = String(Math.round(playbackTimeMs));
    el.timeCurrent.textContent = formatClock(playbackTimeMs, true);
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

    // Time bounds
    minTimeMs = Math.max(0, analysis.firstMs - 600);
    maxTimeMs = analysis.lastMs + 600;
    el.scrubber.min = String(Math.round(minTimeMs));
    el.scrubber.max = String(Math.round(maxTimeMs));
    el.timeTotal.textContent = formatClock(maxTimeMs, true);

    if (resetPosition) {
      pausePlayback();
      playbackTimeMs = minTimeMs;
    } else {
      playbackTimeMs = Math.min(maxTimeMs, Math.max(minTimeMs, playbackTimeMs));
    }
    syncScrubberUi();

    // Meta Header
    if (parsedOsu) {
      const mapLabel = parsedOsu.artist
        ? `${parsedOsu.artist} - ${parsedOsu.title}`
        : parsedOsu.title;
      el.titleHeading.textContent = `${parsedOsr.playerName} · ${mapLabel}`;
      const diffStr = parsedOsu.version ? `[${parsedOsu.version}] · ` : '';
      el.metaSubtitle.textContent = `${diffStr}Score ${parsedOsr.score.toLocaleString()} · Max Combo ${parsedOsr.maxCombo}x · ${parsedOsr.nGeki}/${parsedOsr.n300}/${parsedOsr.nKatu}/${parsedOsr.n100}/${parsedOsr.n50}/${parsedOsr.nMiss}`;
      el.osuBadge.textContent = parsedOsr.isMirror ? '.osu + Mirror' : '.osu Aktif';
      el.osuBadge.classList.remove('hidden');
      el.legendOsu.classList.remove('hidden');
      el.keyOverrideWrap.classList.add('hidden');
    } else {
      el.titleHeading.textContent = parsedOsr.playerName;
      el.metaSubtitle.textContent = `Score ${parsedOsr.score.toLocaleString()} · Max Combo ${parsedOsr.maxCombo}x · ${parsedOsr.nGeki}/${parsedOsr.n300}/${parsedOsr.nKatu}/${parsedOsr.n100}/${parsedOsr.n50}/${parsedOsr.nMiss}`;
      el.osuBadge.classList.add('hidden');
      el.legendOsu.classList.add('hidden');
      el.keyOverrideWrap.classList.remove('hidden');
      el.keyOverrideGroup.querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.rkeys) === analysis.keyCount);
      });
    }

    el.modsBadge.textContent = parsedOsr.modList.join('');
    el.keysBadge.textContent = `${analysis.keyCount}K`;

    const isOddCenter = analysis.keyCount % 2 === 1 && getCenterAssignFn() === 'center';
    el.legendCenter.classList.toggle('hidden', !isOddCenter);

    // Viewer preference UI
    el.scrollDirGroup.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.dir === prefs.scrollDir);
    });
    el.scrollSpeedSlider.value = String(prefs.scrollSpeed);
    el.scrollSpeedVal.textContent = `${prefs.scrollSpeed} px/s`;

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

    // Show .osu Hit Error & LN Release Error metrics if available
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
        ? 'Termasuk Hit Error, LN Release Error & Unstable Rate (UR) Kiri vs Kanan dari .osu'
        : 'Termasuk Hit Error (Early/Late ms) & Unstable Rate (UR) Kiri vs Kanan dari .osu';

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

    // Render Chart, Per-Key Breakdown, & Viewer Canvas
    renderReplayKpsChart();
    renderReplayPerKey();
    requestAnimationFrame(() => drawReplayCanvas());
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
              font: { family: "'Inter', sans-serif", size: 11, weight: '600' },
            },
          },
        },
      },
    });
  }

  /* ========================================================================
     File Upload & Drag-Drop Handlers
     ======================================================================== */
  async function handleOsrSelected(file) {
    if (!file) return;
    clearError();
    el.osrFileStatus.textContent = `Membaca & dekompresi ${file.name}...`;

    try {
      parsedOsr = await parseOsrFile(file);
      manualKeyOverride = null;
      el.osrDropzone.classList.add('loaded');
      el.osrFileStatus.textContent = `✓ ${parsedOsr.fileName} (${parsedOsr.playerName} · ${parsedOsr.rawKeyCount}K)`;
      renderAllReplayViews(true);
    } catch (err) {
      parsedOsr = null;
      el.osrDropzone.classList.remove('loaded');
      el.osrFileStatus.textContent = 'Drag & drop atau klik untuk pilih file .osr (osu!mania)';
      showError(err.message || 'Gagal membaca file .osr.');
      renderAllReplayViews(true);
    }
  }

  async function handleOsuSelected(file) {
    if (!file) return;
    clearError();
    el.osuFileStatus.textContent = `Memproses ${file.name}...`;

    try {
      parsedOsu = await parseOsuFile(file);
      el.osuDropzone.classList.add('loaded');
      el.osuFileStatus.textContent = `✓ ${parsedOsu.title} [${parsedOsu.version || `${parsedOsu.keyCount}K`}] (${parsedOsu.rawHitObjects.length} notes)`;
      if (parsedOsr) {
        renderAllReplayViews(false);
      }
    } catch (err) {
      parsedOsu = null;
      el.osuDropzone.classList.remove('loaded');
      el.osuFileStatus.textContent =
        'Tambahkan .osu buat lihat note asli + hitung Hit Error, LN Release Error & UR';
      showError(err.message || 'Gagal membaca file .osu.');
      if (parsedOsr) {
        renderAllReplayViews(false);
      }
    }
  }

  function clearFiles() {
    pausePlayback();
    parsedOsr = null;
    parsedOsu = null;
    analysis = null;
    manualKeyOverride = null;
    el.osrFileInput.value = '';
    el.osuFileInput.value = '';
    el.osrDropzone.classList.remove('loaded');
    el.osuDropzone.classList.remove('loaded');
    el.osrFileStatus.textContent = 'Drag & drop atau klik untuk pilih file .osr (osu!mania)';
    el.osuFileStatus.textContent =
      'Tambahkan .osu buat lihat note asli + hitung Hit Error, LN Release Error & UR';
    clearError();
    el.workspace.classList.add('hidden');
    el.clearBtn.classList.add('hidden');
  }

  function setupDropzone(zoneEl, inputEl, expectedExt, onFile) {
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
      if (!file.name.toLowerCase().endsWith(expectedExt)) {
        showError(`Format file tidak cocok — dropzone ini menerima file ${expectedExt}.`);
        return;
      }
      onFile(file);
    });
  }

  /* ========================================================================
     Keyboard Shortcuts & Event Wiring
     ======================================================================== */
  function handleReplayKeyDown(e) {
    if (!isActiveMode || !analysis) return;

    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' && e.target.type !== 'range') return;
    if (tag === 'TEXTAREA') return;

    if (e.code === 'Space') {
      e.preventDefault();
      if (e.repeat) return;
      togglePlayback();
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      seekTo(playbackTimeMs - 5000);
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      seekTo(playbackTimeMs + 5000);
    }
  }

  function bindReplayEvents() {
    setupDropzone(el.osrDropzone, el.osrFileInput, '.osr', handleOsrSelected);
    setupDropzone(el.osuDropzone, el.osuFileInput, '.osu', handleOsuSelected);

    el.clearBtn.addEventListener('click', () => {
      el.clearBtn.blur();
      clearFiles();
    });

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

    el.keyOverrideGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      manualKeyOverride = Number(btn.dataset.rkeys);
      renderAllReplayViews(false);
    });

    el.scrollSpeedSlider.addEventListener('input', () => {
      prefs.scrollSpeed = Number(el.scrollSpeedSlider.value);
      el.scrollSpeedVal.textContent = `${prefs.scrollSpeed} px/s`;
      saveReplayPrefs();
      drawReplayCanvas();
    });
    el.scrollSpeedSlider.addEventListener('change', () => el.scrollSpeedSlider.blur());

    el.playBtn.addEventListener('click', () => {
      el.playBtn.blur();
      togglePlayback();
    });

    el.backBtn.addEventListener('click', () => {
      el.backBtn.blur();
      seekTo(playbackTimeMs - 5000);
    });

    el.fwdBtn.addEventListener('click', () => {
      el.fwdBtn.blur();
      seekTo(playbackTimeMs + 5000);
    });

    el.scrubber.addEventListener('input', () => {
      seekTo(Number(el.scrubber.value));
    });
    el.scrubber.addEventListener('change', () => el.scrubber.blur());

    el.speedGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      btn.blur();
      playbackRate = Number(btn.dataset.rate) || 1.0;
      el.speedGroup.querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.rate) === playbackRate);
      });
      drawReplayCanvas();
    });

    el.peakJumpBadge.addEventListener('click', () => {
      if (!analysis) return;
      seekTo(analysis.peakTimeMs);
    });

    window.addEventListener('keydown', handleReplayKeyDown);
    window.addEventListener('resize', () => {
      if (isActiveMode && analysis) {
        drawReplayCanvas();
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
      bindReplayEvents();
    },
    setActive(active) {
      isActiveMode = Boolean(active);
      if (!isActiveMode) {
        pausePlayback();
      } else if (analysis) {
        requestAnimationFrame(() => drawReplayCanvas());
      }
    },
    onThemeChanged() {
      if (!analysis) return;
      drawReplayCanvas();
      renderReplayKpsChart();
    },
    onCenterAssignChanged() {
      if (parsedOsr) {
        renderAllReplayViews(false);
      }
    },
  };
})();
