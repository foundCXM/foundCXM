(() => {
  // src/audio.ts
  var AmbientAudio = class {
    ctx = null;
    masterGain = null;
    musicGain = null;
    noteTimer = null;
    started = false;
    muted = false;
    destroyed = false;
    // Target quiet master volume for calm, unobtrusive listening
    targetGain = 0.22;
    fadeInSeconds = 3;
    // Warm D major9 / pentatonic frequencies for slow generative shimmer notes
    shimmerNotes = [
      293.66,
      // D4
      329.63,
      // E4
      369.99,
      // F#4
      440,
      // A4
      493.88,
      // B4
      587.33,
      // D5
      659.25
      // E5
    ];
    noteIndex = 0;
    constructor(initialMuted = false) {
      this.muted = initialMuted;
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", this.handleVisibilityChange);
      }
    }
    isMuted() {
      return this.muted;
    }
    isStarted() {
      return this.started;
    }
    /**
     * Call inside the first user pointer/key gesture to unlock AudioContext
     * and fade the warm ambient loop in smoothly over 3 seconds.
     */
    startOnGesture() {
      if (this.destroyed) return;
      if (this.started) {
        if (this.ctx && this.ctx.state === "suspended" && !this.muted) {
          void this.ctx.resume().catch(() => {
          });
        }
        return;
      }
      const AudioCtx = typeof window !== "undefined" ? window.AudioContext || window.webkitAudioContext : void 0;
      if (!AudioCtx) return;
      try {
        const ctx = new AudioCtx();
        this.ctx = ctx;
        this.started = true;
        if (ctx.state === "suspended") {
          void ctx.resume().catch(() => {
          });
        }
        const now = ctx.currentTime;
        const master = ctx.createGain();
        master.gain.setValueAtTime(1e-4, now);
        master.connect(ctx.destination);
        this.masterGain = master;
        const busFilter = ctx.createBiquadFilter();
        busFilter.type = "lowpass";
        busFilter.frequency.setValueAtTime(420, now);
        busFilter.Q.setValueAtTime(0.6, now);
        busFilter.connect(master);
        const filterLfo = ctx.createOscillator();
        const filterLfoGain = ctx.createGain();
        filterLfo.type = "sine";
        filterLfo.frequency.setValueAtTime(0.062, now);
        filterLfoGain.gain.setValueAtTime(140, now);
        filterLfo.connect(filterLfoGain);
        filterLfoGain.connect(busFilter.frequency);
        filterLfo.start(now);
        const musicGain = ctx.createGain();
        musicGain.gain.setValueAtTime(1, now);
        musicGain.connect(busFilter);
        this.musicGain = musicGain;
        const delay = ctx.createDelay(2);
        delay.delayTime.setValueAtTime(0.68, now);
        const delayFeedback = ctx.createGain();
        delayFeedback.gain.setValueAtTime(0.36, now);
        const delayFilter = ctx.createBiquadFilter();
        delayFilter.type = "lowpass";
        delayFilter.frequency.setValueAtTime(650, now);
        const delayWet = ctx.createGain();
        delayWet.gain.setValueAtTime(0.28, now);
        musicGain.connect(delay);
        delay.connect(delayFilter);
        delayFilter.connect(delayFeedback);
        delayFeedback.connect(delay);
        delayFilter.connect(delayWet);
        delayWet.connect(master);
        const padVoices = [
          { freq: 73.42, detune: -3, type: "sine", gain: 0.3, lfoRate: 0.05 },
          // D2 root
          { freq: 73.42, detune: 3.5, type: "triangle", gain: 0.09, lfoRate: 0.07 },
          // D2 warmth
          { freq: 110, detune: -2, type: "sine", gain: 0.22, lfoRate: 0.043 },
          // A2 fifth
          { freq: 164.81, detune: 2.5, type: "sine", gain: 0.14, lfoRate: 0.058 },
          // E3 ninth
          { freq: 185, detune: -2.5, type: "sine", gain: 0.12, lfoRate: 0.037 },
          // F#3 third
          { freq: 220, detune: 1.5, type: "sine", gain: 0.08, lfoRate: 0.049 }
          // A3 airy upper fifth
        ];
        for (const v of padVoices) {
          const osc = ctx.createOscillator();
          osc.type = v.type;
          osc.frequency.setValueAtTime(v.freq, now);
          osc.detune.setValueAtTime(v.detune, now);
          const voiceGain = ctx.createGain();
          voiceGain.gain.setValueAtTime(v.gain, now);
          const ampLfo = ctx.createOscillator();
          const ampLfoGain = ctx.createGain();
          ampLfo.type = "sine";
          ampLfo.frequency.setValueAtTime(v.lfoRate, now);
          ampLfoGain.gain.setValueAtTime(v.gain * 0.28, now);
          ampLfo.connect(ampLfoGain);
          ampLfoGain.connect(voiceGain.gain);
          ampLfo.start(now);
          osc.connect(voiceGain);
          voiceGain.connect(musicGain);
          osc.start(now);
        }
        if (!this.muted) {
          master.gain.setValueAtTime(1e-4, now);
          master.gain.linearRampToValueAtTime(this.targetGain, now + this.fadeInSeconds);
        } else {
          master.gain.setValueAtTime(1e-4, now);
        }
        this.scheduleNextShimmer(2200);
      } catch {
        this.started = false;
      }
    }
    scheduleNextShimmer(delayMs) {
      if (this.destroyed) return;
      if (this.noteTimer !== null) {
        window.clearTimeout(this.noteTimer);
      }
      this.noteTimer = window.setTimeout(() => {
        this.noteTimer = null;
        this.playShimmerNote();
        const nextDelay = 4500 + this.noteIndex * 1373 % 3e3;
        this.scheduleNextShimmer(nextDelay);
      }, delayMs);
    }
    playShimmerNote() {
      if (this.destroyed || !this.ctx || !this.musicGain || this.muted) return;
      if (this.ctx.state !== "running") return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const pattern = [0, 3, 2, 4, 1, 5, 3, 2, 6, 4];
      const freq = this.shimmerNotes[pattern[this.noteIndex % pattern.length]];
      this.noteIndex += 1;
      try {
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now);
        const env = ctx.createGain();
        env.gain.setValueAtTime(1e-4, now);
        env.gain.linearRampToValueAtTime(0.065, now + 1.4);
        env.gain.exponentialRampToValueAtTime(1e-4, now + 5.2);
        osc.connect(env);
        env.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 5.4);
      } catch {
      }
    }
    setMuted(muted) {
      this.muted = muted;
      if (!this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      try {
        this.masterGain.gain.cancelScheduledValues(now);
        const current = Math.max(1e-4, this.masterGain.gain.value);
        this.masterGain.gain.setValueAtTime(current, now);
        if (muted) {
          this.masterGain.gain.linearRampToValueAtTime(1e-4, now + 0.25);
        } else {
          if (this.ctx.state === "suspended") {
            void this.ctx.resume().catch(() => {
            });
          }
          this.masterGain.gain.linearRampToValueAtTime(this.targetGain, now + 0.55);
        }
      } catch {
      }
    }
    handleVisibilityChange = () => {
      if (!this.ctx) return;
      try {
        if (document.hidden) {
          if (this.ctx.state === "running") {
            void this.ctx.suspend().catch(() => {
            });
          }
        } else if (this.started && !this.muted && this.ctx.state === "suspended") {
          void this.ctx.resume().catch(() => {
          });
        }
      } catch {
      }
    };
    destroy() {
      this.destroyed = true;
      if (this.noteTimer !== null) {
        window.clearTimeout(this.noteTimer);
        this.noteTimer = null;
      }
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", this.handleVisibilityChange);
      }
      if (this.ctx) {
        void this.ctx.close().catch(() => {
        });
        this.ctx = null;
      }
    }
  };

  // src/puzzle.ts
  var BALLS_PER_TUBE = 4;
  var TUBE_COLORS_2 = ["amber", "teal"];
  var TUBE_COLORS_3 = ["amber", "violet", "teal"];
  function createRng(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = a + 1831565813 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function oppositeEnd(end) {
    return end === "top" ? "bottom" : "top";
  }
  function getLevelParams(level) {
    if (level <= 1) {
      return { tubeCount: 2, shufflePushes: 3 };
    }
    const shufflePushes = Math.min(2 + level, 18);
    return { tubeCount: 3, shufflePushes };
  }
  function isTubeSolved(tube) {
    if (tube.length !== BALLS_PER_TUBE) return false;
    const first = tube[0].color;
    if (first === "pearl") return false;
    for (let i = 1; i < tube.length; i++) {
      if (tube[i].color !== first) return false;
    }
    return true;
  }
  function isColorsTubeSolved(tube) {
    if (tube.length !== BALLS_PER_TUBE) return false;
    const first = tube[0];
    if (first === "pearl") return false;
    for (let i = 1; i < tube.length; i++) {
      if (tube[i] !== first) return false;
    }
    return true;
  }
  function isPuzzleSolved(tubes, held) {
    if (held.color !== "pearl") return false;
    for (let i = 0; i < tubes.length; i++) {
      if (!isTubeSolved(tubes[i])) return false;
    }
    return true;
  }
  function isColorsSolved(tubes, held) {
    if (held !== "pearl") return false;
    for (let i = 0; i < tubes.length; i++) {
      if (!isColorsTubeSolved(tubes[i])) return false;
    }
    return true;
  }
  function stateHash(tubes, held) {
    return held + "|" + tubes.map((t) => t.join(",")).join("/");
  }
  function applyColorPush(tubes, held, move) {
    const tube = tubes[move.tubeIndex];
    if (move.end === "top") {
      const popped = tube[tube.length - 1];
      for (let i = tube.length - 1; i > 0; i--) {
        tube[i] = tube[i - 1];
      }
      tube[0] = held;
      return popped;
    } else {
      const popped = tube[0];
      for (let i = 0; i < tube.length - 1; i++) {
        tube[i] = tube[i + 1];
      }
      tube[tube.length - 1] = held;
      return popped;
    }
  }
  function generateLevel(level) {
    const { tubeCount, shufflePushes } = getLevelParams(level);
    const colors = tubeCount === 2 ? TUBE_COLORS_2 : TUBE_COLORS_3;
    const rng = createRng(level * 2654435761 + 1013904223);
    let bestTubes = [];
    let bestHeld = "pearl";
    let bestLastMove = null;
    for (let attempt = 0; attempt < 24; attempt++) {
      const tubes = colors.map((c) => Array.from({ length: BALLS_PER_TUBE }, () => c));
      let held = "pearl";
      const visited = /* @__PURE__ */ new Set([stateHash(tubes, held)]);
      const moves = [];
      let stuck = false;
      for (let step = 0; step < shufflePushes; step++) {
        const candidates = [];
        const prev = moves.length > 0 ? moves[moves.length - 1] : null;
        for (let t = 0; t < tubeCount; t++) {
          for (const end of ["top", "bottom"]) {
            if (prev && prev.tubeIndex === t && prev.end === oppositeEnd(end)) {
              continue;
            }
            if (moves.length >= 2 && moves[moves.length - 1].tubeIndex === t && moves[moves.length - 1].end === end && moves[moves.length - 2].tubeIndex === t && moves[moves.length - 2].end === end) {
              continue;
            }
            const testTubes = tubes.map((col) => col.slice());
            const testHeld = applyColorPush(testTubes, held, { tubeIndex: t, end });
            const hash = stateHash(testTubes, testHeld);
            if (!visited.has(hash)) {
              candidates.push({ tubeIndex: t, end });
            }
          }
        }
        if (candidates.length === 0) {
          stuck = true;
          break;
        }
        const touched = new Set(moves.map((m) => m.tubeIndex));
        const weighted = [];
        for (const cand of candidates) {
          weighted.push(cand);
          if (!prev || cand.tubeIndex !== prev.tubeIndex) {
            weighted.push(cand);
          }
          if (!touched.has(cand.tubeIndex)) {
            weighted.push(cand, cand, cand);
          }
        }
        const chosen = weighted[Math.floor(rng() * weighted.length)];
        held = applyColorPush(tubes, held, chosen);
        visited.add(stateHash(tubes, held));
        moves.push(chosen);
      }
      const anyTubeStillSolved = tubes.some((col) => isColorsTubeSolved(col));
      if (!stuck && !isColorsSolved(tubes, held) && (!anyTubeStillSolved || attempt >= 16)) {
        bestTubes = tubes;
        bestHeld = held;
        const last = moves[moves.length - 1];
        bestLastMove = { tubeIndex: last.tubeIndex, end: oppositeEnd(last.end) };
        break;
      }
    }
    if (bestTubes.length === 0) {
      bestTubes = colors.map((c) => Array.from({ length: BALLS_PER_TUBE }, () => c));
      bestHeld = "pearl";
      const fallbackMoves = [
        { tubeIndex: 0, end: "top" },
        { tubeIndex: 1, end: "bottom" },
        { tubeIndex: 0, end: "top" }
      ];
      for (const m of fallbackMoves) {
        bestHeld = applyColorPush(bestTubes, bestHeld, m);
      }
      const last = fallbackMoves[fallbackMoves.length - 1];
      bestLastMove = { tubeIndex: last.tubeIndex, end: oppositeEnd(last.end) };
    }
    let nextId = 1;
    const entityTubes = bestTubes.map(
      (col, tIdx) => col.map((color, sIdx) => ({
        id: nextId++,
        color,
        tubeIndex: tIdx,
        slotIndex: sIdx
      }))
    );
    const heldEntity = {
      id: nextId++,
      color: bestHeld,
      tubeIndex: -1,
      slotIndex: -1
    };
    return {
      level,
      tubeCount,
      tubes: entityTubes,
      held: heldEntity,
      initialTubes: bestTubes.map((col) => col.slice()),
      initialHeld: bestHeld,
      solutionHint: bestLastMove
    };
  }
  function buildEntitiesFromSnapshot(level, initialTubes, initialHeld, solutionHint) {
    let nextId = 1;
    const entityTubes = initialTubes.map(
      (col, tIdx) => col.map((color, sIdx) => ({
        id: nextId++,
        color,
        tubeIndex: tIdx,
        slotIndex: sIdx
      }))
    );
    const heldEntity = {
      id: nextId++,
      color: initialHeld,
      tubeIndex: -1,
      slotIndex: -1
    };
    return {
      level,
      tubeCount: initialTubes.length,
      tubes: entityTubes,
      held: heldEntity,
      initialTubes: initialTubes.map((col) => col.slice()),
      initialHeld,
      solutionHint
    };
  }

  // src/layout.ts
  function computeLayout(viewW, viewH, tubeCount) {
    const safeW = Math.max(240, viewW);
    const safeH = Math.max(280, viewH);
    const cx = safeW * 0.5;
    const isShort = safeH < 460;
    const topReserve = isShort ? Math.max(38, safeH * 0.13) : Math.max(54, safeH * 0.13);
    const bottomReserve = isShort ? Math.max(76, safeH * 0.24) : Math.max(118, safeH * 0.24);
    const availH = Math.max(120, safeH - topReserve - bottomReserve);
    const maxBoardW = Math.min(safeW * 0.88, safeH * 0.62, 460);
    const maxBallFromH = availH / 11.4;
    const totalWidthInR = tubeCount * 2.52 + (tubeCount - 1) * 1.25;
    const maxBallFromW = maxBoardW / totalWidthInR;
    const ballRadius = Math.max(10, Math.min(maxBallFromH, maxBallFromW, 34));
    const slotPitch = ballRadius * 2.16;
    const tubeWidth = ballRadius * 2.56;
    const tubeHeight = slotPitch * BALLS_PER_TUBE + ballRadius * 0.72;
    const tubeGap = ballRadius * 1.25;
    const tubesCenterY = topReserve + availH * 0.49;
    const tubeTopY = tubesCenterY - tubeHeight * 0.5;
    const tubeBottomY = tubesCenterY + tubeHeight * 0.5;
    const totalTubesW = tubeCount * tubeWidth + (tubeCount - 1) * tubeGap;
    const startX = cx - totalTubesW * 0.5 + tubeWidth * 0.5;
    const tubes = [];
    const mouthHitRadius = Math.max(24, ballRadius * 1.55);
    for (let i = 0; i < tubeCount; i++) {
      const tCx = startX + i * (tubeWidth + tubeGap);
      const slotY = [];
      const firstSlotY = tubesCenterY - slotPitch * 1.5;
      for (let s = 0; s < BALLS_PER_TUBE; s++) {
        slotY.push(firstSlotY + s * slotPitch);
      }
      tubes.push({
        index: i,
        cx: tCx,
        topY: tubeTopY,
        bottomY: tubeBottomY,
        width: tubeWidth,
        height: tubeHeight,
        slotY,
        topMouthY: tubeTopY,
        bottomMouthY: tubeBottomY,
        mouthHitRadius
      });
    }
    const dotsY = Math.max(22, Math.min(tubeTopY - ballRadius * 2.1, topReserve * 0.56));
    const minBottomMargin = Math.max(28, ballRadius * 1.75);
    const desiredHandY = tubeBottomY + Math.max(ballRadius * 2.45, bottomReserve * 0.5);
    const handY = Math.min(safeH - minBottomMargin, desiredHandY);
    const handX = cx;
    const iconRadius = Math.max(9.5, Math.min(ballRadius * 0.46, 13));
    const hitRadius = Math.max(24, iconRadius * 2.4);
    const maxSafeOffset = Math.max(ballRadius * 2.6, cx - hitRadius - 8);
    const btnOffset = Math.min(
      maxSafeOffset,
      Math.max(ballRadius * 3.8, Math.min(maxBoardW * 0.36, 138))
    );
    const undoBtn = {
      x: cx - btnOffset,
      y: handY,
      iconRadius,
      hitRadius
    };
    const restartBtn = {
      x: cx + btnOffset,
      y: handY,
      iconRadius,
      hitRadius
    };
    const topIconR = Math.max(9, Math.min(ballRadius * 0.42, 11.5));
    const topHitR = Math.max(22, topIconR * 2.2);
    const rightMargin = Math.max(28, Math.min(safeW * 0.07, 42));
    const topBtnY = Math.max(28, dotsY);
    const topBtnSpacing = Math.max(44, topHitR * 2.05);
    const muteBtn = {
      x: safeW - rightMargin,
      y: topBtnY,
      iconRadius: topIconR,
      hitRadius: topHitR
    };
    const timerBtn = {
      x: muteBtn.x - topBtnSpacing,
      y: topBtnY,
      iconRadius: topIconR,
      hitRadius: topHitR
    };
    return {
      viewW: safeW,
      viewH: safeH,
      cx,
      ballRadius,
      slotPitch,
      tubes,
      handX,
      handY,
      dotsY,
      undoBtn,
      restartBtn,
      muteBtn,
      timerBtn,
      scale: ballRadius / 26
    };
  }
  function getMouthPosition(tube, end) {
    return {
      x: tube.cx,
      y: end === "top" ? tube.topMouthY : tube.bottomMouthY
    };
  }

  // src/platform.ts
  var STORAGE_KEY = "push_through_progress_v1";
  var MUTE_STORAGE_KEY = "push_through_muted_v1";
  var TIMER_STORAGE_KEY = "push_through_timer_mode_v1";
  var memoryFallback = /* @__PURE__ */ new Map();
  function readLocalFallback(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return memoryFallback.get(key) ?? null;
    }
  }
  function writeLocalFallback(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      memoryFallback.set(key, value);
    }
  }
  async function readStoredValue(key) {
    try {
      const pfStorage = window.pillowfort?.storage;
      if (pfStorage && typeof pfStorage.get === "function") {
        const result = await Promise.race([
          pfStorage.get(key, void 0),
          new Promise((resolve) => setTimeout(() => resolve(null), 400))
        ]);
        if (result !== null && result !== void 0) {
          return result;
        }
      } else if (pfStorage && typeof pfStorage.getItem === "function") {
        const raw = await Promise.race([
          Promise.resolve(pfStorage.getItem(key)),
          new Promise((resolve) => setTimeout(() => resolve(null), 400))
        ]);
        if (raw !== null && raw !== void 0) {
          return JSON.parse(raw);
        }
      }
      const localRaw = readLocalFallback(key);
      if (localRaw !== null) {
        return JSON.parse(localRaw);
      }
    } catch {
    }
    return null;
  }
  function writeStoredValue(key, value) {
    const payload = JSON.stringify(value);
    try {
      const pfStorage = window.pillowfort?.storage;
      if (pfStorage && typeof pfStorage.set === "function") {
        void Promise.resolve(pfStorage.set(key, value)).catch(() => {
        });
      } else if (pfStorage && typeof pfStorage.setItem === "function") {
        void Promise.resolve(pfStorage.setItem(key, payload)).catch(() => {
        });
      }
    } catch {
    }
    writeLocalFallback(key, payload);
  }
  async function loadSavedLevel() {
    const parsed = await readStoredValue(STORAGE_KEY);
    if (!parsed) return null;
    if (typeof parsed === "string") {
      try {
        const obj = JSON.parse(parsed);
        if (typeof obj.level === "number" && Number.isInteger(obj.level) && obj.level >= 1) {
          return obj.level;
        }
      } catch {
        return null;
      }
    } else if (typeof parsed.level === "number" && Number.isInteger(parsed.level) && parsed.level >= 1) {
      return parsed.level;
    }
    return null;
  }
  function saveLevel(level) {
    writeStoredValue(STORAGE_KEY, { level });
  }
  function readMutedSync() {
    const raw = readLocalFallback(MUTE_STORAGE_KEY);
    if (raw === "true" || raw === "1") return true;
    if (raw === "false" || raw === "0") return false;
    return false;
  }
  async function loadMutedSetting() {
    const val = await readStoredValue(MUTE_STORAGE_KEY);
    if (typeof val === "boolean") return val;
    if (val === "true" || val === "1") return true;
    if (val === "false" || val === "0") return false;
    return null;
  }
  function saveMutedSetting(muted) {
    writeStoredValue(MUTE_STORAGE_KEY, muted);
  }
  function readTimerModeSync() {
    const raw = readLocalFallback(TIMER_STORAGE_KEY);
    if (raw === "true" || raw === "1") return true;
    if (raw === "false" || raw === "0") return false;
    return false;
  }
  async function loadTimerModeSetting() {
    const val = await readStoredValue(TIMER_STORAGE_KEY);
    if (typeof val === "boolean") return val;
    if (val === "true" || val === "1") return true;
    if (val === "false" || val === "0") return false;
    return null;
  }
  function saveTimerModeSetting(enabled) {
    writeStoredValue(TIMER_STORAGE_KEY, enabled);
  }
  function triggerHaptic(durationMs = 8) {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(durationMs);
      }
    } catch {
    }
  }

  // src/spring.ts
  var Spring = class {
    value;
    target;
    velocity;
    stiffness;
    damping;
    constructor(initial, stiffness = 170, damping = 24) {
      this.value = initial;
      this.target = initial;
      this.velocity = 0;
      this.stiffness = stiffness;
      this.damping = damping;
    }
    snap(val) {
      this.value = val;
      this.target = val;
      this.velocity = 0;
    }
    impulse(vel) {
      this.velocity += vel;
    }
    step(dt) {
      if (dt <= 0) return this.value;
      const maxSubStep = 1 / 120;
      let remaining = Math.min(dt, 0.1);
      while (remaining > 0) {
        const h = Math.min(remaining, maxSubStep);
        const force = -this.stiffness * (this.value - this.target);
        const damp = -this.damping * this.velocity;
        const accel = force + damp;
        this.velocity += accel * h;
        this.value += this.velocity * h;
        remaining -= h;
      }
      if (Math.abs(this.value - this.target) < 5e-4 && Math.abs(this.velocity) < 5e-4) {
        this.value = this.target;
        this.velocity = 0;
      }
      return this.value;
    }
    isSettled(epsilon = 0.01) {
      return Math.abs(this.value - this.target) < epsilon && Math.abs(this.velocity) < epsilon * 2;
    }
  };
  function easeOutCubic(t) {
    const c = Math.max(0, Math.min(1, t));
    return 1 - Math.pow(1 - c, 3);
  }
  function easeInOutCubic(t) {
    const c = Math.max(0, Math.min(1, t));
    return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
  }
  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  // src/renderer.ts
  var BALL_PALETTES = {
    amber: {
      core: "#F7AF45",
      mid: "#D97B1C",
      deep: "#5C2A07",
      highlight: "#FFF3DC",
      glowRgb: "245, 166, 56",
      liquidTop: "rgba(255, 184, 77, 0.34)",
      liquidBottom: "rgba(217, 119, 26, 0.14)"
    },
    violet: {
      core: "#A67BFF",
      mid: "#7645DB",
      deep: "#2E1463",
      highlight: "#F3EBFF",
      glowRgb: "162, 118, 255",
      liquidTop: "rgba(182, 142, 255, 0.34)",
      liquidBottom: "rgba(118, 69, 219, 0.14)"
    },
    teal: {
      core: "#3BE0C6",
      mid: "#1BA08C",
      deep: "#093D36",
      highlight: "#E4FFF9",
      glowRgb: "56, 218, 192",
      liquidTop: "rgba(84, 235, 210, 0.34)",
      liquidBottom: "rgba(24, 152, 134, 0.14)"
    },
    pearl: {
      core: "#F2F4F8",
      mid: "#CFD4E0",
      deep: "#6C7284",
      highlight: "#FFFFFF",
      glowRgb: "234, 239, 252",
      liquidTop: "rgba(235, 240, 255, 0.25)",
      liquidBottom: "rgba(180, 190, 215, 0.1)"
    }
  };
  var Renderer = class {
    grainPattern = null;
    ensureGrainPattern(ctx) {
      if (this.grainPattern) return this.grainPattern;
      const size = 128;
      const off = document.createElement("canvas");
      off.width = size;
      off.height = size;
      const octx = off.getContext("2d");
      if (!octx) return null;
      const img = octx.createImageData(size, size);
      const data = img.data;
      let seed = 1337;
      for (let i = 0; i < data.length; i += 4) {
        seed = seed * 1664525 + 1013904223 | 0;
        const v = seed >>> 24 & 255;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 8;
      }
      octx.putImageData(img, 0, 0);
      this.grainPattern = ctx.createPattern(off, "repeat");
      return this.grainPattern;
    }
    render(ctx, layout, state) {
      const { viewW, viewH } = layout;
      ctx.save();
      ctx.fillStyle = "#07070A";
      ctx.fillRect(0, 0, viewW, viewH);
      const bgGrad = ctx.createRadialGradient(
        viewW * 0.5,
        viewH * 0.44,
        Math.min(viewW, viewH) * 0.05,
        viewW * 0.5,
        viewH * 0.48,
        Math.max(viewW, viewH) * 0.72
      );
      bgGrad.addColorStop(0, "#0C0C12");
      bgGrad.addColorStop(0.55, "#08080C");
      bgGrad.addColorStop(1, "#060608");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, viewW, viewH);
      const grain = this.ensureGrainPattern(ctx);
      if (grain) {
        ctx.fillStyle = grain;
        ctx.fillRect(0, 0, viewW, viewH);
      }
      if (state.screen === "title") {
        this.drawTitleScreen(ctx, layout, state);
        this.drawTimerToggleIcon(
          ctx,
          layout.timerBtn,
          state.timerMode,
          state.timerHover,
          state.timerPress
        );
        this.drawMuteIcon(ctx, layout.muteBtn, state.muted, state.muteHover, state.mutePress);
        ctx.restore();
        return;
      }
      this.drawTimerToggleIcon(
        ctx,
        layout.timerBtn,
        state.timerMode,
        state.timerHover,
        state.timerPress
      );
      this.drawMuteIcon(ctx, layout.muteBtn, state.muted, state.muteHover, state.mutePress);
      ctx.globalAlpha = clamp(state.sceneAlpha, 0, 1);
      this.drawLevelDots(ctx, layout, state.level);
      if (state.timerMode) {
        this.drawRelaxedTimer(ctx, layout, state);
      }
      for (let i = 0; i < layout.tubes.length; i++) {
        const tubeLayout = layout.tubes[i];
        const tubeVis = state.tubes[i];
        if (!tubeVis) continue;
        this.drawTubeBack(ctx, tubeLayout, tubeVis, state, layout.ballRadius, grain);
      }
      const inTubeBalls = state.balls.filter((b) => b.zOrder === 0);
      for (const ball of inTubeBalls) {
        this.drawBall(ctx, ball, layout.ballRadius, state.fillProgress);
      }
      for (let i = 0; i < layout.tubes.length; i++) {
        const tubeLayout = layout.tubes[i];
        const tubeVis = state.tubes[i];
        if (!tubeVis) continue;
        this.drawTubeFrontAndMouths(
          ctx,
          tubeLayout,
          tubeVis,
          state,
          layout.ballRadius,
          state.gamepadFocusTube === i
        );
      }
      for (const ripple of state.ripples) {
        const t = layout.tubes[ripple.tubeIndex];
        if (!t) continue;
        const ry = ripple.end === "top" ? t.topMouthY : t.bottomMouthY;
        const p = easeOutCubic(ripple.progress);
        const radiusX = t.width * (0.42 + p * 0.36);
        const radiusY = layout.ballRadius * (0.24 + p * 0.22);
        ctx.save();
        ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - p) * 0.26})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(t.cx, ry, radiusX, radiusY, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      this.drawHandCradle(ctx, layout, state);
      const foregroundBalls = state.balls.filter((b) => b.zOrder >= 1);
      for (const ball of foregroundBalls) {
        this.drawBall(ctx, ball, layout.ballRadius, state.fillProgress);
      }
      this.drawUndoIcon(ctx, layout.undoBtn, state.canUndo, state.undoHover, state.undoPress);
      this.drawRestartIcon(ctx, layout.restartBtn, state.restartHover, state.restartPress);
      if (state.tutorialAlpha > 0.01 && state.tutorialTarget) {
        const targetTube = layout.tubes[state.tutorialTarget.tubeIndex];
        if (targetTube) {
          this.drawTutorialHand(
            ctx,
            targetTube,
            state.tutorialTarget.end,
            layout.ballRadius,
            state.tutorialPhase,
            state.tutorialAlpha
          );
        }
      }
      ctx.restore();
    }
    drawTubeBack(ctx, tube, vis, state, ballR, grain) {
      const { cx, topY, bottomY, width, height } = tube;
      const halfW = width * 0.5;
      const left = cx - halfW;
      const right = cx + halfW;
      const fillAlpha = easeOutCubic(state.fillProgress);
      const liquidColorPalette = BALL_PALETTES[vis.liquidColor];
      if (fillAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha *= fillAlpha;
        ctx.shadowColor = "rgba(0, 0, 0, 0.92)";
        ctx.shadowBlur = ballR * 1.15;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = ballR * 0.35;
        this.traceTubeBodyPath(ctx, left, topY, width, height, ballR * 0.42);
        ctx.fillStyle = "#0B0B10";
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.globalAlpha *= fillAlpha;
        this.traceTubeBodyPath(ctx, left, topY, width, height, ballR * 0.42);
        ctx.clip();
        const bodyGrad = ctx.createLinearGradient(left, 0, right, 0);
        bodyGrad.addColorStop(0, "#111118");
        bodyGrad.addColorStop(0.18, "#1B1B25");
        bodyGrad.addColorStop(0.45, "#15151E");
        bodyGrad.addColorStop(0.78, "#0E0E15");
        bodyGrad.addColorStop(1, "#09090E");
        ctx.fillStyle = bodyGrad;
        ctx.fillRect(left - 2, topY - 2, width + 4, height + 4);
        if (grain) {
          ctx.fillStyle = grain;
          ctx.fillRect(left, topY, width, height);
        }
        const channelInset = Math.max(3.5, ballR * 0.2);
        const chLeft = left + channelInset;
        const chW = width - channelInset * 2;
        const chGrad = ctx.createLinearGradient(chLeft, 0, chLeft + chW, 0);
        chGrad.addColorStop(0, "#050508");
        chGrad.addColorStop(0.16, "#0A0A10");
        chGrad.addColorStop(0.5, "#0D0D14");
        chGrad.addColorStop(0.84, "#09090F");
        chGrad.addColorStop(1, "#040407");
        ctx.fillStyle = chGrad;
        ctx.fillRect(chLeft, topY, chW, height);
        if (vis.liquidLevel > 5e-3) {
          this.drawLiquidGlow(ctx, left, topY, width, height, vis.liquidLevel, liquidColorPalette, state.time);
        }
        ctx.restore();
        ctx.save();
        ctx.globalAlpha *= fillAlpha;
        const rimGrad = ctx.createLinearGradient(left, topY, right, bottomY);
        const glowBoost = vis.liquidLevel * 0.16;
        rimGrad.addColorStop(0, `rgba(255, 255, 255, ${0.145 + glowBoost})`);
        rimGrad.addColorStop(0.35, `rgba(255, 255, 255, ${0.06 + glowBoost * 0.5})`);
        rimGrad.addColorStop(0.7, "rgba(255, 255, 255, 0.02)");
        rimGrad.addColorStop(1, "rgba(255, 255, 255, 0.05)");
        ctx.strokeStyle = rimGrad;
        ctx.lineWidth = 1;
        this.traceTubeBodyPath(ctx, left + 0.5, topY + 0.5, width - 1, height - 1, ballR * 0.42);
        ctx.stroke();
        const sheenX = left + width * 0.11;
        const sheenGrad = ctx.createLinearGradient(0, topY + 12, 0, bottomY - 12);
        sheenGrad.addColorStop(0, "rgba(255,255,255,0)");
        sheenGrad.addColorStop(0.2, "rgba(255,255,255,0.038)");
        sheenGrad.addColorStop(0.8, "rgba(255,255,255,0.025)");
        sheenGrad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.strokeStyle = sheenGrad;
        ctx.lineWidth = Math.max(1.5, ballR * 0.09);
        ctx.beginPath();
        ctx.moveTo(sheenX, topY + ballR * 0.5);
        ctx.lineTo(sheenX, bottomY - ballR * 0.5);
        ctx.stroke();
        ctx.restore();
      }
      if (state.outlineProgress < 1 || fillAlpha < 0.99) {
        const drawP = easeInOutCubic(state.outlineProgress);
        const fadeOut = 1 - fillAlpha * 0.72;
        ctx.save();
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.26 * fadeOut})`;
        ctx.lineWidth = 1;
        const sideLen = height - ballR * 0.3;
        const drawnLen = sideLen * drawP;
        ctx.beginPath();
        ctx.moveTo(left, topY + ballR * 0.15);
        ctx.lineTo(left, topY + ballR * 0.15 + drawnLen);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(right, bottomY - ballR * 0.15);
        ctx.lineTo(right, bottomY - ballR * 0.15 - drawnLen);
        ctx.stroke();
        ctx.restore();
      }
    }
    drawLiquidGlow(ctx, left, topY, width, height, level, palette, time) {
      const fillH = height * clamp(level, 0, 1);
      const surfaceY = topY + height - fillH;
      const waveAmp = (1 - Math.abs(level - 0.5) * 1.8) * 3.5 + 1.2;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(left - 2, topY + height + 2);
      ctx.lineTo(left - 2, surfaceY);
      const steps = 16;
      for (let s = 0; s <= steps; s++) {
        const frac = s / steps;
        const px = left - 2 + (width + 4) * frac;
        const wave = Math.sin(frac * Math.PI * 2 + time * 2.2) * waveAmp * 0.65 + Math.cos(frac * Math.PI * 3 - time * 1.5) * waveAmp * 0.35;
        ctx.lineTo(px, surfaceY + wave);
      }
      ctx.lineTo(left + width + 2, topY + height + 2);
      ctx.closePath();
      const liqGrad = ctx.createLinearGradient(0, surfaceY, 0, topY + height);
      liqGrad.addColorStop(0, palette.liquidTop);
      liqGrad.addColorStop(0.35, `rgba(${palette.glowRgb}, 0.20)`);
      liqGrad.addColorStop(1, palette.liquidBottom);
      ctx.fillStyle = liqGrad;
      ctx.fill();
      if (level < 0.995) {
        ctx.beginPath();
        for (let s = 0; s <= steps; s++) {
          const frac = s / steps;
          const px = left + width * frac;
          const wave = Math.sin(frac * Math.PI * 2 + time * 2.2) * waveAmp * 0.65 + Math.cos(frac * Math.PI * 3 - time * 1.5) * waveAmp * 0.35;
          if (s === 0) ctx.moveTo(px, surfaceY + wave);
          else ctx.lineTo(px, surfaceY + wave);
        }
        ctx.strokeStyle = `rgba(${palette.glowRgb}, ${0.58 * clamp(level * 4, 0, 1)})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.restore();
    }
    drawTubeFrontAndMouths(ctx, tube, vis, state, ballR, isGamepadFocused) {
      const { cx, topY, bottomY, width, height } = tube;
      const halfW = width * 0.5;
      const left = cx - halfW;
      const fillAlpha = easeOutCubic(state.fillProgress);
      if (vis.liquidLevel > 0.01 && fillAlpha > 0.05) {
        const palette = BALL_PALETTES[vis.liquidColor];
        const fillH = height * clamp(vis.liquidLevel, 0, 1);
        const surfaceY = topY + height - fillH;
        ctx.save();
        this.traceTubeBodyPath(ctx, left, topY, width, height, ballR * 0.42);
        ctx.clip();
        const frontGlow = ctx.createLinearGradient(0, surfaceY, 0, bottomY);
        frontGlow.addColorStop(0, `rgba(${palette.glowRgb}, ${0.14 * vis.liquidLevel})`);
        frontGlow.addColorStop(1, `rgba(${palette.glowRgb}, ${0.06 * vis.liquidLevel})`);
        ctx.fillStyle = frontGlow;
        ctx.fillRect(left, surfaceY, width, fillH);
        ctx.restore();
      }
      const drawP = easeInOutCubic(state.outlineProgress);
      this.drawMouth(
        ctx,
        cx,
        topY,
        width,
        ballR,
        "top",
        vis.topDip,
        vis.topHover,
        drawP,
        vis.liquidLevel,
        vis.liquidColor,
        isGamepadFocused
      );
      this.drawMouth(
        ctx,
        cx,
        bottomY,
        width,
        ballR,
        "bottom",
        vis.bottomDip,
        vis.bottomHover,
        drawP,
        vis.liquidLevel,
        vis.liquidColor,
        isGamepadFocused
      );
    }
    drawMouth(ctx, cx, mouthY, tubeWidth, ballR, end, dip, hover, drawProgress, liquidLevel, liquidColor, isFocused) {
      const dir = end === "top" ? 1 : -1;
      const y = mouthY + dir * dip;
      const rx = tubeWidth * 0.48 - Math.abs(dip) * 0.14;
      const ry = Math.max(4.5, ballR * 0.24);
      ctx.save();
      if (drawProgress > 0.35) {
        const openAlpha = clamp((drawProgress - 0.35) / 0.65, 0, 1);
        ctx.fillStyle = `rgba(5, 5, 8, ${0.82 * openAlpha})`;
        ctx.beginPath();
        ctx.ellipse(cx, y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      const sweep = Math.PI * 2 * clamp(drawProgress, 0, 1);
      if (sweep > 0.02) {
        const baseAlpha = 0.17 + hover * 0.24 + clamp(dip / 8, 0, 1) * 0.18 + (isFocused ? 0.14 : 0);
        ctx.strokeStyle = liquidLevel > 0.4 ? `rgba(${BALL_PALETTES[liquidColor].glowRgb}, ${Math.min(0.6, baseAlpha + liquidLevel * 0.2)})` : `rgba(255, 255, 255, ${Math.min(0.55, baseAlpha)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        const startAngle = end === "top" ? -Math.PI * 0.5 : Math.PI * 0.5;
        ctx.ellipse(cx, y, rx, ry, 0, startAngle, startAngle + sweep);
        ctx.stroke();
      }
      if (drawProgress > 0.7) {
        const notchAlpha = clamp((drawProgress - 0.7) / 0.3, 0, 1) * (0.14 + hover * 0.28 + clamp(dip / 8, 0, 1) * 0.16);
        const notchY = y - dir * (ry + Math.max(7, ballR * 0.34)) + dir * dip * 0.35;
        const notchW = Math.max(4, ballR * 0.2);
        const notchH = Math.max(2.5, ballR * 0.12);
        ctx.strokeStyle = `rgba(255, 255, 255, ${notchAlpha})`;
        ctx.lineWidth = 1;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(cx - notchW, notchY - dir * notchH);
        ctx.lineTo(cx, notchY + dir * notchH);
        ctx.lineTo(cx + notchW, notchY - dir * notchH);
        ctx.stroke();
      }
      ctx.restore();
    }
    drawBall(ctx, ball, radius, fillProgress) {
      const alpha = clamp(ball.alpha * easeOutCubic(fillProgress), 0, 1);
      if (alpha <= 0.01) return;
      const palette = BALL_PALETTES[ball.color];
      const r = radius;
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.translate(ball.x, ball.y);
      ctx.scale(ball.scaleX, ball.scaleY);
      const haloR = r * 1.68;
      const halo = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, haloR);
      halo.addColorStop(0, `rgba(${palette.glowRgb}, 0.22)`);
      halo.addColorStop(0.55, `rgba(${palette.glowRgb}, 0.07)`);
      halo.addColorStop(1, `rgba(${palette.glowRgb}, 0)`);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.fill();
      const sphereGrad = ctx.createRadialGradient(
        -r * 0.28,
        -r * 0.32,
        r * 0.06,
        0,
        0,
        r * 1.04
      );
      sphereGrad.addColorStop(0, palette.highlight);
      sphereGrad.addColorStop(0.28, palette.core);
      sphereGrad.addColorStop(0.72, palette.mid);
      sphereGrad.addColorStop(1, palette.deep);
      ctx.fillStyle = sphereGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      const rimGrad = ctx.createRadialGradient(r * 0.22, r * 0.36, r * 0.1, 0, 0, r);
      rimGrad.addColorStop(0, `rgba(${palette.glowRgb}, 0.24)`);
      rimGrad.addColorStop(0.65, "rgba(255,255,255,0)");
      rimGrad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = rimGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(-r * 0.3, -r * 0.32);
      ctx.rotate(-Math.PI * 0.22);
      const hlGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.44);
      hlGrad.addColorStop(0, "rgba(255, 255, 255, 0.52)");
      hlGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.16)");
      hlGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = hlGrad;
      ctx.scale(1.18, 0.72);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.44, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();
    }
    drawHandCradle(ctx, layout, state) {
      const { handX, handY, ballRadius } = layout;
      const p = easeOutCubic(state.outlineProgress);
      if (p <= 0.01) return;
      ctx.save();
      const arcR = ballRadius * 1.42;
      const sweep = Math.PI * 0.56 * p;
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.14 * p})`;
      ctx.lineWidth = 1;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(handX, handY, arcR, Math.PI * 0.5 - sweep * 0.5, Math.PI * 0.5 + sweep * 0.5);
      ctx.stroke();
      ctx.restore();
    }
    drawLevelDots(ctx, layout, level) {
      const { cx, dotsY } = layout;
      const tens = Math.floor((level - 1) / 10);
      const ones = (level - 1) % 10 + 1;
      const totalItems = tens + ones;
      const spacing = 12;
      const startX = cx - (totalItems - 1) * spacing * 0.5;
      ctx.save();
      for (let i = 0; i < totalItems; i++) {
        const x = startX + i * spacing;
        if (i < tens) {
          ctx.strokeStyle = "rgba(255, 255, 255, 0.34)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(x, dotsY, 3.2, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          const isCurrent = i === totalItems - 1;
          ctx.fillStyle = isCurrent ? "rgba(255, 255, 255, 0.58)" : "rgba(255, 255, 255, 0.22)";
          ctx.beginPath();
          ctx.arc(x, dotsY, isCurrent ? 2.4 : 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
    drawUndoIcon(ctx, btn, enabled, hover, press) {
      const r = btn.iconRadius;
      const scale = 1 - press * 0.14;
      const alpha = enabled ? 0.34 + hover * 0.32 + press * 0.16 : 0.12;
      ctx.save();
      ctx.translate(btn.x, btn.y + press * 1.5);
      ctx.scale(scale, scale);
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.lineWidth = 1.25;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.arc(0, r * 0.15, r * 0.72, -Math.PI * 0.85, Math.PI * 0.38, false);
      ctx.stroke();
      const ax = Math.cos(-Math.PI * 0.85) * r * 0.72;
      const ay = r * 0.15 + Math.sin(-Math.PI * 0.85) * r * 0.72;
      ctx.beginPath();
      ctx.moveTo(ax - r * 0.08, ay - r * 0.42);
      ctx.lineTo(ax - r * 0.12, ay + r * 0.05);
      ctx.lineTo(ax + r * 0.36, ay + r * 0.02);
      ctx.stroke();
      ctx.restore();
    }
    drawRestartIcon(ctx, btn, hover, press) {
      const r = btn.iconRadius;
      const scale = 1 - press * 0.14;
      const alpha = 0.34 + hover * 0.32 + press * 0.16;
      ctx.save();
      ctx.translate(btn.x, btn.y + press * 1.5);
      ctx.scale(scale, scale);
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.lineWidth = 1.25;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const startA = -Math.PI * 0.35;
      const endA = Math.PI * 1.32;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.74, startA, endA, false);
      ctx.stroke();
      const ax = Math.cos(startA) * r * 0.74;
      const ay = Math.sin(startA) * r * 0.74;
      ctx.beginPath();
      ctx.moveTo(ax - r * 0.36, ay - r * 0.08);
      ctx.lineTo(ax + r * 0.08, ay + r * 0.06);
      ctx.lineTo(ax + r * 0.04, ay - r * 0.38);
      ctx.stroke();
      ctx.restore();
    }
    drawTutorialHand(ctx, tube, end, ballR, phase, alpha) {
      const t = phase % 1;
      let tapOffset = 0;
      let rippleP = -1;
      if (t >= 0.25 && t < 0.45) {
        tapOffset = easeInOutCubic((t - 0.25) / 0.2);
      } else if (t >= 0.45 && t < 0.7) {
        tapOffset = 1 - easeOutCubic((t - 0.45) / 0.25);
        rippleP = (t - 0.45) / 0.45;
      } else if (t >= 0.7 && t < 0.9) {
        rippleP = (t - 0.45) / 0.45;
      }
      const mouthY = end === "top" ? tube.topMouthY : tube.bottomMouthY;
      const s = Math.max(0.75, Math.min(1.15, ballR / 24));
      if (rippleP >= 0 && rippleP <= 1) {
        const rp = easeOutCubic(rippleP);
        ctx.save();
        ctx.globalAlpha *= alpha * (1 - rp) * 0.42;
        ctx.strokeStyle = "rgba(200, 204, 218, 0.75)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(tube.cx, mouthY, 8 * s + rp * 18 * s, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      const handX = tube.cx + 15 * s - tapOffset * 6 * s;
      const handY = mouthY + (end === "top" ? -13 : 13) * s + tapOffset * (end === "top" ? 8 : -8) * s;
      ctx.save();
      ctx.globalAlpha *= alpha * 0.58;
      ctx.translate(handX, handY);
      ctx.scale(s, s);
      ctx.rotate(-0.32 - tapOffset * 0.12);
      ctx.strokeStyle = "rgba(186, 190, 204, 0.9)";
      ctx.fillStyle = "rgba(130, 134, 148, 0.22)";
      ctx.lineWidth = 1.2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(2.4, -0.5, 2.8, 2.5);
      ctx.lineTo(3.2, 10.5);
      ctx.quadraticCurveTo(5.8, 9.8, 6.4, 12.2);
      ctx.quadraticCurveTo(8.8, 11.6, 9.4, 14);
      ctx.quadraticCurveTo(11.4, 14.2, 11.2, 17.5);
      ctx.quadraticCurveTo(10.8, 22.8, 5.4, 23.6);
      ctx.quadraticCurveTo(-0.8, 24, -3.2, 19.6);
      ctx.lineTo(-5.8, 15.2);
      ctx.quadraticCurveTo(-7, 13, -4.8, 12);
      ctx.quadraticCurveTo(-3.2, 11.4, -2.2, 13.4);
      ctx.lineTo(-2.4, 2.6);
      ctx.quadraticCurveTo(-2.2, -0.4, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    traceTubeBodyPath(ctx, x, y, w, h, r) {
      const cr = Math.min(r, w * 0.5, h * 0.5);
      ctx.beginPath();
      ctx.moveTo(x + cr, y);
      ctx.lineTo(x + w - cr, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
      ctx.lineTo(x + w, y + h - cr);
      ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
      ctx.lineTo(x + cr, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
      ctx.lineTo(x, y + cr);
      ctx.quadraticCurveTo(x, y, x + cr, y);
      ctx.closePath();
    }
    drawTitleScreen(ctx, layout, state) {
      const { viewW, viewH, cx } = layout;
      const minDim = Math.min(viewW, viewH);
      const pearlR = clamp(minDim * 0.064, 20, 36);
      const breathWave = Math.sin(state.time * 1.15);
      const pearlScale = 1 + breathWave * 0.032;
      const pearlY = viewH * 0.51 + Math.sin(state.time * 0.95) * 3.2;
      ctx.save();
      const outerHaloR = pearlR * (2.6 + breathWave * 0.22);
      const outerHalo = ctx.createRadialGradient(cx, pearlY, pearlR * 0.4, cx, pearlY, outerHaloR);
      outerHalo.addColorStop(0, `rgba(234, 239, 252, ${0.11 + breathWave * 0.025})`);
      outerHalo.addColorStop(0.55, `rgba(234, 239, 252, ${0.035 + breathWave * 0.01})`);
      outerHalo.addColorStop(1, "rgba(234, 239, 252, 0)");
      ctx.fillStyle = outerHalo;
      ctx.beginPath();
      ctx.arc(cx, pearlY, outerHaloR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      this.drawBall(
        ctx,
        {
          id: 0,
          color: "pearl",
          x: cx,
          y: pearlY,
          scaleX: pearlScale,
          scaleY: pearlScale,
          alpha: 1,
          inTube: -1,
          zOrder: 1
        },
        pearlR,
        1
      );
      const titleSize = clamp(minDim * 0.056, 17, 28);
      const titleTracking = titleSize * 0.36;
      const titleY = Math.max(layout.muteBtn.y + 44, pearlY - pearlR * 2.75);
      ctx.save();
      ctx.font = `200 ${titleSize.toFixed(1)}px "Helvetica Neue", "Inter", "Avenir Next", "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = "rgba(242, 244, 248, 0.88)";
      ctx.textBaseline = "middle";
      this.drawTrackedText(ctx, "push through", cx, titleY, titleTracking);
      const cueSize = clamp(minDim * 0.028, 10.5, 13);
      const cueTracking = cueSize * 0.28;
      const cueY = Math.min(viewH - 36, pearlY + pearlR * 3.1);
      const cueAlpha = 0.24 + Math.sin(state.time * 1.35) * 0.07;
      ctx.font = `200 ${cueSize.toFixed(1)}px "Helvetica Neue", "Inter", "Avenir Next", "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = `rgba(242, 244, 248, ${cueAlpha.toFixed(3)})`;
      this.drawTrackedText(ctx, "tap to begin", cx, cueY, cueTracking);
      ctx.restore();
    }
    drawTrackedText(ctx, text, cx, y, tracking) {
      const chars = Array.from(text);
      const widths = chars.map((ch) => ctx.measureText(ch).width);
      const totalW = widths.reduce((sum, w) => sum + w, 0) + Math.max(0, chars.length - 1) * tracking;
      let cursorX = cx - totalW * 0.5;
      ctx.textAlign = "left";
      for (let i = 0; i < chars.length; i++) {
        ctx.fillText(chars[i], cursorX, y);
        cursorX += widths[i] + tracking;
      }
    }
    drawMuteIcon(ctx, btn, muted, hover, press) {
      const r = btn.iconRadius;
      const scale = 1 - press * 0.14;
      const baseAlpha = muted ? 0.24 : 0.34;
      const alpha = baseAlpha + hover * 0.32 + press * 0.16;
      ctx.save();
      ctx.translate(btn.x, btn.y + press * 1.5);
      ctx.scale(scale, scale);
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.lineWidth = 1.25;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, -r * 0.24);
      ctx.lineTo(-r * 0.38, -r * 0.24);
      ctx.lineTo(r * 0.04, -r * 0.58);
      ctx.lineTo(r * 0.04, r * 0.58);
      ctx.lineTo(-r * 0.38, r * 0.24);
      ctx.lineTo(-r * 0.72, r * 0.24);
      ctx.closePath();
      ctx.stroke();
      if (muted) {
        ctx.beginPath();
        ctx.moveTo(r * 0.32, -r * 0.24);
        ctx.lineTo(r * 0.74, r * 0.24);
        ctx.moveTo(r * 0.74, -r * 0.24);
        ctx.lineTo(r * 0.32, r * 0.24);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(r * 0.06, 0, r * 0.38, -Math.PI * 0.32, Math.PI * 0.32);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(r * 0.06, 0, r * 0.68, -Math.PI * 0.34, Math.PI * 0.34);
        ctx.stroke();
      }
      ctx.restore();
    }
    drawTimerToggleIcon(ctx, btn, enabled, hover, press) {
      const r = btn.iconRadius;
      const scale = 1 - press * 0.14;
      const baseAlpha = enabled ? 0.62 : 0.26;
      const alpha = baseAlpha + hover * 0.28 + press * 0.14;
      ctx.save();
      ctx.translate(btn.x, btn.y + press * 1.5);
      ctx.scale(scale, scale);
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.lineWidth = 1.25;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.arc(0, r * 0.08, r * 0.64, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.2, -r * 0.72);
      ctx.lineTo(r * 0.2, -r * 0.72);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, r * 0.08);
      ctx.lineTo(0, -r * 0.28);
      ctx.moveTo(0, r * 0.08);
      ctx.lineTo(r * 0.28, r * 0.22);
      ctx.stroke();
      if (enabled) {
        ctx.fillStyle = `rgba(242, 244, 248, ${Math.min(0.85, alpha + 0.1)})`;
        ctx.beginPath();
        ctx.arc(0, r * 1.02, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    drawRelaxedTimer(ctx, layout, state) {
      const firstTube = layout.tubes[0];
      const tubeTopY = firstTube ? firstTube.topY : layout.dotsY + 48;
      const barY = Math.min(layout.dotsY + 17, (layout.dotsY + tubeTopY) * 0.5);
      const frac = state.timerDuration > 0 ? clamp(state.timerRemaining / state.timerDuration, 0, 1) : 0;
      const barW = clamp(layout.viewW * 0.26, 68, 116);
      const leftX = layout.cx - barW * 0.5;
      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
      ctx.lineWidth = 1.25;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(leftX, barY);
      ctx.lineTo(leftX + barW, barY);
      ctx.stroke();
      if (frac > 2e-3) {
        const lowBlend = frac < 0.2 ? 1 - frac / 0.2 : 0;
        const rCol = Math.round(242 + (245 - 242) * lowBlend);
        const gCol = Math.round(244 + (175 - 244) * lowBlend);
        const bCol = Math.round(248 + (82 - 248) * lowBlend);
        ctx.strokeStyle = `rgba(${rCol}, ${gCol}, ${bCol}, ${0.34 + lowBlend * 0.14})`;
        ctx.beginPath();
        ctx.moveTo(leftX, barY);
        ctx.lineTo(leftX + barW * frac, barY);
        ctx.stroke();
      } else if (state.timerExpired) {
        const pulse = 0.22 + state.timerExpiredPulse * 0.35 + Math.sin(state.time * 1.6) * 0.06;
        ctx.strokeStyle = `rgba(245, 166, 56, ${clamp(pulse, 0.1, 0.6)})`;
        ctx.beginPath();
        ctx.moveTo(leftX, barY);
        ctx.lineTo(leftX + barW, barY);
        ctx.stroke();
      }
      const secs = Math.max(0, Math.ceil(state.timerRemaining));
      const mins = Math.floor(secs / 60);
      const rem = secs % 60;
      const label = `${mins}:${rem < 10 ? "0" : ""}${rem}`;
      ctx.font = '300 10px "Helvetica Neue", "Inter", "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = state.timerExpired ? `rgba(245, 175, 82, ${(0.42 + state.timerExpiredPulse * 0.28).toFixed(3)})` : "rgba(242, 244, 248, 0.34)";
      ctx.fillText(label, leftX + barW + 8, barY + 0.5);
      ctx.restore();
    }
  };

  // src/game.ts
  var PushThroughGame = class {
    canvas;
    ctx;
    renderer = new Renderer();
    audio;
    layout;
    puzzle;
    history = [];
    moves = 0;
    screen = "title";
    phase = "drawing";
    phaseTime = 0;
    time = 0;
    paused = false;
    outlineProgress = 0;
    fillProgress = 0;
    sceneAlpha = 1;
    celebrateProgress = 0;
    ballMotions = /* @__PURE__ */ new Map();
    tubeMotions = [];
    ripples = [];
    undoHover = new Spring(0, 220, 26);
    undoPress = new Spring(0, 260, 22);
    restartHover = new Spring(0, 220, 26);
    restartPress = new Spring(0, 260, 22);
    muteHover = new Spring(0, 220, 26);
    mutePress = new Spring(0, 260, 22);
    timerHover = new Spring(0, 220, 26);
    timerPress = new Spring(0, 260, 22);
    muted;
    timerMode;
    timerDuration = 43;
    timerRemaining = 43;
    timerExpired = false;
    timerExpiredPulse = 0;
    tutorialDismissed = false;
    tutorialAlpha = new Spring(0, 90, 18);
    tutorialPhase = 0;
    queuedMove = null;
    inputCooldown = 0;
    // Optional hardware gamepad state
    gamepadFocusTube = -1;
    prevGamepadButtons = [];
    dpr = 1;
    viewW = 390;
    viewH = 844;
    constructor(canvas) {
      this.canvas = canvas;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("2D canvas context unavailable");
      this.ctx = ctx;
      this.muted = readMutedSync();
      this.timerMode = readTimerModeSync();
      this.audio = new AmbientAudio(this.muted);
      this.puzzle = generateLevel(1);
      this.layout = computeLayout(this.viewW, this.viewH, this.puzzle.tubeCount);
      this.resize();
      this.initLevelVisuals(true);
      this.bindEvents();
      void loadSavedLevel().then((saved) => {
        if (saved && saved > 1 && this.puzzle.level === 1 && this.moves === 0) {
          this.loadLevel(saved, false);
        }
      });
      void loadMutedSetting().then((savedMuted) => {
        if (savedMuted !== null && savedMuted !== this.muted) {
          this.muted = savedMuted;
          this.audio.setMuted(this.muted);
        }
      });
      void loadTimerModeSetting().then((savedTimer) => {
        if (savedTimer !== null && savedTimer !== this.timerMode) {
          this.timerMode = savedTimer;
          this.resetLevelTimer();
        }
      });
    }
    bindEvents() {
      window.addEventListener("resize", this.handleResize);
      window.addEventListener("orientationchange", this.handleResize);
      window.visualViewport?.addEventListener("resize", this.handleResize);
      this.canvas.addEventListener("pointerdown", this.handlePointerDown);
      this.canvas.addEventListener("pointermove", this.handlePointerMove);
      this.canvas.addEventListener("pointerleave", this.handlePointerLeave);
      this.canvas.addEventListener("contextmenu", this.handleContextMenu);
      window.addEventListener("keydown", this.handleKeyDown);
    }
    destroy() {
      window.removeEventListener("resize", this.handleResize);
      window.removeEventListener("orientationchange", this.handleResize);
      window.visualViewport?.removeEventListener("resize", this.handleResize);
      this.canvas.removeEventListener("pointerdown", this.handlePointerDown);
      this.canvas.removeEventListener("pointermove", this.handlePointerMove);
      this.canvas.removeEventListener("pointerleave", this.handlePointerLeave);
      this.canvas.removeEventListener("contextmenu", this.handleContextMenu);
      window.removeEventListener("keydown", this.handleKeyDown);
      this.audio.destroy();
    }
    handleContextMenu = (e) => {
      e.preventDefault();
    };
    handleResize = () => {
      this.resize();
    };
    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const vpW = window.visualViewport?.width || window.innerWidth || 390;
      const vpH = window.visualViewport?.height || window.innerHeight || 844;
      this.viewW = Math.max(240, rect.width || vpW);
      this.viewH = Math.max(280, rect.height || vpH);
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(this.viewW * this.dpr);
      const targetH = Math.round(this.viewH * this.dpr);
      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }
      this.layout = computeLayout(this.viewW, this.viewH, this.puzzle.tubeCount);
      this.syncBallTargetsToLayout(true);
    }
    getRelaxedDuration(level) {
      const { shufflePushes } = getLevelParams(level);
      return 25 + shufflePushes * 6;
    }
    resetLevelTimer() {
      this.timerDuration = this.getRelaxedDuration(this.puzzle.level);
      this.timerRemaining = this.timerDuration;
      this.timerExpired = false;
      this.timerExpiredPulse = 0;
    }
    start() {
      this.audio.startOnGesture();
      if (this.screen !== "title") return;
      this.screen = "playing";
      triggerHaptic(8);
      this.initLevelVisuals(true);
    }
    toggleMute() {
      this.muted = !this.muted;
      this.mutePress.impulse(4.5);
      triggerHaptic(6);
      if (!this.muted && this.screen === "playing" && !this.audio.isStarted()) {
        this.audio.startOnGesture();
      }
      this.audio.setMuted(this.muted);
      saveMutedSetting(this.muted);
      return this.muted;
    }
    toggleTimerMode() {
      this.timerMode = !this.timerMode;
      this.timerPress.impulse(4.5);
      triggerHaptic(6);
      this.resetLevelTimer();
      saveTimerModeSetting(this.timerMode);
      return this.timerMode;
    }
    initLevelVisuals(drawIn) {
      this.layout = computeLayout(this.viewW, this.viewH, this.puzzle.tubeCount);
      this.resetLevelTimer();
      this.ballMotions.clear();
      this.ripples = [];
      this.queuedMove = null;
      this.inputCooldown = 0;
      this.tubeMotions = [];
      for (let i = 0; i < this.puzzle.tubeCount; i++) {
        const solved = isTubeSolved(this.puzzle.tubes[i]);
        const colColor = this.puzzle.tubes[i][0]?.color ?? "amber";
        this.tubeMotions.push({
          topDip: new Spring(0, 260, 20),
          bottomDip: new Spring(0, 260, 20),
          topHover: new Spring(0, 210, 26),
          bottomHover: new Spring(0, 210, 26),
          liquid: new Spring(solved ? 1 : 0, 32, 11.5),
          liquidColor: colColor
        });
      }
      for (let t = 0; t < this.puzzle.tubes.length; t++) {
        const tubeLayout = this.layout.tubes[t];
        for (let s = 0; s < this.puzzle.tubes[t].length; s++) {
          const entity = this.puzzle.tubes[t][s];
          const bx = tubeLayout.cx;
          const by = tubeLayout.slotY[s];
          this.ballMotions.set(entity.id, {
            id: entity.id,
            x: new Spring(bx, 150, 22),
            y: new Spring(by, 150, 22),
            scaleX: new Spring(1, 220, 22),
            scaleY: new Spring(1, 220, 22),
            delay: 0,
            pendingTargetX: bx,
            pendingTargetY: by,
            flight: null,
            zOrder: 0
          });
        }
      }
      const held = this.puzzle.held;
      this.ballMotions.set(held.id, {
        id: held.id,
        x: new Spring(this.layout.handX, 140, 21),
        y: new Spring(this.layout.handY, 140, 21),
        scaleX: new Spring(1, 220, 22),
        scaleY: new Spring(1, 220, 22),
        delay: 0,
        pendingTargetX: this.layout.handX,
        pendingTargetY: this.layout.handY,
        flight: null,
        zOrder: 1
      });
      if (drawIn) {
        this.phase = "drawing";
        this.phaseTime = 0;
        this.outlineProgress = 0;
        this.fillProgress = 0;
        this.sceneAlpha = 1;
        this.celebrateProgress = 0;
      } else {
        this.phase = "playing";
        this.phaseTime = 0;
        this.outlineProgress = 1;
        this.fillProgress = 1;
        this.sceneAlpha = 1;
        this.celebrateProgress = 0;
      }
      if (this.puzzle.level === 1 && !this.tutorialDismissed) {
        this.tutorialPhase = 0;
        this.tutorialAlpha.snap(0);
        this.tutorialAlpha.target = 1;
      } else {
        this.tutorialAlpha.target = 0;
      }
    }
    syncBallTargetsToLayout(snap) {
      for (let t = 0; t < this.puzzle.tubes.length; t++) {
        const tubeLayout = this.layout.tubes[t];
        for (let s = 0; s < this.puzzle.tubes[t].length; s++) {
          const entity = this.puzzle.tubes[t][s];
          const m = this.ballMotions.get(entity.id);
          if (!m) continue;
          const bx = tubeLayout.cx;
          const by = tubeLayout.slotY[s];
          m.pendingTargetX = bx;
          m.pendingTargetY = by;
          if (snap && !m.flight) {
            m.x.snap(bx);
            m.y.snap(by);
          } else if (!m.flight && m.delay <= 0) {
            m.x.target = bx;
            m.y.target = by;
          }
        }
      }
      const heldM = this.ballMotions.get(this.puzzle.held.id);
      if (heldM) {
        heldM.pendingTargetX = this.layout.handX;
        heldM.pendingTargetY = this.layout.handY;
        if (snap && !heldM.flight) {
          heldM.x.snap(this.layout.handX);
          heldM.y.snap(this.layout.handY);
        } else if (!heldM.flight && heldM.delay <= 0) {
          heldM.x.target = this.layout.handX;
          heldM.y.target = this.layout.handY;
        }
      }
    }
    loadLevel(level, persist = true) {
      const safeLevel = Math.max(1, Math.floor(level));
      this.puzzle = generateLevel(safeLevel);
      this.history = [];
      this.moves = 0;
      if (safeLevel > 1) {
        this.tutorialDismissed = true;
      }
      this.initLevelVisuals(true);
      if (persist) {
        saveLevel(safeLevel);
      }
    }
    restart() {
      if (this.phase === "celebrating" || this.phase === "fading_out") return;
      this.restartPress.impulse(4.5);
      triggerHaptic(8);
      this.puzzle = buildEntitiesFromSnapshot(
        this.puzzle.level,
        this.puzzle.initialTubes,
        this.puzzle.initialHeld,
        this.puzzle.solutionHint
      );
      this.history = [];
      this.moves = 0;
      this.initLevelVisuals(true);
    }
    undo() {
      if (this.phase !== "playing" && this.phase !== "drawing") return false;
      if (this.history.length === 0) return false;
      if (this.inputCooldown > 0) return false;
      const lastMove = this.history.pop();
      this.undoPress.impulse(4.5);
      return this.executePush(lastMove.tubeIndex, oppositeEnd(lastMove.end), true);
    }
    push(tubeIndex, end) {
      if (tubeIndex < 0 || tubeIndex >= this.puzzle.tubeCount) return false;
      if (this.phase === "celebrating" || this.phase === "fading_out") return false;
      if (this.phase === "drawing") {
        if (this.fillProgress < 0.35) return false;
        this.phase = "playing";
        this.outlineProgress = 1;
        this.fillProgress = 1;
      }
      if (this.inputCooldown > 0) {
        this.queuedMove = { tubeIndex, end };
        return true;
      }
      return this.executePush(tubeIndex, end, false);
    }
    executePush(tubeIndex, end, isUndo) {
      const tube = this.puzzle.tubes[tubeIndex];
      const tubeLayout = this.layout.tubes[tubeIndex];
      const tubeMotion = this.tubeMotions[tubeIndex];
      if (!tube || !tubeLayout || !tubeMotion) return false;
      if (this.puzzle.level === 1 && !this.tutorialDismissed) {
        this.tutorialDismissed = true;
        this.tutorialAlpha.target = 0;
      }
      if (!isUndo) {
        this.history.push({ tubeIndex, end });
        this.moves += 1;
      } else {
        this.moves = Math.max(0, this.moves - 1);
      }
      this.inputCooldown = 0.2;
      triggerHaptic(10);
      if (end === "top") {
        tubeMotion.topDip.impulse(145);
      } else {
        tubeMotion.bottomDip.impulse(145);
      }
      this.ripples.push({ tubeIndex, end, progress: 0 });
      const enteringBall = this.puzzle.held;
      let exitingBall;
      if (end === "top") {
        exitingBall = tube[BALLS_PER_TUBE - 1];
        for (let i = BALLS_PER_TUBE - 1; i > 0; i--) {
          tube[i] = tube[i - 1];
          tube[i].slotIndex = i;
        }
        tube[0] = enteringBall;
        enteringBall.tubeIndex = tubeIndex;
        enteringBall.slotIndex = 0;
      } else {
        exitingBall = tube[0];
        for (let i = 0; i < BALLS_PER_TUBE - 1; i++) {
          tube[i] = tube[i + 1];
          tube[i].slotIndex = i;
        }
        tube[BALLS_PER_TUBE - 1] = enteringBall;
        enteringBall.tubeIndex = tubeIndex;
        enteringBall.slotIndex = BALLS_PER_TUBE - 1;
      }
      exitingBall.tubeIndex = -1;
      exitingBall.slotIndex = -1;
      this.puzzle.held = exitingBall;
      const entryMouth = getMouthPosition(tubeLayout, end);
      const exitEnd = oppositeEnd(end);
      const exitMouth = getMouthPosition(tubeLayout, exitEnd);
      const enterM = this.ballMotions.get(enteringBall.id);
      if (enterM) {
        const startX = enterM.x.value;
        const startY = enterM.y.value;
        const targetSlotY = tubeLayout.slotY[enteringBall.slotIndex];
        const br = this.layout.ballRadius;
        const sideSign = tubeLayout.cx < this.layout.cx - 4 ? -1 : tubeLayout.cx > this.layout.cx + 4 ? 1 : end === "top" ? -1 : 1;
        const ctrl1X = end === "top" ? tubeLayout.cx + sideSign * (tubeLayout.width * 1.38 + br * 0.65) : (startX + tubeLayout.cx) * 0.5 + sideSign * br * 0.5;
        const ctrl1Y = end === "top" ? (startY + entryMouth.y) * 0.44 : Math.max(startY, entryMouth.y) + br * 0.85;
        const ctrl2X = tubeLayout.cx;
        const ctrl2Y = end === "top" ? entryMouth.y - br * 2.5 : entryMouth.y + br * 2.1;
        enterM.zOrder = 1;
        enterM.delay = 0;
        enterM.pendingTargetX = tubeLayout.cx;
        enterM.pendingTargetY = targetSlotY;
        enterM.flight = {
          startX,
          startY,
          ctrl1X,
          ctrl1Y,
          ctrl2X,
          ctrl2Y,
          endX: tubeLayout.cx,
          endY: targetSlotY,
          progress: new Spring(0, 118, 20.5),
          delay: 0,
          kind: "enter",
          squashDone: false
        };
        enterM.flight.progress.target = 1;
      }
      const staggerStep = 0.032;
      if (end === "top") {
        for (let s = 1; s < BALLS_PER_TUBE; s++) {
          const b = tube[s];
          const m = this.ballMotions.get(b.id);
          if (!m) continue;
          m.flight = null;
          m.zOrder = 0;
          m.delay = s * staggerStep;
          m.pendingTargetX = tubeLayout.cx;
          m.pendingTargetY = tubeLayout.slotY[s];
          m.scaleX.impulse(0.45);
          m.scaleY.impulse(-0.45);
        }
      } else {
        for (let s = BALLS_PER_TUBE - 2; s >= 0; s--) {
          const b = tube[s];
          const m = this.ballMotions.get(b.id);
          if (!m) continue;
          const order = BALLS_PER_TUBE - 1 - s;
          m.flight = null;
          m.zOrder = 0;
          m.delay = order * staggerStep;
          m.pendingTargetX = tubeLayout.cx;
          m.pendingTargetY = tubeLayout.slotY[s];
          m.scaleX.impulse(0.45);
          m.scaleY.impulse(-0.45);
        }
      }
      const exitM = this.ballMotions.get(exitingBall.id);
      if (exitM) {
        const startX = exitM.x.value;
        const startY = exitM.y.value;
        const br = this.layout.ballRadius;
        const sideSign = tubeLayout.cx < this.layout.cx - 4 ? -1 : tubeLayout.cx > this.layout.cx + 4 ? 1 : exitEnd === "top" ? 1 : -1;
        const ctrl1X = tubeLayout.cx;
        const ctrl1Y = exitEnd === "top" ? exitMouth.y - br * 2.6 : exitMouth.y + br * 1.9;
        const ctrl2X = exitEnd === "top" ? tubeLayout.cx + sideSign * (tubeLayout.width * 1.42 + br * 0.7) : (tubeLayout.cx + this.layout.handX) * 0.5 + sideSign * br * 0.5;
        const ctrl2Y = exitEnd === "top" ? (exitMouth.y + this.layout.handY) * 0.48 : this.layout.handY + br * 0.35;
        exitM.zOrder = 1;
        exitM.delay = 0;
        exitM.pendingTargetX = this.layout.handX;
        exitM.pendingTargetY = this.layout.handY;
        exitM.flight = {
          startX,
          startY,
          ctrl1X,
          ctrl1Y,
          ctrl2X,
          ctrl2Y,
          endX: this.layout.handX,
          endY: this.layout.handY,
          progress: new Spring(0, 92, 18.2),
          delay: staggerStep * 3.1,
          kind: "exit_to_hand",
          squashDone: false
        };
        exitM.flight.progress.target = 1;
      }
      if (exitEnd === "top") {
        tubeMotion.topDip.impulse(-58);
      } else {
        tubeMotion.bottomDip.impulse(-58);
      }
      this.updateLiquidTargets();
      if (isPuzzleSolved(this.puzzle.tubes, this.puzzle.held)) {
        this.phase = "celebrating";
        this.phaseTime = 0;
        this.celebrateProgress = 0;
        this.queuedMove = null;
        saveLevel(this.puzzle.level + 1);
      }
      return true;
    }
    updateLiquidTargets() {
      for (let i = 0; i < this.puzzle.tubes.length; i++) {
        const tm = this.tubeMotions[i];
        if (!tm) continue;
        if (isTubeSolved(this.puzzle.tubes[i])) {
          tm.liquidColor = this.puzzle.tubes[i][0].color;
          tm.liquid.target = 1;
        } else {
          tm.liquid.target = 0;
        }
      }
    }
    getCanvasPoint(e) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
      };
    }
    hitTestMouth(px, py) {
      let best = null;
      for (const tube of this.layout.tubes) {
        const topDist = Math.hypot(px - tube.cx, py - tube.topMouthY);
        const inUpperTube = Math.abs(px - tube.cx) <= tube.width * 0.68 && py >= tube.topY - tube.mouthHitRadius && py <= tube.topY + tube.height * 0.42;
        if (topDist <= tube.mouthHitRadius || inUpperTube) {
          const d = Math.min(topDist, Math.abs(px - tube.cx) + Math.abs(py - tube.topMouthY) * 0.5);
          if (!best || d < best.dist) {
            best = { move: { tubeIndex: tube.index, end: "top" }, dist: d };
          }
        }
        const botDist = Math.hypot(px - tube.cx, py - tube.bottomMouthY);
        const inLowerTube = Math.abs(px - tube.cx) <= tube.width * 0.68 && py <= tube.bottomY + tube.mouthHitRadius && py >= tube.bottomY - tube.height * 0.42;
        if (botDist <= tube.mouthHitRadius || inLowerTube) {
          const d = Math.min(botDist, Math.abs(px - tube.cx) + Math.abs(py - tube.bottomMouthY) * 0.5);
          if (!best || d < best.dist) {
            best = { move: { tubeIndex: tube.index, end: "bottom" }, dist: d };
          }
        }
      }
      return best ? best.move : null;
    }
    handlePointerDown = (e) => {
      if (!e.isPrimary) return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      this.gamepadFocusTube = -1;
      const { x, y } = this.getCanvasPoint(e);
      if (Math.hypot(x - this.layout.muteBtn.x, y - this.layout.muteBtn.y) <= this.layout.muteBtn.hitRadius) {
        this.toggleMute();
        return;
      }
      if (Math.hypot(x - this.layout.timerBtn.x, y - this.layout.timerBtn.y) <= this.layout.timerBtn.hitRadius) {
        this.toggleTimerMode();
        return;
      }
      if (this.screen === "title") {
        this.start();
        return;
      }
      this.audio.startOnGesture();
      if (Math.hypot(x - this.layout.undoBtn.x, y - this.layout.undoBtn.y) <= this.layout.undoBtn.hitRadius) {
        this.undo();
        return;
      }
      if (Math.hypot(x - this.layout.restartBtn.x, y - this.layout.restartBtn.y) <= this.layout.restartBtn.hitRadius) {
        this.restart();
        return;
      }
      const hit = this.hitTestMouth(x, y);
      if (hit) {
        this.push(hit.tubeIndex, hit.end);
      }
    };
    handlePointerMove = (e) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      const { x, y } = this.getCanvasPoint(e);
      const overMute = Math.hypot(x - this.layout.muteBtn.x, y - this.layout.muteBtn.y) <= this.layout.muteBtn.hitRadius;
      const overTimer = Math.hypot(x - this.layout.timerBtn.x, y - this.layout.timerBtn.y) <= this.layout.timerBtn.hitRadius;
      this.muteHover.target = overMute ? 1 : 0;
      this.timerHover.target = overTimer ? 1 : 0;
      if (this.screen === "title") {
        this.undoHover.target = 0;
        this.restartHover.target = 0;
        for (const tm of this.tubeMotions) {
          tm.topHover.target = 0;
          tm.bottomHover.target = 0;
        }
        this.canvas.style.cursor = "pointer";
        return;
      }
      const overUndo = Math.hypot(x - this.layout.undoBtn.x, y - this.layout.undoBtn.y) <= this.layout.undoBtn.hitRadius;
      const overRestart = Math.hypot(x - this.layout.restartBtn.x, y - this.layout.restartBtn.y) <= this.layout.restartBtn.hitRadius;
      const hitMouth = !overUndo && !overRestart && !overMute && !overTimer ? this.hitTestMouth(x, y) : null;
      this.undoHover.target = overUndo && this.history.length > 0 ? 1 : 0;
      this.restartHover.target = overRestart ? 1 : 0;
      for (let i = 0; i < this.tubeMotions.length; i++) {
        const tm = this.tubeMotions[i];
        tm.topHover.target = hitMouth && hitMouth.tubeIndex === i && hitMouth.end === "top" ? 1 : 0;
        tm.bottomHover.target = hitMouth && hitMouth.tubeIndex === i && hitMouth.end === "bottom" ? 1 : 0;
      }
      const interactive = overMute || overTimer || overUndo && this.history.length > 0 || overRestart || hitMouth !== null;
      this.canvas.style.cursor = interactive ? "pointer" : "default";
    };
    handlePointerLeave = () => {
      this.undoHover.target = 0;
      this.restartHover.target = 0;
      this.muteHover.target = 0;
      this.timerHover.target = 0;
      for (const tm of this.tubeMotions) {
        tm.topHover.target = 0;
        tm.bottomHover.target = 0;
      }
      this.canvas.style.cursor = "default";
    };
    handleKeyDown = (e) => {
      if (e.repeat) return;
      const key = e.key.toLowerCase();
      if (key === "m") {
        this.toggleMute();
        return;
      }
      if (key === "t") {
        this.toggleTimerMode();
        return;
      }
      if (this.screen === "title") {
        if (key === " " || key === "enter") {
          e.preventDefault();
          this.start();
        }
        return;
      }
      if (key === "z" || key === "backspace") {
        this.undo();
      } else if (key === "r") {
        this.restart();
      } else if (key === "1" || key === "q") {
        this.push(0, e.shiftKey ? "bottom" : "top");
      } else if (key === "2" || key === "w") {
        this.push(1, e.shiftKey ? "bottom" : "top");
      } else if (key === "3" || key === "e") {
        this.push(2, e.shiftKey ? "bottom" : "top");
      } else if (key === "a") {
        this.push(0, "bottom");
      } else if (key === "s") {
        this.push(1, "bottom");
      } else if (key === "d") {
        this.push(2, "bottom");
      }
    };
    pollGamepad() {
      if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return;
      const pads = navigator.getGamepads();
      const pad = pads?.[0];
      if (!pad) return;
      const pressed = (idx) => Boolean(pad.buttons[idx]?.pressed);
      const justPressed = (idx) => pressed(idx) && !this.prevGamepadButtons[idx];
      if (this.screen === "title") {
        if (justPressed(0) || justPressed(9)) {
          this.start();
        }
        this.prevGamepadButtons = pad.buttons.map((b) => Boolean(b.pressed));
        return;
      }
      const left = justPressed(14);
      const right = justPressed(15);
      const up = justPressed(12);
      const down = justPressed(13);
      const btnB = justPressed(1);
      const btnY = justPressed(3);
      if (left || right || up || down) {
        if (this.gamepadFocusTube < 0) {
          this.gamepadFocusTube = 0;
        } else if (left) {
          this.gamepadFocusTube = (this.gamepadFocusTube - 1 + this.puzzle.tubeCount) % this.puzzle.tubeCount;
        } else if (right) {
          this.gamepadFocusTube = (this.gamepadFocusTube + 1) % this.puzzle.tubeCount;
        } else if (up) {
          this.push(this.gamepadFocusTube, "top");
        } else if (down) {
          this.push(this.gamepadFocusTube, "bottom");
        }
      }
      if (btnB) this.undo();
      if (btnY) this.restart();
      this.prevGamepadButtons = pad.buttons.map((b) => Boolean(b.pressed));
    }
    step(dt) {
      if (this.paused) return;
      const safeDt = Math.min(Math.max(dt, 0), 0.05);
      this.time += safeDt;
      this.pollGamepad();
      this.muteHover.step(safeDt);
      this.mutePress.step(safeDt);
      this.timerHover.step(safeDt);
      this.timerPress.step(safeDt);
      if (this.screen === "title") {
        return;
      }
      this.phaseTime += safeDt;
      if (this.timerMode && this.phase === "playing") {
        if (this.timerRemaining > 0) {
          this.timerRemaining = Math.max(0, this.timerRemaining - safeDt);
          if (this.timerRemaining === 0 && !this.timerExpired) {
            this.timerExpired = true;
            this.timerExpiredPulse = 1;
          }
        } else if (this.timerExpiredPulse > 0) {
          this.timerExpiredPulse = Math.max(0, this.timerExpiredPulse - safeDt / 1.4);
        }
      }
      if (this.inputCooldown > 0) {
        this.inputCooldown = Math.max(0, this.inputCooldown - safeDt);
        if (this.inputCooldown === 0 && this.queuedMove && this.phase === "playing") {
          const next = this.queuedMove;
          this.queuedMove = null;
          this.executePush(next.tubeIndex, next.end, false);
        }
      }
      if (this.phase === "drawing") {
        this.outlineProgress = clamp(this.phaseTime / 0.52, 0, 1);
        this.fillProgress = clamp((this.phaseTime - 0.32) / 0.56, 0, 1);
        if (this.phaseTime >= 0.9) {
          this.outlineProgress = 1;
          this.fillProgress = 1;
          this.phase = "playing";
          this.phaseTime = 0;
        }
      } else if (this.phase === "celebrating") {
        this.celebrateProgress = clamp(this.phaseTime / 1.45, 0, 1);
        if (this.phaseTime >= 1.55) {
          this.phase = "fading_out";
          this.phaseTime = 0;
        }
      } else if (this.phase === "fading_out") {
        this.sceneAlpha = clamp(1 - this.phaseTime / 0.34, 0, 1);
        if (this.phaseTime >= 0.36) {
          this.loadLevel(this.puzzle.level + 1, true);
        }
      }
      if (this.tutorialAlpha.value > 5e-3 || this.tutorialAlpha.target > 0) {
        this.tutorialPhase += safeDt / 2.2;
        this.tutorialAlpha.step(safeDt);
      }
      this.undoHover.step(safeDt);
      this.undoPress.step(safeDt);
      this.restartHover.step(safeDt);
      this.restartPress.step(safeDt);
      for (const tm of this.tubeMotions) {
        tm.topDip.step(safeDt);
        tm.bottomDip.step(safeDt);
        tm.topHover.step(safeDt);
        tm.bottomHover.step(safeDt);
        tm.liquid.step(safeDt);
      }
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        this.ripples[i].progress += safeDt / 0.45;
        if (this.ripples[i].progress >= 1) {
          this.ripples.splice(i, 1);
        }
      }
      for (const m of this.ballMotions.values()) {
        if (m.flight) {
          if (m.flight.delay > 0) {
            m.flight.delay = Math.max(0, m.flight.delay - safeDt);
          } else {
            const p = m.flight.progress.step(safeDt);
            const t = clamp(p, 0, 1.05);
            const u = 1 - t;
            const u2 = u * u;
            const u3 = u2 * u;
            const t2 = t * t;
            const t3 = t2 * t;
            const bx = u3 * m.flight.startX + 3 * u2 * t * m.flight.ctrl1X + 3 * u * t2 * m.flight.ctrl2X + t3 * m.flight.endX;
            const by = u3 * m.flight.startY + 3 * u2 * t * m.flight.ctrl1Y + 3 * u * t2 * m.flight.ctrl2Y + t3 * m.flight.endY;
            m.x.snap(bx);
            m.y.snap(by);
            if (!m.flight.squashDone && m.flight.kind === "enter" && p >= 0.62) {
              m.flight.squashDone = true;
              m.scaleX.impulse(2.8);
              m.scaleY.impulse(-2.7);
            } else if (!m.flight.squashDone && m.flight.kind === "exit_to_hand" && p >= 0.08) {
              m.flight.squashDone = true;
              m.scaleX.impulse(-2);
              m.scaleY.impulse(2.2);
            }
            if (m.flight.progress.isSettled(8e-3)) {
              m.x.snap(m.flight.endX);
              m.y.snap(m.flight.endY);
              if (m.flight.kind === "enter") {
                m.zOrder = 0;
              }
              m.flight = null;
            }
          }
        } else {
          if (m.delay > 0) {
            m.delay = Math.max(0, m.delay - safeDt);
            if (m.delay === 0) {
              m.x.target = m.pendingTargetX;
              m.y.target = m.pendingTargetY;
            }
          } else {
            m.x.target = m.pendingTargetX;
            m.y.target = m.pendingTargetY;
          }
          m.x.step(safeDt);
          m.y.step(safeDt);
        }
        m.scaleX.step(safeDt);
        m.scaleY.step(safeDt);
      }
    }
    render() {
      this.ctx.save();
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const balls = [];
      for (let t = 0; t < this.puzzle.tubes.length; t++) {
        for (let s = 0; s < this.puzzle.tubes[t].length; s++) {
          const entity = this.puzzle.tubes[t][s];
          const m = this.ballMotions.get(entity.id);
          if (!m) continue;
          balls.push({
            id: entity.id,
            color: entity.color,
            x: m.x.value,
            y: m.y.value,
            scaleX: clamp(m.scaleX.value, 0.78, 1.24),
            scaleY: clamp(m.scaleY.value, 0.78, 1.24),
            alpha: 1,
            inTube: t,
            zOrder: m.zOrder
          });
        }
      }
      const heldEntity = this.puzzle.held;
      const heldM = this.ballMotions.get(heldEntity.id);
      if (heldM) {
        const restBreath = heldM.flight ? 0 : Math.sin(this.time * 1.9) * 2.2;
        const celebratePulse = this.phase === "celebrating" ? Math.sin(this.celebrateProgress * Math.PI) * 0.08 : 0;
        balls.push({
          id: heldEntity.id,
          color: heldEntity.color,
          x: heldM.x.value,
          y: heldM.y.value + restBreath,
          scaleX: clamp(heldM.scaleX.value + celebratePulse, 0.78, 1.24),
          scaleY: clamp(heldM.scaleY.value + celebratePulse, 0.78, 1.24),
          alpha: 1,
          inTube: -1,
          zOrder: 1
        });
      }
      const tubeVis = this.tubeMotions.map((tm) => ({
        topDip: tm.topDip.value,
        bottomDip: tm.bottomDip.value,
        topHover: tm.topHover.value,
        bottomHover: tm.bottomHover.value,
        liquidLevel: tm.liquid.value,
        liquidColor: tm.liquidColor
      }));
      const frameState = {
        screen: this.screen,
        time: this.time,
        level: this.puzzle.level,
        phase: this.phase,
        outlineProgress: this.outlineProgress,
        fillProgress: this.fillProgress,
        sceneAlpha: this.sceneAlpha,
        celebrateProgress: this.celebrateProgress,
        tubes: tubeVis,
        balls,
        ripples: this.ripples,
        canUndo: this.history.length > 0 && this.phase === "playing",
        undoHover: this.undoHover.value,
        undoPress: this.undoPress.value,
        restartHover: this.restartHover.value,
        restartPress: this.restartPress.value,
        muted: this.muted,
        muteHover: this.muteHover.value,
        mutePress: this.mutePress.value,
        timerMode: this.timerMode,
        timerHover: this.timerHover.value,
        timerPress: this.timerPress.value,
        timerRemaining: this.timerRemaining,
        timerDuration: this.timerDuration,
        timerExpired: this.timerExpired,
        timerExpiredPulse: this.timerExpiredPulse,
        tutorialAlpha: this.tutorialAlpha.value,
        tutorialTarget: this.puzzle.solutionHint,
        tutorialPhase: this.tutorialPhase,
        gamepadFocusTube: this.gamepadFocusTube
      };
      this.renderer.render(this.ctx, this.layout, frameState);
      this.ctx.restore();
    }
    getStateSnapshot() {
      let solvedTubes = 0;
      for (const tube of this.puzzle.tubes) {
        if (isTubeSolved(tube)) solvedTubes++;
      }
      return {
        screen: this.screen,
        level: this.puzzle.level,
        phase: this.phase,
        score: Math.max(0, this.puzzle.level - 1),
        moves: this.moves,
        tubeCount: this.puzzle.tubeCount,
        solvedTubes,
        isSolved: isPuzzleSolved(this.puzzle.tubes, this.puzzle.held),
        canUndo: this.history.length > 0,
        tutorialVisible: this.screen === "playing" && this.tutorialAlpha.value > 0.05,
        heldColor: this.puzzle.held.color,
        tubes: this.puzzle.tubes.map((col) => col.map((b) => b.color)),
        muted: this.muted,
        timerMode: this.timerMode,
        timerRemaining: Math.round(this.timerRemaining * 100) / 100,
        timerDuration: this.timerDuration,
        timerExpired: this.timerExpired,
        lives: 1,
        player: {
          heldColor: this.puzzle.held.color,
          moves: this.moves,
          level: this.puzzle.level
        }
      };
    }
    createHandle() {
      const self = this;
      return {
        get state() {
          return self.getStateSnapshot();
        },
        sim: (seconds) => {
          const stepSize = 1 / 60;
          let remaining = Math.max(0, seconds);
          while (remaining > 1e-4) {
            const dt = Math.min(remaining, stepSize);
            self.step(dt);
            remaining -= dt;
          }
          self.render();
        },
        pause: () => {
          self.paused = true;
        },
        resume: () => {
          self.paused = false;
        },
        start: () => self.start(),
        push: (tubeIndex, end) => self.push(tubeIndex, end),
        undo: () => self.undo(),
        restart: () => self.restart(),
        toggleMute: () => self.toggleMute(),
        toggleTimerMode: () => self.toggleTimerMode(),
        loadLevel: (level) => self.loadLevel(level, false),
        getHitTargets: () => {
          const mouths = [];
          for (const t of self.layout.tubes) {
            mouths.push({
              tubeIndex: t.index,
              end: "top",
              x: Math.round(t.cx),
              y: Math.round(t.topMouthY),
              r: Math.round(t.mouthHitRadius)
            });
            mouths.push({
              tubeIndex: t.index,
              end: "bottom",
              x: Math.round(t.cx),
              y: Math.round(t.bottomMouthY),
              r: Math.round(t.mouthHitRadius)
            });
          }
          return {
            mouths,
            undo: {
              x: Math.round(self.layout.undoBtn.x),
              y: Math.round(self.layout.undoBtn.y),
              r: Math.round(self.layout.undoBtn.hitRadius)
            },
            restart: {
              x: Math.round(self.layout.restartBtn.x),
              y: Math.round(self.layout.restartBtn.y),
              r: Math.round(self.layout.restartBtn.hitRadius)
            },
            mute: {
              x: Math.round(self.layout.muteBtn.x),
              y: Math.round(self.layout.muteBtn.y),
              r: Math.round(self.layout.muteBtn.hitRadius)
            },
            timer: {
              x: Math.round(self.layout.timerBtn.x),
              y: Math.round(self.layout.timerBtn.y),
              r: Math.round(self.layout.timerBtn.hitRadius)
            }
          };
        }
      };
    }
  };

  // src/main.ts
  function boot() {
    const canvas = document.getElementById("game-canvas");
    if (!canvas) {
      throw new Error("Missing #game-canvas element");
    }
    const game = new PushThroughGame(canvas);
    window.game = game.createHandle();
    let lastTime = performance.now();
    const loop = (now) => {
      const dt = (now - lastTime) / 1e3;
      lastTime = now;
      game.step(dt);
      game.render();
      requestAnimationFrame(loop);
    };
    game.render();
    requestAnimationFrame(loop);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsiLi4vc3JjL2F1ZGlvLnRzIiwgIi4uL3NyYy9wdXp6bGUudHMiLCAiLi4vc3JjL2xheW91dC50cyIsICIuLi9zcmMvcGxhdGZvcm0udHMiLCAiLi4vc3JjL3NwcmluZy50cyIsICIuLi9zcmMvcmVuZGVyZXIudHMiLCAiLi4vc3JjL2dhbWUudHMiLCAiLi4vc3JjL21haW4udHMiXSwKICAic291cmNlc0NvbnRlbnQiOiBbIi8qKlxuICogU2VsZi1jb250YWluZWQgV2ViIEF1ZGlvIEFQSSBhbWJpZW50IGxvb3AgZm9yIFB1c2ggVGhyb3VnaC5cbiAqIFdhcm0sIHNsb3csIHF1aWV0LCBubyBkcnVtcyBcdTIwMTQgc3RhcnRzIG9uIGZpcnN0IHVzZXIgZ2VzdHVyZSBhbmQgZmFkZXMgaW4gb3ZlciAzIHNlY29uZHMuXG4gKi9cbmV4cG9ydCBjbGFzcyBBbWJpZW50QXVkaW8ge1xuICBwcml2YXRlIGN0eDogQXVkaW9Db250ZXh0IHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgbWFzdGVyR2FpbjogR2Fpbk5vZGUgfCBudWxsID0gbnVsbDtcbiAgcHJpdmF0ZSBtdXNpY0dhaW46IEdhaW5Ob2RlIHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgbm90ZVRpbWVyOiBudW1iZXIgfCBudWxsID0gbnVsbDtcbiAgcHJpdmF0ZSBzdGFydGVkID0gZmFsc2U7XG4gIHByaXZhdGUgbXV0ZWQgPSBmYWxzZTtcbiAgcHJpdmF0ZSBkZXN0cm95ZWQgPSBmYWxzZTtcblxuICAvLyBUYXJnZXQgcXVpZXQgbWFzdGVyIHZvbHVtZSBmb3IgY2FsbSwgdW5vYnRydXNpdmUgbGlzdGVuaW5nXG4gIHByaXZhdGUgcmVhZG9ubHkgdGFyZ2V0R2FpbiA9IDAuMjI7XG4gIHByaXZhdGUgcmVhZG9ubHkgZmFkZUluU2Vjb25kcyA9IDMuMDtcblxuICAvLyBXYXJtIEQgbWFqb3I5IC8gcGVudGF0b25pYyBmcmVxdWVuY2llcyBmb3Igc2xvdyBnZW5lcmF0aXZlIHNoaW1tZXIgbm90ZXNcbiAgcHJpdmF0ZSByZWFkb25seSBzaGltbWVyTm90ZXMgPSBbXG4gICAgMjkzLjY2LCAvLyBENFxuICAgIDMyOS42MywgLy8gRTRcbiAgICAzNjkuOTksIC8vIEYjNFxuICAgIDQ0MC4wLCAgLy8gQTRcbiAgICA0OTMuODgsIC8vIEI0XG4gICAgNTg3LjMzLCAvLyBENVxuICAgIDY1OS4yNSwgLy8gRTVcbiAgXTtcbiAgcHJpdmF0ZSBub3RlSW5kZXggPSAwO1xuXG4gIGNvbnN0cnVjdG9yKGluaXRpYWxNdXRlZCA9IGZhbHNlKSB7XG4gICAgdGhpcy5tdXRlZCA9IGluaXRpYWxNdXRlZDtcbiAgICBpZiAodHlwZW9mIGRvY3VtZW50ICE9PSAndW5kZWZpbmVkJykge1xuICAgICAgZG9jdW1lbnQuYWRkRXZlbnRMaXN0ZW5lcigndmlzaWJpbGl0eWNoYW5nZScsIHRoaXMuaGFuZGxlVmlzaWJpbGl0eUNoYW5nZSk7XG4gICAgfVxuICB9XG5cbiAgaXNNdXRlZCgpOiBib29sZWFuIHtcbiAgICByZXR1cm4gdGhpcy5tdXRlZDtcbiAgfVxuXG4gIGlzU3RhcnRlZCgpOiBib29sZWFuIHtcbiAgICByZXR1cm4gdGhpcy5zdGFydGVkO1xuICB9XG5cbiAgLyoqXG4gICAqIENhbGwgaW5zaWRlIHRoZSBmaXJzdCB1c2VyIHBvaW50ZXIva2V5IGdlc3R1cmUgdG8gdW5sb2NrIEF1ZGlvQ29udGV4dFxuICAgKiBhbmQgZmFkZSB0aGUgd2FybSBhbWJpZW50IGxvb3AgaW4gc21vb3RobHkgb3ZlciAzIHNlY29uZHMuXG4gICAqL1xuICBzdGFydE9uR2VzdHVyZSgpOiB2b2lkIHtcbiAgICBpZiAodGhpcy5kZXN0cm95ZWQpIHJldHVybjtcbiAgICBpZiAodGhpcy5zdGFydGVkKSB7XG4gICAgICBpZiAodGhpcy5jdHggJiYgdGhpcy5jdHguc3RhdGUgPT09ICdzdXNwZW5kZWQnICYmICF0aGlzLm11dGVkKSB7XG4gICAgICAgIHZvaWQgdGhpcy5jdHgucmVzdW1lKCkuY2F0Y2goKCkgPT4ge30pO1xuICAgICAgfVxuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGNvbnN0IEF1ZGlvQ3R4ID1cbiAgICAgIHR5cGVvZiB3aW5kb3cgIT09ICd1bmRlZmluZWQnXG4gICAgICAgID8gKHdpbmRvdy5BdWRpb0NvbnRleHQgfHxcbiAgICAgICAgICAgICh3aW5kb3cgYXMgdW5rbm93biBhcyB7IHdlYmtpdEF1ZGlvQ29udGV4dD86IHR5cGVvZiBBdWRpb0NvbnRleHQgfSkud2Via2l0QXVkaW9Db250ZXh0KVxuICAgICAgICA6IHVuZGVmaW5lZDtcbiAgICBpZiAoIUF1ZGlvQ3R4KSByZXR1cm47XG5cbiAgICB0cnkge1xuICAgICAgY29uc3QgY3R4ID0gbmV3IEF1ZGlvQ3R4KCk7XG4gICAgICB0aGlzLmN0eCA9IGN0eDtcbiAgICAgIHRoaXMuc3RhcnRlZCA9IHRydWU7XG5cbiAgICAgIGlmIChjdHguc3RhdGUgPT09ICdzdXNwZW5kZWQnKSB7XG4gICAgICAgIHZvaWQgY3R4LnJlc3VtZSgpLmNhdGNoKCgpID0+IHt9KTtcbiAgICAgIH1cblxuICAgICAgY29uc3Qgbm93ID0gY3R4LmN1cnJlbnRUaW1lO1xuXG4gICAgICAvLyBNYXN0ZXIgZ2FpbiBjb250cm9scyBtdXRlIGFuZCB0aGUgMy1zZWNvbmQgaW5pdGlhbCBmYWRlLWluXG4gICAgICBjb25zdCBtYXN0ZXIgPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgbWFzdGVyLmdhaW4uc2V0VmFsdWVBdFRpbWUoMC4wMDAxLCBub3cpO1xuICAgICAgbWFzdGVyLmNvbm5lY3QoY3R4LmRlc3RpbmF0aW9uKTtcbiAgICAgIHRoaXMubWFzdGVyR2FpbiA9IG1hc3RlcjtcblxuICAgICAgLy8gV2FybSBsb3ctcGFzcyBmaWx0ZXIgb24gdGhlIHdob2xlIGFtYmllbnQgYnVzIHRvIGtlZXAgZXZlcnl0aGluZyB2ZWx2ZXR5XG4gICAgICBjb25zdCBidXNGaWx0ZXIgPSBjdHguY3JlYXRlQmlxdWFkRmlsdGVyKCk7XG4gICAgICBidXNGaWx0ZXIudHlwZSA9ICdsb3dwYXNzJztcbiAgICAgIGJ1c0ZpbHRlci5mcmVxdWVuY3kuc2V0VmFsdWVBdFRpbWUoNDIwLCBub3cpO1xuICAgICAgYnVzRmlsdGVyLlEuc2V0VmFsdWVBdFRpbWUoMC42LCBub3cpO1xuICAgICAgYnVzRmlsdGVyLmNvbm5lY3QobWFzdGVyKTtcblxuICAgICAgLy8gU2xvdyBicmVhdGhpbmcgTEZPIG1vZHVsYXRpbmcgdGhlIGJ1cyBmaWx0ZXIgY3V0b2ZmICgxNi1zZWNvbmQgY3ljbGUpXG4gICAgICBjb25zdCBmaWx0ZXJMZm8gPSBjdHguY3JlYXRlT3NjaWxsYXRvcigpO1xuICAgICAgY29uc3QgZmlsdGVyTGZvR2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICBmaWx0ZXJMZm8udHlwZSA9ICdzaW5lJztcbiAgICAgIGZpbHRlckxmby5mcmVxdWVuY3kuc2V0VmFsdWVBdFRpbWUoMC4wNjIsIG5vdyk7XG4gICAgICBmaWx0ZXJMZm9HYWluLmdhaW4uc2V0VmFsdWVBdFRpbWUoMTQwLCBub3cpO1xuICAgICAgZmlsdGVyTGZvLmNvbm5lY3QoZmlsdGVyTGZvR2Fpbik7XG4gICAgICBmaWx0ZXJMZm9HYWluLmNvbm5lY3QoYnVzRmlsdGVyLmZyZXF1ZW5jeSk7XG4gICAgICBmaWx0ZXJMZm8uc3RhcnQobm93KTtcblxuICAgICAgY29uc3QgbXVzaWNHYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgIG11c2ljR2Fpbi5nYWluLnNldFZhbHVlQXRUaW1lKDEuMCwgbm93KTtcbiAgICAgIG11c2ljR2Fpbi5jb25uZWN0KGJ1c0ZpbHRlcik7XG4gICAgICB0aGlzLm11c2ljR2FpbiA9IG11c2ljR2FpbjtcblxuICAgICAgLy8gU3VidGxlIHdhcm0gZmVlZGJhY2sgZGVsYXkgZm9yIHNwYWNpb3VzIGFtYmllbnQgdGFpbFxuICAgICAgY29uc3QgZGVsYXkgPSBjdHguY3JlYXRlRGVsYXkoMi4wKTtcbiAgICAgIGRlbGF5LmRlbGF5VGltZS5zZXRWYWx1ZUF0VGltZSgwLjY4LCBub3cpO1xuICAgICAgY29uc3QgZGVsYXlGZWVkYmFjayA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICBkZWxheUZlZWRiYWNrLmdhaW4uc2V0VmFsdWVBdFRpbWUoMC4zNiwgbm93KTtcbiAgICAgIGNvbnN0IGRlbGF5RmlsdGVyID0gY3R4LmNyZWF0ZUJpcXVhZEZpbHRlcigpO1xuICAgICAgZGVsYXlGaWx0ZXIudHlwZSA9ICdsb3dwYXNzJztcbiAgICAgIGRlbGF5RmlsdGVyLmZyZXF1ZW5jeS5zZXRWYWx1ZUF0VGltZSg2NTAsIG5vdyk7XG4gICAgICBjb25zdCBkZWxheVdldCA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICBkZWxheVdldC5nYWluLnNldFZhbHVlQXRUaW1lKDAuMjgsIG5vdyk7XG5cbiAgICAgIG11c2ljR2Fpbi5jb25uZWN0KGRlbGF5KTtcbiAgICAgIGRlbGF5LmNvbm5lY3QoZGVsYXlGaWx0ZXIpO1xuICAgICAgZGVsYXlGaWx0ZXIuY29ubmVjdChkZWxheUZlZWRiYWNrKTtcbiAgICAgIGRlbGF5RmVlZGJhY2suY29ubmVjdChkZWxheSk7XG4gICAgICBkZWxheUZpbHRlci5jb25uZWN0KGRlbGF5V2V0KTtcbiAgICAgIGRlbGF5V2V0LmNvbm5lY3QobWFzdGVyKTtcblxuICAgICAgLy8gV2FybSBzdXN0YWluZWQgZHJvbmUgcGFkOiBEMiwgQTIsIEUzLCBGIzMgd2l0aCB1bHRyYS1nZW50bGUgZGV0dW5pbmcgJiBicmVhdGhpbmcgdm9sdW1lXG4gICAgICBjb25zdCBwYWRWb2ljZXM6IEFycmF5PHsgZnJlcTogbnVtYmVyOyBkZXR1bmU6IG51bWJlcjsgdHlwZTogT3NjaWxsYXRvclR5cGU7IGdhaW46IG51bWJlcjsgbGZvUmF0ZTogbnVtYmVyIH0+ID0gW1xuICAgICAgICB7IGZyZXE6IDczLjQyLCBkZXR1bmU6IC0zLCB0eXBlOiAnc2luZScsIGdhaW46IDAuMzAsIGxmb1JhdGU6IDAuMDUgfSwgICAgIC8vIEQyIHJvb3RcbiAgICAgICAgeyBmcmVxOiA3My40MiwgZGV0dW5lOiAzLjUsIHR5cGU6ICd0cmlhbmdsZScsIGdhaW46IDAuMDksIGxmb1JhdGU6IDAuMDcgfSwgLy8gRDIgd2FybXRoXG4gICAgICAgIHsgZnJlcTogMTEwLjAsIGRldHVuZTogLTIsIHR5cGU6ICdzaW5lJywgZ2FpbjogMC4yMiwgbGZvUmF0ZTogMC4wNDMgfSwgICAgIC8vIEEyIGZpZnRoXG4gICAgICAgIHsgZnJlcTogMTY0LjgxLCBkZXR1bmU6IDIuNSwgdHlwZTogJ3NpbmUnLCBnYWluOiAwLjE0LCBsZm9SYXRlOiAwLjA1OCB9LCAgIC8vIEUzIG5pbnRoXG4gICAgICAgIHsgZnJlcTogMTg1LjAsIGRldHVuZTogLTIuNSwgdHlwZTogJ3NpbmUnLCBnYWluOiAwLjEyLCBsZm9SYXRlOiAwLjAzNyB9LCAgIC8vIEYjMyB0aGlyZFxuICAgICAgICB7IGZyZXE6IDIyMC4wLCBkZXR1bmU6IDEuNSwgdHlwZTogJ3NpbmUnLCBnYWluOiAwLjA4LCBsZm9SYXRlOiAwLjA0OSB9LCAgICAvLyBBMyBhaXJ5IHVwcGVyIGZpZnRoXG4gICAgICBdO1xuXG4gICAgICBmb3IgKGNvbnN0IHYgb2YgcGFkVm9pY2VzKSB7XG4gICAgICAgIGNvbnN0IG9zYyA9IGN0eC5jcmVhdGVPc2NpbGxhdG9yKCk7XG4gICAgICAgIG9zYy50eXBlID0gdi50eXBlO1xuICAgICAgICBvc2MuZnJlcXVlbmN5LnNldFZhbHVlQXRUaW1lKHYuZnJlcSwgbm93KTtcbiAgICAgICAgb3NjLmRldHVuZS5zZXRWYWx1ZUF0VGltZSh2LmRldHVuZSwgbm93KTtcblxuICAgICAgICBjb25zdCB2b2ljZUdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgICB2b2ljZUdhaW4uZ2Fpbi5zZXRWYWx1ZUF0VGltZSh2LmdhaW4sIG5vdyk7XG5cbiAgICAgICAgLy8gR2VudGxlIHBlci12b2ljZSBhbXBsaXR1ZGUgc3dlbGwgc28gaGFybW9uaWNzIGRyaWZ0IG9yZ2FuaWNhbGx5XG4gICAgICAgIGNvbnN0IGFtcExmbyA9IGN0eC5jcmVhdGVPc2NpbGxhdG9yKCk7XG4gICAgICAgIGNvbnN0IGFtcExmb0dhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgICBhbXBMZm8udHlwZSA9ICdzaW5lJztcbiAgICAgICAgYW1wTGZvLmZyZXF1ZW5jeS5zZXRWYWx1ZUF0VGltZSh2Lmxmb1JhdGUsIG5vdyk7XG4gICAgICAgIGFtcExmb0dhaW4uZ2Fpbi5zZXRWYWx1ZUF0VGltZSh2LmdhaW4gKiAwLjI4LCBub3cpO1xuICAgICAgICBhbXBMZm8uY29ubmVjdChhbXBMZm9HYWluKTtcbiAgICAgICAgYW1wTGZvR2Fpbi5jb25uZWN0KHZvaWNlR2Fpbi5nYWluKTtcbiAgICAgICAgYW1wTGZvLnN0YXJ0KG5vdyk7XG5cbiAgICAgICAgb3NjLmNvbm5lY3Qodm9pY2VHYWluKTtcbiAgICAgICAgdm9pY2VHYWluLmNvbm5lY3QobXVzaWNHYWluKTtcbiAgICAgICAgb3NjLnN0YXJ0KG5vdyk7XG4gICAgICB9XG5cbiAgICAgIC8vIEZhZGUgaW4gc21vb3RobHkgb3ZlciAzIHNlY29uZHMgdW5sZXNzIGFscmVhZHkgbXV0ZWRcbiAgICAgIGlmICghdGhpcy5tdXRlZCkge1xuICAgICAgICBtYXN0ZXIuZ2Fpbi5zZXRWYWx1ZUF0VGltZSgwLjAwMDEsIG5vdyk7XG4gICAgICAgIG1hc3Rlci5nYWluLmxpbmVhclJhbXBUb1ZhbHVlQXRUaW1lKHRoaXMudGFyZ2V0R2Fpbiwgbm93ICsgdGhpcy5mYWRlSW5TZWNvbmRzKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIG1hc3Rlci5nYWluLnNldFZhbHVlQXRUaW1lKDAuMDAwMSwgbm93KTtcbiAgICAgIH1cblxuICAgICAgLy8gU2NoZWR1bGUgZ2VudGxlLCBzbG93LCBkcmlmdGluZyBoYXJtb25pYyBiZWxsL3BhZCBub3Rlc1xuICAgICAgdGhpcy5zY2hlZHVsZU5leHRTaGltbWVyKDIyMDApO1xuICAgIH0gY2F0Y2gge1xuICAgICAgLy8gV2ViIEF1ZGlvIGJsb2NrZWQgb3IgdW5hdmFpbGFibGUgXHUyMDE0IGZhaWwgc2lsZW50bHlcbiAgICAgIHRoaXMuc3RhcnRlZCA9IGZhbHNlO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgc2NoZWR1bGVOZXh0U2hpbW1lcihkZWxheU1zOiBudW1iZXIpOiB2b2lkIHtcbiAgICBpZiAodGhpcy5kZXN0cm95ZWQpIHJldHVybjtcbiAgICBpZiAodGhpcy5ub3RlVGltZXIgIT09IG51bGwpIHtcbiAgICAgIHdpbmRvdy5jbGVhclRpbWVvdXQodGhpcy5ub3RlVGltZXIpO1xuICAgIH1cbiAgICB0aGlzLm5vdGVUaW1lciA9IHdpbmRvdy5zZXRUaW1lb3V0KCgpID0+IHtcbiAgICAgIHRoaXMubm90ZVRpbWVyID0gbnVsbDtcbiAgICAgIHRoaXMucGxheVNoaW1tZXJOb3RlKCk7XG4gICAgICAvLyBTbG93LCBtZWRpdGF0aXZlIGludGVydmFsIGJldHdlZW4gNC41cyBhbmQgNy41c1xuICAgICAgY29uc3QgbmV4dERlbGF5ID0gNDUwMCArICgodGhpcy5ub3RlSW5kZXggKiAxMzczKSAlIDMwMDApO1xuICAgICAgdGhpcy5zY2hlZHVsZU5leHRTaGltbWVyKG5leHREZWxheSk7XG4gICAgfSwgZGVsYXlNcyk7XG4gIH1cblxuICBwcml2YXRlIHBsYXlTaGltbWVyTm90ZSgpOiB2b2lkIHtcbiAgICBpZiAodGhpcy5kZXN0cm95ZWQgfHwgIXRoaXMuY3R4IHx8ICF0aGlzLm11c2ljR2FpbiB8fCB0aGlzLm11dGVkKSByZXR1cm47XG4gICAgaWYgKHRoaXMuY3R4LnN0YXRlICE9PSAncnVubmluZycpIHJldHVybjtcblxuICAgIGNvbnN0IGN0eCA9IHRoaXMuY3R4O1xuICAgIGNvbnN0IG5vdyA9IGN0eC5jdXJyZW50VGltZTtcbiAgICAvLyBHZW50bGUgZGV0ZXJtaW5pc3RpYy1mZWVsaW5nIHBhdHRlcm4gdGhyb3VnaCB3YXJtIHBlbnRhdG9uaWMgbm90ZXNcbiAgICBjb25zdCBwYXR0ZXJuID0gWzAsIDMsIDIsIDQsIDEsIDUsIDMsIDIsIDYsIDRdO1xuICAgIGNvbnN0IGZyZXEgPSB0aGlzLnNoaW1tZXJOb3Rlc1twYXR0ZXJuW3RoaXMubm90ZUluZGV4ICUgcGF0dGVybi5sZW5ndGhdXTtcbiAgICB0aGlzLm5vdGVJbmRleCArPSAxO1xuXG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IG9zYyA9IGN0eC5jcmVhdGVPc2NpbGxhdG9yKCk7XG4gICAgICBvc2MudHlwZSA9ICdzaW5lJztcbiAgICAgIG9zYy5mcmVxdWVuY3kuc2V0VmFsdWVBdFRpbWUoZnJlcSwgbm93KTtcblxuICAgICAgY29uc3QgZW52ID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgIGVudi5nYWluLnNldFZhbHVlQXRUaW1lKDAuMDAwMSwgbm93KTtcbiAgICAgIC8vIFZlcnkgc2xvdyBhdHRhY2sgKDEuNHMpIGFuZCBsb25nIHZlbHZldCByZWxlYXNlICgzLjhzKVxuICAgICAgZW52LmdhaW4ubGluZWFyUmFtcFRvVmFsdWVBdFRpbWUoMC4wNjUsIG5vdyArIDEuNCk7XG4gICAgICBlbnYuZ2Fpbi5leHBvbmVudGlhbFJhbXBUb1ZhbHVlQXRUaW1lKDAuMDAwMSwgbm93ICsgNS4yKTtcblxuICAgICAgb3NjLmNvbm5lY3QoZW52KTtcbiAgICAgIGVudi5jb25uZWN0KHRoaXMubXVzaWNHYWluKTtcblxuICAgICAgb3NjLnN0YXJ0KG5vdyk7XG4gICAgICBvc2Muc3RvcChub3cgKyA1LjQpO1xuICAgIH0gY2F0Y2gge1xuICAgICAgLy8gSWdub3JlIGF1ZGlvIHNjaGVkdWxpbmcgZXJyb3JzXG4gICAgfVxuICB9XG5cbiAgc2V0TXV0ZWQobXV0ZWQ6IGJvb2xlYW4pOiB2b2lkIHtcbiAgICB0aGlzLm11dGVkID0gbXV0ZWQ7XG4gICAgaWYgKCF0aGlzLmN0eCB8fCAhdGhpcy5tYXN0ZXJHYWluKSByZXR1cm47XG5cbiAgICBjb25zdCBub3cgPSB0aGlzLmN0eC5jdXJyZW50VGltZTtcbiAgICB0cnkge1xuICAgICAgdGhpcy5tYXN0ZXJHYWluLmdhaW4uY2FuY2VsU2NoZWR1bGVkVmFsdWVzKG5vdyk7XG4gICAgICBjb25zdCBjdXJyZW50ID0gTWF0aC5tYXgoMC4wMDAxLCB0aGlzLm1hc3RlckdhaW4uZ2Fpbi52YWx1ZSk7XG4gICAgICB0aGlzLm1hc3RlckdhaW4uZ2Fpbi5zZXRWYWx1ZUF0VGltZShjdXJyZW50LCBub3cpO1xuXG4gICAgICBpZiAobXV0ZWQpIHtcbiAgICAgICAgdGhpcy5tYXN0ZXJHYWluLmdhaW4ubGluZWFyUmFtcFRvVmFsdWVBdFRpbWUoMC4wMDAxLCBub3cgKyAwLjI1KTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGlmICh0aGlzLmN0eC5zdGF0ZSA9PT0gJ3N1c3BlbmRlZCcpIHtcbiAgICAgICAgICB2b2lkIHRoaXMuY3R4LnJlc3VtZSgpLmNhdGNoKCgpID0+IHt9KTtcbiAgICAgICAgfVxuICAgICAgICB0aGlzLm1hc3RlckdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSh0aGlzLnRhcmdldEdhaW4sIG5vdyArIDAuNTUpO1xuICAgICAgfVxuICAgIH0gY2F0Y2gge1xuICAgICAgLy8gSWdub3JlIGdhaW4gcmFtcCBlcnJvcnNcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGhhbmRsZVZpc2liaWxpdHlDaGFuZ2UgPSAoKTogdm9pZCA9PiB7XG4gICAgaWYgKCF0aGlzLmN0eCkgcmV0dXJuO1xuICAgIHRyeSB7XG4gICAgICBpZiAoZG9jdW1lbnQuaGlkZGVuKSB7XG4gICAgICAgIGlmICh0aGlzLmN0eC5zdGF0ZSA9PT0gJ3J1bm5pbmcnKSB7XG4gICAgICAgICAgdm9pZCB0aGlzLmN0eC5zdXNwZW5kKCkuY2F0Y2goKCkgPT4ge30pO1xuICAgICAgICB9XG4gICAgICB9IGVsc2UgaWYgKHRoaXMuc3RhcnRlZCAmJiAhdGhpcy5tdXRlZCAmJiB0aGlzLmN0eC5zdGF0ZSA9PT0gJ3N1c3BlbmRlZCcpIHtcbiAgICAgICAgdm9pZCB0aGlzLmN0eC5yZXN1bWUoKS5jYXRjaCgoKSA9PiB7fSk7XG4gICAgICB9XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBJZ25vcmUgdmlzaWJpbGl0eSByZXN1bWUvc3VzcGVuZCBlcnJvcnNcbiAgICB9XG4gIH07XG5cbiAgZGVzdHJveSgpOiB2b2lkIHtcbiAgICB0aGlzLmRlc3Ryb3llZCA9IHRydWU7XG4gICAgaWYgKHRoaXMubm90ZVRpbWVyICE9PSBudWxsKSB7XG4gICAgICB3aW5kb3cuY2xlYXJUaW1lb3V0KHRoaXMubm90ZVRpbWVyKTtcbiAgICAgIHRoaXMubm90ZVRpbWVyID0gbnVsbDtcbiAgICB9XG4gICAgaWYgKHR5cGVvZiBkb2N1bWVudCAhPT0gJ3VuZGVmaW5lZCcpIHtcbiAgICAgIGRvY3VtZW50LnJlbW92ZUV2ZW50TGlzdGVuZXIoJ3Zpc2liaWxpdHljaGFuZ2UnLCB0aGlzLmhhbmRsZVZpc2liaWxpdHlDaGFuZ2UpO1xuICAgIH1cbiAgICBpZiAodGhpcy5jdHgpIHtcbiAgICAgIHZvaWQgdGhpcy5jdHguY2xvc2UoKS5jYXRjaCgoKSA9PiB7fSk7XG4gICAgICB0aGlzLmN0eCA9IG51bGw7XG4gICAgfVxuICB9XG59XG4iLCAiaW1wb3J0IHsgQmFsbENvbG9yLCBCYWxsRW50aXR5LCBNb3ZlLCBQdXp6bGVTdGF0ZSwgVHViZUVuZCB9IGZyb20gJy4vdHlwZXMnO1xuXG5leHBvcnQgY29uc3QgQkFMTFNfUEVSX1RVQkUgPSA0O1xuXG5jb25zdCBUVUJFX0NPTE9SU18yOiBCYWxsQ29sb3JbXSA9IFsnYW1iZXInLCAndGVhbCddO1xuY29uc3QgVFVCRV9DT0xPUlNfMzogQmFsbENvbG9yW10gPSBbJ2FtYmVyJywgJ3Zpb2xldCcsICd0ZWFsJ107XG5cbi8qKiBNdWxiZXJyeTMyIGRldGVybWluaXN0aWMgUFJORyAqL1xuZnVuY3Rpb24gY3JlYXRlUm5nKHNlZWQ6IG51bWJlcik6ICgpID0+IG51bWJlciB7XG4gIGxldCBhID0gc2VlZCA+Pj4gMDtcbiAgcmV0dXJuICgpID0+IHtcbiAgICBhIHw9IDA7XG4gICAgYSA9IChhICsgMHg2ZDJiNzlmNSkgfCAwO1xuICAgIGxldCB0ID0gTWF0aC5pbXVsKGEgXiAoYSA+Pj4gMTUpLCAxIHwgYSk7XG4gICAgdCA9ICh0ICsgTWF0aC5pbXVsKHQgXiAodCA+Pj4gNyksIDYxIHwgdCkpIF4gdDtcbiAgICByZXR1cm4gKCh0IF4gKHQgPj4+IDE0KSkgPj4+IDApIC8gNDI5NDk2NzI5NjtcbiAgfTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIG9wcG9zaXRlRW5kKGVuZDogVHViZUVuZCk6IFR1YmVFbmQge1xuICByZXR1cm4gZW5kID09PSAndG9wJyA/ICdib3R0b20nIDogJ3RvcCc7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBnZXRMZXZlbFBhcmFtcyhsZXZlbDogbnVtYmVyKTogeyB0dWJlQ291bnQ6IG51bWJlcjsgc2h1ZmZsZVB1c2hlczogbnVtYmVyIH0ge1xuICBpZiAobGV2ZWwgPD0gMSkge1xuICAgIHJldHVybiB7IHR1YmVDb3VudDogMiwgc2h1ZmZsZVB1c2hlczogMyB9O1xuICB9XG4gIC8vIExldmVsIDIgLT4gMyB0dWJlcywgNCBwdXNoZXM7IExldmVsIDMgLT4gNSBwdXNoZXM7IHNsb3dseSByYW1waW5nIHVwXG4gIGNvbnN0IHNodWZmbGVQdXNoZXMgPSBNYXRoLm1pbigyICsgbGV2ZWwsIDE4KTtcbiAgcmV0dXJuIHsgdHViZUNvdW50OiAzLCBzaHVmZmxlUHVzaGVzIH07XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBpc1R1YmVTb2x2ZWQodHViZTogQmFsbEVudGl0eVtdKTogYm9vbGVhbiB7XG4gIGlmICh0dWJlLmxlbmd0aCAhPT0gQkFMTFNfUEVSX1RVQkUpIHJldHVybiBmYWxzZTtcbiAgY29uc3QgZmlyc3QgPSB0dWJlWzBdLmNvbG9yO1xuICBpZiAoZmlyc3QgPT09ICdwZWFybCcpIHJldHVybiBmYWxzZTtcbiAgZm9yIChsZXQgaSA9IDE7IGkgPCB0dWJlLmxlbmd0aDsgaSsrKSB7XG4gICAgaWYgKHR1YmVbaV0uY29sb3IgIT09IGZpcnN0KSByZXR1cm4gZmFsc2U7XG4gIH1cbiAgcmV0dXJuIHRydWU7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBpc0NvbG9yc1R1YmVTb2x2ZWQodHViZTogQmFsbENvbG9yW10pOiBib29sZWFuIHtcbiAgaWYgKHR1YmUubGVuZ3RoICE9PSBCQUxMU19QRVJfVFVCRSkgcmV0dXJuIGZhbHNlO1xuICBjb25zdCBmaXJzdCA9IHR1YmVbMF07XG4gIGlmIChmaXJzdCA9PT0gJ3BlYXJsJykgcmV0dXJuIGZhbHNlO1xuICBmb3IgKGxldCBpID0gMTsgaSA8IHR1YmUubGVuZ3RoOyBpKyspIHtcbiAgICBpZiAodHViZVtpXSAhPT0gZmlyc3QpIHJldHVybiBmYWxzZTtcbiAgfVxuICByZXR1cm4gdHJ1ZTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIGlzUHV6emxlU29sdmVkKHR1YmVzOiBCYWxsRW50aXR5W11bXSwgaGVsZDogQmFsbEVudGl0eSk6IGJvb2xlYW4ge1xuICBpZiAoaGVsZC5jb2xvciAhPT0gJ3BlYXJsJykgcmV0dXJuIGZhbHNlO1xuICBmb3IgKGxldCBpID0gMDsgaSA8IHR1YmVzLmxlbmd0aDsgaSsrKSB7XG4gICAgaWYgKCFpc1R1YmVTb2x2ZWQodHViZXNbaV0pKSByZXR1cm4gZmFsc2U7XG4gIH1cbiAgcmV0dXJuIHRydWU7XG59XG5cbmZ1bmN0aW9uIGlzQ29sb3JzU29sdmVkKHR1YmVzOiBCYWxsQ29sb3JbXVtdLCBoZWxkOiBCYWxsQ29sb3IpOiBib29sZWFuIHtcbiAgaWYgKGhlbGQgIT09ICdwZWFybCcpIHJldHVybiBmYWxzZTtcbiAgZm9yIChsZXQgaSA9IDA7IGkgPCB0dWJlcy5sZW5ndGg7IGkrKykge1xuICAgIGlmICghaXNDb2xvcnNUdWJlU29sdmVkKHR1YmVzW2ldKSkgcmV0dXJuIGZhbHNlO1xuICB9XG4gIHJldHVybiB0cnVlO1xufVxuXG5mdW5jdGlvbiBzdGF0ZUhhc2godHViZXM6IEJhbGxDb2xvcltdW10sIGhlbGQ6IEJhbGxDb2xvcik6IHN0cmluZyB7XG4gIHJldHVybiBoZWxkICsgJ3wnICsgdHViZXMubWFwKCh0KSA9PiB0LmpvaW4oJywnKSkuam9pbignLycpO1xufVxuXG5mdW5jdGlvbiBhcHBseUNvbG9yUHVzaCh0dWJlczogQmFsbENvbG9yW11bXSwgaGVsZDogQmFsbENvbG9yLCBtb3ZlOiBNb3ZlKTogQmFsbENvbG9yIHtcbiAgY29uc3QgdHViZSA9IHR1YmVzW21vdmUudHViZUluZGV4XTtcbiAgaWYgKG1vdmUuZW5kID09PSAndG9wJykge1xuICAgIGNvbnN0IHBvcHBlZCA9IHR1YmVbdHViZS5sZW5ndGggLSAxXTtcbiAgICBmb3IgKGxldCBpID0gdHViZS5sZW5ndGggLSAxOyBpID4gMDsgaS0tKSB7XG4gICAgICB0dWJlW2ldID0gdHViZVtpIC0gMV07XG4gICAgfVxuICAgIHR1YmVbMF0gPSBoZWxkO1xuICAgIHJldHVybiBwb3BwZWQ7XG4gIH0gZWxzZSB7XG4gICAgY29uc3QgcG9wcGVkID0gdHViZVswXTtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHR1YmUubGVuZ3RoIC0gMTsgaSsrKSB7XG4gICAgICB0dWJlW2ldID0gdHViZVtpICsgMV07XG4gICAgfVxuICAgIHR1YmVbdHViZS5sZW5ndGggLSAxXSA9IGhlbGQ7XG4gICAgcmV0dXJuIHBvcHBlZDtcbiAgfVxufVxuXG5leHBvcnQgZnVuY3Rpb24gZ2VuZXJhdGVMZXZlbChsZXZlbDogbnVtYmVyKTogUHV6emxlU3RhdGUge1xuICBjb25zdCB7IHR1YmVDb3VudCwgc2h1ZmZsZVB1c2hlcyB9ID0gZ2V0TGV2ZWxQYXJhbXMobGV2ZWwpO1xuICBjb25zdCBjb2xvcnMgPSB0dWJlQ291bnQgPT09IDIgPyBUVUJFX0NPTE9SU18yIDogVFVCRV9DT0xPUlNfMztcbiAgY29uc3Qgcm5nID0gY3JlYXRlUm5nKGxldmVsICogMjY1NDQzNTc2MSArIDEwMTM5MDQyMjMpO1xuXG4gIGxldCBiZXN0VHViZXM6IEJhbGxDb2xvcltdW10gPSBbXTtcbiAgbGV0IGJlc3RIZWxkOiBCYWxsQ29sb3IgPSAncGVhcmwnO1xuICBsZXQgYmVzdExhc3RNb3ZlOiBNb3ZlIHwgbnVsbCA9IG51bGw7XG5cbiAgZm9yIChsZXQgYXR0ZW1wdCA9IDA7IGF0dGVtcHQgPCAyNDsgYXR0ZW1wdCsrKSB7XG4gICAgY29uc3QgdHViZXM6IEJhbGxDb2xvcltdW10gPSBjb2xvcnMubWFwKChjKSA9PiBBcnJheS5mcm9tKHsgbGVuZ3RoOiBCQUxMU19QRVJfVFVCRSB9LCAoKSA9PiBjKSk7XG4gICAgbGV0IGhlbGQ6IEJhbGxDb2xvciA9ICdwZWFybCc7XG4gICAgY29uc3QgdmlzaXRlZCA9IG5ldyBTZXQ8c3RyaW5nPihbc3RhdGVIYXNoKHR1YmVzLCBoZWxkKV0pO1xuICAgIGNvbnN0IG1vdmVzOiBNb3ZlW10gPSBbXTtcblxuICAgIGxldCBzdHVjayA9IGZhbHNlO1xuICAgIGZvciAobGV0IHN0ZXAgPSAwOyBzdGVwIDwgc2h1ZmZsZVB1c2hlczsgc3RlcCsrKSB7XG4gICAgICBjb25zdCBjYW5kaWRhdGVzOiBNb3ZlW10gPSBbXTtcbiAgICAgIGNvbnN0IHByZXYgPSBtb3Zlcy5sZW5ndGggPiAwID8gbW92ZXNbbW92ZXMubGVuZ3RoIC0gMV0gOiBudWxsO1xuXG4gICAgICBmb3IgKGxldCB0ID0gMDsgdCA8IHR1YmVDb3VudDsgdCsrKSB7XG4gICAgICAgIGZvciAoY29uc3QgZW5kIG9mIFsndG9wJywgJ2JvdHRvbSddIGFzIGNvbnN0KSB7XG4gICAgICAgICAgLy8gTmV2ZXIgaW1tZWRpYXRlbHkgdW5kbyB0aGUgcHJldmlvdXMgbW92ZVxuICAgICAgICAgIGlmIChwcmV2ICYmIHByZXYudHViZUluZGV4ID09PSB0ICYmIHByZXYuZW5kID09PSBvcHBvc2l0ZUVuZChlbmQpKSB7XG4gICAgICAgICAgICBjb250aW51ZTtcbiAgICAgICAgICB9XG4gICAgICAgICAgLy8gQXZvaWQgcHVzaGluZyB0aGUgc2FtZSB0dWJlIDMgdGltZXMgaW4gYSByb3cgaW4gdGhlIHNhbWUgZGlyZWN0aW9uXG4gICAgICAgICAgaWYgKFxuICAgICAgICAgICAgbW92ZXMubGVuZ3RoID49IDIgJiZcbiAgICAgICAgICAgIG1vdmVzW21vdmVzLmxlbmd0aCAtIDFdLnR1YmVJbmRleCA9PT0gdCAmJlxuICAgICAgICAgICAgbW92ZXNbbW92ZXMubGVuZ3RoIC0gMV0uZW5kID09PSBlbmQgJiZcbiAgICAgICAgICAgIG1vdmVzW21vdmVzLmxlbmd0aCAtIDJdLnR1YmVJbmRleCA9PT0gdCAmJlxuICAgICAgICAgICAgbW92ZXNbbW92ZXMubGVuZ3RoIC0gMl0uZW5kID09PSBlbmRcbiAgICAgICAgICApIHtcbiAgICAgICAgICAgIGNvbnRpbnVlO1xuICAgICAgICAgIH1cbiAgICAgICAgICAvLyBQcmVmZXIgbW92ZXMgdGhhdCByZWFjaCBhIGZyZXNoIHN0YXRlXG4gICAgICAgICAgY29uc3QgdGVzdFR1YmVzID0gdHViZXMubWFwKChjb2wpID0+IGNvbC5zbGljZSgpKTtcbiAgICAgICAgICBjb25zdCB0ZXN0SGVsZCA9IGFwcGx5Q29sb3JQdXNoKHRlc3RUdWJlcywgaGVsZCwgeyB0dWJlSW5kZXg6IHQsIGVuZCB9KTtcbiAgICAgICAgICBjb25zdCBoYXNoID0gc3RhdGVIYXNoKHRlc3RUdWJlcywgdGVzdEhlbGQpO1xuICAgICAgICAgIGlmICghdmlzaXRlZC5oYXMoaGFzaCkpIHtcbiAgICAgICAgICAgIGNhbmRpZGF0ZXMucHVzaCh7IHR1YmVJbmRleDogdCwgZW5kIH0pO1xuICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgfVxuXG4gICAgICBpZiAoY2FuZGlkYXRlcy5sZW5ndGggPT09IDApIHtcbiAgICAgICAgc3R1Y2sgPSB0cnVlO1xuICAgICAgICBicmVhaztcbiAgICAgIH1cblxuICAgICAgLy8gRW5jb3VyYWdlIHNwcmVhZGluZyBwdXNoZXMgYWNyb3NzIGFsbCB0dWJlcyAoZXNwZWNpYWxseSB1bnRvdWNoZWQgdHViZXMpXG4gICAgICBjb25zdCB0b3VjaGVkID0gbmV3IFNldChtb3Zlcy5tYXAoKG0pID0+IG0udHViZUluZGV4KSk7XG4gICAgICBjb25zdCB3ZWlnaHRlZDogTW92ZVtdID0gW107XG4gICAgICBmb3IgKGNvbnN0IGNhbmQgb2YgY2FuZGlkYXRlcykge1xuICAgICAgICB3ZWlnaHRlZC5wdXNoKGNhbmQpO1xuICAgICAgICBpZiAoIXByZXYgfHwgY2FuZC50dWJlSW5kZXggIT09IHByZXYudHViZUluZGV4KSB7XG4gICAgICAgICAgd2VpZ2h0ZWQucHVzaChjYW5kKTtcbiAgICAgICAgfVxuICAgICAgICBpZiAoIXRvdWNoZWQuaGFzKGNhbmQudHViZUluZGV4KSkge1xuICAgICAgICAgIHdlaWdodGVkLnB1c2goY2FuZCwgY2FuZCwgY2FuZCk7XG4gICAgICAgIH1cbiAgICAgIH1cblxuICAgICAgY29uc3QgY2hvc2VuID0gd2VpZ2h0ZWRbTWF0aC5mbG9vcihybmcoKSAqIHdlaWdodGVkLmxlbmd0aCldO1xuICAgICAgaGVsZCA9IGFwcGx5Q29sb3JQdXNoKHR1YmVzLCBoZWxkLCBjaG9zZW4pO1xuICAgICAgdmlzaXRlZC5hZGQoc3RhdGVIYXNoKHR1YmVzLCBoZWxkKSk7XG4gICAgICBtb3Zlcy5wdXNoKGNob3Nlbik7XG4gICAgfVxuXG4gICAgY29uc3QgYW55VHViZVN0aWxsU29sdmVkID0gdHViZXMuc29tZSgoY29sKSA9PiBpc0NvbG9yc1R1YmVTb2x2ZWQoY29sKSk7XG4gICAgaWYgKCFzdHVjayAmJiAhaXNDb2xvcnNTb2x2ZWQodHViZXMsIGhlbGQpICYmICghYW55VHViZVN0aWxsU29sdmVkIHx8IGF0dGVtcHQgPj0gMTYpKSB7XG4gICAgICBiZXN0VHViZXMgPSB0dWJlcztcbiAgICAgIGJlc3RIZWxkID0gaGVsZDtcbiAgICAgIGNvbnN0IGxhc3QgPSBtb3Zlc1ttb3Zlcy5sZW5ndGggLSAxXTtcbiAgICAgIGJlc3RMYXN0TW92ZSA9IHsgdHViZUluZGV4OiBsYXN0LnR1YmVJbmRleCwgZW5kOiBvcHBvc2l0ZUVuZChsYXN0LmVuZCkgfTtcbiAgICAgIGJyZWFrO1xuICAgIH1cbiAgfVxuXG4gIC8vIEZhbGxiYWNrIGd1YXJhbnRlZSBpZiBhbGwgcmFuZG9tIGF0dGVtcHRzIGZhaWxlZCAoc2hvdWxkIG5ldmVyIGhhcHBlbilcbiAgaWYgKGJlc3RUdWJlcy5sZW5ndGggPT09IDApIHtcbiAgICBiZXN0VHViZXMgPSBjb2xvcnMubWFwKChjKSA9PiBBcnJheS5mcm9tKHsgbGVuZ3RoOiBCQUxMU19QRVJfVFVCRSB9LCAoKSA9PiBjKSk7XG4gICAgYmVzdEhlbGQgPSAncGVhcmwnO1xuICAgIGNvbnN0IGZhbGxiYWNrTW92ZXM6IE1vdmVbXSA9IFtcbiAgICAgIHsgdHViZUluZGV4OiAwLCBlbmQ6ICd0b3AnIH0sXG4gICAgICB7IHR1YmVJbmRleDogMSwgZW5kOiAnYm90dG9tJyB9LFxuICAgICAgeyB0dWJlSW5kZXg6IDAsIGVuZDogJ3RvcCcgfSxcbiAgICBdO1xuICAgIGZvciAoY29uc3QgbSBvZiBmYWxsYmFja01vdmVzKSB7XG4gICAgICBiZXN0SGVsZCA9IGFwcGx5Q29sb3JQdXNoKGJlc3RUdWJlcywgYmVzdEhlbGQsIG0pO1xuICAgIH1cbiAgICBjb25zdCBsYXN0ID0gZmFsbGJhY2tNb3Zlc1tmYWxsYmFja01vdmVzLmxlbmd0aCAtIDFdO1xuICAgIGJlc3RMYXN0TW92ZSA9IHsgdHViZUluZGV4OiBsYXN0LnR1YmVJbmRleCwgZW5kOiBvcHBvc2l0ZUVuZChsYXN0LmVuZCkgfTtcbiAgfVxuXG4gIGxldCBuZXh0SWQgPSAxO1xuICBjb25zdCBlbnRpdHlUdWJlczogQmFsbEVudGl0eVtdW10gPSBiZXN0VHViZXMubWFwKChjb2wsIHRJZHgpID0+XG4gICAgY29sLm1hcCgoY29sb3IsIHNJZHgpID0+ICh7XG4gICAgICBpZDogbmV4dElkKyssXG4gICAgICBjb2xvcixcbiAgICAgIHR1YmVJbmRleDogdElkeCxcbiAgICAgIHNsb3RJbmRleDogc0lkeCxcbiAgICB9KSlcbiAgKTtcbiAgY29uc3QgaGVsZEVudGl0eTogQmFsbEVudGl0eSA9IHtcbiAgICBpZDogbmV4dElkKyssXG4gICAgY29sb3I6IGJlc3RIZWxkLFxuICAgIHR1YmVJbmRleDogLTEsXG4gICAgc2xvdEluZGV4OiAtMSxcbiAgfTtcblxuICByZXR1cm4ge1xuICAgIGxldmVsLFxuICAgIHR1YmVDb3VudCxcbiAgICB0dWJlczogZW50aXR5VHViZXMsXG4gICAgaGVsZDogaGVsZEVudGl0eSxcbiAgICBpbml0aWFsVHViZXM6IGJlc3RUdWJlcy5tYXAoKGNvbCkgPT4gY29sLnNsaWNlKCkpLFxuICAgIGluaXRpYWxIZWxkOiBiZXN0SGVsZCxcbiAgICBzb2x1dGlvbkhpbnQ6IGJlc3RMYXN0TW92ZSxcbiAgfTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIGJ1aWxkRW50aXRpZXNGcm9tU25hcHNob3QoXG4gIGxldmVsOiBudW1iZXIsXG4gIGluaXRpYWxUdWJlczogQmFsbENvbG9yW11bXSxcbiAgaW5pdGlhbEhlbGQ6IEJhbGxDb2xvcixcbiAgc29sdXRpb25IaW50OiBNb3ZlIHwgbnVsbFxuKTogUHV6emxlU3RhdGUge1xuICBsZXQgbmV4dElkID0gMTtcbiAgY29uc3QgZW50aXR5VHViZXM6IEJhbGxFbnRpdHlbXVtdID0gaW5pdGlhbFR1YmVzLm1hcCgoY29sLCB0SWR4KSA9PlxuICAgIGNvbC5tYXAoKGNvbG9yLCBzSWR4KSA9PiAoe1xuICAgICAgaWQ6IG5leHRJZCsrLFxuICAgICAgY29sb3IsXG4gICAgICB0dWJlSW5kZXg6IHRJZHgsXG4gICAgICBzbG90SW5kZXg6IHNJZHgsXG4gICAgfSkpXG4gICk7XG4gIGNvbnN0IGhlbGRFbnRpdHk6IEJhbGxFbnRpdHkgPSB7XG4gICAgaWQ6IG5leHRJZCsrLFxuICAgIGNvbG9yOiBpbml0aWFsSGVsZCxcbiAgICB0dWJlSW5kZXg6IC0xLFxuICAgIHNsb3RJbmRleDogLTEsXG4gIH07XG5cbiAgcmV0dXJuIHtcbiAgICBsZXZlbCxcbiAgICB0dWJlQ291bnQ6IGluaXRpYWxUdWJlcy5sZW5ndGgsXG4gICAgdHViZXM6IGVudGl0eVR1YmVzLFxuICAgIGhlbGQ6IGhlbGRFbnRpdHksXG4gICAgaW5pdGlhbFR1YmVzOiBpbml0aWFsVHViZXMubWFwKChjb2wpID0+IGNvbC5zbGljZSgpKSxcbiAgICBpbml0aWFsSGVsZCxcbiAgICBzb2x1dGlvbkhpbnQsXG4gIH07XG59XG4iLCAiaW1wb3J0IHsgQkFMTFNfUEVSX1RVQkUgfSBmcm9tICcuL3B1enpsZSc7XG5pbXBvcnQgeyBUdWJlRW5kIH0gZnJvbSAnLi90eXBlcyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgVHViZUxheW91dCB7XG4gIGluZGV4OiBudW1iZXI7XG4gIGN4OiBudW1iZXI7XG4gIHRvcFk6IG51bWJlcjtcbiAgYm90dG9tWTogbnVtYmVyO1xuICB3aWR0aDogbnVtYmVyO1xuICBoZWlnaHQ6IG51bWJlcjtcbiAgc2xvdFk6IG51bWJlcltdO1xuICB0b3BNb3V0aFk6IG51bWJlcjtcbiAgYm90dG9tTW91dGhZOiBudW1iZXI7XG4gIG1vdXRoSGl0UmFkaXVzOiBudW1iZXI7XG59XG5cbmV4cG9ydCBpbnRlcmZhY2UgQnV0dG9uTGF5b3V0IHtcbiAgeDogbnVtYmVyO1xuICB5OiBudW1iZXI7XG4gIGljb25SYWRpdXM6IG51bWJlcjtcbiAgaGl0UmFkaXVzOiBudW1iZXI7XG59XG5cbmV4cG9ydCBpbnRlcmZhY2UgTGF5b3V0TWV0cmljcyB7XG4gIHZpZXdXOiBudW1iZXI7XG4gIHZpZXdIOiBudW1iZXI7XG4gIGN4OiBudW1iZXI7XG4gIGJhbGxSYWRpdXM6IG51bWJlcjtcbiAgc2xvdFBpdGNoOiBudW1iZXI7XG4gIHR1YmVzOiBUdWJlTGF5b3V0W107XG4gIGhhbmRYOiBudW1iZXI7XG4gIGhhbmRZOiBudW1iZXI7XG4gIGRvdHNZOiBudW1iZXI7XG4gIHVuZG9CdG46IEJ1dHRvbkxheW91dDtcbiAgcmVzdGFydEJ0bjogQnV0dG9uTGF5b3V0O1xuICBtdXRlQnRuOiBCdXR0b25MYXlvdXQ7XG4gIHRpbWVyQnRuOiBCdXR0b25MYXlvdXQ7XG4gIHNjYWxlOiBudW1iZXI7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBjb21wdXRlTGF5b3V0KHZpZXdXOiBudW1iZXIsIHZpZXdIOiBudW1iZXIsIHR1YmVDb3VudDogbnVtYmVyKTogTGF5b3V0TWV0cmljcyB7XG4gIGNvbnN0IHNhZmVXID0gTWF0aC5tYXgoMjQwLCB2aWV3Vyk7XG4gIGNvbnN0IHNhZmVIID0gTWF0aC5tYXgoMjgwLCB2aWV3SCk7XG4gIGNvbnN0IGN4ID0gc2FmZVcgKiAwLjU7XG4gIGNvbnN0IGlzU2hvcnQgPSBzYWZlSCA8IDQ2MDtcblxuICAvLyBSZXNlcnZlIGJyZWF0aGluZyByb29tIGF0IHRvcCAoZm9yIGhvc3QgbWVudSAmIGxldmVsIGRvdHMpIGFuZCBib3R0b20gKGZvciBoZWxkIHBlYXJsICYgaWNvbnMpXG4gIGNvbnN0IHRvcFJlc2VydmUgPSBpc1Nob3J0ID8gTWF0aC5tYXgoMzgsIHNhZmVIICogMC4xMykgOiBNYXRoLm1heCg1NCwgc2FmZUggKiAwLjEzKTtcbiAgY29uc3QgYm90dG9tUmVzZXJ2ZSA9IGlzU2hvcnQgPyBNYXRoLm1heCg3Niwgc2FmZUggKiAwLjI0KSA6IE1hdGgubWF4KDExOCwgc2FmZUggKiAwLjI0KTtcbiAgY29uc3QgYXZhaWxIID0gTWF0aC5tYXgoMTIwLCBzYWZlSCAtIHRvcFJlc2VydmUgLSBib3R0b21SZXNlcnZlKTtcblxuICAvLyBIb3Jpem9udGFsIGJ1ZGdldDoga2VlcCBwb3J0cmFpdCBwcm9wb3J0aW9ucyBldmVuIG9uIHdpZGUgZGVza3RvcCBzY3JlZW5zXG4gIGNvbnN0IG1heEJvYXJkVyA9IE1hdGgubWluKHNhZmVXICogMC44OCwgc2FmZUggKiAwLjYyLCA0NjApO1xuXG4gIC8vIERldGVybWluZSBiYWxsUmFkaXVzIGZyb20gYm90aCB2ZXJ0aWNhbCBhbmQgaG9yaXpvbnRhbCBjb25zdHJhaW50c1xuICAvLyBWZXJ0aWNhbDogNCBzbG90cyAocGl0Y2ggfiAyLjE2cikgKyB0b3AvYm90dG9tIG1vdXRoIGNsZWFyYW5jZSAofiAyLjJyKSA9PiB+IDExLjRyIHRvdGFsIHR1YmUgaGVpZ2h0ICsgbW91dGggYnJlYXRoaW5nXG4gIGNvbnN0IG1heEJhbGxGcm9tSCA9IGF2YWlsSCAvIDExLjQ7XG5cbiAgLy8gSG9yaXpvbnRhbDogdHViZUNvdW50IHR1YmVzIG9mIHdpZHRoIH4gMi41MnIgKyBnYXBzIG9mIH4gMS4yNXIgYmV0d2VlbiB0dWJlc1xuICBjb25zdCB0b3RhbFdpZHRoSW5SID0gdHViZUNvdW50ICogMi41MiArICh0dWJlQ291bnQgLSAxKSAqIDEuMjU7XG4gIGNvbnN0IG1heEJhbGxGcm9tVyA9IG1heEJvYXJkVyAvIHRvdGFsV2lkdGhJblI7XG5cbiAgY29uc3QgYmFsbFJhZGl1cyA9IE1hdGgubWF4KDEwLCBNYXRoLm1pbihtYXhCYWxsRnJvbUgsIG1heEJhbGxGcm9tVywgMzQpKTtcbiAgY29uc3Qgc2xvdFBpdGNoID0gYmFsbFJhZGl1cyAqIDIuMTY7XG4gIGNvbnN0IHR1YmVXaWR0aCA9IGJhbGxSYWRpdXMgKiAyLjU2O1xuICBjb25zdCB0dWJlSGVpZ2h0ID0gc2xvdFBpdGNoICogQkFMTFNfUEVSX1RVQkUgKyBiYWxsUmFkaXVzICogMC43MjtcbiAgY29uc3QgdHViZUdhcCA9IGJhbGxSYWRpdXMgKiAxLjI1O1xuXG4gIC8vIFZlcnRpY2FsIHBsYWNlbWVudCBvZiB0dWJlc1xuICBjb25zdCB0dWJlc0NlbnRlclkgPSB0b3BSZXNlcnZlICsgYXZhaWxIICogMC40OTtcbiAgY29uc3QgdHViZVRvcFkgPSB0dWJlc0NlbnRlclkgLSB0dWJlSGVpZ2h0ICogMC41O1xuICBjb25zdCB0dWJlQm90dG9tWSA9IHR1YmVzQ2VudGVyWSArIHR1YmVIZWlnaHQgKiAwLjU7XG5cbiAgY29uc3QgdG90YWxUdWJlc1cgPSB0dWJlQ291bnQgKiB0dWJlV2lkdGggKyAodHViZUNvdW50IC0gMSkgKiB0dWJlR2FwO1xuICBjb25zdCBzdGFydFggPSBjeCAtIHRvdGFsVHViZXNXICogMC41ICsgdHViZVdpZHRoICogMC41O1xuXG4gIGNvbnN0IHR1YmVzOiBUdWJlTGF5b3V0W10gPSBbXTtcbiAgY29uc3QgbW91dGhIaXRSYWRpdXMgPSBNYXRoLm1heCgyNCwgYmFsbFJhZGl1cyAqIDEuNTUpO1xuXG4gIGZvciAobGV0IGkgPSAwOyBpIDwgdHViZUNvdW50OyBpKyspIHtcbiAgICBjb25zdCB0Q3ggPSBzdGFydFggKyBpICogKHR1YmVXaWR0aCArIHR1YmVHYXApO1xuICAgIGNvbnN0IHNsb3RZOiBudW1iZXJbXSA9IFtdO1xuICAgIGNvbnN0IGZpcnN0U2xvdFkgPSB0dWJlc0NlbnRlclkgLSBzbG90UGl0Y2ggKiAxLjU7XG4gICAgZm9yIChsZXQgcyA9IDA7IHMgPCBCQUxMU19QRVJfVFVCRTsgcysrKSB7XG4gICAgICBzbG90WS5wdXNoKGZpcnN0U2xvdFkgKyBzICogc2xvdFBpdGNoKTtcbiAgICB9XG4gICAgdHViZXMucHVzaCh7XG4gICAgICBpbmRleDogaSxcbiAgICAgIGN4OiB0Q3gsXG4gICAgICB0b3BZOiB0dWJlVG9wWSxcbiAgICAgIGJvdHRvbVk6IHR1YmVCb3R0b21ZLFxuICAgICAgd2lkdGg6IHR1YmVXaWR0aCxcbiAgICAgIGhlaWdodDogdHViZUhlaWdodCxcbiAgICAgIHNsb3RZLFxuICAgICAgdG9wTW91dGhZOiB0dWJlVG9wWSxcbiAgICAgIGJvdHRvbU1vdXRoWTogdHViZUJvdHRvbVksXG4gICAgICBtb3V0aEhpdFJhZGl1cyxcbiAgICB9KTtcbiAgfVxuXG4gIC8vIExldmVsIGRvdHMgY2VudGVyZWQgY2xlYW5seSBhYm92ZSB0aGUgdHViZXNcbiAgY29uc3QgZG90c1kgPSBNYXRoLm1heCgyMiwgTWF0aC5taW4odHViZVRvcFkgLSBiYWxsUmFkaXVzICogMi4xLCB0b3BSZXNlcnZlICogMC41NikpO1xuXG4gIC8vIEhlbGQgcGVhcmwgYmVsb3cgdGhlIHR1YmVzIChjbGFtcGVkIHNvIGl0IG5ldmVyIGNsaXBzIGJvdHRvbSBlZGdlIG9uIHNob3J0IHNjcmVlbnMpXG4gIGNvbnN0IG1pbkJvdHRvbU1hcmdpbiA9IE1hdGgubWF4KDI4LCBiYWxsUmFkaXVzICogMS43NSk7XG4gIGNvbnN0IGRlc2lyZWRIYW5kWSA9IHR1YmVCb3R0b21ZICsgTWF0aC5tYXgoYmFsbFJhZGl1cyAqIDIuNDUsIGJvdHRvbVJlc2VydmUgKiAwLjUpO1xuICBjb25zdCBoYW5kWSA9IE1hdGgubWluKHNhZmVIIC0gbWluQm90dG9tTWFyZ2luLCBkZXNpcmVkSGFuZFkpO1xuICBjb25zdCBoYW5kWCA9IGN4O1xuXG4gIC8vIFVuZG8gKGxlZnQpIGFuZCBSZXN0YXJ0IChyaWdodCkgaWNvbnMgZmxhbmtpbmcgdGhlIGhlbGQgcGVhcmwgY2xlYW5seVxuICBjb25zdCBpY29uUmFkaXVzID0gTWF0aC5tYXgoOS41LCBNYXRoLm1pbihiYWxsUmFkaXVzICogMC40NiwgMTMpKTtcbiAgY29uc3QgaGl0UmFkaXVzID0gTWF0aC5tYXgoMjQsIGljb25SYWRpdXMgKiAyLjQpO1xuICBjb25zdCBtYXhTYWZlT2Zmc2V0ID0gTWF0aC5tYXgoYmFsbFJhZGl1cyAqIDIuNiwgY3ggLSBoaXRSYWRpdXMgLSA4KTtcbiAgY29uc3QgYnRuT2Zmc2V0ID0gTWF0aC5taW4oXG4gICAgbWF4U2FmZU9mZnNldCxcbiAgICBNYXRoLm1heChiYWxsUmFkaXVzICogMy44LCBNYXRoLm1pbihtYXhCb2FyZFcgKiAwLjM2LCAxMzgpKVxuICApO1xuXG4gIGNvbnN0IHVuZG9CdG46IEJ1dHRvbkxheW91dCA9IHtcbiAgICB4OiBjeCAtIGJ0bk9mZnNldCxcbiAgICB5OiBoYW5kWSxcbiAgICBpY29uUmFkaXVzLFxuICAgIGhpdFJhZGl1cyxcbiAgfTtcblxuICBjb25zdCByZXN0YXJ0QnRuOiBCdXR0b25MYXlvdXQgPSB7XG4gICAgeDogY3ggKyBidG5PZmZzZXQsXG4gICAgeTogaGFuZFksXG4gICAgaWNvblJhZGl1cyxcbiAgICBoaXRSYWRpdXMsXG4gIH07XG5cbiAgLy8gVG9wLXJpZ2h0IG1pbmltYWxpc3QgaWNvbnM6IE11dGUgKGZhciByaWdodCkgYW5kIG9wdGlvbmFsIFJlbGF4ZWQgVGltZXIgdG9nZ2xlICh0byBpdHMgbGVmdClcbiAgY29uc3QgdG9wSWNvblIgPSBNYXRoLm1heCg5LCBNYXRoLm1pbihiYWxsUmFkaXVzICogMC40MiwgMTEuNSkpO1xuICBjb25zdCB0b3BIaXRSID0gTWF0aC5tYXgoMjIsIHRvcEljb25SICogMi4yKTtcbiAgY29uc3QgcmlnaHRNYXJnaW4gPSBNYXRoLm1heCgyOCwgTWF0aC5taW4oc2FmZVcgKiAwLjA3LCA0MikpO1xuICBjb25zdCB0b3BCdG5ZID0gTWF0aC5tYXgoMjgsIGRvdHNZKTtcbiAgY29uc3QgdG9wQnRuU3BhY2luZyA9IE1hdGgubWF4KDQ0LCB0b3BIaXRSICogMi4wNSk7XG5cbiAgY29uc3QgbXV0ZUJ0bjogQnV0dG9uTGF5b3V0ID0ge1xuICAgIHg6IHNhZmVXIC0gcmlnaHRNYXJnaW4sXG4gICAgeTogdG9wQnRuWSxcbiAgICBpY29uUmFkaXVzOiB0b3BJY29uUixcbiAgICBoaXRSYWRpdXM6IHRvcEhpdFIsXG4gIH07XG5cbiAgY29uc3QgdGltZXJCdG46IEJ1dHRvbkxheW91dCA9IHtcbiAgICB4OiBtdXRlQnRuLnggLSB0b3BCdG5TcGFjaW5nLFxuICAgIHk6IHRvcEJ0blksXG4gICAgaWNvblJhZGl1czogdG9wSWNvblIsXG4gICAgaGl0UmFkaXVzOiB0b3BIaXRSLFxuICB9O1xuXG4gIHJldHVybiB7XG4gICAgdmlld1c6IHNhZmVXLFxuICAgIHZpZXdIOiBzYWZlSCxcbiAgICBjeCxcbiAgICBiYWxsUmFkaXVzLFxuICAgIHNsb3RQaXRjaCxcbiAgICB0dWJlcyxcbiAgICBoYW5kWCxcbiAgICBoYW5kWSxcbiAgICBkb3RzWSxcbiAgICB1bmRvQnRuLFxuICAgIHJlc3RhcnRCdG4sXG4gICAgbXV0ZUJ0bixcbiAgICB0aW1lckJ0bixcbiAgICBzY2FsZTogYmFsbFJhZGl1cyAvIDI2LFxuICB9O1xufVxuXG5leHBvcnQgZnVuY3Rpb24gZ2V0TW91dGhQb3NpdGlvbih0dWJlOiBUdWJlTGF5b3V0LCBlbmQ6IFR1YmVFbmQpOiB7IHg6IG51bWJlcjsgeTogbnVtYmVyIH0ge1xuICByZXR1cm4ge1xuICAgIHg6IHR1YmUuY3gsXG4gICAgeTogZW5kID09PSAndG9wJyA/IHR1YmUudG9wTW91dGhZIDogdHViZS5ib3R0b21Nb3V0aFksXG4gIH07XG59XG4iLCAiY29uc3QgU1RPUkFHRV9LRVkgPSAncHVzaF90aHJvdWdoX3Byb2dyZXNzX3YxJztcbmNvbnN0IE1VVEVfU1RPUkFHRV9LRVkgPSAncHVzaF90aHJvdWdoX211dGVkX3YxJztcbmNvbnN0IFRJTUVSX1NUT1JBR0VfS0VZID0gJ3B1c2hfdGhyb3VnaF90aW1lcl9tb2RlX3YxJztcbmNvbnN0IG1lbW9yeUZhbGxiYWNrID0gbmV3IE1hcDxzdHJpbmcsIHN0cmluZz4oKTtcblxuaW50ZXJmYWNlIFNhdmVkUHJvZ3Jlc3Mge1xuICBsZXZlbDogbnVtYmVyO1xufVxuXG5mdW5jdGlvbiByZWFkTG9jYWxGYWxsYmFjayhrZXk6IHN0cmluZyk6IHN0cmluZyB8IG51bGwge1xuICB0cnkge1xuICAgIHJldHVybiB3aW5kb3cubG9jYWxTdG9yYWdlLmdldEl0ZW0oa2V5KTtcbiAgfSBjYXRjaCB7XG4gICAgcmV0dXJuIG1lbW9yeUZhbGxiYWNrLmdldChrZXkpID8/IG51bGw7XG4gIH1cbn1cblxuZnVuY3Rpb24gd3JpdGVMb2NhbEZhbGxiYWNrKGtleTogc3RyaW5nLCB2YWx1ZTogc3RyaW5nKTogdm9pZCB7XG4gIHRyeSB7XG4gICAgd2luZG93LmxvY2FsU3RvcmFnZS5zZXRJdGVtKGtleSwgdmFsdWUpO1xuICB9IGNhdGNoIHtcbiAgICBtZW1vcnlGYWxsYmFjay5zZXQoa2V5LCB2YWx1ZSk7XG4gIH1cbn1cblxuYXN5bmMgZnVuY3Rpb24gcmVhZFN0b3JlZFZhbHVlPFQ+KGtleTogc3RyaW5nKTogUHJvbWlzZTxUIHwgbnVsbD4ge1xuICB0cnkge1xuICAgIGNvbnN0IHBmU3RvcmFnZSA9IHdpbmRvdy5waWxsb3dmb3J0Py5zdG9yYWdlO1xuICAgIGlmIChwZlN0b3JhZ2UgJiYgdHlwZW9mIHBmU3RvcmFnZS5nZXQgPT09ICdmdW5jdGlvbicpIHtcbiAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IFByb21pc2UucmFjZShbXG4gICAgICAgIHBmU3RvcmFnZS5nZXQ8VD4oa2V5LCB1bmRlZmluZWQpLFxuICAgICAgICBuZXcgUHJvbWlzZTxudWxsPigocmVzb2x2ZSkgPT4gc2V0VGltZW91dCgoKSA9PiByZXNvbHZlKG51bGwpLCA0MDApKSxcbiAgICAgIF0pO1xuICAgICAgaWYgKHJlc3VsdCAhPT0gbnVsbCAmJiByZXN1bHQgIT09IHVuZGVmaW5lZCkge1xuICAgICAgICByZXR1cm4gcmVzdWx0O1xuICAgICAgfVxuICAgIH0gZWxzZSBpZiAocGZTdG9yYWdlICYmIHR5cGVvZiBwZlN0b3JhZ2UuZ2V0SXRlbSA9PT0gJ2Z1bmN0aW9uJykge1xuICAgICAgY29uc3QgcmF3ID0gYXdhaXQgUHJvbWlzZS5yYWNlKFtcbiAgICAgICAgUHJvbWlzZS5yZXNvbHZlKHBmU3RvcmFnZS5nZXRJdGVtKGtleSkpLFxuICAgICAgICBuZXcgUHJvbWlzZTxudWxsPigocmVzb2x2ZSkgPT4gc2V0VGltZW91dCgoKSA9PiByZXNvbHZlKG51bGwpLCA0MDApKSxcbiAgICAgIF0pO1xuICAgICAgaWYgKHJhdyAhPT0gbnVsbCAmJiByYXcgIT09IHVuZGVmaW5lZCkge1xuICAgICAgICByZXR1cm4gSlNPTi5wYXJzZShyYXcpIGFzIFQ7XG4gICAgICB9XG4gICAgfVxuXG4gICAgY29uc3QgbG9jYWxSYXcgPSByZWFkTG9jYWxGYWxsYmFjayhrZXkpO1xuICAgIGlmIChsb2NhbFJhdyAhPT0gbnVsbCkge1xuICAgICAgcmV0dXJuIEpTT04ucGFyc2UobG9jYWxSYXcpIGFzIFQ7XG4gICAgfVxuICB9IGNhdGNoIHtcbiAgICAvLyBJZ25vcmUgbWFsZm9ybWVkIG9yIHVuYXZhaWxhYmxlIHN0b3JhZ2VcbiAgfVxuICByZXR1cm4gbnVsbDtcbn1cblxuZnVuY3Rpb24gd3JpdGVTdG9yZWRWYWx1ZTxUPihrZXk6IHN0cmluZywgdmFsdWU6IFQpOiB2b2lkIHtcbiAgY29uc3QgcGF5bG9hZCA9IEpTT04uc3RyaW5naWZ5KHZhbHVlKTtcbiAgdHJ5IHtcbiAgICBjb25zdCBwZlN0b3JhZ2UgPSB3aW5kb3cucGlsbG93Zm9ydD8uc3RvcmFnZTtcbiAgICBpZiAocGZTdG9yYWdlICYmIHR5cGVvZiBwZlN0b3JhZ2Uuc2V0ID09PSAnZnVuY3Rpb24nKSB7XG4gICAgICB2b2lkIFByb21pc2UucmVzb2x2ZShwZlN0b3JhZ2Uuc2V0KGtleSwgdmFsdWUpKS5jYXRjaCgoKSA9PiB7fSk7XG4gICAgfSBlbHNlIGlmIChwZlN0b3JhZ2UgJiYgdHlwZW9mIHBmU3RvcmFnZS5zZXRJdGVtID09PSAnZnVuY3Rpb24nKSB7XG4gICAgICB2b2lkIFByb21pc2UucmVzb2x2ZShwZlN0b3JhZ2Uuc2V0SXRlbShrZXksIHBheWxvYWQpKS5jYXRjaCgoKSA9PiB7fSk7XG4gICAgfVxuICB9IGNhdGNoIHtcbiAgICAvLyBJZ25vcmUgcGxhdGZvcm0gc3RvcmFnZSBlcnJvcnNcbiAgfVxuICAvLyBBbHdheXMgbWlycm9yIHRvIGxvY2FsU3RvcmFnZSBmYWxsYmFjayB3aGVuIGFjY2Vzc2libGVcbiAgd3JpdGVMb2NhbEZhbGxiYWNrKGtleSwgcGF5bG9hZCk7XG59XG5cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBsb2FkU2F2ZWRMZXZlbCgpOiBQcm9taXNlPG51bWJlciB8IG51bGw+IHtcbiAgY29uc3QgcGFyc2VkID0gYXdhaXQgcmVhZFN0b3JlZFZhbHVlPFBhcnRpYWw8U2F2ZWRQcm9ncmVzcz4gfCBzdHJpbmc+KFNUT1JBR0VfS0VZKTtcbiAgaWYgKCFwYXJzZWQpIHJldHVybiBudWxsO1xuICBpZiAodHlwZW9mIHBhcnNlZCA9PT0gJ3N0cmluZycpIHtcbiAgICB0cnkge1xuICAgICAgY29uc3Qgb2JqID0gSlNPTi5wYXJzZShwYXJzZWQpIGFzIFBhcnRpYWw8U2F2ZWRQcm9ncmVzcz47XG4gICAgICBpZiAodHlwZW9mIG9iai5sZXZlbCA9PT0gJ251bWJlcicgJiYgTnVtYmVyLmlzSW50ZWdlcihvYmoubGV2ZWwpICYmIG9iai5sZXZlbCA+PSAxKSB7XG4gICAgICAgIHJldHVybiBvYmoubGV2ZWw7XG4gICAgICB9XG4gICAgfSBjYXRjaCB7XG4gICAgICByZXR1cm4gbnVsbDtcbiAgICB9XG4gIH0gZWxzZSBpZiAodHlwZW9mIHBhcnNlZC5sZXZlbCA9PT0gJ251bWJlcicgJiYgTnVtYmVyLmlzSW50ZWdlcihwYXJzZWQubGV2ZWwpICYmIHBhcnNlZC5sZXZlbCA+PSAxKSB7XG4gICAgcmV0dXJuIHBhcnNlZC5sZXZlbDtcbiAgfVxuICByZXR1cm4gbnVsbDtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHNhdmVMZXZlbChsZXZlbDogbnVtYmVyKTogdm9pZCB7XG4gIHdyaXRlU3RvcmVkVmFsdWU8U2F2ZWRQcm9ncmVzcz4oU1RPUkFHRV9LRVksIHsgbGV2ZWwgfSk7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiByZWFkTXV0ZWRTeW5jKCk6IGJvb2xlYW4ge1xuICBjb25zdCByYXcgPSByZWFkTG9jYWxGYWxsYmFjayhNVVRFX1NUT1JBR0VfS0VZKTtcbiAgaWYgKHJhdyA9PT0gJ3RydWUnIHx8IHJhdyA9PT0gJzEnKSByZXR1cm4gdHJ1ZTtcbiAgaWYgKHJhdyA9PT0gJ2ZhbHNlJyB8fCByYXcgPT09ICcwJykgcmV0dXJuIGZhbHNlO1xuICByZXR1cm4gZmFsc2U7XG59XG5cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBsb2FkTXV0ZWRTZXR0aW5nKCk6IFByb21pc2U8Ym9vbGVhbiB8IG51bGw+IHtcbiAgY29uc3QgdmFsID0gYXdhaXQgcmVhZFN0b3JlZFZhbHVlPGJvb2xlYW4gfCBzdHJpbmc+KE1VVEVfU1RPUkFHRV9LRVkpO1xuICBpZiAodHlwZW9mIHZhbCA9PT0gJ2Jvb2xlYW4nKSByZXR1cm4gdmFsO1xuICBpZiAodmFsID09PSAndHJ1ZScgfHwgdmFsID09PSAnMScpIHJldHVybiB0cnVlO1xuICBpZiAodmFsID09PSAnZmFsc2UnIHx8IHZhbCA9PT0gJzAnKSByZXR1cm4gZmFsc2U7XG4gIHJldHVybiBudWxsO1xufVxuXG5leHBvcnQgZnVuY3Rpb24gc2F2ZU11dGVkU2V0dGluZyhtdXRlZDogYm9vbGVhbik6IHZvaWQge1xuICB3cml0ZVN0b3JlZFZhbHVlPGJvb2xlYW4+KE1VVEVfU1RPUkFHRV9LRVksIG11dGVkKTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHJlYWRUaW1lck1vZGVTeW5jKCk6IGJvb2xlYW4ge1xuICBjb25zdCByYXcgPSByZWFkTG9jYWxGYWxsYmFjayhUSU1FUl9TVE9SQUdFX0tFWSk7XG4gIGlmIChyYXcgPT09ICd0cnVlJyB8fCByYXcgPT09ICcxJykgcmV0dXJuIHRydWU7XG4gIGlmIChyYXcgPT09ICdmYWxzZScgfHwgcmF3ID09PSAnMCcpIHJldHVybiBmYWxzZTtcbiAgcmV0dXJuIGZhbHNlO1xufVxuXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gbG9hZFRpbWVyTW9kZVNldHRpbmcoKTogUHJvbWlzZTxib29sZWFuIHwgbnVsbD4ge1xuICBjb25zdCB2YWwgPSBhd2FpdCByZWFkU3RvcmVkVmFsdWU8Ym9vbGVhbiB8IHN0cmluZz4oVElNRVJfU1RPUkFHRV9LRVkpO1xuICBpZiAodHlwZW9mIHZhbCA9PT0gJ2Jvb2xlYW4nKSByZXR1cm4gdmFsO1xuICBpZiAodmFsID09PSAndHJ1ZScgfHwgdmFsID09PSAnMScpIHJldHVybiB0cnVlO1xuICBpZiAodmFsID09PSAnZmFsc2UnIHx8IHZhbCA9PT0gJzAnKSByZXR1cm4gZmFsc2U7XG4gIHJldHVybiBudWxsO1xufVxuXG5leHBvcnQgZnVuY3Rpb24gc2F2ZVRpbWVyTW9kZVNldHRpbmcoZW5hYmxlZDogYm9vbGVhbik6IHZvaWQge1xuICB3cml0ZVN0b3JlZFZhbHVlPGJvb2xlYW4+KFRJTUVSX1NUT1JBR0VfS0VZLCBlbmFibGVkKTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHRyaWdnZXJIYXB0aWMoZHVyYXRpb25NcyA9IDgpOiB2b2lkIHtcbiAgdHJ5IHtcbiAgICBpZiAodHlwZW9mIG5hdmlnYXRvciAhPT0gJ3VuZGVmaW5lZCcgJiYgdHlwZW9mIG5hdmlnYXRvci52aWJyYXRlID09PSAnZnVuY3Rpb24nKSB7XG4gICAgICBuYXZpZ2F0b3IudmlicmF0ZShkdXJhdGlvbk1zKTtcbiAgICB9XG4gIH0gY2F0Y2gge1xuICAgIC8vIEhhcHRpY3MgdW5zdXBwb3J0ZWQgb3IgYmxvY2tlZFxuICB9XG59XG4iLCAiLyoqXG4gKiBTbW9vdGggZGFtcGVkIHNwcmluZyB3aXRoIG1pbmltYWwgYm91bmNlIGZvciBoZWF2eSwgYnV0dGVyeSB0YWN0aWxlIG1vdGlvbi5cbiAqIFN1Yi1zdGVwcGVkIGludGVybmFsbHkgc28gbGFyZ2UgZnJhbWUgZGVsdGFzIG5ldmVyIGRlc3RhYmlsaXplIHRoZSBzcHJpbmcuXG4gKi9cbmV4cG9ydCBjbGFzcyBTcHJpbmcge1xuICB2YWx1ZTogbnVtYmVyO1xuICB0YXJnZXQ6IG51bWJlcjtcbiAgdmVsb2NpdHk6IG51bWJlcjtcbiAgc3RpZmZuZXNzOiBudW1iZXI7XG4gIGRhbXBpbmc6IG51bWJlcjtcblxuICBjb25zdHJ1Y3Rvcihpbml0aWFsOiBudW1iZXIsIHN0aWZmbmVzcyA9IDE3MCwgZGFtcGluZyA9IDI0KSB7XG4gICAgdGhpcy52YWx1ZSA9IGluaXRpYWw7XG4gICAgdGhpcy50YXJnZXQgPSBpbml0aWFsO1xuICAgIHRoaXMudmVsb2NpdHkgPSAwO1xuICAgIHRoaXMuc3RpZmZuZXNzID0gc3RpZmZuZXNzO1xuICAgIHRoaXMuZGFtcGluZyA9IGRhbXBpbmc7XG4gIH1cblxuICBzbmFwKHZhbDogbnVtYmVyKTogdm9pZCB7XG4gICAgdGhpcy52YWx1ZSA9IHZhbDtcbiAgICB0aGlzLnRhcmdldCA9IHZhbDtcbiAgICB0aGlzLnZlbG9jaXR5ID0gMDtcbiAgfVxuXG4gIGltcHVsc2UodmVsOiBudW1iZXIpOiB2b2lkIHtcbiAgICB0aGlzLnZlbG9jaXR5ICs9IHZlbDtcbiAgfVxuXG4gIHN0ZXAoZHQ6IG51bWJlcik6IG51bWJlciB7XG4gICAgaWYgKGR0IDw9IDApIHJldHVybiB0aGlzLnZhbHVlO1xuICAgIGNvbnN0IG1heFN1YlN0ZXAgPSAxIC8gMTIwO1xuICAgIGxldCByZW1haW5pbmcgPSBNYXRoLm1pbihkdCwgMC4xKTtcbiAgICB3aGlsZSAocmVtYWluaW5nID4gMCkge1xuICAgICAgY29uc3QgaCA9IE1hdGgubWluKHJlbWFpbmluZywgbWF4U3ViU3RlcCk7XG4gICAgICBjb25zdCBmb3JjZSA9IC10aGlzLnN0aWZmbmVzcyAqICh0aGlzLnZhbHVlIC0gdGhpcy50YXJnZXQpO1xuICAgICAgY29uc3QgZGFtcCA9IC10aGlzLmRhbXBpbmcgKiB0aGlzLnZlbG9jaXR5O1xuICAgICAgY29uc3QgYWNjZWwgPSBmb3JjZSArIGRhbXA7XG4gICAgICB0aGlzLnZlbG9jaXR5ICs9IGFjY2VsICogaDtcbiAgICAgIHRoaXMudmFsdWUgKz0gdGhpcy52ZWxvY2l0eSAqIGg7XG4gICAgICByZW1haW5pbmcgLT0gaDtcbiAgICB9XG4gICAgaWYgKE1hdGguYWJzKHRoaXMudmFsdWUgLSB0aGlzLnRhcmdldCkgPCAwLjAwMDUgJiYgTWF0aC5hYnModGhpcy52ZWxvY2l0eSkgPCAwLjAwMDUpIHtcbiAgICAgIHRoaXMudmFsdWUgPSB0aGlzLnRhcmdldDtcbiAgICAgIHRoaXMudmVsb2NpdHkgPSAwO1xuICAgIH1cbiAgICByZXR1cm4gdGhpcy52YWx1ZTtcbiAgfVxuXG4gIGlzU2V0dGxlZChlcHNpbG9uID0gMC4wMSk6IGJvb2xlYW4ge1xuICAgIHJldHVybiBNYXRoLmFicyh0aGlzLnZhbHVlIC0gdGhpcy50YXJnZXQpIDwgZXBzaWxvbiAmJiBNYXRoLmFicyh0aGlzLnZlbG9jaXR5KSA8IGVwc2lsb24gKiAyO1xuICB9XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBlYXNlT3V0Q3ViaWModDogbnVtYmVyKTogbnVtYmVyIHtcbiAgY29uc3QgYyA9IE1hdGgubWF4KDAsIE1hdGgubWluKDEsIHQpKTtcbiAgcmV0dXJuIDEgLSBNYXRoLnBvdygxIC0gYywgMyk7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBlYXNlSW5PdXRDdWJpYyh0OiBudW1iZXIpOiBudW1iZXIge1xuICBjb25zdCBjID0gTWF0aC5tYXgoMCwgTWF0aC5taW4oMSwgdCkpO1xuICByZXR1cm4gYyA8IDAuNSA/IDQgKiBjICogYyAqIGMgOiAxIC0gTWF0aC5wb3coLTIgKiBjICsgMiwgMykgLyAyO1xufVxuXG5leHBvcnQgZnVuY3Rpb24gZWFzZU91dFF1aW50KHQ6IG51bWJlcik6IG51bWJlciB7XG4gIGNvbnN0IGMgPSBNYXRoLm1heCgwLCBNYXRoLm1pbigxLCB0KSk7XG4gIHJldHVybiAxIC0gTWF0aC5wb3coMSAtIGMsIDUpO1xufVxuXG5leHBvcnQgZnVuY3Rpb24gY2xhbXAodjogbnVtYmVyLCBtaW46IG51bWJlciwgbWF4OiBudW1iZXIpOiBudW1iZXIge1xuICByZXR1cm4gdiA8IG1pbiA/IG1pbiA6IHYgPiBtYXggPyBtYXggOiB2O1xufVxuXG5leHBvcnQgZnVuY3Rpb24gbGVycChhOiBudW1iZXIsIGI6IG51bWJlciwgdDogbnVtYmVyKTogbnVtYmVyIHtcbiAgcmV0dXJuIGEgKyAoYiAtIGEpICogdDtcbn1cbiIsICJpbXBvcnQgeyBCdXR0b25MYXlvdXQsIExheW91dE1ldHJpY3MsIFR1YmVMYXlvdXQgfSBmcm9tICcuL2xheW91dCc7XG5pbXBvcnQgeyBjbGFtcCwgZWFzZUluT3V0Q3ViaWMsIGVhc2VPdXRDdWJpYyB9IGZyb20gJy4vc3ByaW5nJztcbmltcG9ydCB7IEJhbGxDb2xvciwgR2FtZVNjcmVlbiwgTGV2ZWxQaGFzZSwgTW92ZSwgVHViZUVuZCB9IGZyb20gJy4vdHlwZXMnO1xuXG5leHBvcnQgaW50ZXJmYWNlIEJhbGxSZW5kZXJJdGVtIHtcbiAgaWQ6IG51bWJlcjtcbiAgY29sb3I6IEJhbGxDb2xvcjtcbiAgeDogbnVtYmVyO1xuICB5OiBudW1iZXI7XG4gIHNjYWxlWDogbnVtYmVyO1xuICBzY2FsZVk6IG51bWJlcjtcbiAgYWxwaGE6IG51bWJlcjtcbiAgaW5UdWJlOiBudW1iZXI7IC8vIC0xIGlmIGZseWluZyBvciBoZWxkXG4gIHpPcmRlcjogbnVtYmVyOyAvLyAwID0gaW5zaWRlIHR1YmUsIDEgPSBleGl0aW5nL2VudGVyaW5nL2hlbGRcbn1cblxuZXhwb3J0IGludGVyZmFjZSBNb3V0aFJpcHBsZSB7XG4gIHR1YmVJbmRleDogbnVtYmVyO1xuICBlbmQ6IFR1YmVFbmQ7XG4gIHByb2dyZXNzOiBudW1iZXI7IC8vIDAuLjFcbn1cblxuZXhwb3J0IGludGVyZmFjZSBUdWJlVmlzdWFsU3RhdGUge1xuICB0b3BEaXA6IG51bWJlcjsgICAgICAgLy8gcG9zaXRpdmUgPSBkaXBwZWQgaW53YXJkXG4gIGJvdHRvbURpcDogbnVtYmVyOyAgICAvLyBwb3NpdGl2ZSA9IGRpcHBlZCBpbndhcmRcbiAgdG9wSG92ZXI6IG51bWJlcjsgICAgIC8vIDAuLjFcbiAgYm90dG9tSG92ZXI6IG51bWJlcjsgIC8vIDAuLjFcbiAgbGlxdWlkTGV2ZWw6IG51bWJlcjsgIC8vIDAuLjFcbiAgbGlxdWlkQ29sb3I6IEJhbGxDb2xvcjtcbn1cblxuZXhwb3J0IGludGVyZmFjZSBSZW5kZXJGcmFtZVN0YXRlIHtcbiAgc2NyZWVuOiBHYW1lU2NyZWVuO1xuICB0aW1lOiBudW1iZXI7XG4gIGxldmVsOiBudW1iZXI7XG4gIHBoYXNlOiBMZXZlbFBoYXNlO1xuICBvdXRsaW5lUHJvZ3Jlc3M6IG51bWJlcjsgLy8gMC4uMSBoYWlybGluZSBkcmF3LWluXG4gIGZpbGxQcm9ncmVzczogbnVtYmVyOyAgICAvLyAwLi4xIHNvbGlkIG1hdHRlIGZpbGwgZmFkZS1pblxuICBzY2VuZUFscGhhOiBudW1iZXI7ICAgICAgLy8gMSBub3JtYWxseSwgZmFkZXMgb24gbGV2ZWwgdHJhbnNpdGlvblxuICBjZWxlYnJhdGVQcm9ncmVzczogbnVtYmVyOyAvLyAwLi4xXG4gIHR1YmVzOiBUdWJlVmlzdWFsU3RhdGVbXTtcbiAgYmFsbHM6IEJhbGxSZW5kZXJJdGVtW107XG4gIHJpcHBsZXM6IE1vdXRoUmlwcGxlW107XG4gIGNhblVuZG86IGJvb2xlYW47XG4gIHVuZG9Ib3ZlcjogbnVtYmVyO1xuICB1bmRvUHJlc3M6IG51bWJlcjtcbiAgcmVzdGFydEhvdmVyOiBudW1iZXI7XG4gIHJlc3RhcnRQcmVzczogbnVtYmVyO1xuICBtdXRlZDogYm9vbGVhbjtcbiAgbXV0ZUhvdmVyOiBudW1iZXI7XG4gIG11dGVQcmVzczogbnVtYmVyO1xuICB0aW1lck1vZGU6IGJvb2xlYW47XG4gIHRpbWVySG92ZXI6IG51bWJlcjtcbiAgdGltZXJQcmVzczogbnVtYmVyO1xuICB0aW1lclJlbWFpbmluZzogbnVtYmVyO1xuICB0aW1lckR1cmF0aW9uOiBudW1iZXI7XG4gIHRpbWVyRXhwaXJlZDogYm9vbGVhbjtcbiAgdGltZXJFeHBpcmVkUHVsc2U6IG51bWJlcjtcbiAgdHV0b3JpYWxBbHBoYTogbnVtYmVyO1xuICB0dXRvcmlhbFRhcmdldDogTW92ZSB8IG51bGw7XG4gIHR1dG9yaWFsUGhhc2U6IG51bWJlcjtcbiAgZ2FtZXBhZEZvY3VzVHViZTogbnVtYmVyOyAvLyAtMSB3aGVuIGluYWN0aXZlXG59XG5cbmludGVyZmFjZSBDb2xvclBhbGV0dGUge1xuICBjb3JlOiBzdHJpbmc7XG4gIG1pZDogc3RyaW5nO1xuICBkZWVwOiBzdHJpbmc7XG4gIGhpZ2hsaWdodDogc3RyaW5nO1xuICBnbG93UmdiOiBzdHJpbmc7XG4gIGxpcXVpZFRvcDogc3RyaW5nO1xuICBsaXF1aWRCb3R0b206IHN0cmluZztcbn1cblxuY29uc3QgQkFMTF9QQUxFVFRFUzogUmVjb3JkPEJhbGxDb2xvciwgQ29sb3JQYWxldHRlPiA9IHtcbiAgYW1iZXI6IHtcbiAgICBjb3JlOiAnI0Y3QUY0NScsXG4gICAgbWlkOiAnI0Q5N0IxQycsXG4gICAgZGVlcDogJyM1QzJBMDcnLFxuICAgIGhpZ2hsaWdodDogJyNGRkYzREMnLFxuICAgIGdsb3dSZ2I6ICcyNDUsIDE2NiwgNTYnLFxuICAgIGxpcXVpZFRvcDogJ3JnYmEoMjU1LCAxODQsIDc3LCAwLjM0KScsXG4gICAgbGlxdWlkQm90dG9tOiAncmdiYSgyMTcsIDExOSwgMjYsIDAuMTQpJyxcbiAgfSxcbiAgdmlvbGV0OiB7XG4gICAgY29yZTogJyNBNjdCRkYnLFxuICAgIG1pZDogJyM3NjQ1REInLFxuICAgIGRlZXA6ICcjMkUxNDYzJyxcbiAgICBoaWdobGlnaHQ6ICcjRjNFQkZGJyxcbiAgICBnbG93UmdiOiAnMTYyLCAxMTgsIDI1NScsXG4gICAgbGlxdWlkVG9wOiAncmdiYSgxODIsIDE0MiwgMjU1LCAwLjM0KScsXG4gICAgbGlxdWlkQm90dG9tOiAncmdiYSgxMTgsIDY5LCAyMTksIDAuMTQpJyxcbiAgfSxcbiAgdGVhbDoge1xuICAgIGNvcmU6ICcjM0JFMEM2JyxcbiAgICBtaWQ6ICcjMUJBMDhDJyxcbiAgICBkZWVwOiAnIzA5M0QzNicsXG4gICAgaGlnaGxpZ2h0OiAnI0U0RkZGOScsXG4gICAgZ2xvd1JnYjogJzU2LCAyMTgsIDE5MicsXG4gICAgbGlxdWlkVG9wOiAncmdiYSg4NCwgMjM1LCAyMTAsIDAuMzQpJyxcbiAgICBsaXF1aWRCb3R0b206ICdyZ2JhKDI0LCAxNTIsIDEzNCwgMC4xNCknLFxuICB9LFxuICBwZWFybDoge1xuICAgIGNvcmU6ICcjRjJGNEY4JyxcbiAgICBtaWQ6ICcjQ0ZENEUwJyxcbiAgICBkZWVwOiAnIzZDNzI4NCcsXG4gICAgaGlnaGxpZ2h0OiAnI0ZGRkZGRicsXG4gICAgZ2xvd1JnYjogJzIzNCwgMjM5LCAyNTInLFxuICAgIGxpcXVpZFRvcDogJ3JnYmEoMjM1LCAyNDAsIDI1NSwgMC4yNSknLFxuICAgIGxpcXVpZEJvdHRvbTogJ3JnYmEoMTgwLCAxOTAsIDIxNSwgMC4xKScsXG4gIH0sXG59O1xuXG5leHBvcnQgY2xhc3MgUmVuZGVyZXIge1xuICBwcml2YXRlIGdyYWluUGF0dGVybjogQ2FudmFzUGF0dGVybiB8IG51bGwgPSBudWxsO1xuXG4gIHByaXZhdGUgZW5zdXJlR3JhaW5QYXR0ZXJuKGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJEKTogQ2FudmFzUGF0dGVybiB8IG51bGwge1xuICAgIGlmICh0aGlzLmdyYWluUGF0dGVybikgcmV0dXJuIHRoaXMuZ3JhaW5QYXR0ZXJuO1xuICAgIGNvbnN0IHNpemUgPSAxMjg7XG4gICAgY29uc3Qgb2ZmID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnY2FudmFzJyk7XG4gICAgb2ZmLndpZHRoID0gc2l6ZTtcbiAgICBvZmYuaGVpZ2h0ID0gc2l6ZTtcbiAgICBjb25zdCBvY3R4ID0gb2ZmLmdldENvbnRleHQoJzJkJyk7XG4gICAgaWYgKCFvY3R4KSByZXR1cm4gbnVsbDtcblxuICAgIGNvbnN0IGltZyA9IG9jdHguY3JlYXRlSW1hZ2VEYXRhKHNpemUsIHNpemUpO1xuICAgIGNvbnN0IGRhdGEgPSBpbWcuZGF0YTtcbiAgICAvLyBEZXRlcm1pbmlzdGljIGZpbmUgc2F0aW4gbWljcm8tZ3JhaW5cbiAgICBsZXQgc2VlZCA9IDEzMzc7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBkYXRhLmxlbmd0aDsgaSArPSA0KSB7XG4gICAgICBzZWVkID0gKHNlZWQgKiAxNjY0NTI1ICsgMTAxMzkwNDIyMykgfCAwO1xuICAgICAgY29uc3QgdiA9ICgoc2VlZCA+Pj4gMjQpICYgMHhmZik7XG4gICAgICBkYXRhW2ldID0gdjtcbiAgICAgIGRhdGFbaSArIDFdID0gdjtcbiAgICAgIGRhdGFbaSArIDJdID0gdjtcbiAgICAgIGRhdGFbaSArIDNdID0gODsgLy8gdWx0cmEtc3VidGxlIG1pbGt5IHNhdGluIHRleHR1cmVcbiAgICB9XG4gICAgb2N0eC5wdXRJbWFnZURhdGEoaW1nLCAwLCAwKTtcbiAgICB0aGlzLmdyYWluUGF0dGVybiA9IGN0eC5jcmVhdGVQYXR0ZXJuKG9mZiwgJ3JlcGVhdCcpO1xuICAgIHJldHVybiB0aGlzLmdyYWluUGF0dGVybjtcbiAgfVxuXG4gIHJlbmRlcihjdHg6IENhbnZhc1JlbmRlcmluZ0NvbnRleHQyRCwgbGF5b3V0OiBMYXlvdXRNZXRyaWNzLCBzdGF0ZTogUmVuZGVyRnJhbWVTdGF0ZSk6IHZvaWQge1xuICAgIGNvbnN0IHsgdmlld1csIHZpZXdIIH0gPSBsYXlvdXQ7XG5cbiAgICAvLyAxLiBPYnNpZGlhbiBiYWNrZ3JvdW5kICgjMDcwNzBBKSB3aXRoIGZhaW50IHZlbHZldCB2aWduZXR0ZSArIG1pY3JvLWdyYWluXG4gICAgY3R4LnNhdmUoKTtcbiAgICBjdHguZmlsbFN0eWxlID0gJyMwNzA3MEEnO1xuICAgIGN0eC5maWxsUmVjdCgwLCAwLCB2aWV3Vywgdmlld0gpO1xuXG4gICAgY29uc3QgYmdHcmFkID0gY3R4LmNyZWF0ZVJhZGlhbEdyYWRpZW50KFxuICAgICAgdmlld1cgKiAwLjUsXG4gICAgICB2aWV3SCAqIDAuNDQsXG4gICAgICBNYXRoLm1pbih2aWV3Vywgdmlld0gpICogMC4wNSxcbiAgICAgIHZpZXdXICogMC41LFxuICAgICAgdmlld0ggKiAwLjQ4LFxuICAgICAgTWF0aC5tYXgodmlld1csIHZpZXdIKSAqIDAuNzJcbiAgICApO1xuICAgIGJnR3JhZC5hZGRDb2xvclN0b3AoMCwgJyMwQzBDMTInKTtcbiAgICBiZ0dyYWQuYWRkQ29sb3JTdG9wKDAuNTUsICcjMDgwODBDJyk7XG4gICAgYmdHcmFkLmFkZENvbG9yU3RvcCgxLCAnIzA2MDYwOCcpO1xuICAgIGN0eC5maWxsU3R5bGUgPSBiZ0dyYWQ7XG4gICAgY3R4LmZpbGxSZWN0KDAsIDAsIHZpZXdXLCB2aWV3SCk7XG5cbiAgICBjb25zdCBncmFpbiA9IHRoaXMuZW5zdXJlR3JhaW5QYXR0ZXJuKGN0eCk7XG4gICAgaWYgKGdyYWluKSB7XG4gICAgICBjdHguZmlsbFN0eWxlID0gZ3JhaW47XG4gICAgICBjdHguZmlsbFJlY3QoMCwgMCwgdmlld1csIHZpZXdIKTtcbiAgICB9XG5cbiAgICBpZiAoc3RhdGUuc2NyZWVuID09PSAndGl0bGUnKSB7XG4gICAgICB0aGlzLmRyYXdUaXRsZVNjcmVlbihjdHgsIGxheW91dCwgc3RhdGUpO1xuICAgICAgdGhpcy5kcmF3VGltZXJUb2dnbGVJY29uKFxuICAgICAgICBjdHgsXG4gICAgICAgIGxheW91dC50aW1lckJ0bixcbiAgICAgICAgc3RhdGUudGltZXJNb2RlLFxuICAgICAgICBzdGF0ZS50aW1lckhvdmVyLFxuICAgICAgICBzdGF0ZS50aW1lclByZXNzXG4gICAgICApO1xuICAgICAgdGhpcy5kcmF3TXV0ZUljb24oY3R4LCBsYXlvdXQubXV0ZUJ0biwgc3RhdGUubXV0ZWQsIHN0YXRlLm11dGVIb3Zlciwgc3RhdGUubXV0ZVByZXNzKTtcbiAgICAgIGN0eC5yZXN0b3JlKCk7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgLy8gVG9wLXJpZ2h0IG11dGUgJiB0aW1lciBpY29ucyBzdGF5IHN0ZWFkeSBhY3Jvc3MgbGV2ZWwgZmFkZSB0cmFuc2l0aW9uc1xuICAgIHRoaXMuZHJhd1RpbWVyVG9nZ2xlSWNvbihcbiAgICAgIGN0eCxcbiAgICAgIGxheW91dC50aW1lckJ0bixcbiAgICAgIHN0YXRlLnRpbWVyTW9kZSxcbiAgICAgIHN0YXRlLnRpbWVySG92ZXIsXG4gICAgICBzdGF0ZS50aW1lclByZXNzXG4gICAgKTtcbiAgICB0aGlzLmRyYXdNdXRlSWNvbihjdHgsIGxheW91dC5tdXRlQnRuLCBzdGF0ZS5tdXRlZCwgc3RhdGUubXV0ZUhvdmVyLCBzdGF0ZS5tdXRlUHJlc3MpO1xuXG4gICAgY3R4Lmdsb2JhbEFscGhhID0gY2xhbXAoc3RhdGUuc2NlbmVBbHBoYSwgMCwgMSk7XG5cbiAgICAvLyAyLiBUb3AgbGV2ZWwgZG90cyAod29yZGxlc3MgcHJvZ3Jlc3Npb24pICsgb3B0aW9uYWwgcmVsYXhlZCB0aW1lciBoYWlybGluZVxuICAgIHRoaXMuZHJhd0xldmVsRG90cyhjdHgsIGxheW91dCwgc3RhdGUubGV2ZWwpO1xuICAgIGlmIChzdGF0ZS50aW1lck1vZGUpIHtcbiAgICAgIHRoaXMuZHJhd1JlbGF4ZWRUaW1lcihjdHgsIGxheW91dCwgc3RhdGUpO1xuICAgIH1cblxuICAgIC8vIDMuIFR1YmVzIGJhY2sgbGF5ZXIgKG1hdHRlLWJsYWNrIG1vdWxkZWQgc2hhcGVzICsgcmVjZXNzZWQgY2hhbm5lbHMgKyByaW0gbGlnaHRpbmcpXG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBsYXlvdXQudHViZXMubGVuZ3RoOyBpKyspIHtcbiAgICAgIGNvbnN0IHR1YmVMYXlvdXQgPSBsYXlvdXQudHViZXNbaV07XG4gICAgICBjb25zdCB0dWJlVmlzID0gc3RhdGUudHViZXNbaV07XG4gICAgICBpZiAoIXR1YmVWaXMpIGNvbnRpbnVlO1xuICAgICAgdGhpcy5kcmF3VHViZUJhY2soY3R4LCB0dWJlTGF5b3V0LCB0dWJlVmlzLCBzdGF0ZSwgbGF5b3V0LmJhbGxSYWRpdXMsIGdyYWluKTtcbiAgICB9XG5cbiAgICAvLyA0LiBCYWxscyBpbnNpZGUgdHViZXMgKHpPcmRlciA9PT0gMClcbiAgICBjb25zdCBpblR1YmVCYWxscyA9IHN0YXRlLmJhbGxzLmZpbHRlcigoYikgPT4gYi56T3JkZXIgPT09IDApO1xuICAgIGZvciAoY29uc3QgYmFsbCBvZiBpblR1YmVCYWxscykge1xuICAgICAgdGhpcy5kcmF3QmFsbChjdHgsIGJhbGwsIGxheW91dC5iYWxsUmFkaXVzLCBzdGF0ZS5maWxsUHJvZ3Jlc3MpO1xuICAgIH1cblxuICAgIC8vIDUuIFR1YmUgZnJvbnQgc2F0aW4gZ2xhc3MvY2VyYW1pYyBsaXAgc2hlZW4sIGxpcXVpZCBnbG93IG92ZXJsYXkgJiBoYWlybGluZSBtb3V0aHNcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IGxheW91dC50dWJlcy5sZW5ndGg7IGkrKykge1xuICAgICAgY29uc3QgdHViZUxheW91dCA9IGxheW91dC50dWJlc1tpXTtcbiAgICAgIGNvbnN0IHR1YmVWaXMgPSBzdGF0ZS50dWJlc1tpXTtcbiAgICAgIGlmICghdHViZVZpcykgY29udGludWU7XG4gICAgICB0aGlzLmRyYXdUdWJlRnJvbnRBbmRNb3V0aHMoXG4gICAgICAgIGN0eCxcbiAgICAgICAgdHViZUxheW91dCxcbiAgICAgICAgdHViZVZpcyxcbiAgICAgICAgc3RhdGUsXG4gICAgICAgIGxheW91dC5iYWxsUmFkaXVzLFxuICAgICAgICBzdGF0ZS5nYW1lcGFkRm9jdXNUdWJlID09PSBpXG4gICAgICApO1xuICAgIH1cblxuICAgIC8vIDYuIE1vdXRoIHRhcCByaXBwbGVzXG4gICAgZm9yIChjb25zdCByaXBwbGUgb2Ygc3RhdGUucmlwcGxlcykge1xuICAgICAgY29uc3QgdCA9IGxheW91dC50dWJlc1tyaXBwbGUudHViZUluZGV4XTtcbiAgICAgIGlmICghdCkgY29udGludWU7XG4gICAgICBjb25zdCByeSA9IHJpcHBsZS5lbmQgPT09ICd0b3AnID8gdC50b3BNb3V0aFkgOiB0LmJvdHRvbU1vdXRoWTtcbiAgICAgIGNvbnN0IHAgPSBlYXNlT3V0Q3ViaWMocmlwcGxlLnByb2dyZXNzKTtcbiAgICAgIGNvbnN0IHJhZGl1c1ggPSB0LndpZHRoICogKDAuNDIgKyBwICogMC4zNik7XG4gICAgICBjb25zdCByYWRpdXNZID0gbGF5b3V0LmJhbGxSYWRpdXMgKiAoMC4yNCArIHAgKiAwLjIyKTtcbiAgICAgIGN0eC5zYXZlKCk7XG4gICAgICBjdHguc3Ryb2tlU3R5bGUgPSBgcmdiYSgyNTUsIDI1NSwgMjU1LCAkeygxIC0gcCkgKiAwLjI2fSlgO1xuICAgICAgY3R4LmxpbmVXaWR0aCA9IDE7XG4gICAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgICBjdHguZWxsaXBzZSh0LmN4LCByeSwgcmFkaXVzWCwgcmFkaXVzWSwgMCwgMCwgTWF0aC5QSSAqIDIpO1xuICAgICAgY3R4LnN0cm9rZSgpO1xuICAgICAgY3R4LnJlc3RvcmUoKTtcbiAgICB9XG5cbiAgICAvLyA3LiBIYW5kIGNyYWRsZSBoYWlybGluZSBhcmMgYmVsb3cgdHViZXNcbiAgICB0aGlzLmRyYXdIYW5kQ3JhZGxlKGN0eCwgbGF5b3V0LCBzdGF0ZSk7XG5cbiAgICAvLyA4LiBGbHlpbmcgJiBoZWxkIGJhbGxzICh6T3JkZXIgPT09IDEpIHJlbmRlcmVkIGNsZWFubHkgb24gdG9wXG4gICAgY29uc3QgZm9yZWdyb3VuZEJhbGxzID0gc3RhdGUuYmFsbHMuZmlsdGVyKChiKSA9PiBiLnpPcmRlciA+PSAxKTtcbiAgICBmb3IgKGNvbnN0IGJhbGwgb2YgZm9yZWdyb3VuZEJhbGxzKSB7XG4gICAgICB0aGlzLmRyYXdCYWxsKGN0eCwgYmFsbCwgbGF5b3V0LmJhbGxSYWRpdXMsIHN0YXRlLmZpbGxQcm9ncmVzcyk7XG4gICAgfVxuXG4gICAgLy8gOS4gV29yZGxlc3MgVW5kbyAmIFJlc3RhcnQgaGFpcmxpbmUgaWNvbnNcbiAgICB0aGlzLmRyYXdVbmRvSWNvbihjdHgsIGxheW91dC51bmRvQnRuLCBzdGF0ZS5jYW5VbmRvLCBzdGF0ZS51bmRvSG92ZXIsIHN0YXRlLnVuZG9QcmVzcyk7XG4gICAgdGhpcy5kcmF3UmVzdGFydEljb24oY3R4LCBsYXlvdXQucmVzdGFydEJ0biwgc3RhdGUucmVzdGFydEhvdmVyLCBzdGF0ZS5yZXN0YXJ0UHJlc3MpO1xuXG4gICAgLy8gMTAuIExldmVsIDEgbXV0ZWQtZ3JleSB0YXBwaW5nIGhhbmQgdHV0b3JpYWxcbiAgICBpZiAoc3RhdGUudHV0b3JpYWxBbHBoYSA+IDAuMDEgJiYgc3RhdGUudHV0b3JpYWxUYXJnZXQpIHtcbiAgICAgIGNvbnN0IHRhcmdldFR1YmUgPSBsYXlvdXQudHViZXNbc3RhdGUudHV0b3JpYWxUYXJnZXQudHViZUluZGV4XTtcbiAgICAgIGlmICh0YXJnZXRUdWJlKSB7XG4gICAgICAgIHRoaXMuZHJhd1R1dG9yaWFsSGFuZChcbiAgICAgICAgICBjdHgsXG4gICAgICAgICAgdGFyZ2V0VHViZSxcbiAgICAgICAgICBzdGF0ZS50dXRvcmlhbFRhcmdldC5lbmQsXG4gICAgICAgICAgbGF5b3V0LmJhbGxSYWRpdXMsXG4gICAgICAgICAgc3RhdGUudHV0b3JpYWxQaGFzZSxcbiAgICAgICAgICBzdGF0ZS50dXRvcmlhbEFscGhhXG4gICAgICAgICk7XG4gICAgICB9XG4gICAgfVxuXG4gICAgY3R4LnJlc3RvcmUoKTtcbiAgfVxuXG4gIHByaXZhdGUgZHJhd1R1YmVCYWNrKFxuICAgIGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELFxuICAgIHR1YmU6IFR1YmVMYXlvdXQsXG4gICAgdmlzOiBUdWJlVmlzdWFsU3RhdGUsXG4gICAgc3RhdGU6IFJlbmRlckZyYW1lU3RhdGUsXG4gICAgYmFsbFI6IG51bWJlcixcbiAgICBncmFpbjogQ2FudmFzUGF0dGVybiB8IG51bGxcbiAgKTogdm9pZCB7XG4gICAgY29uc3QgeyBjeCwgdG9wWSwgYm90dG9tWSwgd2lkdGgsIGhlaWdodCB9ID0gdHViZTtcbiAgICBjb25zdCBoYWxmVyA9IHdpZHRoICogMC41O1xuICAgIGNvbnN0IGxlZnQgPSBjeCAtIGhhbGZXO1xuICAgIGNvbnN0IHJpZ2h0ID0gY3ggKyBoYWxmVztcbiAgICBjb25zdCBmaWxsQWxwaGEgPSBlYXNlT3V0Q3ViaWMoc3RhdGUuZmlsbFByb2dyZXNzKTtcbiAgICBjb25zdCBsaXF1aWRDb2xvclBhbGV0dGUgPSBCQUxMX1BBTEVUVEVTW3Zpcy5saXF1aWRDb2xvcl07XG5cbiAgICAvLyBTb2Z0IGFtYmllbnQgc2hhZG93IGJlbmVhdGgvYmVoaW5kIHRoZSBtb3VsZGVkIGNlcmFtaWMgdHViZVxuICAgIGlmIChmaWxsQWxwaGEgPiAwLjAxKSB7XG4gICAgICBjdHguc2F2ZSgpO1xuICAgICAgY3R4Lmdsb2JhbEFscGhhICo9IGZpbGxBbHBoYTtcbiAgICAgIGN0eC5zaGFkb3dDb2xvciA9ICdyZ2JhKDAsIDAsIDAsIDAuOTIpJztcbiAgICAgIGN0eC5zaGFkb3dCbHVyID0gYmFsbFIgKiAxLjE1O1xuICAgICAgY3R4LnNoYWRvd09mZnNldFggPSAwO1xuICAgICAgY3R4LnNoYWRvd09mZnNldFkgPSBiYWxsUiAqIDAuMzU7XG5cbiAgICAgIHRoaXMudHJhY2VUdWJlQm9keVBhdGgoY3R4LCBsZWZ0LCB0b3BZLCB3aWR0aCwgaGVpZ2h0LCBiYWxsUiAqIDAuNDIpO1xuICAgICAgY3R4LmZpbGxTdHlsZSA9ICcjMEIwQjEwJztcbiAgICAgIGN0eC5maWxsKCk7XG4gICAgICBjdHgucmVzdG9yZSgpO1xuXG4gICAgICAvLyBNYWluIG1vdWxkZWQgbWF0dGUtYmxhY2sgY2VyYW1pYyBib2R5XG4gICAgICBjdHguc2F2ZSgpO1xuICAgICAgY3R4Lmdsb2JhbEFscGhhICo9IGZpbGxBbHBoYTtcbiAgICAgIHRoaXMudHJhY2VUdWJlQm9keVBhdGgoY3R4LCBsZWZ0LCB0b3BZLCB3aWR0aCwgaGVpZ2h0LCBiYWxsUiAqIDAuNDIpO1xuICAgICAgY3R4LmNsaXAoKTtcblxuICAgICAgLy8gU29mdCBjeWxpbmRyaWNhbCBtYXR0ZS1ibGFjayBjZXJhbWljIGdyYWRpZW50XG4gICAgICBjb25zdCBib2R5R3JhZCA9IGN0eC5jcmVhdGVMaW5lYXJHcmFkaWVudChsZWZ0LCAwLCByaWdodCwgMCk7XG4gICAgICBib2R5R3JhZC5hZGRDb2xvclN0b3AoMCwgJyMxMTExMTgnKTtcbiAgICAgIGJvZHlHcmFkLmFkZENvbG9yU3RvcCgwLjE4LCAnIzFCMUIyNScpO1xuICAgICAgYm9keUdyYWQuYWRkQ29sb3JTdG9wKDAuNDUsICcjMTUxNTFFJyk7XG4gICAgICBib2R5R3JhZC5hZGRDb2xvclN0b3AoMC43OCwgJyMwRTBFMTUnKTtcbiAgICAgIGJvZHlHcmFkLmFkZENvbG9yU3RvcCgxLCAnIzA5MDkwRScpO1xuICAgICAgY3R4LmZpbGxTdHlsZSA9IGJvZHlHcmFkO1xuICAgICAgY3R4LmZpbGxSZWN0KGxlZnQgLSAyLCB0b3BZIC0gMiwgd2lkdGggKyA0LCBoZWlnaHQgKyA0KTtcblxuICAgICAgLy8gU3VidGxlIHNhdGluIG1pY3JvLWdyYWluIG9uIHRoZSBjZXJhbWljIHN1cmZhY2VcbiAgICAgIGlmIChncmFpbikge1xuICAgICAgICBjdHguZmlsbFN0eWxlID0gZ3JhaW47XG4gICAgICAgIGN0eC5maWxsUmVjdChsZWZ0LCB0b3BZLCB3aWR0aCwgaGVpZ2h0KTtcbiAgICAgIH1cblxuICAgICAgLy8gSW5uZXIgcmVjZXNzZWQgY2hhbm5lbCB3aGVyZSBiYWxscyBzaXRcbiAgICAgIGNvbnN0IGNoYW5uZWxJbnNldCA9IE1hdGgubWF4KDMuNSwgYmFsbFIgKiAwLjIpO1xuICAgICAgY29uc3QgY2hMZWZ0ID0gbGVmdCArIGNoYW5uZWxJbnNldDtcbiAgICAgIGNvbnN0IGNoVyA9IHdpZHRoIC0gY2hhbm5lbEluc2V0ICogMjtcbiAgICAgIGNvbnN0IGNoR3JhZCA9IGN0eC5jcmVhdGVMaW5lYXJHcmFkaWVudChjaExlZnQsIDAsIGNoTGVmdCArIGNoVywgMCk7XG4gICAgICBjaEdyYWQuYWRkQ29sb3JTdG9wKDAsICcjMDUwNTA4Jyk7XG4gICAgICBjaEdyYWQuYWRkQ29sb3JTdG9wKDAuMTYsICcjMEEwQTEwJyk7XG4gICAgICBjaEdyYWQuYWRkQ29sb3JTdG9wKDAuNSwgJyMwRDBEMTQnKTtcbiAgICAgIGNoR3JhZC5hZGRDb2xvclN0b3AoMC44NCwgJyMwOTA5MEYnKTtcbiAgICAgIGNoR3JhZC5hZGRDb2xvclN0b3AoMSwgJyMwNDA0MDcnKTtcbiAgICAgIGN0eC5maWxsU3R5bGUgPSBjaEdyYWQ7XG4gICAgICBjdHguZmlsbFJlY3QoY2hMZWZ0LCB0b3BZLCBjaFcsIGhlaWdodCk7XG5cbiAgICAgIC8vIExpcXVpZCBnbG93IGZpbGxpbmcgZnJvbSB0aGUgYm90dG9tIHdoZW4gdHViZSBpcyBzb2x2ZWRcbiAgICAgIGlmICh2aXMubGlxdWlkTGV2ZWwgPiAwLjAwNSkge1xuICAgICAgICB0aGlzLmRyYXdMaXF1aWRHbG93KGN0eCwgbGVmdCwgdG9wWSwgd2lkdGgsIGhlaWdodCwgdmlzLmxpcXVpZExldmVsLCBsaXF1aWRDb2xvclBhbGV0dGUsIHN0YXRlLnRpbWUpO1xuICAgICAgfVxuXG4gICAgICBjdHgucmVzdG9yZSgpO1xuXG4gICAgICAvLyBGYWludCByaW0gbGlnaHQgYWxvbmcgdGhlIG91dGVyIGxlZnQvdG9wLWxlZnQgbW91bGRlZCBjb250b3VyXG4gICAgICBjdHguc2F2ZSgpO1xuICAgICAgY3R4Lmdsb2JhbEFscGhhICo9IGZpbGxBbHBoYTtcbiAgICAgIGNvbnN0IHJpbUdyYWQgPSBjdHguY3JlYXRlTGluZWFyR3JhZGllbnQobGVmdCwgdG9wWSwgcmlnaHQsIGJvdHRvbVkpO1xuICAgICAgY29uc3QgZ2xvd0Jvb3N0ID0gdmlzLmxpcXVpZExldmVsICogMC4xNjtcbiAgICAgIHJpbUdyYWQuYWRkQ29sb3JTdG9wKDAsIGByZ2JhKDI1NSwgMjU1LCAyNTUsICR7MC4xNDUgKyBnbG93Qm9vc3R9KWApO1xuICAgICAgcmltR3JhZC5hZGRDb2xvclN0b3AoMC4zNSwgYHJnYmEoMjU1LCAyNTUsIDI1NSwgJHswLjA2ICsgZ2xvd0Jvb3N0ICogMC41fSlgKTtcbiAgICAgIHJpbUdyYWQuYWRkQ29sb3JTdG9wKDAuNywgJ3JnYmEoMjU1LCAyNTUsIDI1NSwgMC4wMiknKTtcbiAgICAgIHJpbUdyYWQuYWRkQ29sb3JTdG9wKDEsICdyZ2JhKDI1NSwgMjU1LCAyNTUsIDAuMDUpJyk7XG4gICAgICBjdHguc3Ryb2tlU3R5bGUgPSByaW1HcmFkO1xuICAgICAgY3R4LmxpbmVXaWR0aCA9IDE7XG4gICAgICB0aGlzLnRyYWNlVHViZUJvZHlQYXRoKGN0eCwgbGVmdCArIDAuNSwgdG9wWSArIDAuNSwgd2lkdGggLSAxLCBoZWlnaHQgLSAxLCBiYWxsUiAqIDAuNDIpO1xuICAgICAgY3R4LnN0cm9rZSgpO1xuXG4gICAgICAvLyBTdWJ0bGUgdmVydGljYWwgc2F0aW4gc3BlY3VsYXIgc2hlZW4gc3RyaXAgb24gbGVmdCBzaG91bGRlclxuICAgICAgY29uc3Qgc2hlZW5YID0gbGVmdCArIHdpZHRoICogMC4xMTtcbiAgICAgIGNvbnN0IHNoZWVuR3JhZCA9IGN0eC5jcmVhdGVMaW5lYXJHcmFkaWVudCgwLCB0b3BZICsgMTIsIDAsIGJvdHRvbVkgLSAxMik7XG4gICAgICBzaGVlbkdyYWQuYWRkQ29sb3JTdG9wKDAsICdyZ2JhKDI1NSwyNTUsMjU1LDApJyk7XG4gICAgICBzaGVlbkdyYWQuYWRkQ29sb3JTdG9wKDAuMiwgJ3JnYmEoMjU1LDI1NSwyNTUsMC4wMzgpJyk7XG4gICAgICBzaGVlbkdyYWQuYWRkQ29sb3JTdG9wKDAuOCwgJ3JnYmEoMjU1LDI1NSwyNTUsMC4wMjUpJyk7XG4gICAgICBzaGVlbkdyYWQuYWRkQ29sb3JTdG9wKDEsICdyZ2JhKDI1NSwyNTUsMjU1LDApJyk7XG4gICAgICBjdHguc3Ryb2tlU3R5bGUgPSBzaGVlbkdyYWQ7XG4gICAgICBjdHgubGluZVdpZHRoID0gTWF0aC5tYXgoMS41LCBiYWxsUiAqIDAuMDkpO1xuICAgICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgICAgY3R4Lm1vdmVUbyhzaGVlblgsIHRvcFkgKyBiYWxsUiAqIDAuNSk7XG4gICAgICBjdHgubGluZVRvKHNoZWVuWCwgYm90dG9tWSAtIGJhbGxSICogMC41KTtcbiAgICAgIGN0eC5zdHJva2UoKTtcblxuICAgICAgY3R4LnJlc3RvcmUoKTtcbiAgICB9XG5cbiAgICAvLyBIYWlybGluZSBkcmF3LWluIG91dGxpbmUgKGFuaW1hdGVkIHdoZW4gbmV3IGxldmVsIHN0YXJ0cylcbiAgICBpZiAoc3RhdGUub3V0bGluZVByb2dyZXNzIDwgMSB8fCBmaWxsQWxwaGEgPCAwLjk5KSB7XG4gICAgICBjb25zdCBkcmF3UCA9IGVhc2VJbk91dEN1YmljKHN0YXRlLm91dGxpbmVQcm9ncmVzcyk7XG4gICAgICBjb25zdCBmYWRlT3V0ID0gMSAtIGZpbGxBbHBoYSAqIDAuNzI7XG4gICAgICBjdHguc2F2ZSgpO1xuICAgICAgY3R4LnN0cm9rZVN0eWxlID0gYHJnYmEoMjU1LCAyNTUsIDI1NSwgJHswLjI2ICogZmFkZU91dH0pYDtcbiAgICAgIGN0eC5saW5lV2lkdGggPSAxO1xuICAgICAgY29uc3Qgc2lkZUxlbiA9IGhlaWdodCAtIGJhbGxSICogMC4zO1xuICAgICAgY29uc3QgZHJhd25MZW4gPSBzaWRlTGVuICogZHJhd1A7XG4gICAgICAvLyBMZWZ0IHdhbGwgZHJhd3MgdG9wLXRvLWJvdHRvbVxuICAgICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgICAgY3R4Lm1vdmVUbyhsZWZ0LCB0b3BZICsgYmFsbFIgKiAwLjE1KTtcbiAgICAgIGN0eC5saW5lVG8obGVmdCwgdG9wWSArIGJhbGxSICogMC4xNSArIGRyYXduTGVuKTtcbiAgICAgIGN0eC5zdHJva2UoKTtcbiAgICAgIC8vIFJpZ2h0IHdhbGwgZHJhd3MgYm90dG9tLXRvLXRvcFxuICAgICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgICAgY3R4Lm1vdmVUbyhyaWdodCwgYm90dG9tWSAtIGJhbGxSICogMC4xNSk7XG4gICAgICBjdHgubGluZVRvKHJpZ2h0LCBib3R0b21ZIC0gYmFsbFIgKiAwLjE1IC0gZHJhd25MZW4pO1xuICAgICAgY3R4LnN0cm9rZSgpO1xuICAgICAgY3R4LnJlc3RvcmUoKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGRyYXdMaXF1aWRHbG93KFxuICAgIGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELFxuICAgIGxlZnQ6IG51bWJlcixcbiAgICB0b3BZOiBudW1iZXIsXG4gICAgd2lkdGg6IG51bWJlcixcbiAgICBoZWlnaHQ6IG51bWJlcixcbiAgICBsZXZlbDogbnVtYmVyLFxuICAgIHBhbGV0dGU6IENvbG9yUGFsZXR0ZSxcbiAgICB0aW1lOiBudW1iZXJcbiAgKTogdm9pZCB7XG4gICAgY29uc3QgZmlsbEggPSBoZWlnaHQgKiBjbGFtcChsZXZlbCwgMCwgMSk7XG4gICAgY29uc3Qgc3VyZmFjZVkgPSB0b3BZICsgaGVpZ2h0IC0gZmlsbEg7XG4gICAgY29uc3Qgd2F2ZUFtcCA9ICgxIC0gTWF0aC5hYnMobGV2ZWwgLSAwLjUpICogMS44KSAqIDMuNSArIDEuMjtcblxuICAgIGN0eC5zYXZlKCk7XG4gICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgIGN0eC5tb3ZlVG8obGVmdCAtIDIsIHRvcFkgKyBoZWlnaHQgKyAyKTtcbiAgICBjdHgubGluZVRvKGxlZnQgLSAyLCBzdXJmYWNlWSk7XG5cbiAgICBjb25zdCBzdGVwcyA9IDE2O1xuICAgIGZvciAobGV0IHMgPSAwOyBzIDw9IHN0ZXBzOyBzKyspIHtcbiAgICAgIGNvbnN0IGZyYWMgPSBzIC8gc3RlcHM7XG4gICAgICBjb25zdCBweCA9IGxlZnQgLSAyICsgKHdpZHRoICsgNCkgKiBmcmFjO1xuICAgICAgY29uc3Qgd2F2ZSA9XG4gICAgICAgIE1hdGguc2luKGZyYWMgKiBNYXRoLlBJICogMiArIHRpbWUgKiAyLjIpICogd2F2ZUFtcCAqIDAuNjUgK1xuICAgICAgICBNYXRoLmNvcyhmcmFjICogTWF0aC5QSSAqIDMgLSB0aW1lICogMS41KSAqIHdhdmVBbXAgKiAwLjM1O1xuICAgICAgY3R4LmxpbmVUbyhweCwgc3VyZmFjZVkgKyB3YXZlKTtcbiAgICB9XG5cbiAgICBjdHgubGluZVRvKGxlZnQgKyB3aWR0aCArIDIsIHRvcFkgKyBoZWlnaHQgKyAyKTtcbiAgICBjdHguY2xvc2VQYXRoKCk7XG5cbiAgICBjb25zdCBsaXFHcmFkID0gY3R4LmNyZWF0ZUxpbmVhckdyYWRpZW50KDAsIHN1cmZhY2VZLCAwLCB0b3BZICsgaGVpZ2h0KTtcbiAgICBsaXFHcmFkLmFkZENvbG9yU3RvcCgwLCBwYWxldHRlLmxpcXVpZFRvcCk7XG4gICAgbGlxR3JhZC5hZGRDb2xvclN0b3AoMC4zNSwgYHJnYmEoJHtwYWxldHRlLmdsb3dSZ2J9LCAwLjIwKWApO1xuICAgIGxpcUdyYWQuYWRkQ29sb3JTdG9wKDEsIHBhbGV0dGUubGlxdWlkQm90dG9tKTtcbiAgICBjdHguZmlsbFN0eWxlID0gbGlxR3JhZDtcbiAgICBjdHguZmlsbCgpO1xuXG4gICAgLy8gTHVtaW5vdXMgaGFpcmxpbmUgbWVuaXNjdXMgY3Jlc3QgYXQgdGhlIHRvcCBvZiB0aGUgcmlzaW5nIGxpcXVpZFxuICAgIGlmIChsZXZlbCA8IDAuOTk1KSB7XG4gICAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgICBmb3IgKGxldCBzID0gMDsgcyA8PSBzdGVwczsgcysrKSB7XG4gICAgICAgIGNvbnN0IGZyYWMgPSBzIC8gc3RlcHM7XG4gICAgICAgIGNvbnN0IHB4ID0gbGVmdCArIHdpZHRoICogZnJhYztcbiAgICAgICAgY29uc3Qgd2F2ZSA9XG4gICAgICAgICAgTWF0aC5zaW4oZnJhYyAqIE1hdGguUEkgKiAyICsgdGltZSAqIDIuMikgKiB3YXZlQW1wICogMC42NSArXG4gICAgICAgICAgTWF0aC5jb3MoZnJhYyAqIE1hdGguUEkgKiAzIC0gdGltZSAqIDEuNSkgKiB3YXZlQW1wICogMC4zNTtcbiAgICAgICAgaWYgKHMgPT09IDApIGN0eC5tb3ZlVG8ocHgsIHN1cmZhY2VZICsgd2F2ZSk7XG4gICAgICAgIGVsc2UgY3R4LmxpbmVUbyhweCwgc3VyZmFjZVkgKyB3YXZlKTtcbiAgICAgIH1cbiAgICAgIGN0eC5zdHJva2VTdHlsZSA9IGByZ2JhKCR7cGFsZXR0ZS5nbG93UmdifSwgJHswLjU4ICogY2xhbXAobGV2ZWwgKiA0LCAwLCAxKX0pYDtcbiAgICAgIGN0eC5saW5lV2lkdGggPSAxLjQ7XG4gICAgICBjdHguc3Ryb2tlKCk7XG4gICAgfVxuICAgIGN0eC5yZXN0b3JlKCk7XG4gIH1cblxuICBwcml2YXRlIGRyYXdUdWJlRnJvbnRBbmRNb3V0aHMoXG4gICAgY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsXG4gICAgdHViZTogVHViZUxheW91dCxcbiAgICB2aXM6IFR1YmVWaXN1YWxTdGF0ZSxcbiAgICBzdGF0ZTogUmVuZGVyRnJhbWVTdGF0ZSxcbiAgICBiYWxsUjogbnVtYmVyLFxuICAgIGlzR2FtZXBhZEZvY3VzZWQ6IGJvb2xlYW5cbiAgKTogdm9pZCB7XG4gICAgY29uc3QgeyBjeCwgdG9wWSwgYm90dG9tWSwgd2lkdGgsIGhlaWdodCB9ID0gdHViZTtcbiAgICBjb25zdCBoYWxmVyA9IHdpZHRoICogMC41O1xuICAgIGNvbnN0IGxlZnQgPSBjeCAtIGhhbGZXO1xuICAgIGNvbnN0IGZpbGxBbHBoYSA9IGVhc2VPdXRDdWJpYyhzdGF0ZS5maWxsUHJvZ3Jlc3MpO1xuXG4gICAgLy8gU3VidGxlIGNvbG9yZWQgbGlxdWlkIHNoZWVuIG92ZXIgdGhlIGZyb250IG9mIHRoZSB0dWJlIHdoZW4gc29sdmVkXG4gICAgaWYgKHZpcy5saXF1aWRMZXZlbCA+IDAuMDEgJiYgZmlsbEFscGhhID4gMC4wNSkge1xuICAgICAgY29uc3QgcGFsZXR0ZSA9IEJBTExfUEFMRVRURVNbdmlzLmxpcXVpZENvbG9yXTtcbiAgICAgIGNvbnN0IGZpbGxIID0gaGVpZ2h0ICogY2xhbXAodmlzLmxpcXVpZExldmVsLCAwLCAxKTtcbiAgICAgIGNvbnN0IHN1cmZhY2VZID0gdG9wWSArIGhlaWdodCAtIGZpbGxIO1xuICAgICAgY3R4LnNhdmUoKTtcbiAgICAgIHRoaXMudHJhY2VUdWJlQm9keVBhdGgoY3R4LCBsZWZ0LCB0b3BZLCB3aWR0aCwgaGVpZ2h0LCBiYWxsUiAqIDAuNDIpO1xuICAgICAgY3R4LmNsaXAoKTtcbiAgICAgIGNvbnN0IGZyb250R2xvdyA9IGN0eC5jcmVhdGVMaW5lYXJHcmFkaWVudCgwLCBzdXJmYWNlWSwgMCwgYm90dG9tWSk7XG4gICAgICBmcm9udEdsb3cuYWRkQ29sb3JTdG9wKDAsIGByZ2JhKCR7cGFsZXR0ZS5nbG93UmdifSwgJHswLjE0ICogdmlzLmxpcXVpZExldmVsfSlgKTtcbiAgICAgIGZyb250R2xvdy5hZGRDb2xvclN0b3AoMSwgYHJnYmEoJHtwYWxldHRlLmdsb3dSZ2J9LCAkezAuMDYgKiB2aXMubGlxdWlkTGV2ZWx9KWApO1xuICAgICAgY3R4LmZpbGxTdHlsZSA9IGZyb250R2xvdztcbiAgICAgIGN0eC5maWxsUmVjdChsZWZ0LCBzdXJmYWNlWSwgd2lkdGgsIGZpbGxIKTtcbiAgICAgIGN0eC5yZXN0b3JlKCk7XG4gICAgfVxuXG4gICAgLy8gRHJhdyB0b3AgJiBib3R0b20gaGFpcmxpbmUgbW91dGhzIHdpdGggc29mdC1idXR0b24gZGlwXG4gICAgY29uc3QgZHJhd1AgPSBlYXNlSW5PdXRDdWJpYyhzdGF0ZS5vdXRsaW5lUHJvZ3Jlc3MpO1xuICAgIHRoaXMuZHJhd01vdXRoKFxuICAgICAgY3R4LFxuICAgICAgY3gsXG4gICAgICB0b3BZLFxuICAgICAgd2lkdGgsXG4gICAgICBiYWxsUixcbiAgICAgICd0b3AnLFxuICAgICAgdmlzLnRvcERpcCxcbiAgICAgIHZpcy50b3BIb3ZlcixcbiAgICAgIGRyYXdQLFxuICAgICAgdmlzLmxpcXVpZExldmVsLFxuICAgICAgdmlzLmxpcXVpZENvbG9yLFxuICAgICAgaXNHYW1lcGFkRm9jdXNlZFxuICAgICk7XG4gICAgdGhpcy5kcmF3TW91dGgoXG4gICAgICBjdHgsXG4gICAgICBjeCxcbiAgICAgIGJvdHRvbVksXG4gICAgICB3aWR0aCxcbiAgICAgIGJhbGxSLFxuICAgICAgJ2JvdHRvbScsXG4gICAgICB2aXMuYm90dG9tRGlwLFxuICAgICAgdmlzLmJvdHRvbUhvdmVyLFxuICAgICAgZHJhd1AsXG4gICAgICB2aXMubGlxdWlkTGV2ZWwsXG4gICAgICB2aXMubGlxdWlkQ29sb3IsXG4gICAgICBpc0dhbWVwYWRGb2N1c2VkXG4gICAgKTtcbiAgfVxuXG4gIHByaXZhdGUgZHJhd01vdXRoKFxuICAgIGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELFxuICAgIGN4OiBudW1iZXIsXG4gICAgbW91dGhZOiBudW1iZXIsXG4gICAgdHViZVdpZHRoOiBudW1iZXIsXG4gICAgYmFsbFI6IG51bWJlcixcbiAgICBlbmQ6IFR1YmVFbmQsXG4gICAgZGlwOiBudW1iZXIsXG4gICAgaG92ZXI6IG51bWJlcixcbiAgICBkcmF3UHJvZ3Jlc3M6IG51bWJlcixcbiAgICBsaXF1aWRMZXZlbDogbnVtYmVyLFxuICAgIGxpcXVpZENvbG9yOiBCYWxsQ29sb3IsXG4gICAgaXNGb2N1c2VkOiBib29sZWFuXG4gICk6IHZvaWQge1xuICAgIGNvbnN0IGRpciA9IGVuZCA9PT0gJ3RvcCcgPyAxIDogLTE7XG4gICAgLy8gRGlwIHNoaWZ0cyBtb3V0aCBpbndhcmQgbGlrZSBhIHNvZnQgcnViYmVyIGJ1dHRvblxuICAgIGNvbnN0IHkgPSBtb3V0aFkgKyBkaXIgKiBkaXA7XG4gICAgY29uc3QgcnggPSB0dWJlV2lkdGggKiAwLjQ4IC0gTWF0aC5hYnMoZGlwKSAqIDAuMTQ7XG4gICAgY29uc3QgcnkgPSBNYXRoLm1heCg0LjUsIGJhbGxSICogMC4yNCk7XG5cbiAgICBjdHguc2F2ZSgpO1xuXG4gICAgLy8gRmFpbnQgZGFyayBvcGVuaW5nIGludGVyaW9yXG4gICAgaWYgKGRyYXdQcm9ncmVzcyA+IDAuMzUpIHtcbiAgICAgIGNvbnN0IG9wZW5BbHBoYSA9IGNsYW1wKChkcmF3UHJvZ3Jlc3MgLSAwLjM1KSAvIDAuNjUsIDAsIDEpO1xuICAgICAgY3R4LmZpbGxTdHlsZSA9IGByZ2JhKDUsIDUsIDgsICR7MC44MiAqIG9wZW5BbHBoYX0pYDtcbiAgICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICAgIGN0eC5lbGxpcHNlKGN4LCB5LCByeCwgcnksIDAsIDAsIE1hdGguUEkgKiAyKTtcbiAgICAgIGN0eC5maWxsKCk7XG4gICAgfVxuXG4gICAgLy8gSGFpcmxpbmUgbW91dGggZWxsaXBzZSAoZHJhd3Mgc21vb3RobHkgZnJvbSAwLi4yUEkgZHVyaW5nIG5ldyBsZXZlbClcbiAgICBjb25zdCBzd2VlcCA9IE1hdGguUEkgKiAyICogY2xhbXAoZHJhd1Byb2dyZXNzLCAwLCAxKTtcbiAgICBpZiAoc3dlZXAgPiAwLjAyKSB7XG4gICAgICBjb25zdCBiYXNlQWxwaGEgPSAwLjE3ICsgaG92ZXIgKiAwLjI0ICsgY2xhbXAoZGlwIC8gOCwgMCwgMSkgKiAwLjE4ICsgKGlzRm9jdXNlZCA/IDAuMTQgOiAwKTtcbiAgICAgIGN0eC5zdHJva2VTdHlsZSA9XG4gICAgICAgIGxpcXVpZExldmVsID4gMC40XG4gICAgICAgICAgPyBgcmdiYSgke0JBTExfUEFMRVRURVNbbGlxdWlkQ29sb3JdLmdsb3dSZ2J9LCAke01hdGgubWluKDAuNiwgYmFzZUFscGhhICsgbGlxdWlkTGV2ZWwgKiAwLjIpfSlgXG4gICAgICAgICAgOiBgcmdiYSgyNTUsIDI1NSwgMjU1LCAke01hdGgubWluKDAuNTUsIGJhc2VBbHBoYSl9KWA7XG4gICAgICBjdHgubGluZVdpZHRoID0gMTtcbiAgICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICAgIGNvbnN0IHN0YXJ0QW5nbGUgPSBlbmQgPT09ICd0b3AnID8gLU1hdGguUEkgKiAwLjUgOiBNYXRoLlBJICogMC41O1xuICAgICAgY3R4LmVsbGlwc2UoY3gsIHksIHJ4LCByeSwgMCwgc3RhcnRBbmdsZSwgc3RhcnRBbmdsZSArIHN3ZWVwKTtcbiAgICAgIGN0eC5zdHJva2UoKTtcbiAgICB9XG5cbiAgICAvLyBTdWJ0bGUgaGFpcmxpbmUgZGlyZWN0aW9uYWwgbm90Y2ggb3V0c2lkZSBtb3V0aCAobWluaW1hbGlzdCBwdXNoIGFmZm9yZGFuY2UpXG4gICAgaWYgKGRyYXdQcm9ncmVzcyA+IDAuNykge1xuICAgICAgY29uc3Qgbm90Y2hBbHBoYSA9XG4gICAgICAgIGNsYW1wKChkcmF3UHJvZ3Jlc3MgLSAwLjcpIC8gMC4zLCAwLCAxKSAqICgwLjE0ICsgaG92ZXIgKiAwLjI4ICsgY2xhbXAoZGlwIC8gOCwgMCwgMSkgKiAwLjE2KTtcbiAgICAgIGNvbnN0IG5vdGNoWSA9IHkgLSBkaXIgKiAocnkgKyBNYXRoLm1heCg3LCBiYWxsUiAqIDAuMzQpKSArIGRpciAqIGRpcCAqIDAuMzU7XG4gICAgICBjb25zdCBub3RjaFcgPSBNYXRoLm1heCg0LCBiYWxsUiAqIDAuMik7XG4gICAgICBjb25zdCBub3RjaEggPSBNYXRoLm1heCgyLjUsIGJhbGxSICogMC4xMik7XG5cbiAgICAgIGN0eC5zdHJva2VTdHlsZSA9IGByZ2JhKDI1NSwgMjU1LCAyNTUsICR7bm90Y2hBbHBoYX0pYDtcbiAgICAgIGN0eC5saW5lV2lkdGggPSAxO1xuICAgICAgY3R4LmxpbmVDYXAgPSAncm91bmQnO1xuICAgICAgY3R4LmxpbmVKb2luID0gJ3JvdW5kJztcbiAgICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICAgIGN0eC5tb3ZlVG8oY3ggLSBub3RjaFcsIG5vdGNoWSAtIGRpciAqIG5vdGNoSCk7XG4gICAgICBjdHgubGluZVRvKGN4LCBub3RjaFkgKyBkaXIgKiBub3RjaEgpO1xuICAgICAgY3R4LmxpbmVUbyhjeCArIG5vdGNoVywgbm90Y2hZIC0gZGlyICogbm90Y2hIKTtcbiAgICAgIGN0eC5zdHJva2UoKTtcbiAgICB9XG5cbiAgICBjdHgucmVzdG9yZSgpO1xuICB9XG5cbiAgcHJpdmF0ZSBkcmF3QmFsbChcbiAgICBjdHg6IENhbnZhc1JlbmRlcmluZ0NvbnRleHQyRCxcbiAgICBiYWxsOiBCYWxsUmVuZGVySXRlbSxcbiAgICByYWRpdXM6IG51bWJlcixcbiAgICBmaWxsUHJvZ3Jlc3M6IG51bWJlclxuICApOiB2b2lkIHtcbiAgICBjb25zdCBhbHBoYSA9IGNsYW1wKGJhbGwuYWxwaGEgKiBlYXNlT3V0Q3ViaWMoZmlsbFByb2dyZXNzKSwgMCwgMSk7XG4gICAgaWYgKGFscGhhIDw9IDAuMDEpIHJldHVybjtcblxuICAgIGNvbnN0IHBhbGV0dGUgPSBCQUxMX1BBTEVUVEVTW2JhbGwuY29sb3JdO1xuICAgIGNvbnN0IHIgPSByYWRpdXM7XG5cbiAgICBjdHguc2F2ZSgpO1xuICAgIGN0eC5nbG9iYWxBbHBoYSAqPSBhbHBoYTtcbiAgICBjdHgudHJhbnNsYXRlKGJhbGwueCwgYmFsbC55KTtcbiAgICBjdHguc2NhbGUoYmFsbC5zY2FsZVgsIGJhbGwuc2NhbGVZKTtcblxuICAgIC8vIDEuIFNvZnQgYW1iaWVudCBjb2xvciBnbG93IHNwaWxsXG4gICAgY29uc3QgaGFsb1IgPSByICogMS42ODtcbiAgICBjb25zdCBoYWxvID0gY3R4LmNyZWF0ZVJhZGlhbEdyYWRpZW50KDAsIDAsIHIgKiAwLjMsIDAsIDAsIGhhbG9SKTtcbiAgICBoYWxvLmFkZENvbG9yU3RvcCgwLCBgcmdiYSgke3BhbGV0dGUuZ2xvd1JnYn0sIDAuMjIpYCk7XG4gICAgaGFsby5hZGRDb2xvclN0b3AoMC41NSwgYHJnYmEoJHtwYWxldHRlLmdsb3dSZ2J9LCAwLjA3KWApO1xuICAgIGhhbG8uYWRkQ29sb3JTdG9wKDEsIGByZ2JhKCR7cGFsZXR0ZS5nbG93UmdifSwgMClgKTtcbiAgICBjdHguZmlsbFN0eWxlID0gaGFsbztcbiAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgY3R4LmFyYygwLCAwLCBoYWxvUiwgMCwgTWF0aC5QSSAqIDIpO1xuICAgIGN0eC5maWxsKCk7XG5cbiAgICAvLyAyLiBTbW9vdGggbWlsa3kgc2F0aW4gc3BoZXJlIGdyYWRpZW50XG4gICAgY29uc3Qgc3BoZXJlR3JhZCA9IGN0eC5jcmVhdGVSYWRpYWxHcmFkaWVudChcbiAgICAgIC1yICogMC4yOCxcbiAgICAgIC1yICogMC4zMixcbiAgICAgIHIgKiAwLjA2LFxuICAgICAgMCxcbiAgICAgIDAsXG4gICAgICByICogMS4wNFxuICAgICk7XG4gICAgc3BoZXJlR3JhZC5hZGRDb2xvclN0b3AoMCwgcGFsZXR0ZS5oaWdobGlnaHQpO1xuICAgIHNwaGVyZUdyYWQuYWRkQ29sb3JTdG9wKDAuMjgsIHBhbGV0dGUuY29yZSk7XG4gICAgc3BoZXJlR3JhZC5hZGRDb2xvclN0b3AoMC43MiwgcGFsZXR0ZS5taWQpO1xuICAgIHNwaGVyZUdyYWQuYWRkQ29sb3JTdG9wKDEsIHBhbGV0dGUuZGVlcCk7XG5cbiAgICBjdHguZmlsbFN0eWxlID0gc3BoZXJlR3JhZDtcbiAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgY3R4LmFyYygwLCAwLCByLCAwLCBNYXRoLlBJICogMik7XG4gICAgY3R4LmZpbGwoKTtcblxuICAgIC8vIDMuIFN1YnRsZSB0cmFuc2x1Y2VudCBib3R0b20gYm91bmNlIHJpbSBsaWdodCAobWlsa3kgYWxhYmFzdGVyIGRlcHRoKVxuICAgIGNvbnN0IHJpbUdyYWQgPSBjdHguY3JlYXRlUmFkaWFsR3JhZGllbnQociAqIDAuMjIsIHIgKiAwLjM2LCByICogMC4xLCAwLCAwLCByKTtcbiAgICByaW1HcmFkLmFkZENvbG9yU3RvcCgwLCBgcmdiYSgke3BhbGV0dGUuZ2xvd1JnYn0sIDAuMjQpYCk7XG4gICAgcmltR3JhZC5hZGRDb2xvclN0b3AoMC42NSwgJ3JnYmEoMjU1LDI1NSwyNTUsMCknKTtcbiAgICByaW1HcmFkLmFkZENvbG9yU3RvcCgxLCAncmdiYSgyNTUsMjU1LDI1NSwwKScpO1xuICAgIGN0eC5maWxsU3R5bGUgPSByaW1HcmFkO1xuICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICBjdHguYXJjKDAsIDAsIHIsIDAsIE1hdGguUEkgKiAyKTtcbiAgICBjdHguZmlsbCgpO1xuXG4gICAgLy8gNC4gT25lIHNvZnQgZGlmZnVzZSBoaWdobGlnaHQgaW4gdXBwZXItbGVmdCBxdWFkcmFudFxuICAgIGN0eC5zYXZlKCk7XG4gICAgY3R4LnRyYW5zbGF0ZSgtciAqIDAuMywgLXIgKiAwLjMyKTtcbiAgICBjdHgucm90YXRlKC1NYXRoLlBJICogMC4yMik7XG4gICAgY29uc3QgaGxHcmFkID0gY3R4LmNyZWF0ZVJhZGlhbEdyYWRpZW50KDAsIDAsIDAsIDAsIDAsIHIgKiAwLjQ0KTtcbiAgICBobEdyYWQuYWRkQ29sb3JTdG9wKDAsICdyZ2JhKDI1NSwgMjU1LCAyNTUsIDAuNTIpJyk7XG4gICAgaGxHcmFkLmFkZENvbG9yU3RvcCgwLjUsICdyZ2JhKDI1NSwgMjU1LCAyNTUsIDAuMTYpJyk7XG4gICAgaGxHcmFkLmFkZENvbG9yU3RvcCgxLCAncmdiYSgyNTUsIDI1NSwgMjU1LCAwKScpO1xuICAgIGN0eC5maWxsU3R5bGUgPSBobEdyYWQ7XG4gICAgY3R4LnNjYWxlKDEuMTgsIDAuNzIpO1xuICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICBjdHguYXJjKDAsIDAsIHIgKiAwLjQ0LCAwLCBNYXRoLlBJICogMik7XG4gICAgY3R4LmZpbGwoKTtcbiAgICBjdHgucmVzdG9yZSgpO1xuXG4gICAgY3R4LnJlc3RvcmUoKTtcbiAgfVxuXG4gIHByaXZhdGUgZHJhd0hhbmRDcmFkbGUoXG4gICAgY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsXG4gICAgbGF5b3V0OiBMYXlvdXRNZXRyaWNzLFxuICAgIHN0YXRlOiBSZW5kZXJGcmFtZVN0YXRlXG4gICk6IHZvaWQge1xuICAgIGNvbnN0IHsgaGFuZFgsIGhhbmRZLCBiYWxsUmFkaXVzIH0gPSBsYXlvdXQ7XG4gICAgY29uc3QgcCA9IGVhc2VPdXRDdWJpYyhzdGF0ZS5vdXRsaW5lUHJvZ3Jlc3MpO1xuICAgIGlmIChwIDw9IDAuMDEpIHJldHVybjtcblxuICAgIGN0eC5zYXZlKCk7XG4gICAgY29uc3QgYXJjUiA9IGJhbGxSYWRpdXMgKiAxLjQyO1xuICAgIGNvbnN0IHN3ZWVwID0gTWF0aC5QSSAqIDAuNTYgKiBwO1xuICAgIGN0eC5zdHJva2VTdHlsZSA9IGByZ2JhKDI1NSwgMjU1LCAyNTUsICR7MC4xNCAqIHB9KWA7XG4gICAgY3R4LmxpbmVXaWR0aCA9IDE7XG4gICAgY3R4LmxpbmVDYXAgPSAncm91bmQnO1xuICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICBjdHguYXJjKGhhbmRYLCBoYW5kWSwgYXJjUiwgTWF0aC5QSSAqIDAuNSAtIHN3ZWVwICogMC41LCBNYXRoLlBJICogMC41ICsgc3dlZXAgKiAwLjUpO1xuICAgIGN0eC5zdHJva2UoKTtcbiAgICBjdHgucmVzdG9yZSgpO1xuICB9XG5cbiAgcHJpdmF0ZSBkcmF3TGV2ZWxEb3RzKGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELCBsYXlvdXQ6IExheW91dE1ldHJpY3MsIGxldmVsOiBudW1iZXIpOiB2b2lkIHtcbiAgICBjb25zdCB7IGN4LCBkb3RzWSB9ID0gbGF5b3V0O1xuICAgIC8vIFNob3cgY2xlYW4gbXV0ZWQtZ3JleSBkb3RzIGZvciBsZXZlbCBwcm9ncmVzc2lvbi5cbiAgICAvLyBMZXZlbHMgMS4uMTA6IHNob3cgdXAgdG8gbWF4KDUsIGxldmVsKSBkb3RzPyBBY3R1YWxseSBldmVuIGNsZWFuZXI6XG4gICAgLy8gU2hvdyBgdGVuc2AgaG9sbG93IGhhaXJsaW5lIHJpbmdzICsgYG9uZXNgIHNtYWxsIGZpbGxlZCBkb3RzLCBvciBmb3IgbGV2ZWxzIDEuLjEwIHNpbXBseSBgbGV2ZWxgIGRvdHNcbiAgICAvLyB3aXRoIGEgc3VidGxlIGhvcml6b24gb2YgZGltIGRvdHM/IFByb21wdDogXCJMZXZlbCBzaG93biBhcyBzbWFsbCBkb3RzLlwiXG4gICAgLy8gU2hvd2luZyBleGFjdCBsZXZlbCBjb3VudCBhcyBzbWFsbCBkb3RzIChlLmcuLCAxIGRvdCBmb3IgbGV2ZWwgMSwgMiBmb3IgbGV2ZWwgMiwgdXAgdG8gMTA7XG4gICAgLy8gZm9yIGxldmVsID4gMTAsIGNvbXBhY3QgdGVucy1yaW5ncyArIG9uZXMtZG90cykgaXMgaW1tZWRpYXRlbHkgbGVnaWJsZSwgd29yZGxlc3MsIGFuZCBuZXZlciBvdmVyZmxvd3MhXG4gICAgY29uc3QgdGVucyA9IE1hdGguZmxvb3IoKGxldmVsIC0gMSkgLyAxMCk7XG4gICAgY29uc3Qgb25lcyA9ICgobGV2ZWwgLSAxKSAlIDEwKSArIDE7XG4gICAgY29uc3QgdG90YWxJdGVtcyA9IHRlbnMgKyBvbmVzO1xuICAgIGNvbnN0IHNwYWNpbmcgPSAxMjtcbiAgICBjb25zdCBzdGFydFggPSBjeCAtICgodG90YWxJdGVtcyAtIDEpICogc3BhY2luZykgKiAwLjU7XG5cbiAgICBjdHguc2F2ZSgpO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgdG90YWxJdGVtczsgaSsrKSB7XG4gICAgICBjb25zdCB4ID0gc3RhcnRYICsgaSAqIHNwYWNpbmc7XG4gICAgICBpZiAoaSA8IHRlbnMpIHtcbiAgICAgICAgLy8gR3JvdXAtb2YtMTAgaGFpcmxpbmUgcmluZ1xuICAgICAgICBjdHguc3Ryb2tlU3R5bGUgPSAncmdiYSgyNTUsIDI1NSwgMjU1LCAwLjM0KSc7XG4gICAgICAgIGN0eC5saW5lV2lkdGggPSAxO1xuICAgICAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgICAgIGN0eC5hcmMoeCwgZG90c1ksIDMuMiwgMCwgTWF0aC5QSSAqIDIpO1xuICAgICAgICBjdHguc3Ryb2tlKCk7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBjb25zdCBpc0N1cnJlbnQgPSBpID09PSB0b3RhbEl0ZW1zIC0gMTtcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9IGlzQ3VycmVudCA/ICdyZ2JhKDI1NSwgMjU1LCAyNTUsIDAuNTgpJyA6ICdyZ2JhKDI1NSwgMjU1LCAyNTUsIDAuMjIpJztcbiAgICAgICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgICAgICBjdHguYXJjKHgsIGRvdHNZLCBpc0N1cnJlbnQgPyAyLjQgOiAyLjAsIDAsIE1hdGguUEkgKiAyKTtcbiAgICAgICAgY3R4LmZpbGwoKTtcbiAgICAgIH1cbiAgICB9XG4gICAgY3R4LnJlc3RvcmUoKTtcbiAgfVxuXG4gIHByaXZhdGUgZHJhd1VuZG9JY29uKFxuICAgIGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELFxuICAgIGJ0bjogeyB4OiBudW1iZXI7IHk6IG51bWJlcjsgaWNvblJhZGl1czogbnVtYmVyIH0sXG4gICAgZW5hYmxlZDogYm9vbGVhbixcbiAgICBob3ZlcjogbnVtYmVyLFxuICAgIHByZXNzOiBudW1iZXJcbiAgKTogdm9pZCB7XG4gICAgY29uc3QgciA9IGJ0bi5pY29uUmFkaXVzO1xuICAgIGNvbnN0IHNjYWxlID0gMSAtIHByZXNzICogMC4xNDtcbiAgICBjb25zdCBhbHBoYSA9IGVuYWJsZWQgPyAwLjM0ICsgaG92ZXIgKiAwLjMyICsgcHJlc3MgKiAwLjE2IDogMC4xMjtcblxuICAgIGN0eC5zYXZlKCk7XG4gICAgY3R4LnRyYW5zbGF0ZShidG4ueCwgYnRuLnkgKyBwcmVzcyAqIDEuNSk7XG4gICAgY3R4LnNjYWxlKHNjYWxlLCBzY2FsZSk7XG4gICAgY3R4LnN0cm9rZVN0eWxlID0gYHJnYmEoMjU1LCAyNTUsIDI1NSwgJHthbHBoYX0pYDtcbiAgICBjdHgubGluZVdpZHRoID0gMS4yNTtcbiAgICBjdHgubGluZUNhcCA9ICdyb3VuZCc7XG4gICAgY3R4LmxpbmVKb2luID0gJ3JvdW5kJztcblxuICAgIC8vIE1pbmltYWxpc3QgY3VydmVkIHVuZG8gYXJyb3dcbiAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgY3R4LmFyYygwLCByICogMC4xNSwgciAqIDAuNzIsIC1NYXRoLlBJICogMC44NSwgTWF0aC5QSSAqIDAuMzgsIGZhbHNlKTtcbiAgICBjdHguc3Ryb2tlKCk7XG5cbiAgICAvLyBBcnJvd2hlYWQgYXQgdG9wLWxlZnQgZW5kIG9mIGFyY1xuICAgIGNvbnN0IGF4ID0gTWF0aC5jb3MoLU1hdGguUEkgKiAwLjg1KSAqIHIgKiAwLjcyO1xuICAgIGNvbnN0IGF5ID0gciAqIDAuMTUgKyBNYXRoLnNpbigtTWF0aC5QSSAqIDAuODUpICogciAqIDAuNzI7XG4gICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgIGN0eC5tb3ZlVG8oYXggLSByICogMC4wOCwgYXkgLSByICogMC40Mik7XG4gICAgY3R4LmxpbmVUbyhheCAtIHIgKiAwLjEyLCBheSArIHIgKiAwLjA1KTtcbiAgICBjdHgubGluZVRvKGF4ICsgciAqIDAuMzYsIGF5ICsgciAqIDAuMDIpO1xuICAgIGN0eC5zdHJva2UoKTtcblxuICAgIGN0eC5yZXN0b3JlKCk7XG4gIH1cblxuICBwcml2YXRlIGRyYXdSZXN0YXJ0SWNvbihcbiAgICBjdHg6IENhbnZhc1JlbmRlcmluZ0NvbnRleHQyRCxcbiAgICBidG46IHsgeDogbnVtYmVyOyB5OiBudW1iZXI7IGljb25SYWRpdXM6IG51bWJlciB9LFxuICAgIGhvdmVyOiBudW1iZXIsXG4gICAgcHJlc3M6IG51bWJlclxuICApOiB2b2lkIHtcbiAgICBjb25zdCByID0gYnRuLmljb25SYWRpdXM7XG4gICAgY29uc3Qgc2NhbGUgPSAxIC0gcHJlc3MgKiAwLjE0O1xuICAgIGNvbnN0IGFscGhhID0gMC4zNCArIGhvdmVyICogMC4zMiArIHByZXNzICogMC4xNjtcblxuICAgIGN0eC5zYXZlKCk7XG4gICAgY3R4LnRyYW5zbGF0ZShidG4ueCwgYnRuLnkgKyBwcmVzcyAqIDEuNSk7XG4gICAgY3R4LnNjYWxlKHNjYWxlLCBzY2FsZSk7XG4gICAgY3R4LnN0cm9rZVN0eWxlID0gYHJnYmEoMjU1LCAyNTUsIDI1NSwgJHthbHBoYX0pYDtcbiAgICBjdHgubGluZVdpZHRoID0gMS4yNTtcbiAgICBjdHgubGluZUNhcCA9ICdyb3VuZCc7XG4gICAgY3R4LmxpbmVKb2luID0gJ3JvdW5kJztcblxuICAgIC8vIE1pbmltYWxpc3Qgb3BlbiBjaXJjdWxhciBhcnJvd1xuICAgIGNvbnN0IHN0YXJ0QSA9IC1NYXRoLlBJICogMC4zNTtcbiAgICBjb25zdCBlbmRBID0gTWF0aC5QSSAqIDEuMzI7XG4gICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgIGN0eC5hcmMoMCwgMCwgciAqIDAuNzQsIHN0YXJ0QSwgZW5kQSwgZmFsc2UpO1xuICAgIGN0eC5zdHJva2UoKTtcblxuICAgIC8vIFNtYWxsIGFycm93aGVhZCBhdCBzdGFydEEgcG9pbnRpbmcgY2xvY2t3aXNlXG4gICAgY29uc3QgYXggPSBNYXRoLmNvcyhzdGFydEEpICogciAqIDAuNzQ7XG4gICAgY29uc3QgYXkgPSBNYXRoLnNpbihzdGFydEEpICogciAqIDAuNzQ7XG4gICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgIGN0eC5tb3ZlVG8oYXggLSByICogMC4zNiwgYXkgLSByICogMC4wOCk7XG4gICAgY3R4LmxpbmVUbyhheCArIHIgKiAwLjA4LCBheSArIHIgKiAwLjA2KTtcbiAgICBjdHgubGluZVRvKGF4ICsgciAqIDAuMDQsIGF5IC0gciAqIDAuMzgpO1xuICAgIGN0eC5zdHJva2UoKTtcblxuICAgIGN0eC5yZXN0b3JlKCk7XG4gIH1cblxuICBwcml2YXRlIGRyYXdUdXRvcmlhbEhhbmQoXG4gICAgY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsXG4gICAgdHViZTogVHViZUxheW91dCxcbiAgICBlbmQ6IFR1YmVFbmQsXG4gICAgYmFsbFI6IG51bWJlcixcbiAgICBwaGFzZTogbnVtYmVyLFxuICAgIGFscGhhOiBudW1iZXJcbiAgKTogdm9pZCB7XG4gICAgLy8gMi4ycyBzbW9vdGggdGFwIGxvb3A6IDAuLjAuMzUgaG92ZXIgaW4sIDAuMzUuLjAuNTIgdGFwIGRvd24sIDAuNTIuLjAuNzUgbGlmdCwgMC43NS4uMS4wIHJlc3RcbiAgICBjb25zdCB0ID0gcGhhc2UgJSAxO1xuICAgIGxldCB0YXBPZmZzZXQgPSAwO1xuICAgIGxldCByaXBwbGVQID0gLTE7XG5cbiAgICBpZiAodCA+PSAwLjI1ICYmIHQgPCAwLjQ1KSB7XG4gICAgICB0YXBPZmZzZXQgPSBlYXNlSW5PdXRDdWJpYygodCAtIDAuMjUpIC8gMC4yKTtcbiAgICB9IGVsc2UgaWYgKHQgPj0gMC40NSAmJiB0IDwgMC43KSB7XG4gICAgICB0YXBPZmZzZXQgPSAxIC0gZWFzZU91dEN1YmljKCh0IC0gMC40NSkgLyAwLjI1KTtcbiAgICAgIHJpcHBsZVAgPSAodCAtIDAuNDUpIC8gMC40NTtcbiAgICB9IGVsc2UgaWYgKHQgPj0gMC43ICYmIHQgPCAwLjkpIHtcbiAgICAgIHJpcHBsZVAgPSAodCAtIDAuNDUpIC8gMC40NTtcbiAgICB9XG5cbiAgICBjb25zdCBtb3V0aFkgPSBlbmQgPT09ICd0b3AnID8gdHViZS50b3BNb3V0aFkgOiB0dWJlLmJvdHRvbU1vdXRoWTtcbiAgICBjb25zdCBzID0gTWF0aC5tYXgoMC43NSwgTWF0aC5taW4oMS4xNSwgYmFsbFIgLyAyNCkpO1xuXG4gICAgLy8gRmFpbnQgZXhwYW5kaW5nIGhhaXJsaW5lIHRhcCByaW5nIG9uIHRoZSBtb3V0aFxuICAgIGlmIChyaXBwbGVQID49IDAgJiYgcmlwcGxlUCA8PSAxKSB7XG4gICAgICBjb25zdCBycCA9IGVhc2VPdXRDdWJpYyhyaXBwbGVQKTtcbiAgICAgIGN0eC5zYXZlKCk7XG4gICAgICBjdHguZ2xvYmFsQWxwaGEgKj0gYWxwaGEgKiAoMSAtIHJwKSAqIDAuNDI7XG4gICAgICBjdHguc3Ryb2tlU3R5bGUgPSAncmdiYSgyMDAsIDIwNCwgMjE4LCAwLjc1KSc7XG4gICAgICBjdHgubGluZVdpZHRoID0gMTtcbiAgICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICAgIGN0eC5hcmModHViZS5jeCwgbW91dGhZLCA4ICogcyArIHJwICogMTggKiBzLCAwLCBNYXRoLlBJICogMik7XG4gICAgICBjdHguc3Ryb2tlKCk7XG4gICAgICBjdHgucmVzdG9yZSgpO1xuICAgIH1cblxuICAgIC8vIFNtYWxsIG11dGVkLWdyZXkgdmVjdG9yIGhhbmQgdGFwcGluZyB0aGUgbW91dGhcbiAgICBjb25zdCBoYW5kWCA9IHR1YmUuY3ggKyAxNSAqIHMgLSB0YXBPZmZzZXQgKiA2ICogcztcbiAgICBjb25zdCBoYW5kWSA9IG1vdXRoWSArIChlbmQgPT09ICd0b3AnID8gLTEzIDogMTMpICogcyArIHRhcE9mZnNldCAqIChlbmQgPT09ICd0b3AnID8gOCA6IC04KSAqIHM7XG5cbiAgICBjdHguc2F2ZSgpO1xuICAgIGN0eC5nbG9iYWxBbHBoYSAqPSBhbHBoYSAqIDAuNTg7XG4gICAgY3R4LnRyYW5zbGF0ZShoYW5kWCwgaGFuZFkpO1xuICAgIGN0eC5zY2FsZShzLCBzKTtcbiAgICBjdHgucm90YXRlKC0wLjMyIC0gdGFwT2Zmc2V0ICogMC4xMik7XG5cbiAgICBjdHguc3Ryb2tlU3R5bGUgPSAncmdiYSgxODYsIDE5MCwgMjA0LCAwLjkpJztcbiAgICBjdHguZmlsbFN0eWxlID0gJ3JnYmEoMTMwLCAxMzQsIDE0OCwgMC4yMiknO1xuICAgIGN0eC5saW5lV2lkdGggPSAxLjI7XG4gICAgY3R4LmxpbmVDYXAgPSAncm91bmQnO1xuICAgIGN0eC5saW5lSm9pbiA9ICdyb3VuZCc7XG5cbiAgICAvLyBDbGVhbiBtaW5pbWFsaXN0IHBvaW50aW5nLWZpbmdlciBoYW5kIHNpbGhvdWV0dGVcbiAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgLy8gSW5kZXggZmluZ2VyIHRpcCBhdCAoMCwgMClcbiAgICBjdHgubW92ZVRvKDAsIDApO1xuICAgIGN0eC5xdWFkcmF0aWNDdXJ2ZVRvKDIuNCwgLTAuNSwgMi44LCAyLjUpO1xuICAgIGN0eC5saW5lVG8oMy4yLCAxMC41KTtcbiAgICAvLyBNaWRkbGUgZmluZ2VyIGtudWNrbGUgYnVtcFxuICAgIGN0eC5xdWFkcmF0aWNDdXJ2ZVRvKDUuOCwgOS44LCA2LjQsIDEyLjIpO1xuICAgIC8vIFJpbmcgZmluZ2VyIGtudWNrbGUgYnVtcFxuICAgIGN0eC5xdWFkcmF0aWNDdXJ2ZVRvKDguOCwgMTEuNiwgOS40LCAxNC4wKTtcbiAgICAvLyBQaW5reSAmIHBhbG0gb3V0ZXIgZWRnZVxuICAgIGN0eC5xdWFkcmF0aWNDdXJ2ZVRvKDExLjQsIDE0LjIsIDExLjIsIDE3LjUpO1xuICAgIGN0eC5xdWFkcmF0aWNDdXJ2ZVRvKDEwLjgsIDIyLjgsIDUuNCwgMjMuNik7XG4gICAgY3R4LnF1YWRyYXRpY0N1cnZlVG8oLTAuOCwgMjQuMCwgLTMuMiwgMTkuNik7XG4gICAgLy8gVGh1bWIgdHVja1xuICAgIGN0eC5saW5lVG8oLTUuOCwgMTUuMik7XG4gICAgY3R4LnF1YWRyYXRpY0N1cnZlVG8oLTcuMCwgMTMuMCwgLTQuOCwgMTIuMCk7XG4gICAgY3R4LnF1YWRyYXRpY0N1cnZlVG8oLTMuMiwgMTEuNCwgLTIuMiwgMTMuNCk7XG4gICAgLy8gQmFjayB1cCBpbmRleCBmaW5nZXJcbiAgICBjdHgubGluZVRvKC0yLjQsIDIuNik7XG4gICAgY3R4LnF1YWRyYXRpY0N1cnZlVG8oLTIuMiwgLTAuNCwgMCwgMCk7XG4gICAgY3R4LmNsb3NlUGF0aCgpO1xuICAgIGN0eC5maWxsKCk7XG4gICAgY3R4LnN0cm9rZSgpO1xuXG4gICAgY3R4LnJlc3RvcmUoKTtcbiAgfVxuXG4gIHByaXZhdGUgdHJhY2VUdWJlQm9keVBhdGgoXG4gICAgY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsXG4gICAgeDogbnVtYmVyLFxuICAgIHk6IG51bWJlcixcbiAgICB3OiBudW1iZXIsXG4gICAgaDogbnVtYmVyLFxuICAgIHI6IG51bWJlclxuICApOiB2b2lkIHtcbiAgICBjb25zdCBjciA9IE1hdGgubWluKHIsIHcgKiAwLjUsIGggKiAwLjUpO1xuICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICBjdHgubW92ZVRvKHggKyBjciwgeSk7XG4gICAgY3R4LmxpbmVUbyh4ICsgdyAtIGNyLCB5KTtcbiAgICBjdHgucXVhZHJhdGljQ3VydmVUbyh4ICsgdywgeSwgeCArIHcsIHkgKyBjcik7XG4gICAgY3R4LmxpbmVUbyh4ICsgdywgeSArIGggLSBjcik7XG4gICAgY3R4LnF1YWRyYXRpY0N1cnZlVG8oeCArIHcsIHkgKyBoLCB4ICsgdyAtIGNyLCB5ICsgaCk7XG4gICAgY3R4LmxpbmVUbyh4ICsgY3IsIHkgKyBoKTtcbiAgICBjdHgucXVhZHJhdGljQ3VydmVUbyh4LCB5ICsgaCwgeCwgeSArIGggLSBjcik7XG4gICAgY3R4LmxpbmVUbyh4LCB5ICsgY3IpO1xuICAgIGN0eC5xdWFkcmF0aWNDdXJ2ZVRvKHgsIHksIHggKyBjciwgeSk7XG4gICAgY3R4LmNsb3NlUGF0aCgpO1xuICB9XG5cbiAgcHJpdmF0ZSBkcmF3VGl0bGVTY3JlZW4oXG4gICAgY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsXG4gICAgbGF5b3V0OiBMYXlvdXRNZXRyaWNzLFxuICAgIHN0YXRlOiBSZW5kZXJGcmFtZVN0YXRlXG4gICk6IHZvaWQge1xuICAgIGNvbnN0IHsgdmlld1csIHZpZXdILCBjeCB9ID0gbGF5b3V0O1xuICAgIGNvbnN0IG1pbkRpbSA9IE1hdGgubWluKHZpZXdXLCB2aWV3SCk7XG5cbiAgICAvLyBPbmUgc29mdGx5IGJyZWF0aGluZyBwZWFybCBjZW50ZXJlZCBvbiB0aGUgb2JzaWRpYW4gY2FudmFzXG4gICAgY29uc3QgcGVhcmxSID0gY2xhbXAobWluRGltICogMC4wNjQsIDIwLCAzNik7XG4gICAgY29uc3QgYnJlYXRoV2F2ZSA9IE1hdGguc2luKHN0YXRlLnRpbWUgKiAxLjE1KTtcbiAgICBjb25zdCBwZWFybFNjYWxlID0gMSArIGJyZWF0aFdhdmUgKiAwLjAzMjtcbiAgICBjb25zdCBwZWFybFkgPSB2aWV3SCAqIDAuNTEgKyBNYXRoLnNpbihzdGF0ZS50aW1lICogMC45NSkgKiAzLjI7XG5cbiAgICAvLyBFeHRyYSBzb2Z0IG91dGVyIGJyZWF0aGluZyBoYWxvIGJlaGluZCB0aGUgcGVhcmxcbiAgICBjdHguc2F2ZSgpO1xuICAgIGNvbnN0IG91dGVySGFsb1IgPSBwZWFybFIgKiAoMi42ICsgYnJlYXRoV2F2ZSAqIDAuMjIpO1xuICAgIGNvbnN0IG91dGVySGFsbyA9IGN0eC5jcmVhdGVSYWRpYWxHcmFkaWVudChjeCwgcGVhcmxZLCBwZWFybFIgKiAwLjQsIGN4LCBwZWFybFksIG91dGVySGFsb1IpO1xuICAgIG91dGVySGFsby5hZGRDb2xvclN0b3AoMCwgYHJnYmEoMjM0LCAyMzksIDI1MiwgJHswLjExICsgYnJlYXRoV2F2ZSAqIDAuMDI1fSlgKTtcbiAgICBvdXRlckhhbG8uYWRkQ29sb3JTdG9wKDAuNTUsIGByZ2JhKDIzNCwgMjM5LCAyNTIsICR7MC4wMzUgKyBicmVhdGhXYXZlICogMC4wMX0pYCk7XG4gICAgb3V0ZXJIYWxvLmFkZENvbG9yU3RvcCgxLCAncmdiYSgyMzQsIDIzOSwgMjUyLCAwKScpO1xuICAgIGN0eC5maWxsU3R5bGUgPSBvdXRlckhhbG87XG4gICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgIGN0eC5hcmMoY3gsIHBlYXJsWSwgb3V0ZXJIYWxvUiwgMCwgTWF0aC5QSSAqIDIpO1xuICAgIGN0eC5maWxsKCk7XG4gICAgY3R4LnJlc3RvcmUoKTtcblxuICAgIHRoaXMuZHJhd0JhbGwoXG4gICAgICBjdHgsXG4gICAgICB7XG4gICAgICAgIGlkOiAwLFxuICAgICAgICBjb2xvcjogJ3BlYXJsJyxcbiAgICAgICAgeDogY3gsXG4gICAgICAgIHk6IHBlYXJsWSxcbiAgICAgICAgc2NhbGVYOiBwZWFybFNjYWxlLFxuICAgICAgICBzY2FsZVk6IHBlYXJsU2NhbGUsXG4gICAgICAgIGFscGhhOiAxLFxuICAgICAgICBpblR1YmU6IC0xLFxuICAgICAgICB6T3JkZXI6IDEsXG4gICAgICB9LFxuICAgICAgcGVhcmxSLFxuICAgICAgMVxuICAgICk7XG5cbiAgICAvLyBcInB1c2ggdGhyb3VnaFwiIGluIHRoaW4sIGxvd2VyY2FzZSwgd2lkZWx5IHNwYWNlZCBtaWxreS13aGl0ZSB0eXBlXG4gICAgY29uc3QgdGl0bGVTaXplID0gY2xhbXAobWluRGltICogMC4wNTYsIDE3LCAyOCk7XG4gICAgY29uc3QgdGl0bGVUcmFja2luZyA9IHRpdGxlU2l6ZSAqIDAuMzY7XG4gICAgY29uc3QgdGl0bGVZID0gTWF0aC5tYXgobGF5b3V0Lm11dGVCdG4ueSArIDQ0LCBwZWFybFkgLSBwZWFybFIgKiAyLjc1KTtcblxuICAgIGN0eC5zYXZlKCk7XG4gICAgY3R4LmZvbnQgPSBgMjAwICR7dGl0bGVTaXplLnRvRml4ZWQoMSl9cHggXCJIZWx2ZXRpY2EgTmV1ZVwiLCBcIkludGVyXCIsIFwiQXZlbmlyIE5leHRcIiwgXCJTZWdvZSBVSVwiLCBzeXN0ZW0tdWksIHNhbnMtc2VyaWZgO1xuICAgIGN0eC5maWxsU3R5bGUgPSAncmdiYSgyNDIsIDI0NCwgMjQ4LCAwLjg4KSc7XG4gICAgY3R4LnRleHRCYXNlbGluZSA9ICdtaWRkbGUnO1xuICAgIHRoaXMuZHJhd1RyYWNrZWRUZXh0KGN0eCwgJ3B1c2ggdGhyb3VnaCcsIGN4LCB0aXRsZVksIHRpdGxlVHJhY2tpbmcpO1xuXG4gICAgLy8gV2hpc3Blci1xdWlldCB0YXAgY3VlIGJlbG93IHRoZSBwZWFybFxuICAgIGNvbnN0IGN1ZVNpemUgPSBjbGFtcChtaW5EaW0gKiAwLjAyOCwgMTAuNSwgMTMpO1xuICAgIGNvbnN0IGN1ZVRyYWNraW5nID0gY3VlU2l6ZSAqIDAuMjg7XG4gICAgY29uc3QgY3VlWSA9IE1hdGgubWluKHZpZXdIIC0gMzYsIHBlYXJsWSArIHBlYXJsUiAqIDMuMSk7XG4gICAgY29uc3QgY3VlQWxwaGEgPSAwLjI0ICsgTWF0aC5zaW4oc3RhdGUudGltZSAqIDEuMzUpICogMC4wNztcblxuICAgIGN0eC5mb250ID0gYDIwMCAke2N1ZVNpemUudG9GaXhlZCgxKX1weCBcIkhlbHZldGljYSBOZXVlXCIsIFwiSW50ZXJcIiwgXCJBdmVuaXIgTmV4dFwiLCBcIlNlZ29lIFVJXCIsIHN5c3RlbS11aSwgc2Fucy1zZXJpZmA7XG4gICAgY3R4LmZpbGxTdHlsZSA9IGByZ2JhKDI0MiwgMjQ0LCAyNDgsICR7Y3VlQWxwaGEudG9GaXhlZCgzKX0pYDtcbiAgICB0aGlzLmRyYXdUcmFja2VkVGV4dChjdHgsICd0YXAgdG8gYmVnaW4nLCBjeCwgY3VlWSwgY3VlVHJhY2tpbmcpO1xuICAgIGN0eC5yZXN0b3JlKCk7XG4gIH1cblxuICBwcml2YXRlIGRyYXdUcmFja2VkVGV4dChcbiAgICBjdHg6IENhbnZhc1JlbmRlcmluZ0NvbnRleHQyRCxcbiAgICB0ZXh0OiBzdHJpbmcsXG4gICAgY3g6IG51bWJlcixcbiAgICB5OiBudW1iZXIsXG4gICAgdHJhY2tpbmc6IG51bWJlclxuICApOiB2b2lkIHtcbiAgICBjb25zdCBjaGFycyA9IEFycmF5LmZyb20odGV4dCk7XG4gICAgY29uc3Qgd2lkdGhzID0gY2hhcnMubWFwKChjaCkgPT4gY3R4Lm1lYXN1cmVUZXh0KGNoKS53aWR0aCk7XG4gICAgY29uc3QgdG90YWxXID1cbiAgICAgIHdpZHRocy5yZWR1Y2UoKHN1bSwgdykgPT4gc3VtICsgdywgMCkgKyBNYXRoLm1heCgwLCBjaGFycy5sZW5ndGggLSAxKSAqIHRyYWNraW5nO1xuICAgIGxldCBjdXJzb3JYID0gY3ggLSB0b3RhbFcgKiAwLjU7XG4gICAgY3R4LnRleHRBbGlnbiA9ICdsZWZ0JztcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IGNoYXJzLmxlbmd0aDsgaSsrKSB7XG4gICAgICBjdHguZmlsbFRleHQoY2hhcnNbaV0sIGN1cnNvclgsIHkpO1xuICAgICAgY3Vyc29yWCArPSB3aWR0aHNbaV0gKyB0cmFja2luZztcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGRyYXdNdXRlSWNvbihcbiAgICBjdHg6IENhbnZhc1JlbmRlcmluZ0NvbnRleHQyRCxcbiAgICBidG46IEJ1dHRvbkxheW91dCxcbiAgICBtdXRlZDogYm9vbGVhbixcbiAgICBob3ZlcjogbnVtYmVyLFxuICAgIHByZXNzOiBudW1iZXJcbiAgKTogdm9pZCB7XG4gICAgY29uc3QgciA9IGJ0bi5pY29uUmFkaXVzO1xuICAgIGNvbnN0IHNjYWxlID0gMSAtIHByZXNzICogMC4xNDtcbiAgICBjb25zdCBiYXNlQWxwaGEgPSBtdXRlZCA/IDAuMjQgOiAwLjM0O1xuICAgIGNvbnN0IGFscGhhID0gYmFzZUFscGhhICsgaG92ZXIgKiAwLjMyICsgcHJlc3MgKiAwLjE2O1xuXG4gICAgY3R4LnNhdmUoKTtcbiAgICBjdHgudHJhbnNsYXRlKGJ0bi54LCBidG4ueSArIHByZXNzICogMS41KTtcbiAgICBjdHguc2NhbGUoc2NhbGUsIHNjYWxlKTtcbiAgICBjdHguc3Ryb2tlU3R5bGUgPSBgcmdiYSgyNTUsIDI1NSwgMjU1LCAke2FscGhhfSlgO1xuICAgIGN0eC5saW5lV2lkdGggPSAxLjI1O1xuICAgIGN0eC5saW5lQ2FwID0gJ3JvdW5kJztcbiAgICBjdHgubGluZUpvaW4gPSAncm91bmQnO1xuXG4gICAgLy8gTWluaW1hbGlzdCBoYWlybGluZSBzcGVha2VyIHNpbGhvdWV0dGUgKGxlZnQgc2lkZSlcbiAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgY3R4Lm1vdmVUbygtciAqIDAuNzIsIC1yICogMC4yNCk7XG4gICAgY3R4LmxpbmVUbygtciAqIDAuMzgsIC1yICogMC4yNCk7XG4gICAgY3R4LmxpbmVUbyhyICogMC4wNCwgLXIgKiAwLjU4KTtcbiAgICBjdHgubGluZVRvKHIgKiAwLjA0LCByICogMC41OCk7XG4gICAgY3R4LmxpbmVUbygtciAqIDAuMzgsIHIgKiAwLjI0KTtcbiAgICBjdHgubGluZVRvKC1yICogMC43MiwgciAqIDAuMjQpO1xuICAgIGN0eC5jbG9zZVBhdGgoKTtcbiAgICBjdHguc3Ryb2tlKCk7XG5cbiAgICBpZiAobXV0ZWQpIHtcbiAgICAgIC8vIENyaXNwIHRpbnkgbXV0ZWQgJ3gnIGJlc2lkZSBzcGVha2VyXG4gICAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgICBjdHgubW92ZVRvKHIgKiAwLjMyLCAtciAqIDAuMjQpO1xuICAgICAgY3R4LmxpbmVUbyhyICogMC43NCwgciAqIDAuMjQpO1xuICAgICAgY3R4Lm1vdmVUbyhyICogMC43NCwgLXIgKiAwLjI0KTtcbiAgICAgIGN0eC5saW5lVG8ociAqIDAuMzIsIHIgKiAwLjI0KTtcbiAgICAgIGN0eC5zdHJva2UoKTtcbiAgICB9IGVsc2Uge1xuICAgICAgLy8gVHdvIGdlbnRsZSBzb3VuZC13YXZlIGFyY3NcbiAgICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICAgIGN0eC5hcmMociAqIDAuMDYsIDAsIHIgKiAwLjM4LCAtTWF0aC5QSSAqIDAuMzIsIE1hdGguUEkgKiAwLjMyKTtcbiAgICAgIGN0eC5zdHJva2UoKTtcbiAgICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICAgIGN0eC5hcmMociAqIDAuMDYsIDAsIHIgKiAwLjY4LCAtTWF0aC5QSSAqIDAuMzQsIE1hdGguUEkgKiAwLjM0KTtcbiAgICAgIGN0eC5zdHJva2UoKTtcbiAgICB9XG5cbiAgICBjdHgucmVzdG9yZSgpO1xuICB9XG5cbiAgcHJpdmF0ZSBkcmF3VGltZXJUb2dnbGVJY29uKFxuICAgIGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELFxuICAgIGJ0bjogQnV0dG9uTGF5b3V0LFxuICAgIGVuYWJsZWQ6IGJvb2xlYW4sXG4gICAgaG92ZXI6IG51bWJlcixcbiAgICBwcmVzczogbnVtYmVyXG4gICk6IHZvaWQge1xuICAgIGNvbnN0IHIgPSBidG4uaWNvblJhZGl1cztcbiAgICBjb25zdCBzY2FsZSA9IDEgLSBwcmVzcyAqIDAuMTQ7XG4gICAgY29uc3QgYmFzZUFscGhhID0gZW5hYmxlZCA/IDAuNjIgOiAwLjI2O1xuICAgIGNvbnN0IGFscGhhID0gYmFzZUFscGhhICsgaG92ZXIgKiAwLjI4ICsgcHJlc3MgKiAwLjE0O1xuXG4gICAgY3R4LnNhdmUoKTtcbiAgICBjdHgudHJhbnNsYXRlKGJ0bi54LCBidG4ueSArIHByZXNzICogMS41KTtcbiAgICBjdHguc2NhbGUoc2NhbGUsIHNjYWxlKTtcbiAgICBjdHguc3Ryb2tlU3R5bGUgPSBgcmdiYSgyNTUsIDI1NSwgMjU1LCAke2FscGhhfSlgO1xuICAgIGN0eC5saW5lV2lkdGggPSAxLjI1O1xuICAgIGN0eC5saW5lQ2FwID0gJ3JvdW5kJztcbiAgICBjdHgubGluZUpvaW4gPSAncm91bmQnO1xuXG4gICAgLy8gTWluaW1hbGlzdCBoYWlybGluZSBzdG9wd2F0Y2ggY2lyY2xlXG4gICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgIGN0eC5hcmMoMCwgciAqIDAuMDgsIHIgKiAwLjY0LCAwLCBNYXRoLlBJICogMik7XG4gICAgY3R4LnN0cm9rZSgpO1xuXG4gICAgLy8gVGlueSB0b3AgY3Jvd24gc3RlbVxuICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICBjdHgubW92ZVRvKC1yICogMC4yLCAtciAqIDAuNzIpO1xuICAgIGN0eC5saW5lVG8ociAqIDAuMiwgLXIgKiAwLjcyKTtcbiAgICBjdHguc3Ryb2tlKCk7XG5cbiAgICAvLyBNaW5pbWFsaXN0IGNsb2NrIGhhbmRzXG4gICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgIGN0eC5tb3ZlVG8oMCwgciAqIDAuMDgpO1xuICAgIGN0eC5saW5lVG8oMCwgLXIgKiAwLjI4KTtcbiAgICBjdHgubW92ZVRvKDAsIHIgKiAwLjA4KTtcbiAgICBjdHgubGluZVRvKHIgKiAwLjI4LCByICogMC4yMik7XG4gICAgY3R4LnN0cm9rZSgpO1xuXG4gICAgLy8gU3VidGxlIGFjdGl2ZSBpbmRpY2F0b3IgZG90IGJlbG93IHN0b3B3YXRjaCB3aGVuIHJlbGF4ZWQgdGltZXIgbW9kZSBpcyBlbmFibGVkXG4gICAgaWYgKGVuYWJsZWQpIHtcbiAgICAgIGN0eC5maWxsU3R5bGUgPSBgcmdiYSgyNDIsIDI0NCwgMjQ4LCAke01hdGgubWluKDAuODUsIGFscGhhICsgMC4xKX0pYDtcbiAgICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICAgIGN0eC5hcmMoMCwgciAqIDEuMDIsIDEuNSwgMCwgTWF0aC5QSSAqIDIpO1xuICAgICAgY3R4LmZpbGwoKTtcbiAgICB9XG5cbiAgICBjdHgucmVzdG9yZSgpO1xuICB9XG5cbiAgcHJpdmF0ZSBkcmF3UmVsYXhlZFRpbWVyKFxuICAgIGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELFxuICAgIGxheW91dDogTGF5b3V0TWV0cmljcyxcbiAgICBzdGF0ZTogUmVuZGVyRnJhbWVTdGF0ZVxuICApOiB2b2lkIHtcbiAgICBjb25zdCBmaXJzdFR1YmUgPSBsYXlvdXQudHViZXNbMF07XG4gICAgY29uc3QgdHViZVRvcFkgPSBmaXJzdFR1YmUgPyBmaXJzdFR1YmUudG9wWSA6IGxheW91dC5kb3RzWSArIDQ4O1xuICAgIGNvbnN0IGJhclkgPSBNYXRoLm1pbihsYXlvdXQuZG90c1kgKyAxNywgKGxheW91dC5kb3RzWSArIHR1YmVUb3BZKSAqIDAuNSk7XG4gICAgY29uc3QgZnJhYyA9XG4gICAgICBzdGF0ZS50aW1lckR1cmF0aW9uID4gMCA/IGNsYW1wKHN0YXRlLnRpbWVyUmVtYWluaW5nIC8gc3RhdGUudGltZXJEdXJhdGlvbiwgMCwgMSkgOiAwO1xuXG4gICAgY29uc3QgYmFyVyA9IGNsYW1wKGxheW91dC52aWV3VyAqIDAuMjYsIDY4LCAxMTYpO1xuICAgIGNvbnN0IGxlZnRYID0gbGF5b3V0LmN4IC0gYmFyVyAqIDAuNTtcblxuICAgIGN0eC5zYXZlKCk7XG5cbiAgICAvLyBXaGlzcGVyLXRoaW4gYmFja2dyb3VuZCB0cmFja1xuICAgIGN0eC5zdHJva2VTdHlsZSA9ICdyZ2JhKDI1NSwgMjU1LCAyNTUsIDAuMDkpJztcbiAgICBjdHgubGluZVdpZHRoID0gMS4yNTtcbiAgICBjdHgubGluZUNhcCA9ICdyb3VuZCc7XG4gICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgIGN0eC5tb3ZlVG8obGVmdFgsIGJhclkpO1xuICAgIGN0eC5saW5lVG8obGVmdFggKyBiYXJXLCBiYXJZKTtcbiAgICBjdHguc3Ryb2tlKCk7XG5cbiAgICAvLyBBY3RpdmUgaGFpcmxpbmUgcHJvZ3Jlc3MgKGZhZGVzIGdlbnRseSBpbnRvIHdhcm0gbXV0ZWQgYW1iZXIgd2hlbiBsb3cvZXhwaXJlZClcbiAgICBpZiAoZnJhYyA+IDAuMDAyKSB7XG4gICAgICBjb25zdCBsb3dCbGVuZCA9IGZyYWMgPCAwLjIgPyAxIC0gZnJhYyAvIDAuMiA6IDA7XG4gICAgICBjb25zdCByQ29sID0gTWF0aC5yb3VuZCgyNDIgKyAoMjQ1IC0gMjQyKSAqIGxvd0JsZW5kKTtcbiAgICAgIGNvbnN0IGdDb2wgPSBNYXRoLnJvdW5kKDI0NCArICgxNzUgLSAyNDQpICogbG93QmxlbmQpO1xuICAgICAgY29uc3QgYkNvbCA9IE1hdGgucm91bmQoMjQ4ICsgKDgyIC0gMjQ4KSAqIGxvd0JsZW5kKTtcbiAgICAgIGN0eC5zdHJva2VTdHlsZSA9IGByZ2JhKCR7ckNvbH0sICR7Z0NvbH0sICR7YkNvbH0sICR7MC4zNCArIGxvd0JsZW5kICogMC4xNH0pYDtcbiAgICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICAgIGN0eC5tb3ZlVG8obGVmdFgsIGJhclkpO1xuICAgICAgY3R4LmxpbmVUbyhsZWZ0WCArIGJhclcgKiBmcmFjLCBiYXJZKTtcbiAgICAgIGN0eC5zdHJva2UoKTtcbiAgICB9IGVsc2UgaWYgKHN0YXRlLnRpbWVyRXhwaXJlZCkge1xuICAgICAgLy8gR2VudGxlIGNhbG0gYW1iZXIgZ2xvdyBjdWUgb24gZXhwaXJ5IChubyBoYXJzaCBmYWlsKVxuICAgICAgY29uc3QgcHVsc2UgPSAwLjIyICsgc3RhdGUudGltZXJFeHBpcmVkUHVsc2UgKiAwLjM1ICsgTWF0aC5zaW4oc3RhdGUudGltZSAqIDEuNikgKiAwLjA2O1xuICAgICAgY3R4LnN0cm9rZVN0eWxlID0gYHJnYmEoMjQ1LCAxNjYsIDU2LCAke2NsYW1wKHB1bHNlLCAwLjEsIDAuNil9KWA7XG4gICAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgICBjdHgubW92ZVRvKGxlZnRYLCBiYXJZKTtcbiAgICAgIGN0eC5saW5lVG8obGVmdFggKyBiYXJXLCBiYXJZKTtcbiAgICAgIGN0eC5zdHJva2UoKTtcbiAgICB9XG5cbiAgICAvLyBUaW55IG11dGVkIGRpZ2l0cyBjZW50ZXJlZCBjbGVhbmx5IGJlc2lkZSB0aGUgYmFyXG4gICAgY29uc3Qgc2VjcyA9IE1hdGgubWF4KDAsIE1hdGguY2VpbChzdGF0ZS50aW1lclJlbWFpbmluZykpO1xuICAgIGNvbnN0IG1pbnMgPSBNYXRoLmZsb29yKHNlY3MgLyA2MCk7XG4gICAgY29uc3QgcmVtID0gc2VjcyAlIDYwO1xuICAgIGNvbnN0IGxhYmVsID0gYCR7bWluc306JHtyZW0gPCAxMCA/ICcwJyA6ICcnfSR7cmVtfWA7XG5cbiAgICBjdHguZm9udCA9ICczMDAgMTBweCBcIkhlbHZldGljYSBOZXVlXCIsIFwiSW50ZXJcIiwgXCJTZWdvZSBVSVwiLCBzeXN0ZW0tdWksIHNhbnMtc2VyaWYnO1xuICAgIGN0eC50ZXh0QWxpZ24gPSAnbGVmdCc7XG4gICAgY3R4LnRleHRCYXNlbGluZSA9ICdtaWRkbGUnO1xuICAgIGN0eC5maWxsU3R5bGUgPSBzdGF0ZS50aW1lckV4cGlyZWRcbiAgICAgID8gYHJnYmEoMjQ1LCAxNzUsIDgyLCAkeygwLjQyICsgc3RhdGUudGltZXJFeHBpcmVkUHVsc2UgKiAwLjI4KS50b0ZpeGVkKDMpfSlgXG4gICAgICA6ICdyZ2JhKDI0MiwgMjQ0LCAyNDgsIDAuMzQpJztcbiAgICBjdHguZmlsbFRleHQobGFiZWwsIGxlZnRYICsgYmFyVyArIDgsIGJhclkgKyAwLjUpO1xuXG4gICAgY3R4LnJlc3RvcmUoKTtcbiAgfVxufVxuIiwgImltcG9ydCB7IEFtYmllbnRBdWRpbyB9IGZyb20gJy4vYXVkaW8nO1xuaW1wb3J0IHsgY29tcHV0ZUxheW91dCwgZ2V0TW91dGhQb3NpdGlvbiwgTGF5b3V0TWV0cmljcyB9IGZyb20gJy4vbGF5b3V0JztcbmltcG9ydCB7XG4gIGxvYWRNdXRlZFNldHRpbmcsXG4gIGxvYWRTYXZlZExldmVsLFxuICBsb2FkVGltZXJNb2RlU2V0dGluZyxcbiAgcmVhZE11dGVkU3luYyxcbiAgcmVhZFRpbWVyTW9kZVN5bmMsXG4gIHNhdmVMZXZlbCxcbiAgc2F2ZU11dGVkU2V0dGluZyxcbiAgc2F2ZVRpbWVyTW9kZVNldHRpbmcsXG4gIHRyaWdnZXJIYXB0aWMsXG59IGZyb20gJy4vcGxhdGZvcm0nO1xuaW1wb3J0IHtcbiAgQkFMTFNfUEVSX1RVQkUsXG4gIGJ1aWxkRW50aXRpZXNGcm9tU25hcHNob3QsXG4gIGdlbmVyYXRlTGV2ZWwsXG4gIGdldExldmVsUGFyYW1zLFxuICBpc1B1enpsZVNvbHZlZCxcbiAgaXNUdWJlU29sdmVkLFxuICBvcHBvc2l0ZUVuZCxcbn0gZnJvbSAnLi9wdXp6bGUnO1xuaW1wb3J0IHtcbiAgQmFsbFJlbmRlckl0ZW0sXG4gIE1vdXRoUmlwcGxlLFxuICBSZW5kZXJlcixcbiAgUmVuZGVyRnJhbWVTdGF0ZSxcbiAgVHViZVZpc3VhbFN0YXRlLFxufSBmcm9tICcuL3JlbmRlcmVyJztcbmltcG9ydCB7IGNsYW1wLCBTcHJpbmcgfSBmcm9tICcuL3NwcmluZyc7XG5pbXBvcnQge1xuICBCYWxsQ29sb3IsXG4gIEJhbGxFbnRpdHksXG4gIEdhbWVIYW5kbGUsXG4gIEdhbWVTY3JlZW4sXG4gIEdhbWVTdGF0ZVNuYXBzaG90LFxuICBMZXZlbFBoYXNlLFxuICBNb3ZlLFxuICBQdXp6bGVTdGF0ZSxcbiAgVHViZUVuZCxcbn0gZnJvbSAnLi90eXBlcyc7XG5cbmludGVyZmFjZSBBcmNGbGlnaHQge1xuICBzdGFydFg6IG51bWJlcjtcbiAgc3RhcnRZOiBudW1iZXI7XG4gIGN0cmwxWDogbnVtYmVyO1xuICBjdHJsMVk6IG51bWJlcjtcbiAgY3RybDJYOiBudW1iZXI7XG4gIGN0cmwyWTogbnVtYmVyO1xuICBlbmRYOiBudW1iZXI7XG4gIGVuZFk6IG51bWJlcjtcbiAgcHJvZ3Jlc3M6IFNwcmluZztcbiAgZGVsYXk6IG51bWJlcjtcbiAga2luZDogJ2VudGVyJyB8ICdleGl0X3RvX2hhbmQnO1xuICBzcXVhc2hEb25lOiBib29sZWFuO1xufVxuXG5pbnRlcmZhY2UgQmFsbE1vdGlvbiB7XG4gIGlkOiBudW1iZXI7XG4gIHg6IFNwcmluZztcbiAgeTogU3ByaW5nO1xuICBzY2FsZVg6IFNwcmluZztcbiAgc2NhbGVZOiBTcHJpbmc7XG4gIGRlbGF5OiBudW1iZXI7XG4gIHBlbmRpbmdUYXJnZXRYOiBudW1iZXI7XG4gIHBlbmRpbmdUYXJnZXRZOiBudW1iZXI7XG4gIGZsaWdodDogQXJjRmxpZ2h0IHwgbnVsbDtcbiAgek9yZGVyOiBudW1iZXI7XG59XG5cbmludGVyZmFjZSBUdWJlTW90aW9uIHtcbiAgdG9wRGlwOiBTcHJpbmc7XG4gIGJvdHRvbURpcDogU3ByaW5nO1xuICB0b3BIb3ZlcjogU3ByaW5nO1xuICBib3R0b21Ib3ZlcjogU3ByaW5nO1xuICBsaXF1aWQ6IFNwcmluZztcbiAgbGlxdWlkQ29sb3I6IEJhbGxDb2xvcjtcbn1cblxuZXhwb3J0IGNsYXNzIFB1c2hUaHJvdWdoR2FtZSB7XG4gIHByaXZhdGUgY2FudmFzOiBIVE1MQ2FudmFzRWxlbWVudDtcbiAgcHJpdmF0ZSBjdHg6IENhbnZhc1JlbmRlcmluZ0NvbnRleHQyRDtcbiAgcHJpdmF0ZSByZW5kZXJlciA9IG5ldyBSZW5kZXJlcigpO1xuICBwcml2YXRlIGF1ZGlvOiBBbWJpZW50QXVkaW87XG5cbiAgcHJpdmF0ZSBsYXlvdXQ6IExheW91dE1ldHJpY3M7XG4gIHByaXZhdGUgcHV6emxlOiBQdXp6bGVTdGF0ZTtcbiAgcHJpdmF0ZSBoaXN0b3J5OiBNb3ZlW10gPSBbXTtcbiAgcHJpdmF0ZSBtb3ZlcyA9IDA7XG5cbiAgcHJpdmF0ZSBzY3JlZW46IEdhbWVTY3JlZW4gPSAndGl0bGUnO1xuICBwcml2YXRlIHBoYXNlOiBMZXZlbFBoYXNlID0gJ2RyYXdpbmcnO1xuICBwcml2YXRlIHBoYXNlVGltZSA9IDA7XG4gIHByaXZhdGUgdGltZSA9IDA7XG4gIHByaXZhdGUgcGF1c2VkID0gZmFsc2U7XG5cbiAgcHJpdmF0ZSBvdXRsaW5lUHJvZ3Jlc3MgPSAwO1xuICBwcml2YXRlIGZpbGxQcm9ncmVzcyA9IDA7XG4gIHByaXZhdGUgc2NlbmVBbHBoYSA9IDE7XG4gIHByaXZhdGUgY2VsZWJyYXRlUHJvZ3Jlc3MgPSAwO1xuXG4gIHByaXZhdGUgYmFsbE1vdGlvbnMgPSBuZXcgTWFwPG51bWJlciwgQmFsbE1vdGlvbj4oKTtcbiAgcHJpdmF0ZSB0dWJlTW90aW9uczogVHViZU1vdGlvbltdID0gW107XG4gIHByaXZhdGUgcmlwcGxlczogTW91dGhSaXBwbGVbXSA9IFtdO1xuXG4gIHByaXZhdGUgdW5kb0hvdmVyID0gbmV3IFNwcmluZygwLCAyMjAsIDI2KTtcbiAgcHJpdmF0ZSB1bmRvUHJlc3MgPSBuZXcgU3ByaW5nKDAsIDI2MCwgMjIpO1xuICBwcml2YXRlIHJlc3RhcnRIb3ZlciA9IG5ldyBTcHJpbmcoMCwgMjIwLCAyNik7XG4gIHByaXZhdGUgcmVzdGFydFByZXNzID0gbmV3IFNwcmluZygwLCAyNjAsIDIyKTtcbiAgcHJpdmF0ZSBtdXRlSG92ZXIgPSBuZXcgU3ByaW5nKDAsIDIyMCwgMjYpO1xuICBwcml2YXRlIG11dGVQcmVzcyA9IG5ldyBTcHJpbmcoMCwgMjYwLCAyMik7XG4gIHByaXZhdGUgdGltZXJIb3ZlciA9IG5ldyBTcHJpbmcoMCwgMjIwLCAyNik7XG4gIHByaXZhdGUgdGltZXJQcmVzcyA9IG5ldyBTcHJpbmcoMCwgMjYwLCAyMik7XG5cbiAgcHJpdmF0ZSBtdXRlZDogYm9vbGVhbjtcbiAgcHJpdmF0ZSB0aW1lck1vZGU6IGJvb2xlYW47XG4gIHByaXZhdGUgdGltZXJEdXJhdGlvbiA9IDQzO1xuICBwcml2YXRlIHRpbWVyUmVtYWluaW5nID0gNDM7XG4gIHByaXZhdGUgdGltZXJFeHBpcmVkID0gZmFsc2U7XG4gIHByaXZhdGUgdGltZXJFeHBpcmVkUHVsc2UgPSAwO1xuXG4gIHByaXZhdGUgdHV0b3JpYWxEaXNtaXNzZWQgPSBmYWxzZTtcbiAgcHJpdmF0ZSB0dXRvcmlhbEFscGhhID0gbmV3IFNwcmluZygwLCA5MCwgMTgpO1xuICBwcml2YXRlIHR1dG9yaWFsUGhhc2UgPSAwO1xuXG4gIHByaXZhdGUgcXVldWVkTW92ZTogTW92ZSB8IG51bGwgPSBudWxsO1xuICBwcml2YXRlIGlucHV0Q29vbGRvd24gPSAwO1xuXG4gIC8vIE9wdGlvbmFsIGhhcmR3YXJlIGdhbWVwYWQgc3RhdGVcbiAgcHJpdmF0ZSBnYW1lcGFkRm9jdXNUdWJlID0gLTE7XG4gIHByaXZhdGUgcHJldkdhbWVwYWRCdXR0b25zOiBib29sZWFuW10gPSBbXTtcblxuICBwcml2YXRlIGRwciA9IDE7XG4gIHByaXZhdGUgdmlld1cgPSAzOTA7XG4gIHByaXZhdGUgdmlld0ggPSA4NDQ7XG5cbiAgY29uc3RydWN0b3IoY2FudmFzOiBIVE1MQ2FudmFzRWxlbWVudCkge1xuICAgIHRoaXMuY2FudmFzID0gY2FudmFzO1xuICAgIGNvbnN0IGN0eCA9IGNhbnZhcy5nZXRDb250ZXh0KCcyZCcpO1xuICAgIGlmICghY3R4KSB0aHJvdyBuZXcgRXJyb3IoJzJEIGNhbnZhcyBjb250ZXh0IHVuYXZhaWxhYmxlJyk7XG4gICAgdGhpcy5jdHggPSBjdHg7XG5cbiAgICB0aGlzLm11dGVkID0gcmVhZE11dGVkU3luYygpO1xuICAgIHRoaXMudGltZXJNb2RlID0gcmVhZFRpbWVyTW9kZVN5bmMoKTtcbiAgICB0aGlzLmF1ZGlvID0gbmV3IEFtYmllbnRBdWRpbyh0aGlzLm11dGVkKTtcblxuICAgIHRoaXMucHV6emxlID0gZ2VuZXJhdGVMZXZlbCgxKTtcbiAgICB0aGlzLmxheW91dCA9IGNvbXB1dGVMYXlvdXQodGhpcy52aWV3VywgdGhpcy52aWV3SCwgdGhpcy5wdXp6bGUudHViZUNvdW50KTtcbiAgICB0aGlzLnJlc2l6ZSgpO1xuICAgIHRoaXMuaW5pdExldmVsVmlzdWFscyh0cnVlKTtcbiAgICB0aGlzLmJpbmRFdmVudHMoKTtcblxuICAgIC8vIEh5ZHJhdGUgc2F2ZWQgbGV2ZWwgJiBzZXR0aW5ncyBhc3luY2hyb25vdXNseSB3aXRob3V0IGJsb2NraW5nIGluaXRpYWwgYm9vdFxuICAgIHZvaWQgbG9hZFNhdmVkTGV2ZWwoKS50aGVuKChzYXZlZCkgPT4ge1xuICAgICAgaWYgKHNhdmVkICYmIHNhdmVkID4gMSAmJiB0aGlzLnB1enpsZS5sZXZlbCA9PT0gMSAmJiB0aGlzLm1vdmVzID09PSAwKSB7XG4gICAgICAgIHRoaXMubG9hZExldmVsKHNhdmVkLCBmYWxzZSk7XG4gICAgICB9XG4gICAgfSk7XG4gICAgdm9pZCBsb2FkTXV0ZWRTZXR0aW5nKCkudGhlbigoc2F2ZWRNdXRlZCkgPT4ge1xuICAgICAgaWYgKHNhdmVkTXV0ZWQgIT09IG51bGwgJiYgc2F2ZWRNdXRlZCAhPT0gdGhpcy5tdXRlZCkge1xuICAgICAgICB0aGlzLm11dGVkID0gc2F2ZWRNdXRlZDtcbiAgICAgICAgdGhpcy5hdWRpby5zZXRNdXRlZCh0aGlzLm11dGVkKTtcbiAgICAgIH1cbiAgICB9KTtcbiAgICB2b2lkIGxvYWRUaW1lck1vZGVTZXR0aW5nKCkudGhlbigoc2F2ZWRUaW1lcikgPT4ge1xuICAgICAgaWYgKHNhdmVkVGltZXIgIT09IG51bGwgJiYgc2F2ZWRUaW1lciAhPT0gdGhpcy50aW1lck1vZGUpIHtcbiAgICAgICAgdGhpcy50aW1lck1vZGUgPSBzYXZlZFRpbWVyO1xuICAgICAgICB0aGlzLnJlc2V0TGV2ZWxUaW1lcigpO1xuICAgICAgfVxuICAgIH0pO1xuICB9XG5cbiAgcHJpdmF0ZSBiaW5kRXZlbnRzKCk6IHZvaWQge1xuICAgIHdpbmRvdy5hZGRFdmVudExpc3RlbmVyKCdyZXNpemUnLCB0aGlzLmhhbmRsZVJlc2l6ZSk7XG4gICAgd2luZG93LmFkZEV2ZW50TGlzdGVuZXIoJ29yaWVudGF0aW9uY2hhbmdlJywgdGhpcy5oYW5kbGVSZXNpemUpO1xuICAgIHdpbmRvdy52aXN1YWxWaWV3cG9ydD8uYWRkRXZlbnRMaXN0ZW5lcigncmVzaXplJywgdGhpcy5oYW5kbGVSZXNpemUpO1xuICAgIHRoaXMuY2FudmFzLmFkZEV2ZW50TGlzdGVuZXIoJ3BvaW50ZXJkb3duJywgdGhpcy5oYW5kbGVQb2ludGVyRG93bik7XG4gICAgdGhpcy5jYW52YXMuYWRkRXZlbnRMaXN0ZW5lcigncG9pbnRlcm1vdmUnLCB0aGlzLmhhbmRsZVBvaW50ZXJNb3ZlKTtcbiAgICB0aGlzLmNhbnZhcy5hZGRFdmVudExpc3RlbmVyKCdwb2ludGVybGVhdmUnLCB0aGlzLmhhbmRsZVBvaW50ZXJMZWF2ZSk7XG4gICAgdGhpcy5jYW52YXMuYWRkRXZlbnRMaXN0ZW5lcignY29udGV4dG1lbnUnLCB0aGlzLmhhbmRsZUNvbnRleHRNZW51KTtcbiAgICB3aW5kb3cuYWRkRXZlbnRMaXN0ZW5lcigna2V5ZG93bicsIHRoaXMuaGFuZGxlS2V5RG93bik7XG4gIH1cblxuICBkZXN0cm95KCk6IHZvaWQge1xuICAgIHdpbmRvdy5yZW1vdmVFdmVudExpc3RlbmVyKCdyZXNpemUnLCB0aGlzLmhhbmRsZVJlc2l6ZSk7XG4gICAgd2luZG93LnJlbW92ZUV2ZW50TGlzdGVuZXIoJ29yaWVudGF0aW9uY2hhbmdlJywgdGhpcy5oYW5kbGVSZXNpemUpO1xuICAgIHdpbmRvdy52aXN1YWxWaWV3cG9ydD8ucmVtb3ZlRXZlbnRMaXN0ZW5lcigncmVzaXplJywgdGhpcy5oYW5kbGVSZXNpemUpO1xuICAgIHRoaXMuY2FudmFzLnJlbW92ZUV2ZW50TGlzdGVuZXIoJ3BvaW50ZXJkb3duJywgdGhpcy5oYW5kbGVQb2ludGVyRG93bik7XG4gICAgdGhpcy5jYW52YXMucmVtb3ZlRXZlbnRMaXN0ZW5lcigncG9pbnRlcm1vdmUnLCB0aGlzLmhhbmRsZVBvaW50ZXJNb3ZlKTtcbiAgICB0aGlzLmNhbnZhcy5yZW1vdmVFdmVudExpc3RlbmVyKCdwb2ludGVybGVhdmUnLCB0aGlzLmhhbmRsZVBvaW50ZXJMZWF2ZSk7XG4gICAgdGhpcy5jYW52YXMucmVtb3ZlRXZlbnRMaXN0ZW5lcignY29udGV4dG1lbnUnLCB0aGlzLmhhbmRsZUNvbnRleHRNZW51KTtcbiAgICB3aW5kb3cucmVtb3ZlRXZlbnRMaXN0ZW5lcigna2V5ZG93bicsIHRoaXMuaGFuZGxlS2V5RG93bik7XG4gICAgdGhpcy5hdWRpby5kZXN0cm95KCk7XG4gIH1cblxuICBwcml2YXRlIGhhbmRsZUNvbnRleHRNZW51ID0gKGU6IEV2ZW50KTogdm9pZCA9PiB7XG4gICAgZS5wcmV2ZW50RGVmYXVsdCgpO1xuICB9O1xuXG4gIHByaXZhdGUgaGFuZGxlUmVzaXplID0gKCk6IHZvaWQgPT4ge1xuICAgIHRoaXMucmVzaXplKCk7XG4gIH07XG5cbiAgcmVzaXplKCk6IHZvaWQge1xuICAgIGNvbnN0IHJlY3QgPSB0aGlzLmNhbnZhcy5nZXRCb3VuZGluZ0NsaWVudFJlY3QoKTtcbiAgICBjb25zdCB2cFcgPSB3aW5kb3cudmlzdWFsVmlld3BvcnQ/LndpZHRoIHx8IHdpbmRvdy5pbm5lcldpZHRoIHx8IDM5MDtcbiAgICBjb25zdCB2cEggPSB3aW5kb3cudmlzdWFsVmlld3BvcnQ/LmhlaWdodCB8fCB3aW5kb3cuaW5uZXJIZWlnaHQgfHwgODQ0O1xuICAgIHRoaXMudmlld1cgPSBNYXRoLm1heCgyNDAsIHJlY3Qud2lkdGggfHwgdnBXKTtcbiAgICB0aGlzLnZpZXdIID0gTWF0aC5tYXgoMjgwLCByZWN0LmhlaWdodCB8fCB2cEgpO1xuICAgIHRoaXMuZHByID0gTWF0aC5taW4od2luZG93LmRldmljZVBpeGVsUmF0aW8gfHwgMSwgMik7XG5cbiAgICBjb25zdCB0YXJnZXRXID0gTWF0aC5yb3VuZCh0aGlzLnZpZXdXICogdGhpcy5kcHIpO1xuICAgIGNvbnN0IHRhcmdldEggPSBNYXRoLnJvdW5kKHRoaXMudmlld0ggKiB0aGlzLmRwcik7XG4gICAgaWYgKHRoaXMuY2FudmFzLndpZHRoICE9PSB0YXJnZXRXIHx8IHRoaXMuY2FudmFzLmhlaWdodCAhPT0gdGFyZ2V0SCkge1xuICAgICAgdGhpcy5jYW52YXMud2lkdGggPSB0YXJnZXRXO1xuICAgICAgdGhpcy5jYW52YXMuaGVpZ2h0ID0gdGFyZ2V0SDtcbiAgICB9XG5cbiAgICB0aGlzLmxheW91dCA9IGNvbXB1dGVMYXlvdXQodGhpcy52aWV3VywgdGhpcy52aWV3SCwgdGhpcy5wdXp6bGUudHViZUNvdW50KTtcbiAgICB0aGlzLnN5bmNCYWxsVGFyZ2V0c1RvTGF5b3V0KHRydWUpO1xuICB9XG5cbiAgcHJpdmF0ZSBnZXRSZWxheGVkRHVyYXRpb24obGV2ZWw6IG51bWJlcik6IG51bWJlciB7XG4gICAgY29uc3QgeyBzaHVmZmxlUHVzaGVzIH0gPSBnZXRMZXZlbFBhcmFtcyhsZXZlbCk7XG4gICAgcmV0dXJuIDI1ICsgc2h1ZmZsZVB1c2hlcyAqIDY7XG4gIH1cblxuICBwcml2YXRlIHJlc2V0TGV2ZWxUaW1lcigpOiB2b2lkIHtcbiAgICB0aGlzLnRpbWVyRHVyYXRpb24gPSB0aGlzLmdldFJlbGF4ZWREdXJhdGlvbih0aGlzLnB1enpsZS5sZXZlbCk7XG4gICAgdGhpcy50aW1lclJlbWFpbmluZyA9IHRoaXMudGltZXJEdXJhdGlvbjtcbiAgICB0aGlzLnRpbWVyRXhwaXJlZCA9IGZhbHNlO1xuICAgIHRoaXMudGltZXJFeHBpcmVkUHVsc2UgPSAwO1xuICB9XG5cbiAgc3RhcnQoKTogdm9pZCB7XG4gICAgdGhpcy5hdWRpby5zdGFydE9uR2VzdHVyZSgpO1xuICAgIGlmICh0aGlzLnNjcmVlbiAhPT0gJ3RpdGxlJykgcmV0dXJuO1xuICAgIHRoaXMuc2NyZWVuID0gJ3BsYXlpbmcnO1xuICAgIHRyaWdnZXJIYXB0aWMoOCk7XG4gICAgdGhpcy5pbml0TGV2ZWxWaXN1YWxzKHRydWUpO1xuICB9XG5cbiAgdG9nZ2xlTXV0ZSgpOiBib29sZWFuIHtcbiAgICB0aGlzLm11dGVkID0gIXRoaXMubXV0ZWQ7XG4gICAgdGhpcy5tdXRlUHJlc3MuaW1wdWxzZSg0LjUpO1xuICAgIHRyaWdnZXJIYXB0aWMoNik7XG4gICAgaWYgKCF0aGlzLm11dGVkICYmIHRoaXMuc2NyZWVuID09PSAncGxheWluZycgJiYgIXRoaXMuYXVkaW8uaXNTdGFydGVkKCkpIHtcbiAgICAgIHRoaXMuYXVkaW8uc3RhcnRPbkdlc3R1cmUoKTtcbiAgICB9XG4gICAgdGhpcy5hdWRpby5zZXRNdXRlZCh0aGlzLm11dGVkKTtcbiAgICBzYXZlTXV0ZWRTZXR0aW5nKHRoaXMubXV0ZWQpO1xuICAgIHJldHVybiB0aGlzLm11dGVkO1xuICB9XG5cbiAgdG9nZ2xlVGltZXJNb2RlKCk6IGJvb2xlYW4ge1xuICAgIHRoaXMudGltZXJNb2RlID0gIXRoaXMudGltZXJNb2RlO1xuICAgIHRoaXMudGltZXJQcmVzcy5pbXB1bHNlKDQuNSk7XG4gICAgdHJpZ2dlckhhcHRpYyg2KTtcbiAgICB0aGlzLnJlc2V0TGV2ZWxUaW1lcigpO1xuICAgIHNhdmVUaW1lck1vZGVTZXR0aW5nKHRoaXMudGltZXJNb2RlKTtcbiAgICByZXR1cm4gdGhpcy50aW1lck1vZGU7XG4gIH1cblxuICBwcml2YXRlIGluaXRMZXZlbFZpc3VhbHMoZHJhd0luOiBib29sZWFuKTogdm9pZCB7XG4gICAgdGhpcy5sYXlvdXQgPSBjb21wdXRlTGF5b3V0KHRoaXMudmlld1csIHRoaXMudmlld0gsIHRoaXMucHV6emxlLnR1YmVDb3VudCk7XG4gICAgdGhpcy5yZXNldExldmVsVGltZXIoKTtcbiAgICB0aGlzLmJhbGxNb3Rpb25zLmNsZWFyKCk7XG4gICAgdGhpcy5yaXBwbGVzID0gW107XG4gICAgdGhpcy5xdWV1ZWRNb3ZlID0gbnVsbDtcbiAgICB0aGlzLmlucHV0Q29vbGRvd24gPSAwO1xuXG4gICAgLy8gQ3JlYXRlIHR1YmUgc3ByaW5nc1xuICAgIHRoaXMudHViZU1vdGlvbnMgPSBbXTtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHRoaXMucHV6emxlLnR1YmVDb3VudDsgaSsrKSB7XG4gICAgICBjb25zdCBzb2x2ZWQgPSBpc1R1YmVTb2x2ZWQodGhpcy5wdXp6bGUudHViZXNbaV0pO1xuICAgICAgY29uc3QgY29sQ29sb3IgPSB0aGlzLnB1enpsZS50dWJlc1tpXVswXT8uY29sb3IgPz8gJ2FtYmVyJztcbiAgICAgIHRoaXMudHViZU1vdGlvbnMucHVzaCh7XG4gICAgICAgIHRvcERpcDogbmV3IFNwcmluZygwLCAyNjAsIDIwKSxcbiAgICAgICAgYm90dG9tRGlwOiBuZXcgU3ByaW5nKDAsIDI2MCwgMjApLFxuICAgICAgICB0b3BIb3ZlcjogbmV3IFNwcmluZygwLCAyMTAsIDI2KSxcbiAgICAgICAgYm90dG9tSG92ZXI6IG5ldyBTcHJpbmcoMCwgMjEwLCAyNiksXG4gICAgICAgIGxpcXVpZDogbmV3IFNwcmluZyhzb2x2ZWQgPyAxIDogMCwgMzIsIDExLjUpLFxuICAgICAgICBsaXF1aWRDb2xvcjogY29sQ29sb3IsXG4gICAgICB9KTtcbiAgICB9XG5cbiAgICAvLyBDcmVhdGUgYmFsbCBzcHJpbmdzIGF0IHRoZWlyIHJlc3RpbmcgcG9zaXRpb25zXG4gICAgZm9yIChsZXQgdCA9IDA7IHQgPCB0aGlzLnB1enpsZS50dWJlcy5sZW5ndGg7IHQrKykge1xuICAgICAgY29uc3QgdHViZUxheW91dCA9IHRoaXMubGF5b3V0LnR1YmVzW3RdO1xuICAgICAgZm9yIChsZXQgcyA9IDA7IHMgPCB0aGlzLnB1enpsZS50dWJlc1t0XS5sZW5ndGg7IHMrKykge1xuICAgICAgICBjb25zdCBlbnRpdHkgPSB0aGlzLnB1enpsZS50dWJlc1t0XVtzXTtcbiAgICAgICAgY29uc3QgYnggPSB0dWJlTGF5b3V0LmN4O1xuICAgICAgICBjb25zdCBieSA9IHR1YmVMYXlvdXQuc2xvdFlbc107XG4gICAgICAgIHRoaXMuYmFsbE1vdGlvbnMuc2V0KGVudGl0eS5pZCwge1xuICAgICAgICAgIGlkOiBlbnRpdHkuaWQsXG4gICAgICAgICAgeDogbmV3IFNwcmluZyhieCwgMTUwLCAyMiksXG4gICAgICAgICAgeTogbmV3IFNwcmluZyhieSwgMTUwLCAyMiksXG4gICAgICAgICAgc2NhbGVYOiBuZXcgU3ByaW5nKDEsIDIyMCwgMjIpLFxuICAgICAgICAgIHNjYWxlWTogbmV3IFNwcmluZygxLCAyMjAsIDIyKSxcbiAgICAgICAgICBkZWxheTogMCxcbiAgICAgICAgICBwZW5kaW5nVGFyZ2V0WDogYngsXG4gICAgICAgICAgcGVuZGluZ1RhcmdldFk6IGJ5LFxuICAgICAgICAgIGZsaWdodDogbnVsbCxcbiAgICAgICAgICB6T3JkZXI6IDAsXG4gICAgICAgIH0pO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIEhlbGQgYmFsbCBhdCBoYW5kIGNyYWRsZVxuICAgIGNvbnN0IGhlbGQgPSB0aGlzLnB1enpsZS5oZWxkO1xuICAgIHRoaXMuYmFsbE1vdGlvbnMuc2V0KGhlbGQuaWQsIHtcbiAgICAgIGlkOiBoZWxkLmlkLFxuICAgICAgeDogbmV3IFNwcmluZyh0aGlzLmxheW91dC5oYW5kWCwgMTQwLCAyMSksXG4gICAgICB5OiBuZXcgU3ByaW5nKHRoaXMubGF5b3V0LmhhbmRZLCAxNDAsIDIxKSxcbiAgICAgIHNjYWxlWDogbmV3IFNwcmluZygxLCAyMjAsIDIyKSxcbiAgICAgIHNjYWxlWTogbmV3IFNwcmluZygxLCAyMjAsIDIyKSxcbiAgICAgIGRlbGF5OiAwLFxuICAgICAgcGVuZGluZ1RhcmdldFg6IHRoaXMubGF5b3V0LmhhbmRYLFxuICAgICAgcGVuZGluZ1RhcmdldFk6IHRoaXMubGF5b3V0LmhhbmRZLFxuICAgICAgZmxpZ2h0OiBudWxsLFxuICAgICAgek9yZGVyOiAxLFxuICAgIH0pO1xuXG4gICAgaWYgKGRyYXdJbikge1xuICAgICAgdGhpcy5waGFzZSA9ICdkcmF3aW5nJztcbiAgICAgIHRoaXMucGhhc2VUaW1lID0gMDtcbiAgICAgIHRoaXMub3V0bGluZVByb2dyZXNzID0gMDtcbiAgICAgIHRoaXMuZmlsbFByb2dyZXNzID0gMDtcbiAgICAgIHRoaXMuc2NlbmVBbHBoYSA9IDE7XG4gICAgICB0aGlzLmNlbGVicmF0ZVByb2dyZXNzID0gMDtcbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5waGFzZSA9ICdwbGF5aW5nJztcbiAgICAgIHRoaXMucGhhc2VUaW1lID0gMDtcbiAgICAgIHRoaXMub3V0bGluZVByb2dyZXNzID0gMTtcbiAgICAgIHRoaXMuZmlsbFByb2dyZXNzID0gMTtcbiAgICAgIHRoaXMuc2NlbmVBbHBoYSA9IDE7XG4gICAgICB0aGlzLmNlbGVicmF0ZVByb2dyZXNzID0gMDtcbiAgICB9XG5cbiAgICAvLyBMZXZlbCAxIHR1dG9yaWFsIGhhbmRcbiAgICBpZiAodGhpcy5wdXp6bGUubGV2ZWwgPT09IDEgJiYgIXRoaXMudHV0b3JpYWxEaXNtaXNzZWQpIHtcbiAgICAgIHRoaXMudHV0b3JpYWxQaGFzZSA9IDA7XG4gICAgICB0aGlzLnR1dG9yaWFsQWxwaGEuc25hcCgwKTtcbiAgICAgIHRoaXMudHV0b3JpYWxBbHBoYS50YXJnZXQgPSAxO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLnR1dG9yaWFsQWxwaGEudGFyZ2V0ID0gMDtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHN5bmNCYWxsVGFyZ2V0c1RvTGF5b3V0KHNuYXA6IGJvb2xlYW4pOiB2b2lkIHtcbiAgICBmb3IgKGxldCB0ID0gMDsgdCA8IHRoaXMucHV6emxlLnR1YmVzLmxlbmd0aDsgdCsrKSB7XG4gICAgICBjb25zdCB0dWJlTGF5b3V0ID0gdGhpcy5sYXlvdXQudHViZXNbdF07XG4gICAgICBmb3IgKGxldCBzID0gMDsgcyA8IHRoaXMucHV6emxlLnR1YmVzW3RdLmxlbmd0aDsgcysrKSB7XG4gICAgICAgIGNvbnN0IGVudGl0eSA9IHRoaXMucHV6emxlLnR1YmVzW3RdW3NdO1xuICAgICAgICBjb25zdCBtID0gdGhpcy5iYWxsTW90aW9ucy5nZXQoZW50aXR5LmlkKTtcbiAgICAgICAgaWYgKCFtKSBjb250aW51ZTtcbiAgICAgICAgY29uc3QgYnggPSB0dWJlTGF5b3V0LmN4O1xuICAgICAgICBjb25zdCBieSA9IHR1YmVMYXlvdXQuc2xvdFlbc107XG4gICAgICAgIG0ucGVuZGluZ1RhcmdldFggPSBieDtcbiAgICAgICAgbS5wZW5kaW5nVGFyZ2V0WSA9IGJ5O1xuICAgICAgICBpZiAoc25hcCAmJiAhbS5mbGlnaHQpIHtcbiAgICAgICAgICBtLnguc25hcChieCk7XG4gICAgICAgICAgbS55LnNuYXAoYnkpO1xuICAgICAgICB9IGVsc2UgaWYgKCFtLmZsaWdodCAmJiBtLmRlbGF5IDw9IDApIHtcbiAgICAgICAgICBtLngudGFyZ2V0ID0gYng7XG4gICAgICAgICAgbS55LnRhcmdldCA9IGJ5O1xuICAgICAgICB9XG4gICAgICB9XG4gICAgfVxuXG4gICAgY29uc3QgaGVsZE0gPSB0aGlzLmJhbGxNb3Rpb25zLmdldCh0aGlzLnB1enpsZS5oZWxkLmlkKTtcbiAgICBpZiAoaGVsZE0pIHtcbiAgICAgIGhlbGRNLnBlbmRpbmdUYXJnZXRYID0gdGhpcy5sYXlvdXQuaGFuZFg7XG4gICAgICBoZWxkTS5wZW5kaW5nVGFyZ2V0WSA9IHRoaXMubGF5b3V0LmhhbmRZO1xuICAgICAgaWYgKHNuYXAgJiYgIWhlbGRNLmZsaWdodCkge1xuICAgICAgICBoZWxkTS54LnNuYXAodGhpcy5sYXlvdXQuaGFuZFgpO1xuICAgICAgICBoZWxkTS55LnNuYXAodGhpcy5sYXlvdXQuaGFuZFkpO1xuICAgICAgfSBlbHNlIGlmICghaGVsZE0uZmxpZ2h0ICYmIGhlbGRNLmRlbGF5IDw9IDApIHtcbiAgICAgICAgaGVsZE0ueC50YXJnZXQgPSB0aGlzLmxheW91dC5oYW5kWDtcbiAgICAgICAgaGVsZE0ueS50YXJnZXQgPSB0aGlzLmxheW91dC5oYW5kWTtcbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICBsb2FkTGV2ZWwobGV2ZWw6IG51bWJlciwgcGVyc2lzdCA9IHRydWUpOiB2b2lkIHtcbiAgICBjb25zdCBzYWZlTGV2ZWwgPSBNYXRoLm1heCgxLCBNYXRoLmZsb29yKGxldmVsKSk7XG4gICAgdGhpcy5wdXp6bGUgPSBnZW5lcmF0ZUxldmVsKHNhZmVMZXZlbCk7XG4gICAgdGhpcy5oaXN0b3J5ID0gW107XG4gICAgdGhpcy5tb3ZlcyA9IDA7XG4gICAgaWYgKHNhZmVMZXZlbCA+IDEpIHtcbiAgICAgIHRoaXMudHV0b3JpYWxEaXNtaXNzZWQgPSB0cnVlO1xuICAgIH1cbiAgICB0aGlzLmluaXRMZXZlbFZpc3VhbHModHJ1ZSk7XG4gICAgaWYgKHBlcnNpc3QpIHtcbiAgICAgIHNhdmVMZXZlbChzYWZlTGV2ZWwpO1xuICAgIH1cbiAgfVxuXG4gIHJlc3RhcnQoKTogdm9pZCB7XG4gICAgaWYgKHRoaXMucGhhc2UgPT09ICdjZWxlYnJhdGluZycgfHwgdGhpcy5waGFzZSA9PT0gJ2ZhZGluZ19vdXQnKSByZXR1cm47XG4gICAgdGhpcy5yZXN0YXJ0UHJlc3MuaW1wdWxzZSg0LjUpO1xuICAgIHRyaWdnZXJIYXB0aWMoOCk7XG4gICAgdGhpcy5wdXp6bGUgPSBidWlsZEVudGl0aWVzRnJvbVNuYXBzaG90KFxuICAgICAgdGhpcy5wdXp6bGUubGV2ZWwsXG4gICAgICB0aGlzLnB1enpsZS5pbml0aWFsVHViZXMsXG4gICAgICB0aGlzLnB1enpsZS5pbml0aWFsSGVsZCxcbiAgICAgIHRoaXMucHV6emxlLnNvbHV0aW9uSGludFxuICAgICk7XG4gICAgdGhpcy5oaXN0b3J5ID0gW107XG4gICAgdGhpcy5tb3ZlcyA9IDA7XG4gICAgdGhpcy5pbml0TGV2ZWxWaXN1YWxzKHRydWUpO1xuICB9XG5cbiAgdW5kbygpOiBib29sZWFuIHtcbiAgICBpZiAodGhpcy5waGFzZSAhPT0gJ3BsYXlpbmcnICYmIHRoaXMucGhhc2UgIT09ICdkcmF3aW5nJykgcmV0dXJuIGZhbHNlO1xuICAgIGlmICh0aGlzLmhpc3RvcnkubGVuZ3RoID09PSAwKSByZXR1cm4gZmFsc2U7XG4gICAgaWYgKHRoaXMuaW5wdXRDb29sZG93biA+IDApIHJldHVybiBmYWxzZTtcblxuICAgIGNvbnN0IGxhc3RNb3ZlID0gdGhpcy5oaXN0b3J5LnBvcCgpITtcbiAgICB0aGlzLnVuZG9QcmVzcy5pbXB1bHNlKDQuNSk7XG4gICAgcmV0dXJuIHRoaXMuZXhlY3V0ZVB1c2gobGFzdE1vdmUudHViZUluZGV4LCBvcHBvc2l0ZUVuZChsYXN0TW92ZS5lbmQpLCB0cnVlKTtcbiAgfVxuXG4gIHB1c2godHViZUluZGV4OiBudW1iZXIsIGVuZDogVHViZUVuZCk6IGJvb2xlYW4ge1xuICAgIGlmICh0dWJlSW5kZXggPCAwIHx8IHR1YmVJbmRleCA+PSB0aGlzLnB1enpsZS50dWJlQ291bnQpIHJldHVybiBmYWxzZTtcbiAgICBpZiAodGhpcy5waGFzZSA9PT0gJ2NlbGVicmF0aW5nJyB8fCB0aGlzLnBoYXNlID09PSAnZmFkaW5nX291dCcpIHJldHVybiBmYWxzZTtcblxuICAgIC8vIEFsbG93IGltbWVkaWF0ZSBwbGF5IG9uY2Ugb3V0bGluZXMgaGF2ZSBtb3N0bHkgZmlsbGVkIGluXG4gICAgaWYgKHRoaXMucGhhc2UgPT09ICdkcmF3aW5nJykge1xuICAgICAgaWYgKHRoaXMuZmlsbFByb2dyZXNzIDwgMC4zNSkgcmV0dXJuIGZhbHNlO1xuICAgICAgdGhpcy5waGFzZSA9ICdwbGF5aW5nJztcbiAgICAgIHRoaXMub3V0bGluZVByb2dyZXNzID0gMTtcbiAgICAgIHRoaXMuZmlsbFByb2dyZXNzID0gMTtcbiAgICB9XG5cbiAgICBpZiAodGhpcy5pbnB1dENvb2xkb3duID4gMCkge1xuICAgICAgdGhpcy5xdWV1ZWRNb3ZlID0geyB0dWJlSW5kZXgsIGVuZCB9O1xuICAgICAgcmV0dXJuIHRydWU7XG4gICAgfVxuXG4gICAgcmV0dXJuIHRoaXMuZXhlY3V0ZVB1c2godHViZUluZGV4LCBlbmQsIGZhbHNlKTtcbiAgfVxuXG4gIHByaXZhdGUgZXhlY3V0ZVB1c2godHViZUluZGV4OiBudW1iZXIsIGVuZDogVHViZUVuZCwgaXNVbmRvOiBib29sZWFuKTogYm9vbGVhbiB7XG4gICAgY29uc3QgdHViZSA9IHRoaXMucHV6emxlLnR1YmVzW3R1YmVJbmRleF07XG4gICAgY29uc3QgdHViZUxheW91dCA9IHRoaXMubGF5b3V0LnR1YmVzW3R1YmVJbmRleF07XG4gICAgY29uc3QgdHViZU1vdGlvbiA9IHRoaXMudHViZU1vdGlvbnNbdHViZUluZGV4XTtcbiAgICBpZiAoIXR1YmUgfHwgIXR1YmVMYXlvdXQgfHwgIXR1YmVNb3Rpb24pIHJldHVybiBmYWxzZTtcblxuICAgIC8vIERpc21pc3MgTGV2ZWwgMSB0dXRvcmlhbCBoYW5kIGFmdGVyIGZpcnN0IG1vdmVcbiAgICBpZiAodGhpcy5wdXp6bGUubGV2ZWwgPT09IDEgJiYgIXRoaXMudHV0b3JpYWxEaXNtaXNzZWQpIHtcbiAgICAgIHRoaXMudHV0b3JpYWxEaXNtaXNzZWQgPSB0cnVlO1xuICAgICAgdGhpcy50dXRvcmlhbEFscGhhLnRhcmdldCA9IDA7XG4gICAgfVxuXG4gICAgaWYgKCFpc1VuZG8pIHtcbiAgICAgIHRoaXMuaGlzdG9yeS5wdXNoKHsgdHViZUluZGV4LCBlbmQgfSk7XG4gICAgICB0aGlzLm1vdmVzICs9IDE7XG4gICAgfSBlbHNlIHtcbiAgICAgIHRoaXMubW92ZXMgPSBNYXRoLm1heCgwLCB0aGlzLm1vdmVzIC0gMSk7XG4gICAgfVxuXG4gICAgdGhpcy5pbnB1dENvb2xkb3duID0gMC4yO1xuICAgIHRyaWdnZXJIYXB0aWMoMTApO1xuXG4gICAgLy8gMS4gU29mdC1idXR0b24gZGlwIG9uIHRhcHBlZCBtb3V0aCArIGhhaXJsaW5lIHJpcHBsZVxuICAgIGlmIChlbmQgPT09ICd0b3AnKSB7XG4gICAgICB0dWJlTW90aW9uLnRvcERpcC5pbXB1bHNlKDE0NSk7XG4gICAgfSBlbHNlIHtcbiAgICAgIHR1YmVNb3Rpb24uYm90dG9tRGlwLmltcHVsc2UoMTQ1KTtcbiAgICB9XG4gICAgdGhpcy5yaXBwbGVzLnB1c2goeyB0dWJlSW5kZXgsIGVuZCwgcHJvZ3Jlc3M6IDAgfSk7XG5cbiAgICAvLyAyLiBVcGRhdGUgbG9naWNhbCB0dWJlIHN0YXRlXG4gICAgY29uc3QgZW50ZXJpbmdCYWxsOiBCYWxsRW50aXR5ID0gdGhpcy5wdXp6bGUuaGVsZDtcbiAgICBsZXQgZXhpdGluZ0JhbGw6IEJhbGxFbnRpdHk7XG5cbiAgICBpZiAoZW5kID09PSAndG9wJykge1xuICAgICAgZXhpdGluZ0JhbGwgPSB0dWJlW0JBTExTX1BFUl9UVUJFIC0gMV07XG4gICAgICBmb3IgKGxldCBpID0gQkFMTFNfUEVSX1RVQkUgLSAxOyBpID4gMDsgaS0tKSB7XG4gICAgICAgIHR1YmVbaV0gPSB0dWJlW2kgLSAxXTtcbiAgICAgICAgdHViZVtpXS5zbG90SW5kZXggPSBpO1xuICAgICAgfVxuICAgICAgdHViZVswXSA9IGVudGVyaW5nQmFsbDtcbiAgICAgIGVudGVyaW5nQmFsbC50dWJlSW5kZXggPSB0dWJlSW5kZXg7XG4gICAgICBlbnRlcmluZ0JhbGwuc2xvdEluZGV4ID0gMDtcbiAgICB9IGVsc2Uge1xuICAgICAgZXhpdGluZ0JhbGwgPSB0dWJlWzBdO1xuICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPCBCQUxMU19QRVJfVFVCRSAtIDE7IGkrKykge1xuICAgICAgICB0dWJlW2ldID0gdHViZVtpICsgMV07XG4gICAgICAgIHR1YmVbaV0uc2xvdEluZGV4ID0gaTtcbiAgICAgIH1cbiAgICAgIHR1YmVbQkFMTFNfUEVSX1RVQkUgLSAxXSA9IGVudGVyaW5nQmFsbDtcbiAgICAgIGVudGVyaW5nQmFsbC50dWJlSW5kZXggPSB0dWJlSW5kZXg7XG4gICAgICBlbnRlcmluZ0JhbGwuc2xvdEluZGV4ID0gQkFMTFNfUEVSX1RVQkUgLSAxO1xuICAgIH1cblxuICAgIGV4aXRpbmdCYWxsLnR1YmVJbmRleCA9IC0xO1xuICAgIGV4aXRpbmdCYWxsLnNsb3RJbmRleCA9IC0xO1xuICAgIHRoaXMucHV6emxlLmhlbGQgPSBleGl0aW5nQmFsbDtcblxuICAgIC8vIDMuIENob3Jlb2dyYXBoIGJ1dHRlcnkgaGVhdnkgc3ByaW5nIGFuaW1hdGlvbnNcbiAgICBjb25zdCBlbnRyeU1vdXRoID0gZ2V0TW91dGhQb3NpdGlvbih0dWJlTGF5b3V0LCBlbmQpO1xuICAgIGNvbnN0IGV4aXRFbmQgPSBvcHBvc2l0ZUVuZChlbmQpO1xuICAgIGNvbnN0IGV4aXRNb3V0aCA9IGdldE1vdXRoUG9zaXRpb24odHViZUxheW91dCwgZXhpdEVuZCk7XG5cbiAgICAvLyBFbnRlcmluZyBiYWxsIGdsaWRlcyBzbW9vdGhseSBmcm9tIGhhbmQgYXJvdW5kIHRoZSBvdXRzaWRlIGFuZCBwbHVuZ2VzIHN0cmFpZ2h0IHRocm91Z2ggdGhlIG1vdXRoXG4gICAgY29uc3QgZW50ZXJNID0gdGhpcy5iYWxsTW90aW9ucy5nZXQoZW50ZXJpbmdCYWxsLmlkKTtcbiAgICBpZiAoZW50ZXJNKSB7XG4gICAgICBjb25zdCBzdGFydFggPSBlbnRlck0ueC52YWx1ZTtcbiAgICAgIGNvbnN0IHN0YXJ0WSA9IGVudGVyTS55LnZhbHVlO1xuICAgICAgY29uc3QgdGFyZ2V0U2xvdFkgPSB0dWJlTGF5b3V0LnNsb3RZW2VudGVyaW5nQmFsbC5zbG90SW5kZXhdO1xuICAgICAgY29uc3QgYnIgPSB0aGlzLmxheW91dC5iYWxsUmFkaXVzO1xuICAgICAgY29uc3Qgc2lkZVNpZ24gPVxuICAgICAgICB0dWJlTGF5b3V0LmN4IDwgdGhpcy5sYXlvdXQuY3ggLSA0XG4gICAgICAgICAgPyAtMVxuICAgICAgICAgIDogdHViZUxheW91dC5jeCA+IHRoaXMubGF5b3V0LmN4ICsgNFxuICAgICAgICAgID8gMVxuICAgICAgICAgIDogZW5kID09PSAndG9wJ1xuICAgICAgICAgID8gLTFcbiAgICAgICAgICA6IDE7XG5cbiAgICAgIGNvbnN0IGN0cmwxWCA9XG4gICAgICAgIGVuZCA9PT0gJ3RvcCdcbiAgICAgICAgICA/IHR1YmVMYXlvdXQuY3ggKyBzaWRlU2lnbiAqICh0dWJlTGF5b3V0LndpZHRoICogMS4zOCArIGJyICogMC42NSlcbiAgICAgICAgICA6IChzdGFydFggKyB0dWJlTGF5b3V0LmN4KSAqIDAuNSArIHNpZGVTaWduICogYnIgKiAwLjU7XG4gICAgICBjb25zdCBjdHJsMVkgPVxuICAgICAgICBlbmQgPT09ICd0b3AnXG4gICAgICAgICAgPyAoc3RhcnRZICsgZW50cnlNb3V0aC55KSAqIDAuNDRcbiAgICAgICAgICA6IE1hdGgubWF4KHN0YXJ0WSwgZW50cnlNb3V0aC55KSArIGJyICogMC44NTtcblxuICAgICAgY29uc3QgY3RybDJYID0gdHViZUxheW91dC5jeDtcbiAgICAgIGNvbnN0IGN0cmwyWSA9IGVuZCA9PT0gJ3RvcCcgPyBlbnRyeU1vdXRoLnkgLSBiciAqIDIuNSA6IGVudHJ5TW91dGgueSArIGJyICogMi4xO1xuXG4gICAgICBlbnRlck0uek9yZGVyID0gMTtcbiAgICAgIGVudGVyTS5kZWxheSA9IDA7XG4gICAgICBlbnRlck0ucGVuZGluZ1RhcmdldFggPSB0dWJlTGF5b3V0LmN4O1xuICAgICAgZW50ZXJNLnBlbmRpbmdUYXJnZXRZID0gdGFyZ2V0U2xvdFk7XG4gICAgICBlbnRlck0uZmxpZ2h0ID0ge1xuICAgICAgICBzdGFydFgsXG4gICAgICAgIHN0YXJ0WSxcbiAgICAgICAgY3RybDFYLFxuICAgICAgICBjdHJsMVksXG4gICAgICAgIGN0cmwyWCxcbiAgICAgICAgY3RybDJZLFxuICAgICAgICBlbmRYOiB0dWJlTGF5b3V0LmN4LFxuICAgICAgICBlbmRZOiB0YXJnZXRTbG90WSxcbiAgICAgICAgcHJvZ3Jlc3M6IG5ldyBTcHJpbmcoMCwgMTE4LCAyMC41KSxcbiAgICAgICAgZGVsYXk6IDAsXG4gICAgICAgIGtpbmQ6ICdlbnRlcicsXG4gICAgICAgIHNxdWFzaERvbmU6IGZhbHNlLFxuICAgICAgfTtcbiAgICAgIGVudGVyTS5mbGlnaHQucHJvZ3Jlc3MudGFyZ2V0ID0gMTtcbiAgICB9XG5cbiAgICAvLyBDb2x1bW4gYmFsbHMgc2xpZGUgd2l0aCBhIHRpbnkgc3RhZ2dlciBwcm9wYWdhdGluZyBmcm9tIHRoZSBwdXNoZWQgZW5kXG4gICAgY29uc3Qgc3RhZ2dlclN0ZXAgPSAwLjAzMjtcbiAgICBpZiAoZW5kID09PSAndG9wJykge1xuICAgICAgZm9yIChsZXQgcyA9IDE7IHMgPCBCQUxMU19QRVJfVFVCRTsgcysrKSB7XG4gICAgICAgIGNvbnN0IGIgPSB0dWJlW3NdO1xuICAgICAgICBjb25zdCBtID0gdGhpcy5iYWxsTW90aW9ucy5nZXQoYi5pZCk7XG4gICAgICAgIGlmICghbSkgY29udGludWU7XG4gICAgICAgIG0uZmxpZ2h0ID0gbnVsbDtcbiAgICAgICAgbS56T3JkZXIgPSAwO1xuICAgICAgICBtLmRlbGF5ID0gcyAqIHN0YWdnZXJTdGVwO1xuICAgICAgICBtLnBlbmRpbmdUYXJnZXRYID0gdHViZUxheW91dC5jeDtcbiAgICAgICAgbS5wZW5kaW5nVGFyZ2V0WSA9IHR1YmVMYXlvdXQuc2xvdFlbc107XG4gICAgICAgIC8vIFN1YnRsZSB2ZXJ0aWNhbCBjb21wcmVzc2lvbiBwdWxzZSBhcyBjb2x1bW4gc2hpZnRzXG4gICAgICAgIG0uc2NhbGVYLmltcHVsc2UoMC40NSk7XG4gICAgICAgIG0uc2NhbGVZLmltcHVsc2UoLTAuNDUpO1xuICAgICAgfVxuICAgIH0gZWxzZSB7XG4gICAgICBmb3IgKGxldCBzID0gQkFMTFNfUEVSX1RVQkUgLSAyOyBzID49IDA7IHMtLSkge1xuICAgICAgICBjb25zdCBiID0gdHViZVtzXTtcbiAgICAgICAgY29uc3QgbSA9IHRoaXMuYmFsbE1vdGlvbnMuZ2V0KGIuaWQpO1xuICAgICAgICBpZiAoIW0pIGNvbnRpbnVlO1xuICAgICAgICBjb25zdCBvcmRlciA9IEJBTExTX1BFUl9UVUJFIC0gMSAtIHM7XG4gICAgICAgIG0uZmxpZ2h0ID0gbnVsbDtcbiAgICAgICAgbS56T3JkZXIgPSAwO1xuICAgICAgICBtLmRlbGF5ID0gb3JkZXIgKiBzdGFnZ2VyU3RlcDtcbiAgICAgICAgbS5wZW5kaW5nVGFyZ2V0WCA9IHR1YmVMYXlvdXQuY3g7XG4gICAgICAgIG0ucGVuZGluZ1RhcmdldFkgPSB0dWJlTGF5b3V0LnNsb3RZW3NdO1xuICAgICAgICBtLnNjYWxlWC5pbXB1bHNlKDAuNDUpO1xuICAgICAgICBtLnNjYWxlWS5pbXB1bHNlKC0wLjQ1KTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBGYXIgYmFsbCBlYXNlcyBzdHJhaWdodCBvdXQgb2YgdGhlIG9wcG9zaXRlIG1vdXRoIGFmdGVyIHRoZSBjb2x1bW4gc3RhZ2dlciBhbmQgZmxvYXRzIHRvIGhhbmRcbiAgICBjb25zdCBleGl0TSA9IHRoaXMuYmFsbE1vdGlvbnMuZ2V0KGV4aXRpbmdCYWxsLmlkKTtcbiAgICBpZiAoZXhpdE0pIHtcbiAgICAgIGNvbnN0IHN0YXJ0WCA9IGV4aXRNLngudmFsdWU7XG4gICAgICBjb25zdCBzdGFydFkgPSBleGl0TS55LnZhbHVlO1xuICAgICAgY29uc3QgYnIgPSB0aGlzLmxheW91dC5iYWxsUmFkaXVzO1xuICAgICAgY29uc3Qgc2lkZVNpZ24gPVxuICAgICAgICB0dWJlTGF5b3V0LmN4IDwgdGhpcy5sYXlvdXQuY3ggLSA0XG4gICAgICAgICAgPyAtMVxuICAgICAgICAgIDogdHViZUxheW91dC5jeCA+IHRoaXMubGF5b3V0LmN4ICsgNFxuICAgICAgICAgID8gMVxuICAgICAgICAgIDogZXhpdEVuZCA9PT0gJ3RvcCdcbiAgICAgICAgICA/IDFcbiAgICAgICAgICA6IC0xO1xuXG4gICAgICBjb25zdCBjdHJsMVggPSB0dWJlTGF5b3V0LmN4O1xuICAgICAgY29uc3QgY3RybDFZID0gZXhpdEVuZCA9PT0gJ3RvcCcgPyBleGl0TW91dGgueSAtIGJyICogMi42IDogZXhpdE1vdXRoLnkgKyBiciAqIDEuOTtcblxuICAgICAgY29uc3QgY3RybDJYID1cbiAgICAgICAgZXhpdEVuZCA9PT0gJ3RvcCdcbiAgICAgICAgICA/IHR1YmVMYXlvdXQuY3ggKyBzaWRlU2lnbiAqICh0dWJlTGF5b3V0LndpZHRoICogMS40MiArIGJyICogMC43KVxuICAgICAgICAgIDogKHR1YmVMYXlvdXQuY3ggKyB0aGlzLmxheW91dC5oYW5kWCkgKiAwLjUgKyBzaWRlU2lnbiAqIGJyICogMC41O1xuICAgICAgY29uc3QgY3RybDJZID1cbiAgICAgICAgZXhpdEVuZCA9PT0gJ3RvcCdcbiAgICAgICAgICA/IChleGl0TW91dGgueSArIHRoaXMubGF5b3V0LmhhbmRZKSAqIDAuNDhcbiAgICAgICAgICA6IHRoaXMubGF5b3V0LmhhbmRZICsgYnIgKiAwLjM1O1xuXG4gICAgICBleGl0TS56T3JkZXIgPSAxO1xuICAgICAgZXhpdE0uZGVsYXkgPSAwO1xuICAgICAgZXhpdE0ucGVuZGluZ1RhcmdldFggPSB0aGlzLmxheW91dC5oYW5kWDtcbiAgICAgIGV4aXRNLnBlbmRpbmdUYXJnZXRZID0gdGhpcy5sYXlvdXQuaGFuZFk7XG4gICAgICBleGl0TS5mbGlnaHQgPSB7XG4gICAgICAgIHN0YXJ0WCxcbiAgICAgICAgc3RhcnRZLFxuICAgICAgICBjdHJsMVgsXG4gICAgICAgIGN0cmwxWSxcbiAgICAgICAgY3RybDJYLFxuICAgICAgICBjdHJsMlksXG4gICAgICAgIGVuZFg6IHRoaXMubGF5b3V0LmhhbmRYLFxuICAgICAgICBlbmRZOiB0aGlzLmxheW91dC5oYW5kWSxcbiAgICAgICAgcHJvZ3Jlc3M6IG5ldyBTcHJpbmcoMCwgOTIsIDE4LjIpLFxuICAgICAgICBkZWxheTogc3RhZ2dlclN0ZXAgKiAzLjEsXG4gICAgICAgIGtpbmQ6ICdleGl0X3RvX2hhbmQnLFxuICAgICAgICBzcXVhc2hEb25lOiBmYWxzZSxcbiAgICAgIH07XG4gICAgICBleGl0TS5mbGlnaHQucHJvZ3Jlc3MudGFyZ2V0ID0gMTtcbiAgICB9XG5cbiAgICAvLyBHZW50bGUgb3V0d2FyZCBmbGV4IG9uIHRoZSBvcHBvc2l0ZSBtb3V0aCB3aGVuIGZhciBiYWxsIGV4aXRzXG4gICAgaWYgKGV4aXRFbmQgPT09ICd0b3AnKSB7XG4gICAgICB0dWJlTW90aW9uLnRvcERpcC5pbXB1bHNlKC01OCk7XG4gICAgfSBlbHNlIHtcbiAgICAgIHR1YmVNb3Rpb24uYm90dG9tRGlwLmltcHVsc2UoLTU4KTtcbiAgICB9XG5cbiAgICAvLyA0LiBVcGRhdGUgc29sdmVkLXR1YmUgbGlxdWlkIGdsb3cgdGFyZ2V0c1xuICAgIHRoaXMudXBkYXRlTGlxdWlkVGFyZ2V0cygpO1xuXG4gICAgLy8gNS4gQ2hlY2sgd2luIGNvbmRpdGlvblxuICAgIGlmIChpc1B1enpsZVNvbHZlZCh0aGlzLnB1enpsZS50dWJlcywgdGhpcy5wdXp6bGUuaGVsZCkpIHtcbiAgICAgIHRoaXMucGhhc2UgPSAnY2VsZWJyYXRpbmcnO1xuICAgICAgdGhpcy5waGFzZVRpbWUgPSAwO1xuICAgICAgdGhpcy5jZWxlYnJhdGVQcm9ncmVzcyA9IDA7XG4gICAgICB0aGlzLnF1ZXVlZE1vdmUgPSBudWxsO1xuICAgICAgc2F2ZUxldmVsKHRoaXMucHV6emxlLmxldmVsICsgMSk7XG4gICAgfVxuXG4gICAgcmV0dXJuIHRydWU7XG4gIH1cblxuICBwcml2YXRlIHVwZGF0ZUxpcXVpZFRhcmdldHMoKTogdm9pZCB7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLnB1enpsZS50dWJlcy5sZW5ndGg7IGkrKykge1xuICAgICAgY29uc3QgdG0gPSB0aGlzLnR1YmVNb3Rpb25zW2ldO1xuICAgICAgaWYgKCF0bSkgY29udGludWU7XG4gICAgICBpZiAoaXNUdWJlU29sdmVkKHRoaXMucHV6emxlLnR1YmVzW2ldKSkge1xuICAgICAgICB0bS5saXF1aWRDb2xvciA9IHRoaXMucHV6emxlLnR1YmVzW2ldWzBdLmNvbG9yO1xuICAgICAgICB0bS5saXF1aWQudGFyZ2V0ID0gMTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIHRtLmxpcXVpZC50YXJnZXQgPSAwO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgZ2V0Q2FudmFzUG9pbnQoZTogUG9pbnRlckV2ZW50KTogeyB4OiBudW1iZXI7IHk6IG51bWJlciB9IHtcbiAgICBjb25zdCByZWN0ID0gdGhpcy5jYW52YXMuZ2V0Qm91bmRpbmdDbGllbnRSZWN0KCk7XG4gICAgcmV0dXJuIHtcbiAgICAgIHg6IGUuY2xpZW50WCAtIHJlY3QubGVmdCxcbiAgICAgIHk6IGUuY2xpZW50WSAtIHJlY3QudG9wLFxuICAgIH07XG4gIH1cblxuICBwcml2YXRlIGhpdFRlc3RNb3V0aChweDogbnVtYmVyLCBweTogbnVtYmVyKTogTW92ZSB8IG51bGwge1xuICAgIGxldCBiZXN0OiB7IG1vdmU6IE1vdmU7IGRpc3Q6IG51bWJlciB9IHwgbnVsbCA9IG51bGw7XG5cbiAgICBmb3IgKGNvbnN0IHR1YmUgb2YgdGhpcy5sYXlvdXQudHViZXMpIHtcbiAgICAgIC8vIFRvcCBtb3V0aCAmIHVwcGVyIHRoaXJkIG9mIHR1YmVcbiAgICAgIGNvbnN0IHRvcERpc3QgPSBNYXRoLmh5cG90KHB4IC0gdHViZS5jeCwgcHkgLSB0dWJlLnRvcE1vdXRoWSk7XG4gICAgICBjb25zdCBpblVwcGVyVHViZSA9XG4gICAgICAgIE1hdGguYWJzKHB4IC0gdHViZS5jeCkgPD0gdHViZS53aWR0aCAqIDAuNjggJiZcbiAgICAgICAgcHkgPj0gdHViZS50b3BZIC0gdHViZS5tb3V0aEhpdFJhZGl1cyAmJlxuICAgICAgICBweSA8PSB0dWJlLnRvcFkgKyB0dWJlLmhlaWdodCAqIDAuNDI7XG5cbiAgICAgIGlmICh0b3BEaXN0IDw9IHR1YmUubW91dGhIaXRSYWRpdXMgfHwgaW5VcHBlclR1YmUpIHtcbiAgICAgICAgY29uc3QgZCA9IE1hdGgubWluKHRvcERpc3QsIE1hdGguYWJzKHB4IC0gdHViZS5jeCkgKyBNYXRoLmFicyhweSAtIHR1YmUudG9wTW91dGhZKSAqIDAuNSk7XG4gICAgICAgIGlmICghYmVzdCB8fCBkIDwgYmVzdC5kaXN0KSB7XG4gICAgICAgICAgYmVzdCA9IHsgbW92ZTogeyB0dWJlSW5kZXg6IHR1YmUuaW5kZXgsIGVuZDogJ3RvcCcgfSwgZGlzdDogZCB9O1xuICAgICAgICB9XG4gICAgICB9XG5cbiAgICAgIC8vIEJvdHRvbSBtb3V0aCAmIGxvd2VyIHRoaXJkIG9mIHR1YmVcbiAgICAgIGNvbnN0IGJvdERpc3QgPSBNYXRoLmh5cG90KHB4IC0gdHViZS5jeCwgcHkgLSB0dWJlLmJvdHRvbU1vdXRoWSk7XG4gICAgICBjb25zdCBpbkxvd2VyVHViZSA9XG4gICAgICAgIE1hdGguYWJzKHB4IC0gdHViZS5jeCkgPD0gdHViZS53aWR0aCAqIDAuNjggJiZcbiAgICAgICAgcHkgPD0gdHViZS5ib3R0b21ZICsgdHViZS5tb3V0aEhpdFJhZGl1cyAmJlxuICAgICAgICBweSA+PSB0dWJlLmJvdHRvbVkgLSB0dWJlLmhlaWdodCAqIDAuNDI7XG5cbiAgICAgIGlmIChib3REaXN0IDw9IHR1YmUubW91dGhIaXRSYWRpdXMgfHwgaW5Mb3dlclR1YmUpIHtcbiAgICAgICAgY29uc3QgZCA9IE1hdGgubWluKGJvdERpc3QsIE1hdGguYWJzKHB4IC0gdHViZS5jeCkgKyBNYXRoLmFicyhweSAtIHR1YmUuYm90dG9tTW91dGhZKSAqIDAuNSk7XG4gICAgICAgIGlmICghYmVzdCB8fCBkIDwgYmVzdC5kaXN0KSB7XG4gICAgICAgICAgYmVzdCA9IHsgbW92ZTogeyB0dWJlSW5kZXg6IHR1YmUuaW5kZXgsIGVuZDogJ2JvdHRvbScgfSwgZGlzdDogZCB9O1xuICAgICAgICB9XG4gICAgICB9XG4gICAgfVxuXG4gICAgcmV0dXJuIGJlc3QgPyBiZXN0Lm1vdmUgOiBudWxsO1xuICB9XG5cbiAgcHJpdmF0ZSBoYW5kbGVQb2ludGVyRG93biA9IChlOiBQb2ludGVyRXZlbnQpOiB2b2lkID0+IHtcbiAgICBpZiAoIWUuaXNQcmltYXJ5KSByZXR1cm47XG4gICAgaWYgKGUuYnV0dG9uICE9PSAwICYmIGUucG9pbnRlclR5cGUgPT09ICdtb3VzZScpIHJldHVybjtcbiAgICB0aGlzLmdhbWVwYWRGb2N1c1R1YmUgPSAtMTtcbiAgICBjb25zdCB7IHgsIHkgfSA9IHRoaXMuZ2V0Q2FudmFzUG9pbnQoZSk7XG5cbiAgICAvLyBUb3AtcmlnaHQgTXV0ZSBpY29uIChhY2Nlc3NpYmxlIG9uIGJvdGggdGl0bGUgc2NyZWVuIGFuZCBnYW1lcGxheSlcbiAgICBpZiAoXG4gICAgICBNYXRoLmh5cG90KHggLSB0aGlzLmxheW91dC5tdXRlQnRuLngsIHkgLSB0aGlzLmxheW91dC5tdXRlQnRuLnkpIDw9XG4gICAgICB0aGlzLmxheW91dC5tdXRlQnRuLmhpdFJhZGl1c1xuICAgICkge1xuICAgICAgdGhpcy50b2dnbGVNdXRlKCk7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgLy8gVG9wLXJpZ2h0IFJlbGF4ZWQgVGltZXIgTW9kZSB0b2dnbGUgaWNvbiAoYWNjZXNzaWJsZSBvbiBib3RoIHRpdGxlIHNjcmVlbiBhbmQgZ2FtZXBsYXkpXG4gICAgaWYgKFxuICAgICAgTWF0aC5oeXBvdCh4IC0gdGhpcy5sYXlvdXQudGltZXJCdG4ueCwgeSAtIHRoaXMubGF5b3V0LnRpbWVyQnRuLnkpIDw9XG4gICAgICB0aGlzLmxheW91dC50aW1lckJ0bi5oaXRSYWRpdXNcbiAgICApIHtcbiAgICAgIHRoaXMudG9nZ2xlVGltZXJNb2RlKCk7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgLy8gVGl0bGUgc2NyZWVuOiB0YXAvY2xpY2sgYW55d2hlcmUgZWxzZSB0byBiZWdpbiAmIHN0YXJ0IGFtYmllbnQgbG9vcFxuICAgIGlmICh0aGlzLnNjcmVlbiA9PT0gJ3RpdGxlJykge1xuICAgICAgdGhpcy5zdGFydCgpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIC8vIEVuc3VyZSBhbWJpZW50IGF1ZGlvIHVubG9ja3MgaWYgc3RhcnRlZCB2aWEgcHJvZ3JhbW1hdGljIHN0YXRlIGNoYW5nZVxuICAgIHRoaXMuYXVkaW8uc3RhcnRPbkdlc3R1cmUoKTtcblxuICAgIC8vIENoZWNrIFVuZG8gaWNvblxuICAgIGlmIChNYXRoLmh5cG90KHggLSB0aGlzLmxheW91dC51bmRvQnRuLngsIHkgLSB0aGlzLmxheW91dC51bmRvQnRuLnkpIDw9IHRoaXMubGF5b3V0LnVuZG9CdG4uaGl0UmFkaXVzKSB7XG4gICAgICB0aGlzLnVuZG8oKTtcbiAgICAgIHJldHVybjtcbiAgICB9XG5cbiAgICAvLyBDaGVjayBSZXN0YXJ0IGljb25cbiAgICBpZiAoXG4gICAgICBNYXRoLmh5cG90KHggLSB0aGlzLmxheW91dC5yZXN0YXJ0QnRuLngsIHkgLSB0aGlzLmxheW91dC5yZXN0YXJ0QnRuLnkpIDw9XG4gICAgICB0aGlzLmxheW91dC5yZXN0YXJ0QnRuLmhpdFJhZGl1c1xuICAgICkge1xuICAgICAgdGhpcy5yZXN0YXJ0KCk7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgLy8gQ2hlY2sgdHViZSBtb3V0aHNcbiAgICBjb25zdCBoaXQgPSB0aGlzLmhpdFRlc3RNb3V0aCh4LCB5KTtcbiAgICBpZiAoaGl0KSB7XG4gICAgICB0aGlzLnB1c2goaGl0LnR1YmVJbmRleCwgaGl0LmVuZCk7XG4gICAgfVxuICB9O1xuXG4gIHByaXZhdGUgaGFuZGxlUG9pbnRlck1vdmUgPSAoZTogUG9pbnRlckV2ZW50KTogdm9pZCA9PiB7XG4gICAgaWYgKGUucG9pbnRlclR5cGUgIT09ICdtb3VzZScgJiYgZS5wb2ludGVyVHlwZSAhPT0gJ3BlbicpIHJldHVybjtcbiAgICBjb25zdCB7IHgsIHkgfSA9IHRoaXMuZ2V0Q2FudmFzUG9pbnQoZSk7XG5cbiAgICBjb25zdCBvdmVyTXV0ZSA9XG4gICAgICBNYXRoLmh5cG90KHggLSB0aGlzLmxheW91dC5tdXRlQnRuLngsIHkgLSB0aGlzLmxheW91dC5tdXRlQnRuLnkpIDw9XG4gICAgICB0aGlzLmxheW91dC5tdXRlQnRuLmhpdFJhZGl1cztcbiAgICBjb25zdCBvdmVyVGltZXIgPVxuICAgICAgTWF0aC5oeXBvdCh4IC0gdGhpcy5sYXlvdXQudGltZXJCdG4ueCwgeSAtIHRoaXMubGF5b3V0LnRpbWVyQnRuLnkpIDw9XG4gICAgICB0aGlzLmxheW91dC50aW1lckJ0bi5oaXRSYWRpdXM7XG5cbiAgICB0aGlzLm11dGVIb3Zlci50YXJnZXQgPSBvdmVyTXV0ZSA/IDEgOiAwO1xuICAgIHRoaXMudGltZXJIb3Zlci50YXJnZXQgPSBvdmVyVGltZXIgPyAxIDogMDtcblxuICAgIGlmICh0aGlzLnNjcmVlbiA9PT0gJ3RpdGxlJykge1xuICAgICAgdGhpcy51bmRvSG92ZXIudGFyZ2V0ID0gMDtcbiAgICAgIHRoaXMucmVzdGFydEhvdmVyLnRhcmdldCA9IDA7XG4gICAgICBmb3IgKGNvbnN0IHRtIG9mIHRoaXMudHViZU1vdGlvbnMpIHtcbiAgICAgICAgdG0udG9wSG92ZXIudGFyZ2V0ID0gMDtcbiAgICAgICAgdG0uYm90dG9tSG92ZXIudGFyZ2V0ID0gMDtcbiAgICAgIH1cbiAgICAgIHRoaXMuY2FudmFzLnN0eWxlLmN1cnNvciA9ICdwb2ludGVyJztcbiAgICAgIHJldHVybjtcbiAgICB9XG5cbiAgICBjb25zdCBvdmVyVW5kbyA9XG4gICAgICBNYXRoLmh5cG90KHggLSB0aGlzLmxheW91dC51bmRvQnRuLngsIHkgLSB0aGlzLmxheW91dC51bmRvQnRuLnkpIDw9IHRoaXMubGF5b3V0LnVuZG9CdG4uaGl0UmFkaXVzO1xuICAgIGNvbnN0IG92ZXJSZXN0YXJ0ID1cbiAgICAgIE1hdGguaHlwb3QoeCAtIHRoaXMubGF5b3V0LnJlc3RhcnRCdG4ueCwgeSAtIHRoaXMubGF5b3V0LnJlc3RhcnRCdG4ueSkgPD1cbiAgICAgIHRoaXMubGF5b3V0LnJlc3RhcnRCdG4uaGl0UmFkaXVzO1xuICAgIGNvbnN0IGhpdE1vdXRoID0gIW92ZXJVbmRvICYmICFvdmVyUmVzdGFydCAmJiAhb3Zlck11dGUgJiYgIW92ZXJUaW1lciA/IHRoaXMuaGl0VGVzdE1vdXRoKHgsIHkpIDogbnVsbDtcblxuICAgIHRoaXMudW5kb0hvdmVyLnRhcmdldCA9IG92ZXJVbmRvICYmIHRoaXMuaGlzdG9yeS5sZW5ndGggPiAwID8gMSA6IDA7XG4gICAgdGhpcy5yZXN0YXJ0SG92ZXIudGFyZ2V0ID0gb3ZlclJlc3RhcnQgPyAxIDogMDtcblxuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgdGhpcy50dWJlTW90aW9ucy5sZW5ndGg7IGkrKykge1xuICAgICAgY29uc3QgdG0gPSB0aGlzLnR1YmVNb3Rpb25zW2ldO1xuICAgICAgdG0udG9wSG92ZXIudGFyZ2V0ID0gaGl0TW91dGggJiYgaGl0TW91dGgudHViZUluZGV4ID09PSBpICYmIGhpdE1vdXRoLmVuZCA9PT0gJ3RvcCcgPyAxIDogMDtcbiAgICAgIHRtLmJvdHRvbUhvdmVyLnRhcmdldCA9IGhpdE1vdXRoICYmIGhpdE1vdXRoLnR1YmVJbmRleCA9PT0gaSAmJiBoaXRNb3V0aC5lbmQgPT09ICdib3R0b20nID8gMSA6IDA7XG4gICAgfVxuXG4gICAgY29uc3QgaW50ZXJhY3RpdmUgPVxuICAgICAgb3Zlck11dGUgfHwgb3ZlclRpbWVyIHx8IChvdmVyVW5kbyAmJiB0aGlzLmhpc3RvcnkubGVuZ3RoID4gMCkgfHwgb3ZlclJlc3RhcnQgfHwgaGl0TW91dGggIT09IG51bGw7XG4gICAgdGhpcy5jYW52YXMuc3R5bGUuY3Vyc29yID0gaW50ZXJhY3RpdmUgPyAncG9pbnRlcicgOiAnZGVmYXVsdCc7XG4gIH07XG5cbiAgcHJpdmF0ZSBoYW5kbGVQb2ludGVyTGVhdmUgPSAoKTogdm9pZCA9PiB7XG4gICAgdGhpcy51bmRvSG92ZXIudGFyZ2V0ID0gMDtcbiAgICB0aGlzLnJlc3RhcnRIb3Zlci50YXJnZXQgPSAwO1xuICAgIHRoaXMubXV0ZUhvdmVyLnRhcmdldCA9IDA7XG4gICAgdGhpcy50aW1lckhvdmVyLnRhcmdldCA9IDA7XG4gICAgZm9yIChjb25zdCB0bSBvZiB0aGlzLnR1YmVNb3Rpb25zKSB7XG4gICAgICB0bS50b3BIb3Zlci50YXJnZXQgPSAwO1xuICAgICAgdG0uYm90dG9tSG92ZXIudGFyZ2V0ID0gMDtcbiAgICB9XG4gICAgdGhpcy5jYW52YXMuc3R5bGUuY3Vyc29yID0gJ2RlZmF1bHQnO1xuICB9O1xuXG4gIHByaXZhdGUgaGFuZGxlS2V5RG93biA9IChlOiBLZXlib2FyZEV2ZW50KTogdm9pZCA9PiB7XG4gICAgaWYgKGUucmVwZWF0KSByZXR1cm47XG4gICAgY29uc3Qga2V5ID0gZS5rZXkudG9Mb3dlckNhc2UoKTtcbiAgICBpZiAoa2V5ID09PSAnbScpIHtcbiAgICAgIHRoaXMudG9nZ2xlTXV0ZSgpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cbiAgICBpZiAoa2V5ID09PSAndCcpIHtcbiAgICAgIHRoaXMudG9nZ2xlVGltZXJNb2RlKCk7XG4gICAgICByZXR1cm47XG4gICAgfVxuICAgIGlmICh0aGlzLnNjcmVlbiA9PT0gJ3RpdGxlJykge1xuICAgICAgaWYgKGtleSA9PT0gJyAnIHx8IGtleSA9PT0gJ2VudGVyJykge1xuICAgICAgICBlLnByZXZlbnREZWZhdWx0KCk7XG4gICAgICAgIHRoaXMuc3RhcnQoKTtcbiAgICAgIH1cbiAgICAgIHJldHVybjtcbiAgICB9XG4gICAgaWYgKGtleSA9PT0gJ3onIHx8IGtleSA9PT0gJ2JhY2tzcGFjZScpIHtcbiAgICAgIHRoaXMudW5kbygpO1xuICAgIH0gZWxzZSBpZiAoa2V5ID09PSAncicpIHtcbiAgICAgIHRoaXMucmVzdGFydCgpO1xuICAgIH0gZWxzZSBpZiAoa2V5ID09PSAnMScgfHwga2V5ID09PSAncScpIHtcbiAgICAgIHRoaXMucHVzaCgwLCBlLnNoaWZ0S2V5ID8gJ2JvdHRvbScgOiAndG9wJyk7XG4gICAgfSBlbHNlIGlmIChrZXkgPT09ICcyJyB8fCBrZXkgPT09ICd3Jykge1xuICAgICAgdGhpcy5wdXNoKDEsIGUuc2hpZnRLZXkgPyAnYm90dG9tJyA6ICd0b3AnKTtcbiAgICB9IGVsc2UgaWYgKGtleSA9PT0gJzMnIHx8IGtleSA9PT0gJ2UnKSB7XG4gICAgICB0aGlzLnB1c2goMiwgZS5zaGlmdEtleSA/ICdib3R0b20nIDogJ3RvcCcpO1xuICAgIH0gZWxzZSBpZiAoa2V5ID09PSAnYScpIHtcbiAgICAgIHRoaXMucHVzaCgwLCAnYm90dG9tJyk7XG4gICAgfSBlbHNlIGlmIChrZXkgPT09ICdzJykge1xuICAgICAgdGhpcy5wdXNoKDEsICdib3R0b20nKTtcbiAgICB9IGVsc2UgaWYgKGtleSA9PT0gJ2QnKSB7XG4gICAgICB0aGlzLnB1c2goMiwgJ2JvdHRvbScpO1xuICAgIH1cbiAgfTtcblxuICBwcml2YXRlIHBvbGxHYW1lcGFkKCk6IHZvaWQge1xuICAgIGlmICh0eXBlb2YgbmF2aWdhdG9yID09PSAndW5kZWZpbmVkJyB8fCB0eXBlb2YgbmF2aWdhdG9yLmdldEdhbWVwYWRzICE9PSAnZnVuY3Rpb24nKSByZXR1cm47XG4gICAgY29uc3QgcGFkcyA9IG5hdmlnYXRvci5nZXRHYW1lcGFkcygpO1xuICAgIGNvbnN0IHBhZCA9IHBhZHM/LlswXTtcbiAgICBpZiAoIXBhZCkgcmV0dXJuO1xuXG4gICAgY29uc3QgcHJlc3NlZCA9IChpZHg6IG51bWJlcik6IGJvb2xlYW4gPT4gQm9vbGVhbihwYWQuYnV0dG9uc1tpZHhdPy5wcmVzc2VkKTtcbiAgICBjb25zdCBqdXN0UHJlc3NlZCA9IChpZHg6IG51bWJlcik6IGJvb2xlYW4gPT4gcHJlc3NlZChpZHgpICYmICF0aGlzLnByZXZHYW1lcGFkQnV0dG9uc1tpZHhdO1xuXG4gICAgaWYgKHRoaXMuc2NyZWVuID09PSAndGl0bGUnKSB7XG4gICAgICBpZiAoanVzdFByZXNzZWQoMCkgfHwganVzdFByZXNzZWQoOSkpIHtcbiAgICAgICAgdGhpcy5zdGFydCgpO1xuICAgICAgfVxuICAgICAgdGhpcy5wcmV2R2FtZXBhZEJ1dHRvbnMgPSBwYWQuYnV0dG9ucy5tYXAoKGIpID0+IEJvb2xlYW4oYi5wcmVzc2VkKSk7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgY29uc3QgbGVmdCA9IGp1c3RQcmVzc2VkKDE0KTtcbiAgICBjb25zdCByaWdodCA9IGp1c3RQcmVzc2VkKDE1KTtcbiAgICBjb25zdCB1cCA9IGp1c3RQcmVzc2VkKDEyKTtcbiAgICBjb25zdCBkb3duID0ganVzdFByZXNzZWQoMTMpO1xuICAgIGNvbnN0IGJ0bkIgPSBqdXN0UHJlc3NlZCgxKTtcbiAgICBjb25zdCBidG5ZID0ganVzdFByZXNzZWQoMyk7XG5cbiAgICBpZiAobGVmdCB8fCByaWdodCB8fCB1cCB8fCBkb3duKSB7XG4gICAgICBpZiAodGhpcy5nYW1lcGFkRm9jdXNUdWJlIDwgMCkge1xuICAgICAgICB0aGlzLmdhbWVwYWRGb2N1c1R1YmUgPSAwO1xuICAgICAgfSBlbHNlIGlmIChsZWZ0KSB7XG4gICAgICAgIHRoaXMuZ2FtZXBhZEZvY3VzVHViZSA9ICh0aGlzLmdhbWVwYWRGb2N1c1R1YmUgLSAxICsgdGhpcy5wdXp6bGUudHViZUNvdW50KSAlIHRoaXMucHV6emxlLnR1YmVDb3VudDtcbiAgICAgIH0gZWxzZSBpZiAocmlnaHQpIHtcbiAgICAgICAgdGhpcy5nYW1lcGFkRm9jdXNUdWJlID0gKHRoaXMuZ2FtZXBhZEZvY3VzVHViZSArIDEpICUgdGhpcy5wdXp6bGUudHViZUNvdW50O1xuICAgICAgfSBlbHNlIGlmICh1cCkge1xuICAgICAgICB0aGlzLnB1c2godGhpcy5nYW1lcGFkRm9jdXNUdWJlLCAndG9wJyk7XG4gICAgICB9IGVsc2UgaWYgKGRvd24pIHtcbiAgICAgICAgdGhpcy5wdXNoKHRoaXMuZ2FtZXBhZEZvY3VzVHViZSwgJ2JvdHRvbScpO1xuICAgICAgfVxuICAgIH1cbiAgICBpZiAoYnRuQikgdGhpcy51bmRvKCk7XG4gICAgaWYgKGJ0blkpIHRoaXMucmVzdGFydCgpO1xuXG4gICAgdGhpcy5wcmV2R2FtZXBhZEJ1dHRvbnMgPSBwYWQuYnV0dG9ucy5tYXAoKGIpID0+IEJvb2xlYW4oYi5wcmVzc2VkKSk7XG4gIH1cblxuICBzdGVwKGR0OiBudW1iZXIpOiB2b2lkIHtcbiAgICBpZiAodGhpcy5wYXVzZWQpIHJldHVybjtcbiAgICBjb25zdCBzYWZlRHQgPSBNYXRoLm1pbihNYXRoLm1heChkdCwgMCksIDAuMDUpO1xuICAgIHRoaXMudGltZSArPSBzYWZlRHQ7XG5cbiAgICB0aGlzLnBvbGxHYW1lcGFkKCk7XG5cbiAgICAvLyBUb3AtcmlnaHQgYnV0dG9uIHNwcmluZ3MgYWx3YXlzIGFuaW1hdGUgKHRpdGxlICYgcGxheWluZylcbiAgICB0aGlzLm11dGVIb3Zlci5zdGVwKHNhZmVEdCk7XG4gICAgdGhpcy5tdXRlUHJlc3Muc3RlcChzYWZlRHQpO1xuICAgIHRoaXMudGltZXJIb3Zlci5zdGVwKHNhZmVEdCk7XG4gICAgdGhpcy50aW1lclByZXNzLnN0ZXAoc2FmZUR0KTtcblxuICAgIGlmICh0aGlzLnNjcmVlbiA9PT0gJ3RpdGxlJykge1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIHRoaXMucGhhc2VUaW1lICs9IHNhZmVEdDtcblxuICAgIC8vIE9wdGlvbmFsIHJlbGF4ZWQgdGltZXIgY291bnRkb3duIChvbmx5IHdoaWxlIGFjdGl2ZWx5IHBsYXlpbmcgYSBsZXZlbDsgbm8gZmFpbCBzdGF0ZSlcbiAgICBpZiAodGhpcy50aW1lck1vZGUgJiYgdGhpcy5waGFzZSA9PT0gJ3BsYXlpbmcnKSB7XG4gICAgICBpZiAodGhpcy50aW1lclJlbWFpbmluZyA+IDApIHtcbiAgICAgICAgdGhpcy50aW1lclJlbWFpbmluZyA9IE1hdGgubWF4KDAsIHRoaXMudGltZXJSZW1haW5pbmcgLSBzYWZlRHQpO1xuICAgICAgICBpZiAodGhpcy50aW1lclJlbWFpbmluZyA9PT0gMCAmJiAhdGhpcy50aW1lckV4cGlyZWQpIHtcbiAgICAgICAgICB0aGlzLnRpbWVyRXhwaXJlZCA9IHRydWU7XG4gICAgICAgICAgdGhpcy50aW1lckV4cGlyZWRQdWxzZSA9IDE7XG4gICAgICAgIH1cbiAgICAgIH0gZWxzZSBpZiAodGhpcy50aW1lckV4cGlyZWRQdWxzZSA+IDApIHtcbiAgICAgICAgdGhpcy50aW1lckV4cGlyZWRQdWxzZSA9IE1hdGgubWF4KDAsIHRoaXMudGltZXJFeHBpcmVkUHVsc2UgLSBzYWZlRHQgLyAxLjQpO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIENvb2xkb3duICYgMS1tb3ZlIGlucHV0IHF1ZXVlXG4gICAgaWYgKHRoaXMuaW5wdXRDb29sZG93biA+IDApIHtcbiAgICAgIHRoaXMuaW5wdXRDb29sZG93biA9IE1hdGgubWF4KDAsIHRoaXMuaW5wdXRDb29sZG93biAtIHNhZmVEdCk7XG4gICAgICBpZiAodGhpcy5pbnB1dENvb2xkb3duID09PSAwICYmIHRoaXMucXVldWVkTW92ZSAmJiB0aGlzLnBoYXNlID09PSAncGxheWluZycpIHtcbiAgICAgICAgY29uc3QgbmV4dCA9IHRoaXMucXVldWVkTW92ZTtcbiAgICAgICAgdGhpcy5xdWV1ZWRNb3ZlID0gbnVsbDtcbiAgICAgICAgdGhpcy5leGVjdXRlUHVzaChuZXh0LnR1YmVJbmRleCwgbmV4dC5lbmQsIGZhbHNlKTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBQaGFzZSBzdGF0ZSBtYWNoaW5lXG4gICAgaWYgKHRoaXMucGhhc2UgPT09ICdkcmF3aW5nJykge1xuICAgICAgdGhpcy5vdXRsaW5lUHJvZ3Jlc3MgPSBjbGFtcCh0aGlzLnBoYXNlVGltZSAvIDAuNTIsIDAsIDEpO1xuICAgICAgdGhpcy5maWxsUHJvZ3Jlc3MgPSBjbGFtcCgodGhpcy5waGFzZVRpbWUgLSAwLjMyKSAvIDAuNTYsIDAsIDEpO1xuICAgICAgaWYgKHRoaXMucGhhc2VUaW1lID49IDAuOSkge1xuICAgICAgICB0aGlzLm91dGxpbmVQcm9ncmVzcyA9IDE7XG4gICAgICAgIHRoaXMuZmlsbFByb2dyZXNzID0gMTtcbiAgICAgICAgdGhpcy5waGFzZSA9ICdwbGF5aW5nJztcbiAgICAgICAgdGhpcy5waGFzZVRpbWUgPSAwO1xuICAgICAgfVxuICAgIH0gZWxzZSBpZiAodGhpcy5waGFzZSA9PT0gJ2NlbGVicmF0aW5nJykge1xuICAgICAgdGhpcy5jZWxlYnJhdGVQcm9ncmVzcyA9IGNsYW1wKHRoaXMucGhhc2VUaW1lIC8gMS40NSwgMCwgMSk7XG4gICAgICBpZiAodGhpcy5waGFzZVRpbWUgPj0gMS41NSkge1xuICAgICAgICB0aGlzLnBoYXNlID0gJ2ZhZGluZ19vdXQnO1xuICAgICAgICB0aGlzLnBoYXNlVGltZSA9IDA7XG4gICAgICB9XG4gICAgfSBlbHNlIGlmICh0aGlzLnBoYXNlID09PSAnZmFkaW5nX291dCcpIHtcbiAgICAgIHRoaXMuc2NlbmVBbHBoYSA9IGNsYW1wKDEgLSB0aGlzLnBoYXNlVGltZSAvIDAuMzQsIDAsIDEpO1xuICAgICAgaWYgKHRoaXMucGhhc2VUaW1lID49IDAuMzYpIHtcbiAgICAgICAgdGhpcy5sb2FkTGV2ZWwodGhpcy5wdXp6bGUubGV2ZWwgKyAxLCB0cnVlKTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBUdXRvcmlhbCBoYW5kIHBoYXNlXG4gICAgaWYgKHRoaXMudHV0b3JpYWxBbHBoYS52YWx1ZSA+IDAuMDA1IHx8IHRoaXMudHV0b3JpYWxBbHBoYS50YXJnZXQgPiAwKSB7XG4gICAgICB0aGlzLnR1dG9yaWFsUGhhc2UgKz0gc2FmZUR0IC8gMi4yO1xuICAgICAgdGhpcy50dXRvcmlhbEFscGhhLnN0ZXAoc2FmZUR0KTtcbiAgICB9XG5cbiAgICAvLyBVSSBidXR0b24gc3ByaW5nc1xuICAgIHRoaXMudW5kb0hvdmVyLnN0ZXAoc2FmZUR0KTtcbiAgICB0aGlzLnVuZG9QcmVzcy5zdGVwKHNhZmVEdCk7XG4gICAgdGhpcy5yZXN0YXJ0SG92ZXIuc3RlcChzYWZlRHQpO1xuICAgIHRoaXMucmVzdGFydFByZXNzLnN0ZXAoc2FmZUR0KTtcblxuICAgIC8vIFR1YmUgc3ByaW5nc1xuICAgIGZvciAoY29uc3QgdG0gb2YgdGhpcy50dWJlTW90aW9ucykge1xuICAgICAgdG0udG9wRGlwLnN0ZXAoc2FmZUR0KTtcbiAgICAgIHRtLmJvdHRvbURpcC5zdGVwKHNhZmVEdCk7XG4gICAgICB0bS50b3BIb3Zlci5zdGVwKHNhZmVEdCk7XG4gICAgICB0bS5ib3R0b21Ib3Zlci5zdGVwKHNhZmVEdCk7XG4gICAgICB0bS5saXF1aWQuc3RlcChzYWZlRHQpO1xuICAgIH1cblxuICAgIC8vIE1vdXRoIHJpcHBsZXNcbiAgICBmb3IgKGxldCBpID0gdGhpcy5yaXBwbGVzLmxlbmd0aCAtIDE7IGkgPj0gMDsgaS0tKSB7XG4gICAgICB0aGlzLnJpcHBsZXNbaV0ucHJvZ3Jlc3MgKz0gc2FmZUR0IC8gMC40NTtcbiAgICAgIGlmICh0aGlzLnJpcHBsZXNbaV0ucHJvZ3Jlc3MgPj0gMSkge1xuICAgICAgICB0aGlzLnJpcHBsZXMuc3BsaWNlKGksIDEpO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIEJhbGwgbW90aW9uc1xuICAgIGZvciAoY29uc3QgbSBvZiB0aGlzLmJhbGxNb3Rpb25zLnZhbHVlcygpKSB7XG4gICAgICBpZiAobS5mbGlnaHQpIHtcbiAgICAgICAgaWYgKG0uZmxpZ2h0LmRlbGF5ID4gMCkge1xuICAgICAgICAgIG0uZmxpZ2h0LmRlbGF5ID0gTWF0aC5tYXgoMCwgbS5mbGlnaHQuZGVsYXkgLSBzYWZlRHQpO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgIGNvbnN0IHAgPSBtLmZsaWdodC5wcm9ncmVzcy5zdGVwKHNhZmVEdCk7XG4gICAgICAgICAgY29uc3QgdCA9IGNsYW1wKHAsIDAsIDEuMDUpO1xuICAgICAgICAgIGNvbnN0IHUgPSAxIC0gdDtcbiAgICAgICAgICBjb25zdCB1MiA9IHUgKiB1O1xuICAgICAgICAgIGNvbnN0IHUzID0gdTIgKiB1O1xuICAgICAgICAgIGNvbnN0IHQyID0gdCAqIHQ7XG4gICAgICAgICAgY29uc3QgdDMgPSB0MiAqIHQ7XG4gICAgICAgICAgLy8gQ3ViaWMgQmV6aWVyIGFyYyBkcml2ZW4gYnkgc3ByaW5nIHByb2dyZXNzICh6ZXJvIGxpbmVhciBtb3Rpb24sIGFsaWduZWQgdmVydGljYWxseSBhdCBtb3V0aHMpXG4gICAgICAgICAgY29uc3QgYnggPVxuICAgICAgICAgICAgdTMgKiBtLmZsaWdodC5zdGFydFggK1xuICAgICAgICAgICAgMyAqIHUyICogdCAqIG0uZmxpZ2h0LmN0cmwxWCArXG4gICAgICAgICAgICAzICogdSAqIHQyICogbS5mbGlnaHQuY3RybDJYICtcbiAgICAgICAgICAgIHQzICogbS5mbGlnaHQuZW5kWDtcbiAgICAgICAgICBjb25zdCBieSA9XG4gICAgICAgICAgICB1MyAqIG0uZmxpZ2h0LnN0YXJ0WSArXG4gICAgICAgICAgICAzICogdTIgKiB0ICogbS5mbGlnaHQuY3RybDFZICtcbiAgICAgICAgICAgIDMgKiB1ICogdDIgKiBtLmZsaWdodC5jdHJsMlkgK1xuICAgICAgICAgICAgdDMgKiBtLmZsaWdodC5lbmRZO1xuICAgICAgICAgIG0ueC5zbmFwKGJ4KTtcbiAgICAgICAgICBtLnkuc25hcChieSk7XG5cbiAgICAgICAgICAvLyBTcXVhc2ggYXMgZW50ZXJpbmcgYmFsbCBwYXNzZXMgdGhyb3VnaCBtb3V0aDsgc3RyZXRjaCBhcyBleGl0aW5nIGJhbGwgZWFzZXMgb3V0XG4gICAgICAgICAgaWYgKCFtLmZsaWdodC5zcXVhc2hEb25lICYmIG0uZmxpZ2h0LmtpbmQgPT09ICdlbnRlcicgJiYgcCA+PSAwLjYyKSB7XG4gICAgICAgICAgICBtLmZsaWdodC5zcXVhc2hEb25lID0gdHJ1ZTtcbiAgICAgICAgICAgIG0uc2NhbGVYLmltcHVsc2UoMi44KTtcbiAgICAgICAgICAgIG0uc2NhbGVZLmltcHVsc2UoLTIuNyk7XG4gICAgICAgICAgfSBlbHNlIGlmICghbS5mbGlnaHQuc3F1YXNoRG9uZSAmJiBtLmZsaWdodC5raW5kID09PSAnZXhpdF90b19oYW5kJyAmJiBwID49IDAuMDgpIHtcbiAgICAgICAgICAgIG0uZmxpZ2h0LnNxdWFzaERvbmUgPSB0cnVlO1xuICAgICAgICAgICAgbS5zY2FsZVguaW1wdWxzZSgtMi4wKTtcbiAgICAgICAgICAgIG0uc2NhbGVZLmltcHVsc2UoMi4yKTtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICBpZiAobS5mbGlnaHQucHJvZ3Jlc3MuaXNTZXR0bGVkKDAuMDA4KSkge1xuICAgICAgICAgICAgbS54LnNuYXAobS5mbGlnaHQuZW5kWCk7XG4gICAgICAgICAgICBtLnkuc25hcChtLmZsaWdodC5lbmRZKTtcbiAgICAgICAgICAgIGlmIChtLmZsaWdodC5raW5kID09PSAnZW50ZXInKSB7XG4gICAgICAgICAgICAgIG0uek9yZGVyID0gMDtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIG0uZmxpZ2h0ID0gbnVsbDtcbiAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGlmIChtLmRlbGF5ID4gMCkge1xuICAgICAgICAgIG0uZGVsYXkgPSBNYXRoLm1heCgwLCBtLmRlbGF5IC0gc2FmZUR0KTtcbiAgICAgICAgICBpZiAobS5kZWxheSA9PT0gMCkge1xuICAgICAgICAgICAgbS54LnRhcmdldCA9IG0ucGVuZGluZ1RhcmdldFg7XG4gICAgICAgICAgICBtLnkudGFyZ2V0ID0gbS5wZW5kaW5nVGFyZ2V0WTtcbiAgICAgICAgICB9XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgbS54LnRhcmdldCA9IG0ucGVuZGluZ1RhcmdldFg7XG4gICAgICAgICAgbS55LnRhcmdldCA9IG0ucGVuZGluZ1RhcmdldFk7XG4gICAgICAgIH1cbiAgICAgICAgbS54LnN0ZXAoc2FmZUR0KTtcbiAgICAgICAgbS55LnN0ZXAoc2FmZUR0KTtcbiAgICAgIH1cblxuICAgICAgbS5zY2FsZVguc3RlcChzYWZlRHQpO1xuICAgICAgbS5zY2FsZVkuc3RlcChzYWZlRHQpO1xuICAgIH1cbiAgfVxuXG4gIHJlbmRlcigpOiB2b2lkIHtcbiAgICB0aGlzLmN0eC5zYXZlKCk7XG4gICAgdGhpcy5jdHguc2V0VHJhbnNmb3JtKHRoaXMuZHByLCAwLCAwLCB0aGlzLmRwciwgMCwgMCk7XG5cbiAgICBjb25zdCBiYWxsczogQmFsbFJlbmRlckl0ZW1bXSA9IFtdO1xuXG4gICAgLy8gVHViZSBiYWxsc1xuICAgIGZvciAobGV0IHQgPSAwOyB0IDwgdGhpcy5wdXp6bGUudHViZXMubGVuZ3RoOyB0KyspIHtcbiAgICAgIGZvciAobGV0IHMgPSAwOyBzIDwgdGhpcy5wdXp6bGUudHViZXNbdF0ubGVuZ3RoOyBzKyspIHtcbiAgICAgICAgY29uc3QgZW50aXR5ID0gdGhpcy5wdXp6bGUudHViZXNbdF1bc107XG4gICAgICAgIGNvbnN0IG0gPSB0aGlzLmJhbGxNb3Rpb25zLmdldChlbnRpdHkuaWQpO1xuICAgICAgICBpZiAoIW0pIGNvbnRpbnVlO1xuICAgICAgICBiYWxscy5wdXNoKHtcbiAgICAgICAgICBpZDogZW50aXR5LmlkLFxuICAgICAgICAgIGNvbG9yOiBlbnRpdHkuY29sb3IsXG4gICAgICAgICAgeDogbS54LnZhbHVlLFxuICAgICAgICAgIHk6IG0ueS52YWx1ZSxcbiAgICAgICAgICBzY2FsZVg6IGNsYW1wKG0uc2NhbGVYLnZhbHVlLCAwLjc4LCAxLjI0KSxcbiAgICAgICAgICBzY2FsZVk6IGNsYW1wKG0uc2NhbGVZLnZhbHVlLCAwLjc4LCAxLjI0KSxcbiAgICAgICAgICBhbHBoYTogMSxcbiAgICAgICAgICBpblR1YmU6IHQsXG4gICAgICAgICAgek9yZGVyOiBtLnpPcmRlcixcbiAgICAgICAgfSk7XG4gICAgICB9XG4gICAgfVxuXG4gICAgLy8gSGVsZCBiYWxsIChnZW50bGUgb3JnYW5pYyBicmVhdGggd2hlbiByZXN0aW5nIGluIGhhbmQpXG4gICAgY29uc3QgaGVsZEVudGl0eSA9IHRoaXMucHV6emxlLmhlbGQ7XG4gICAgY29uc3QgaGVsZE0gPSB0aGlzLmJhbGxNb3Rpb25zLmdldChoZWxkRW50aXR5LmlkKTtcbiAgICBpZiAoaGVsZE0pIHtcbiAgICAgIGNvbnN0IHJlc3RCcmVhdGggPSBoZWxkTS5mbGlnaHQgPyAwIDogTWF0aC5zaW4odGhpcy50aW1lICogMS45KSAqIDIuMjtcbiAgICAgIGNvbnN0IGNlbGVicmF0ZVB1bHNlID1cbiAgICAgICAgdGhpcy5waGFzZSA9PT0gJ2NlbGVicmF0aW5nJyA/IE1hdGguc2luKHRoaXMuY2VsZWJyYXRlUHJvZ3Jlc3MgKiBNYXRoLlBJKSAqIDAuMDggOiAwO1xuICAgICAgYmFsbHMucHVzaCh7XG4gICAgICAgIGlkOiBoZWxkRW50aXR5LmlkLFxuICAgICAgICBjb2xvcjogaGVsZEVudGl0eS5jb2xvcixcbiAgICAgICAgeDogaGVsZE0ueC52YWx1ZSxcbiAgICAgICAgeTogaGVsZE0ueS52YWx1ZSArIHJlc3RCcmVhdGgsXG4gICAgICAgIHNjYWxlWDogY2xhbXAoaGVsZE0uc2NhbGVYLnZhbHVlICsgY2VsZWJyYXRlUHVsc2UsIDAuNzgsIDEuMjQpLFxuICAgICAgICBzY2FsZVk6IGNsYW1wKGhlbGRNLnNjYWxlWS52YWx1ZSArIGNlbGVicmF0ZVB1bHNlLCAwLjc4LCAxLjI0KSxcbiAgICAgICAgYWxwaGE6IDEsXG4gICAgICAgIGluVHViZTogLTEsXG4gICAgICAgIHpPcmRlcjogMSxcbiAgICAgIH0pO1xuICAgIH1cblxuICAgIGNvbnN0IHR1YmVWaXM6IFR1YmVWaXN1YWxTdGF0ZVtdID0gdGhpcy50dWJlTW90aW9ucy5tYXAoKHRtKSA9PiAoe1xuICAgICAgdG9wRGlwOiB0bS50b3BEaXAudmFsdWUsXG4gICAgICBib3R0b21EaXA6IHRtLmJvdHRvbURpcC52YWx1ZSxcbiAgICAgIHRvcEhvdmVyOiB0bS50b3BIb3Zlci52YWx1ZSxcbiAgICAgIGJvdHRvbUhvdmVyOiB0bS5ib3R0b21Ib3Zlci52YWx1ZSxcbiAgICAgIGxpcXVpZExldmVsOiB0bS5saXF1aWQudmFsdWUsXG4gICAgICBsaXF1aWRDb2xvcjogdG0ubGlxdWlkQ29sb3IsXG4gICAgfSkpO1xuXG4gICAgY29uc3QgZnJhbWVTdGF0ZTogUmVuZGVyRnJhbWVTdGF0ZSA9IHtcbiAgICAgIHNjcmVlbjogdGhpcy5zY3JlZW4sXG4gICAgICB0aW1lOiB0aGlzLnRpbWUsXG4gICAgICBsZXZlbDogdGhpcy5wdXp6bGUubGV2ZWwsXG4gICAgICBwaGFzZTogdGhpcy5waGFzZSxcbiAgICAgIG91dGxpbmVQcm9ncmVzczogdGhpcy5vdXRsaW5lUHJvZ3Jlc3MsXG4gICAgICBmaWxsUHJvZ3Jlc3M6IHRoaXMuZmlsbFByb2dyZXNzLFxuICAgICAgc2NlbmVBbHBoYTogdGhpcy5zY2VuZUFscGhhLFxuICAgICAgY2VsZWJyYXRlUHJvZ3Jlc3M6IHRoaXMuY2VsZWJyYXRlUHJvZ3Jlc3MsXG4gICAgICB0dWJlczogdHViZVZpcyxcbiAgICAgIGJhbGxzLFxuICAgICAgcmlwcGxlczogdGhpcy5yaXBwbGVzLFxuICAgICAgY2FuVW5kbzogdGhpcy5oaXN0b3J5Lmxlbmd0aCA+IDAgJiYgdGhpcy5waGFzZSA9PT0gJ3BsYXlpbmcnLFxuICAgICAgdW5kb0hvdmVyOiB0aGlzLnVuZG9Ib3Zlci52YWx1ZSxcbiAgICAgIHVuZG9QcmVzczogdGhpcy51bmRvUHJlc3MudmFsdWUsXG4gICAgICByZXN0YXJ0SG92ZXI6IHRoaXMucmVzdGFydEhvdmVyLnZhbHVlLFxuICAgICAgcmVzdGFydFByZXNzOiB0aGlzLnJlc3RhcnRQcmVzcy52YWx1ZSxcbiAgICAgIG11dGVkOiB0aGlzLm11dGVkLFxuICAgICAgbXV0ZUhvdmVyOiB0aGlzLm11dGVIb3Zlci52YWx1ZSxcbiAgICAgIG11dGVQcmVzczogdGhpcy5tdXRlUHJlc3MudmFsdWUsXG4gICAgICB0aW1lck1vZGU6IHRoaXMudGltZXJNb2RlLFxuICAgICAgdGltZXJIb3ZlcjogdGhpcy50aW1lckhvdmVyLnZhbHVlLFxuICAgICAgdGltZXJQcmVzczogdGhpcy50aW1lclByZXNzLnZhbHVlLFxuICAgICAgdGltZXJSZW1haW5pbmc6IHRoaXMudGltZXJSZW1haW5pbmcsXG4gICAgICB0aW1lckR1cmF0aW9uOiB0aGlzLnRpbWVyRHVyYXRpb24sXG4gICAgICB0aW1lckV4cGlyZWQ6IHRoaXMudGltZXJFeHBpcmVkLFxuICAgICAgdGltZXJFeHBpcmVkUHVsc2U6IHRoaXMudGltZXJFeHBpcmVkUHVsc2UsXG4gICAgICB0dXRvcmlhbEFscGhhOiB0aGlzLnR1dG9yaWFsQWxwaGEudmFsdWUsXG4gICAgICB0dXRvcmlhbFRhcmdldDogdGhpcy5wdXp6bGUuc29sdXRpb25IaW50LFxuICAgICAgdHV0b3JpYWxQaGFzZTogdGhpcy50dXRvcmlhbFBoYXNlLFxuICAgICAgZ2FtZXBhZEZvY3VzVHViZTogdGhpcy5nYW1lcGFkRm9jdXNUdWJlLFxuICAgIH07XG5cbiAgICB0aGlzLnJlbmRlcmVyLnJlbmRlcih0aGlzLmN0eCwgdGhpcy5sYXlvdXQsIGZyYW1lU3RhdGUpO1xuICAgIHRoaXMuY3R4LnJlc3RvcmUoKTtcbiAgfVxuXG4gIGdldFN0YXRlU25hcHNob3QoKTogR2FtZVN0YXRlU25hcHNob3Qge1xuICAgIGxldCBzb2x2ZWRUdWJlcyA9IDA7XG4gICAgZm9yIChjb25zdCB0dWJlIG9mIHRoaXMucHV6emxlLnR1YmVzKSB7XG4gICAgICBpZiAoaXNUdWJlU29sdmVkKHR1YmUpKSBzb2x2ZWRUdWJlcysrO1xuICAgIH1cbiAgICByZXR1cm4ge1xuICAgICAgc2NyZWVuOiB0aGlzLnNjcmVlbixcbiAgICAgIGxldmVsOiB0aGlzLnB1enpsZS5sZXZlbCxcbiAgICAgIHBoYXNlOiB0aGlzLnBoYXNlLFxuICAgICAgc2NvcmU6IE1hdGgubWF4KDAsIHRoaXMucHV6emxlLmxldmVsIC0gMSksXG4gICAgICBtb3ZlczogdGhpcy5tb3ZlcyxcbiAgICAgIHR1YmVDb3VudDogdGhpcy5wdXp6bGUudHViZUNvdW50LFxuICAgICAgc29sdmVkVHViZXMsXG4gICAgICBpc1NvbHZlZDogaXNQdXp6bGVTb2x2ZWQodGhpcy5wdXp6bGUudHViZXMsIHRoaXMucHV6emxlLmhlbGQpLFxuICAgICAgY2FuVW5kbzogdGhpcy5oaXN0b3J5Lmxlbmd0aCA+IDAsXG4gICAgICB0dXRvcmlhbFZpc2libGU6IHRoaXMuc2NyZWVuID09PSAncGxheWluZycgJiYgdGhpcy50dXRvcmlhbEFscGhhLnZhbHVlID4gMC4wNSxcbiAgICAgIGhlbGRDb2xvcjogdGhpcy5wdXp6bGUuaGVsZC5jb2xvcixcbiAgICAgIHR1YmVzOiB0aGlzLnB1enpsZS50dWJlcy5tYXAoKGNvbCkgPT4gY29sLm1hcCgoYikgPT4gYi5jb2xvcikpLFxuICAgICAgbXV0ZWQ6IHRoaXMubXV0ZWQsXG4gICAgICB0aW1lck1vZGU6IHRoaXMudGltZXJNb2RlLFxuICAgICAgdGltZXJSZW1haW5pbmc6IE1hdGgucm91bmQodGhpcy50aW1lclJlbWFpbmluZyAqIDEwMCkgLyAxMDAsXG4gICAgICB0aW1lckR1cmF0aW9uOiB0aGlzLnRpbWVyRHVyYXRpb24sXG4gICAgICB0aW1lckV4cGlyZWQ6IHRoaXMudGltZXJFeHBpcmVkLFxuICAgICAgbGl2ZXM6IDEsXG4gICAgICBwbGF5ZXI6IHtcbiAgICAgICAgaGVsZENvbG9yOiB0aGlzLnB1enpsZS5oZWxkLmNvbG9yLFxuICAgICAgICBtb3ZlczogdGhpcy5tb3ZlcyxcbiAgICAgICAgbGV2ZWw6IHRoaXMucHV6emxlLmxldmVsLFxuICAgICAgfSxcbiAgICB9O1xuICB9XG5cbiAgY3JlYXRlSGFuZGxlKCk6IEdhbWVIYW5kbGUge1xuICAgIGNvbnN0IHNlbGYgPSB0aGlzO1xuICAgIHJldHVybiB7XG4gICAgICBnZXQgc3RhdGUoKSB7XG4gICAgICAgIHJldHVybiBzZWxmLmdldFN0YXRlU25hcHNob3QoKTtcbiAgICAgIH0sXG4gICAgICBzaW06IChzZWNvbmRzOiBudW1iZXIpID0+IHtcbiAgICAgICAgY29uc3Qgc3RlcFNpemUgPSAxIC8gNjA7XG4gICAgICAgIGxldCByZW1haW5pbmcgPSBNYXRoLm1heCgwLCBzZWNvbmRzKTtcbiAgICAgICAgd2hpbGUgKHJlbWFpbmluZyA+IDAuMDAwMSkge1xuICAgICAgICAgIGNvbnN0IGR0ID0gTWF0aC5taW4ocmVtYWluaW5nLCBzdGVwU2l6ZSk7XG4gICAgICAgICAgc2VsZi5zdGVwKGR0KTtcbiAgICAgICAgICByZW1haW5pbmcgLT0gZHQ7XG4gICAgICAgIH1cbiAgICAgICAgc2VsZi5yZW5kZXIoKTtcbiAgICAgIH0sXG4gICAgICBwYXVzZTogKCkgPT4ge1xuICAgICAgICBzZWxmLnBhdXNlZCA9IHRydWU7XG4gICAgICB9LFxuICAgICAgcmVzdW1lOiAoKSA9PiB7XG4gICAgICAgIHNlbGYucGF1c2VkID0gZmFsc2U7XG4gICAgICB9LFxuICAgICAgc3RhcnQ6ICgpID0+IHNlbGYuc3RhcnQoKSxcbiAgICAgIHB1c2g6ICh0dWJlSW5kZXg6IG51bWJlciwgZW5kOiBUdWJlRW5kKSA9PiBzZWxmLnB1c2godHViZUluZGV4LCBlbmQpLFxuICAgICAgdW5kbzogKCkgPT4gc2VsZi51bmRvKCksXG4gICAgICByZXN0YXJ0OiAoKSA9PiBzZWxmLnJlc3RhcnQoKSxcbiAgICAgIHRvZ2dsZU11dGU6ICgpID0+IHNlbGYudG9nZ2xlTXV0ZSgpLFxuICAgICAgdG9nZ2xlVGltZXJNb2RlOiAoKSA9PiBzZWxmLnRvZ2dsZVRpbWVyTW9kZSgpLFxuICAgICAgbG9hZExldmVsOiAobGV2ZWw6IG51bWJlcikgPT4gc2VsZi5sb2FkTGV2ZWwobGV2ZWwsIGZhbHNlKSxcbiAgICAgIGdldEhpdFRhcmdldHM6ICgpID0+IHtcbiAgICAgICAgY29uc3QgbW91dGhzOiBBcnJheTx7IHR1YmVJbmRleDogbnVtYmVyOyBlbmQ6IFR1YmVFbmQ7IHg6IG51bWJlcjsgeTogbnVtYmVyOyByOiBudW1iZXIgfT4gPSBbXTtcbiAgICAgICAgZm9yIChjb25zdCB0IG9mIHNlbGYubGF5b3V0LnR1YmVzKSB7XG4gICAgICAgICAgbW91dGhzLnB1c2goe1xuICAgICAgICAgICAgdHViZUluZGV4OiB0LmluZGV4LFxuICAgICAgICAgICAgZW5kOiAndG9wJyxcbiAgICAgICAgICAgIHg6IE1hdGgucm91bmQodC5jeCksXG4gICAgICAgICAgICB5OiBNYXRoLnJvdW5kKHQudG9wTW91dGhZKSxcbiAgICAgICAgICAgIHI6IE1hdGgucm91bmQodC5tb3V0aEhpdFJhZGl1cyksXG4gICAgICAgICAgfSk7XG4gICAgICAgICAgbW91dGhzLnB1c2goe1xuICAgICAgICAgICAgdHViZUluZGV4OiB0LmluZGV4LFxuICAgICAgICAgICAgZW5kOiAnYm90dG9tJyxcbiAgICAgICAgICAgIHg6IE1hdGgucm91bmQodC5jeCksXG4gICAgICAgICAgICB5OiBNYXRoLnJvdW5kKHQuYm90dG9tTW91dGhZKSxcbiAgICAgICAgICAgIHI6IE1hdGgucm91bmQodC5tb3V0aEhpdFJhZGl1cyksXG4gICAgICAgICAgfSk7XG4gICAgICAgIH1cbiAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICBtb3V0aHMsXG4gICAgICAgICAgdW5kbzoge1xuICAgICAgICAgICAgeDogTWF0aC5yb3VuZChzZWxmLmxheW91dC51bmRvQnRuLngpLFxuICAgICAgICAgICAgeTogTWF0aC5yb3VuZChzZWxmLmxheW91dC51bmRvQnRuLnkpLFxuICAgICAgICAgICAgcjogTWF0aC5yb3VuZChzZWxmLmxheW91dC51bmRvQnRuLmhpdFJhZGl1cyksXG4gICAgICAgICAgfSxcbiAgICAgICAgICByZXN0YXJ0OiB7XG4gICAgICAgICAgICB4OiBNYXRoLnJvdW5kKHNlbGYubGF5b3V0LnJlc3RhcnRCdG4ueCksXG4gICAgICAgICAgICB5OiBNYXRoLnJvdW5kKHNlbGYubGF5b3V0LnJlc3RhcnRCdG4ueSksXG4gICAgICAgICAgICByOiBNYXRoLnJvdW5kKHNlbGYubGF5b3V0LnJlc3RhcnRCdG4uaGl0UmFkaXVzKSxcbiAgICAgICAgICB9LFxuICAgICAgICAgIG11dGU6IHtcbiAgICAgICAgICAgIHg6IE1hdGgucm91bmQoc2VsZi5sYXlvdXQubXV0ZUJ0bi54KSxcbiAgICAgICAgICAgIHk6IE1hdGgucm91bmQoc2VsZi5sYXlvdXQubXV0ZUJ0bi55KSxcbiAgICAgICAgICAgIHI6IE1hdGgucm91bmQoc2VsZi5sYXlvdXQubXV0ZUJ0bi5oaXRSYWRpdXMpLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgdGltZXI6IHtcbiAgICAgICAgICAgIHg6IE1hdGgucm91bmQoc2VsZi5sYXlvdXQudGltZXJCdG4ueCksXG4gICAgICAgICAgICB5OiBNYXRoLnJvdW5kKHNlbGYubGF5b3V0LnRpbWVyQnRuLnkpLFxuICAgICAgICAgICAgcjogTWF0aC5yb3VuZChzZWxmLmxheW91dC50aW1lckJ0bi5oaXRSYWRpdXMpLFxuICAgICAgICAgIH0sXG4gICAgICAgIH07XG4gICAgICB9LFxuICAgIH07XG4gIH1cbn1cbiIsICJpbXBvcnQgeyBQdXNoVGhyb3VnaEdhbWUgfSBmcm9tICcuL2dhbWUnO1xuXG5mdW5jdGlvbiBib290KCk6IHZvaWQge1xuICBjb25zdCBjYW52YXMgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZ2FtZS1jYW52YXMnKSBhcyBIVE1MQ2FudmFzRWxlbWVudCB8IG51bGw7XG4gIGlmICghY2FudmFzKSB7XG4gICAgdGhyb3cgbmV3IEVycm9yKCdNaXNzaW5nICNnYW1lLWNhbnZhcyBlbGVtZW50Jyk7XG4gIH1cblxuICBjb25zdCBnYW1lID0gbmV3IFB1c2hUaHJvdWdoR2FtZShjYW52YXMpO1xuICB3aW5kb3cuZ2FtZSA9IGdhbWUuY3JlYXRlSGFuZGxlKCk7XG5cbiAgbGV0IGxhc3RUaW1lID0gcGVyZm9ybWFuY2Uubm93KCk7XG4gIGNvbnN0IGxvb3AgPSAobm93OiBudW1iZXIpOiB2b2lkID0+IHtcbiAgICBjb25zdCBkdCA9IChub3cgLSBsYXN0VGltZSkgLyAxMDAwO1xuICAgIGxhc3RUaW1lID0gbm93O1xuICAgIGdhbWUuc3RlcChkdCk7XG4gICAgZ2FtZS5yZW5kZXIoKTtcbiAgICByZXF1ZXN0QW5pbWF0aW9uRnJhbWUobG9vcCk7XG4gIH07XG5cbiAgZ2FtZS5yZW5kZXIoKTtcbiAgcmVxdWVzdEFuaW1hdGlvbkZyYW1lKGxvb3ApO1xufVxuXG5pZiAoZG9jdW1lbnQucmVhZHlTdGF0ZSA9PT0gJ2xvYWRpbmcnKSB7XG4gIGRvY3VtZW50LmFkZEV2ZW50TGlzdGVuZXIoJ0RPTUNvbnRlbnRMb2FkZWQnLCBib290LCB7IG9uY2U6IHRydWUgfSk7XG59IGVsc2Uge1xuICBib290KCk7XG59XG4iXSwKICAibWFwcGluZ3MiOiAiOztBQUlPLE1BQU0sZUFBTixNQUFtQjtBQUFBLElBQ2hCLE1BQTJCO0FBQUEsSUFDM0IsYUFBOEI7QUFBQSxJQUM5QixZQUE2QjtBQUFBLElBQzdCLFlBQTJCO0FBQUEsSUFDM0IsVUFBVTtBQUFBLElBQ1YsUUFBUTtBQUFBLElBQ1IsWUFBWTtBQUFBO0FBQUEsSUFHSCxhQUFhO0FBQUEsSUFDYixnQkFBZ0I7QUFBQTtBQUFBLElBR2hCLGVBQWU7QUFBQSxNQUM5QjtBQUFBO0FBQUEsTUFDQTtBQUFBO0FBQUEsTUFDQTtBQUFBO0FBQUEsTUFDQTtBQUFBO0FBQUEsTUFDQTtBQUFBO0FBQUEsTUFDQTtBQUFBO0FBQUEsTUFDQTtBQUFBO0FBQUEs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
