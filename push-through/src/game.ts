import { AmbientAudio } from './audio';
import { computeLayout, getMouthPosition, LayoutMetrics } from './layout';
import {
  loadMutedSetting,
  loadSavedLevel,
  loadTimerModeSetting,
  readMutedSync,
  readTimerModeSync,
  saveLevel,
  saveMutedSetting,
  saveTimerModeSetting,
  triggerHaptic,
} from './platform';
import {
  BALLS_PER_TUBE,
  buildEntitiesFromSnapshot,
  generateLevel,
  getLevelParams,
  isPuzzleSolved,
  isTubeSolved,
  oppositeEnd,
} from './puzzle';
import {
  BallRenderItem,
  MouthRipple,
  Renderer,
  RenderFrameState,
  TubeVisualState,
} from './renderer';
import { clamp, Spring } from './spring';
import {
  BallColor,
  BallEntity,
  GameHandle,
  GameScreen,
  GameStateSnapshot,
  LevelPhase,
  Move,
  PuzzleState,
  TubeEnd,
} from './types';

interface ArcFlight {
  startX: number;
  startY: number;
  ctrl1X: number;
  ctrl1Y: number;
  ctrl2X: number;
  ctrl2Y: number;
  endX: number;
  endY: number;
  progress: Spring;
  delay: number;
  kind: 'enter' | 'exit_to_hand';
  squashDone: boolean;
}

interface BallMotion {
  id: number;
  x: Spring;
  y: Spring;
  scaleX: Spring;
  scaleY: Spring;
  delay: number;
  pendingTargetX: number;
  pendingTargetY: number;
  flight: ArcFlight | null;
  zOrder: number;
}

interface TubeMotion {
  topDip: Spring;
  bottomDip: Spring;
  topHover: Spring;
  bottomHover: Spring;
  liquid: Spring;
  liquidColor: BallColor;
}

export class PushThroughGame {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private renderer = new Renderer();
  private audio: AmbientAudio;

  private layout: LayoutMetrics;
  private puzzle: PuzzleState;
  private history: Move[] = [];
  private moves = 0;

  private screen: GameScreen = 'title';
  private phase: LevelPhase = 'drawing';
  private phaseTime = 0;
  private time = 0;
  private paused = false;

  private outlineProgress = 0;
  private fillProgress = 0;
  private sceneAlpha = 1;
  private celebrateProgress = 0;

  private ballMotions = new Map<number, BallMotion>();
  private tubeMotions: TubeMotion[] = [];
  private ripples: MouthRipple[] = [];

  private undoHover = new Spring(0, 220, 26);
  private undoPress = new Spring(0, 260, 22);
  private restartHover = new Spring(0, 220, 26);
  private restartPress = new Spring(0, 260, 22);
  private muteHover = new Spring(0, 220, 26);
  private mutePress = new Spring(0, 260, 22);
  private timerHover = new Spring(0, 220, 26);
  private timerPress = new Spring(0, 260, 22);

  private muted: boolean;
  private timerMode: boolean;
  private timerDuration = 43;
  private timerRemaining = 43;
  private timerExpired = false;
  private timerExpiredPulse = 0;

  private tutorialDismissed = false;
  private tutorialAlpha = new Spring(0, 90, 18);
  private tutorialPhase = 0;

  private queuedMove: Move | null = null;
  private inputCooldown = 0;

  // Optional hardware gamepad state
  private gamepadFocusTube = -1;
  private prevGamepadButtons: boolean[] = [];

  private dpr = 1;
  private viewW = 390;
  private viewH = 844;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    this.ctx = ctx;

    this.muted = readMutedSync();
    this.timerMode = readTimerModeSync();
    this.audio = new AmbientAudio(this.muted);

    this.puzzle = generateLevel(1);
    this.layout = computeLayout(this.viewW, this.viewH, this.puzzle.tubeCount);
    this.resize();
    this.initLevelVisuals(true);
    this.bindEvents();

    // Hydrate saved level & settings asynchronously without blocking initial boot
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

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    window.visualViewport?.addEventListener('resize', this.handleResize);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('keydown', this.handleKeyDown);
  }

  destroy(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('keydown', this.handleKeyDown);
    this.audio.destroy();
  }

  private handleContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private handleResize = (): void => {
    this.resize();
  };

  resize(): void {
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

  private getRelaxedDuration(level: number): number {
    const { shufflePushes } = getLevelParams(level);
    return 25 + shufflePushes * 6;
  }

  private resetLevelTimer(): void {
    this.timerDuration = this.getRelaxedDuration(this.puzzle.level);
    this.timerRemaining = this.timerDuration;
    this.timerExpired = false;
    this.timerExpiredPulse = 0;
  }

  start(): void {
    this.audio.startOnGesture();
    if (this.screen !== 'title') return;
    this.screen = 'playing';
    triggerHaptic(8);
    this.initLevelVisuals(true);
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.mutePress.impulse(4.5);
    triggerHaptic(6);
    if (!this.muted && this.screen === 'playing' && !this.audio.isStarted()) {
      this.audio.startOnGesture();
    }
    this.audio.setMuted(this.muted);
    saveMutedSetting(this.muted);
    return this.muted;
  }

  toggleTimerMode(): boolean {
    this.timerMode = !this.timerMode;
    this.timerPress.impulse(4.5);
    triggerHaptic(6);
    this.resetLevelTimer();
    saveTimerModeSetting(this.timerMode);
    return this.timerMode;
  }

  private initLevelVisuals(drawIn: boolean): void {
    this.layout = computeLayout(this.viewW, this.viewH, this.puzzle.tubeCount);
    this.resetLevelTimer();
    this.ballMotions.clear();
    this.ripples = [];
    this.queuedMove = null;
    this.inputCooldown = 0;

    // Create tube springs
    this.tubeMotions = [];
    for (let i = 0; i < this.puzzle.tubeCount; i++) {
      const solved = isTubeSolved(this.puzzle.tubes[i]);
      const colColor = this.puzzle.tubes[i][0]?.color ?? 'amber';
      this.tubeMotions.push({
        topDip: new Spring(0, 260, 20),
        bottomDip: new Spring(0, 260, 20),
        topHover: new Spring(0, 210, 26),
        bottomHover: new Spring(0, 210, 26),
        liquid: new Spring(solved ? 1 : 0, 32, 11.5),
        liquidColor: colColor,
      });
    }

    // Create ball springs at their resting positions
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
          zOrder: 0,
        });
      }
    }

    // Held ball at hand cradle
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
      zOrder: 1,
    });

    if (drawIn) {
      this.phase = 'drawing';
      this.phaseTime = 0;
      this.outlineProgress = 0;
      this.fillProgress = 0;
      this.sceneAlpha = 1;
      this.celebrateProgress = 0;
    } else {
      this.phase = 'playing';
      this.phaseTime = 0;
      this.outlineProgress = 1;
      this.fillProgress = 1;
      this.sceneAlpha = 1;
      this.celebrateProgress = 0;
    }

    // Level 1 tutorial hand
    if (this.puzzle.level === 1 && !this.tutorialDismissed) {
      this.tutorialPhase = 0;
      this.tutorialAlpha.snap(0);
      this.tutorialAlpha.target = 1;
    } else {
      this.tutorialAlpha.target = 0;
    }
  }

  private syncBallTargetsToLayout(snap: boolean): void {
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

  loadLevel(level: number, persist = true): void {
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

  restart(): void {
    if (this.phase === 'celebrating' || this.phase === 'fading_out') return;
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

  undo(): boolean {
    if (this.phase !== 'playing' && this.phase !== 'drawing') return false;
    if (this.history.length === 0) return false;
    if (this.inputCooldown > 0) return false;

    const lastMove = this.history.pop()!;
    this.undoPress.impulse(4.5);
    return this.executePush(lastMove.tubeIndex, oppositeEnd(lastMove.end), true);
  }

  push(tubeIndex: number, end: TubeEnd): boolean {
    if (tubeIndex < 0 || tubeIndex >= this.puzzle.tubeCount) return false;
    if (this.phase === 'celebrating' || this.phase === 'fading_out') return false;

    // Allow immediate play once outlines have mostly filled in
    if (this.phase === 'drawing') {
      if (this.fillProgress < 0.35) return false;
      this.phase = 'playing';
      this.outlineProgress = 1;
      this.fillProgress = 1;
    }

    if (this.inputCooldown > 0) {
      this.queuedMove = { tubeIndex, end };
      return true;
    }

    return this.executePush(tubeIndex, end, false);
  }

  private executePush(tubeIndex: number, end: TubeEnd, isUndo: boolean): boolean {
    const tube = this.puzzle.tubes[tubeIndex];
    const tubeLayout = this.layout.tubes[tubeIndex];
    const tubeMotion = this.tubeMotions[tubeIndex];
    if (!tube || !tubeLayout || !tubeMotion) return false;

    // Dismiss Level 1 tutorial hand after first move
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

    // 1. Soft-button dip on tapped mouth + hairline ripple
    if (end === 'top') {
      tubeMotion.topDip.impulse(145);
    } else {
      tubeMotion.bottomDip.impulse(145);
    }
    this.ripples.push({ tubeIndex, end, progress: 0 });

    // 2. Update logical tube state
    const enteringBall: BallEntity = this.puzzle.held;
    let exitingBall: BallEntity;

    if (end === 'top') {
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

    // 3. Choreograph buttery heavy spring animations
    const entryMouth = getMouthPosition(tubeLayout, end);
    const exitEnd = oppositeEnd(end);
    const exitMouth = getMouthPosition(tubeLayout, exitEnd);

    // Entering ball glides smoothly from hand around the outside and plunges straight through the mouth
    const enterM = this.ballMotions.get(enteringBall.id);
    if (enterM) {
      const startX = enterM.x.value;
      const startY = enterM.y.value;
      const targetSlotY = tubeLayout.slotY[enteringBall.slotIndex];
      const br = this.layout.ballRadius;
      const sideSign =
        tubeLayout.cx < this.layout.cx - 4
          ? -1
          : tubeLayout.cx > this.layout.cx + 4
          ? 1
          : end === 'top'
          ? -1
          : 1;

      const ctrl1X =
        end === 'top'
          ? tubeLayout.cx + sideSign * (tubeLayout.width * 1.38 + br * 0.65)
          : (startX + tubeLayout.cx) * 0.5 + sideSign * br * 0.5;
      const ctrl1Y =
        end === 'top'
          ? (startY + entryMouth.y) * 0.44
          : Math.max(startY, entryMouth.y) + br * 0.85;

      const ctrl2X = tubeLayout.cx;
      const ctrl2Y = end === 'top' ? entryMouth.y - br * 2.5 : entryMouth.y + br * 2.1;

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
        kind: 'enter',
        squashDone: false,
      };
      enterM.flight.progress.target = 1;
    }

    // Column balls slide with a tiny stagger propagating from the pushed end
    const staggerStep = 0.032;
    if (end === 'top') {
      for (let s = 1; s < BALLS_PER_TUBE; s++) {
        const b = tube[s];
        const m = this.ballMotions.get(b.id);
        if (!m) continue;
        m.flight = null;
        m.zOrder = 0;
        m.delay = s * staggerStep;
        m.pendingTargetX = tubeLayout.cx;
        m.pendingTargetY = tubeLayout.slotY[s];
        // Subtle vertical compression pulse as column shifts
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

    // Far ball eases straight out of the opposite mouth after the column stagger and floats to hand
    const exitM = this.ballMotions.get(exitingBall.id);
    if (exitM) {
      const startX = exitM.x.value;
      const startY = exitM.y.value;
      const br = this.layout.ballRadius;
      const sideSign =
        tubeLayout.cx < this.layout.cx - 4
          ? -1
          : tubeLayout.cx > this.layout.cx + 4
          ? 1
          : exitEnd === 'top'
          ? 1
          : -1;

      const ctrl1X = tubeLayout.cx;
      const ctrl1Y = exitEnd === 'top' ? exitMouth.y - br * 2.6 : exitMouth.y + br * 1.9;

      const ctrl2X =
        exitEnd === 'top'
          ? tubeLayout.cx + sideSign * (tubeLayout.width * 1.42 + br * 0.7)
          : (tubeLayout.cx + this.layout.handX) * 0.5 + sideSign * br * 0.5;
      const ctrl2Y =
        exitEnd === 'top'
          ? (exitMouth.y + this.layout.handY) * 0.48
          : this.layout.handY + br * 0.35;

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
        kind: 'exit_to_hand',
        squashDone: false,
      };
      exitM.flight.progress.target = 1;
    }

    // Gentle outward flex on the opposite mouth when far ball exits
    if (exitEnd === 'top') {
      tubeMotion.topDip.impulse(-58);
    } else {
      tubeMotion.bottomDip.impulse(-58);
    }

    // 4. Update solved-tube liquid glow targets
    this.updateLiquidTargets();

    // 5. Check win condition
    if (isPuzzleSolved(this.puzzle.tubes, this.puzzle.held)) {
      this.phase = 'celebrating';
      this.phaseTime = 0;
      this.celebrateProgress = 0;
      this.queuedMove = null;
      saveLevel(this.puzzle.level + 1);
    }

    return true;
  }

  private updateLiquidTargets(): void {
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

  private getCanvasPoint(e: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  private hitTestMouth(px: number, py: number): Move | null {
    let best: { move: Move; dist: number } | null = null;

    for (const tube of this.layout.tubes) {
      // Top mouth & upper third of tube
      const topDist = Math.hypot(px - tube.cx, py - tube.topMouthY);
      const inUpperTube =
        Math.abs(px - tube.cx) <= tube.width * 0.68 &&
        py >= tube.topY - tube.mouthHitRadius &&
        py <= tube.topY + tube.height * 0.42;

      if (topDist <= tube.mouthHitRadius || inUpperTube) {
        const d = Math.min(topDist, Math.abs(px - tube.cx) + Math.abs(py - tube.topMouthY) * 0.5);
        if (!best || d < best.dist) {
          best = { move: { tubeIndex: tube.index, end: 'top' }, dist: d };
        }
      }

      // Bottom mouth & lower third of tube
      const botDist = Math.hypot(px - tube.cx, py - tube.bottomMouthY);
      const inLowerTube =
        Math.abs(px - tube.cx) <= tube.width * 0.68 &&
        py <= tube.bottomY + tube.mouthHitRadius &&
        py >= tube.bottomY - tube.height * 0.42;

      if (botDist <= tube.mouthHitRadius || inLowerTube) {
        const d = Math.min(botDist, Math.abs(px - tube.cx) + Math.abs(py - tube.bottomMouthY) * 0.5);
        if (!best || d < best.dist) {
          best = { move: { tubeIndex: tube.index, end: 'bottom' }, dist: d };
        }
      }
    }

    return best ? best.move : null;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (!e.isPrimary) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this.gamepadFocusTube = -1;
    const { x, y } = this.getCanvasPoint(e);

    // Top-right Mute icon (accessible on both title screen and gameplay)
    if (
      Math.hypot(x - this.layout.muteBtn.x, y - this.layout.muteBtn.y) <=
      this.layout.muteBtn.hitRadius
    ) {
      this.toggleMute();
      return;
    }

    // Top-right Relaxed Timer Mode toggle icon (accessible on both title screen and gameplay)
    if (
      Math.hypot(x - this.layout.timerBtn.x, y - this.layout.timerBtn.y) <=
      this.layout.timerBtn.hitRadius
    ) {
      this.toggleTimerMode();
      return;
    }

    // Title screen: tap/click anywhere else to begin & start ambient loop
    if (this.screen === 'title') {
      this.start();
      return;
    }

    // Ensure ambient audio unlocks if started via programmatic state change
    this.audio.startOnGesture();

    // Check Undo icon
    if (Math.hypot(x - this.layout.undoBtn.x, y - this.layout.undoBtn.y) <= this.layout.undoBtn.hitRadius) {
      this.undo();
      return;
    }

    // Check Restart icon
    if (
      Math.hypot(x - this.layout.restartBtn.x, y - this.layout.restartBtn.y) <=
      this.layout.restartBtn.hitRadius
    ) {
      this.restart();
      return;
    }

    // Check tube mouths
    const hit = this.hitTestMouth(x, y);
    if (hit) {
      this.push(hit.tubeIndex, hit.end);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    const { x, y } = this.getCanvasPoint(e);

    const overMute =
      Math.hypot(x - this.layout.muteBtn.x, y - this.layout.muteBtn.y) <=
      this.layout.muteBtn.hitRadius;
    const overTimer =
      Math.hypot(x - this.layout.timerBtn.x, y - this.layout.timerBtn.y) <=
      this.layout.timerBtn.hitRadius;

    this.muteHover.target = overMute ? 1 : 0;
    this.timerHover.target = overTimer ? 1 : 0;

    if (this.screen === 'title') {
      this.undoHover.target = 0;
      this.restartHover.target = 0;
      for (const tm of this.tubeMotions) {
        tm.topHover.target = 0;
        tm.bottomHover.target = 0;
      }
      this.canvas.style.cursor = 'pointer';
      return;
    }

    const overUndo =
      Math.hypot(x - this.layout.undoBtn.x, y - this.layout.undoBtn.y) <= this.layout.undoBtn.hitRadius;
    const overRestart =
      Math.hypot(x - this.layout.restartBtn.x, y - this.layout.restartBtn.y) <=
      this.layout.restartBtn.hitRadius;
    const hitMouth = !overUndo && !overRestart && !overMute && !overTimer ? this.hitTestMouth(x, y) : null;

    this.undoHover.target = overUndo && this.history.length > 0 ? 1 : 0;
    this.restartHover.target = overRestart ? 1 : 0;

    for (let i = 0; i < this.tubeMotions.length; i++) {
      const tm = this.tubeMotions[i];
      tm.topHover.target = hitMouth && hitMouth.tubeIndex === i && hitMouth.end === 'top' ? 1 : 0;
      tm.bottomHover.target = hitMouth && hitMouth.tubeIndex === i && hitMouth.end === 'bottom' ? 1 : 0;
    }

    const interactive =
      overMute || overTimer || (overUndo && this.history.length > 0) || overRestart || hitMouth !== null;
    this.canvas.style.cursor = interactive ? 'pointer' : 'default';
  };

  private handlePointerLeave = (): void => {
    this.undoHover.target = 0;
    this.restartHover.target = 0;
    this.muteHover.target = 0;
    this.timerHover.target = 0;
    for (const tm of this.tubeMotions) {
      tm.topHover.target = 0;
      tm.bottomHover.target = 0;
    }
    this.canvas.style.cursor = 'default';
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    const key = e.key.toLowerCase();
    if (key === 'm') {
      this.toggleMute();
      return;
    }
    if (key === 't') {
      this.toggleTimerMode();
      return;
    }
    if (this.screen === 'title') {
      if (key === ' ' || key === 'enter') {
        e.preventDefault();
        this.start();
      }
      return;
    }
    if (key === 'z' || key === 'backspace') {
      this.undo();
    } else if (key === 'r') {
      this.restart();
    } else if (key === '1' || key === 'q') {
      this.push(0, e.shiftKey ? 'bottom' : 'top');
    } else if (key === '2' || key === 'w') {
      this.push(1, e.shiftKey ? 'bottom' : 'top');
    } else if (key === '3' || key === 'e') {
      this.push(2, e.shiftKey ? 'bottom' : 'top');
    } else if (key === 'a') {
      this.push(0, 'bottom');
    } else if (key === 's') {
      this.push(1, 'bottom');
    } else if (key === 'd') {
      this.push(2, 'bottom');
    }
  };

  private pollGamepad(): void {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
    const pads = navigator.getGamepads();
    const pad = pads?.[0];
    if (!pad) return;

    const pressed = (idx: number): boolean => Boolean(pad.buttons[idx]?.pressed);
    const justPressed = (idx: number): boolean => pressed(idx) && !this.prevGamepadButtons[idx];

    if (this.screen === 'title') {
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
        this.push(this.gamepadFocusTube, 'top');
      } else if (down) {
        this.push(this.gamepadFocusTube, 'bottom');
      }
    }
    if (btnB) this.undo();
    if (btnY) this.restart();

    this.prevGamepadButtons = pad.buttons.map((b) => Boolean(b.pressed));
  }

  step(dt: number): void {
    if (this.paused) return;
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    this.time += safeDt;

    this.pollGamepad();

    // Top-right button springs always animate (title & playing)
    this.muteHover.step(safeDt);
    this.mutePress.step(safeDt);
    this.timerHover.step(safeDt);
    this.timerPress.step(safeDt);

    if (this.screen === 'title') {
      return;
    }

    this.phaseTime += safeDt;

    // Optional relaxed timer countdown (only while actively playing a level; no fail state)
    if (this.timerMode && this.phase === 'playing') {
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

    // Cooldown & 1-move input queue
    if (this.inputCooldown > 0) {
      this.inputCooldown = Math.max(0, this.inputCooldown - safeDt);
      if (this.inputCooldown === 0 && this.queuedMove && this.phase === 'playing') {
        const next = this.queuedMove;
        this.queuedMove = null;
        this.executePush(next.tubeIndex, next.end, false);
      }
    }

    // Phase state machine
    if (this.phase === 'drawing') {
      this.outlineProgress = clamp(this.phaseTime / 0.52, 0, 1);
      this.fillProgress = clamp((this.phaseTime - 0.32) / 0.56, 0, 1);
      if (this.phaseTime >= 0.9) {
        this.outlineProgress = 1;
        this.fillProgress = 1;
        this.phase = 'playing';
        this.phaseTime = 0;
      }
    } else if (this.phase === 'celebrating') {
      this.celebrateProgress = clamp(this.phaseTime / 1.45, 0, 1);
      if (this.phaseTime >= 1.55) {
        this.phase = 'fading_out';
        this.phaseTime = 0;
      }
    } else if (this.phase === 'fading_out') {
      this.sceneAlpha = clamp(1 - this.phaseTime / 0.34, 0, 1);
      if (this.phaseTime >= 0.36) {
        this.loadLevel(this.puzzle.level + 1, true);
      }
    }

    // Tutorial hand phase
    if (this.tutorialAlpha.value > 0.005 || this.tutorialAlpha.target > 0) {
      this.tutorialPhase += safeDt / 2.2;
      this.tutorialAlpha.step(safeDt);
    }

    // UI button springs
    this.undoHover.step(safeDt);
    this.undoPress.step(safeDt);
    this.restartHover.step(safeDt);
    this.restartPress.step(safeDt);

    // Tube springs
    for (const tm of this.tubeMotions) {
      tm.topDip.step(safeDt);
      tm.bottomDip.step(safeDt);
      tm.topHover.step(safeDt);
      tm.bottomHover.step(safeDt);
      tm.liquid.step(safeDt);
    }

    // Mouth ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.ripples[i].progress += safeDt / 0.45;
      if (this.ripples[i].progress >= 1) {
        this.ripples.splice(i, 1);
      }
    }

    // Ball motions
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
          // Cubic Bezier arc driven by spring progress (zero linear motion, aligned vertically at mouths)
          const bx =
            u3 * m.flight.startX +
            3 * u2 * t * m.flight.ctrl1X +
            3 * u * t2 * m.flight.ctrl2X +
            t3 * m.flight.endX;
          const by =
            u3 * m.flight.startY +
            3 * u2 * t * m.flight.ctrl1Y +
            3 * u * t2 * m.flight.ctrl2Y +
            t3 * m.flight.endY;
          m.x.snap(bx);
          m.y.snap(by);

          // Squash as entering ball passes through mouth; stretch as exiting ball eases out
          if (!m.flight.squashDone && m.flight.kind === 'enter' && p >= 0.62) {
            m.flight.squashDone = true;
            m.scaleX.impulse(2.8);
            m.scaleY.impulse(-2.7);
          } else if (!m.flight.squashDone && m.flight.kind === 'exit_to_hand' && p >= 0.08) {
            m.flight.squashDone = true;
            m.scaleX.impulse(-2.0);
            m.scaleY.impulse(2.2);
          }

          if (m.flight.progress.isSettled(0.008)) {
            m.x.snap(m.flight.endX);
            m.y.snap(m.flight.endY);
            if (m.flight.kind === 'enter') {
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

  render(): void {
    this.ctx.save();
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const balls: BallRenderItem[] = [];

    // Tube balls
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
          zOrder: m.zOrder,
        });
      }
    }

    // Held ball (gentle organic breath when resting in hand)
    const heldEntity = this.puzzle.held;
    const heldM = this.ballMotions.get(heldEntity.id);
    if (heldM) {
      const restBreath = heldM.flight ? 0 : Math.sin(this.time * 1.9) * 2.2;
      const celebratePulse =
        this.phase === 'celebrating' ? Math.sin(this.celebrateProgress * Math.PI) * 0.08 : 0;
      balls.push({
        id: heldEntity.id,
        color: heldEntity.color,
        x: heldM.x.value,
        y: heldM.y.value + restBreath,
        scaleX: clamp(heldM.scaleX.value + celebratePulse, 0.78, 1.24),
        scaleY: clamp(heldM.scaleY.value + celebratePulse, 0.78, 1.24),
        alpha: 1,
        inTube: -1,
        zOrder: 1,
      });
    }

    const tubeVis: TubeVisualState[] = this.tubeMotions.map((tm) => ({
      topDip: tm.topDip.value,
      bottomDip: tm.bottomDip.value,
      topHover: tm.topHover.value,
      bottomHover: tm.bottomHover.value,
      liquidLevel: tm.liquid.value,
      liquidColor: tm.liquidColor,
    }));

    const frameState: RenderFrameState = {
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
      canUndo: this.history.length > 0 && this.phase === 'playing',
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
      gamepadFocusTube: this.gamepadFocusTube,
    };

    this.renderer.render(this.ctx, this.layout, frameState);
    this.ctx.restore();
  }

  getStateSnapshot(): GameStateSnapshot {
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
      tutorialVisible: this.screen === 'playing' && this.tutorialAlpha.value > 0.05,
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
        level: this.puzzle.level,
      },
    };
  }

  createHandle(): GameHandle {
    const self = this;
    return {
      get state() {
        return self.getStateSnapshot();
      },
      sim: (seconds: number) => {
        const stepSize = 1 / 60;
        let remaining = Math.max(0, seconds);
        while (remaining > 0.0001) {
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
      push: (tubeIndex: number, end: TubeEnd) => self.push(tubeIndex, end),
      undo: () => self.undo(),
      restart: () => self.restart(),
      toggleMute: () => self.toggleMute(),
      toggleTimerMode: () => self.toggleTimerMode(),
      loadLevel: (level: number) => self.loadLevel(level, false),
      getHitTargets: () => {
        const mouths: Array<{ tubeIndex: number; end: TubeEnd; x: number; y: number; r: number }> = [];
        for (const t of self.layout.tubes) {
          mouths.push({
            tubeIndex: t.index,
            end: 'top',
            x: Math.round(t.cx),
            y: Math.round(t.topMouthY),
            r: Math.round(t.mouthHitRadius),
          });
          mouths.push({
            tubeIndex: t.index,
            end: 'bottom',
            x: Math.round(t.cx),
            y: Math.round(t.bottomMouthY),
            r: Math.round(t.mouthHitRadius),
          });
        }
        return {
          mouths,
          undo: {
            x: Math.round(self.layout.undoBtn.x),
            y: Math.round(self.layout.undoBtn.y),
            r: Math.round(self.layout.undoBtn.hitRadius),
          },
          restart: {
            x: Math.round(self.layout.restartBtn.x),
            y: Math.round(self.layout.restartBtn.y),
            r: Math.round(self.layout.restartBtn.hitRadius),
          },
          mute: {
            x: Math.round(self.layout.muteBtn.x),
            y: Math.round(self.layout.muteBtn.y),
            r: Math.round(self.layout.muteBtn.hitRadius),
          },
          timer: {
            x: Math.round(self.layout.timerBtn.x),
            y: Math.round(self.layout.timerBtn.y),
            r: Math.round(self.layout.timerBtn.hitRadius),
          },
        };
      },
    };
  }
}
