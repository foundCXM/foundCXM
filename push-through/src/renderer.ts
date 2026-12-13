import { ButtonLayout, LayoutMetrics, TubeLayout } from './layout';
import { clamp, easeInOutCubic, easeOutCubic } from './spring';
import { BallColor, GameScreen, LevelPhase, Move, TubeEnd } from './types';

export interface BallRenderItem {
  id: number;
  color: BallColor;
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  alpha: number;
  inTube: number; // -1 if flying or held
  zOrder: number; // 0 = inside tube, 1 = exiting/entering/held
}

export interface MouthRipple {
  tubeIndex: number;
  end: TubeEnd;
  progress: number; // 0..1
}

export interface TubeVisualState {
  topDip: number;       // positive = dipped inward
  bottomDip: number;    // positive = dipped inward
  topHover: number;     // 0..1
  bottomHover: number;  // 0..1
  liquidLevel: number;  // 0..1
  liquidColor: BallColor;
}

export interface RenderFrameState {
  screen: GameScreen;
  time: number;
  level: number;
  phase: LevelPhase;
  outlineProgress: number; // 0..1 hairline draw-in
  fillProgress: number;    // 0..1 solid matte fill fade-in
  sceneAlpha: number;      // 1 normally, fades on level transition
  celebrateProgress: number; // 0..1
  tubes: TubeVisualState[];
  balls: BallRenderItem[];
  ripples: MouthRipple[];
  canUndo: boolean;
  undoHover: number;
  undoPress: number;
  restartHover: number;
  restartPress: number;
  muted: boolean;
  muteHover: number;
  mutePress: number;
  timerMode: boolean;
  timerHover: number;
  timerPress: number;
  timerRemaining: number;
  timerDuration: number;
  timerExpired: boolean;
  timerExpiredPulse: number;
  tutorialAlpha: number;
  tutorialTarget: Move | null;
  tutorialPhase: number;
  gamepadFocusTube: number; // -1 when inactive
}

interface ColorPalette {
  core: string;
  mid: string;
  deep: string;
  highlight: string;
  glowRgb: string;
  liquidTop: string;
  liquidBottom: string;
}

const BALL_PALETTES: Record<BallColor, ColorPalette> = {
  amber: {
    core: '#F7AF45',
    mid: '#D97B1C',
    deep: '#5C2A07',
    highlight: '#FFF3DC',
    glowRgb: '245, 166, 56',
    liquidTop: 'rgba(255, 184, 77, 0.34)',
    liquidBottom: 'rgba(217, 119, 26, 0.14)',
  },
  violet: {
    core: '#A67BFF',
    mid: '#7645DB',
    deep: '#2E1463',
    highlight: '#F3EBFF',
    glowRgb: '162, 118, 255',
    liquidTop: 'rgba(182, 142, 255, 0.34)',
    liquidBottom: 'rgba(118, 69, 219, 0.14)',
  },
  teal: {
    core: '#3BE0C6',
    mid: '#1BA08C',
    deep: '#093D36',
    highlight: '#E4FFF9',
    glowRgb: '56, 218, 192',
    liquidTop: 'rgba(84, 235, 210, 0.34)',
    liquidBottom: 'rgba(24, 152, 134, 0.14)',
  },
  pearl: {
    core: '#F2F4F8',
    mid: '#CFD4E0',
    deep: '#6C7284',
    highlight: '#FFFFFF',
    glowRgb: '234, 239, 252',
    liquidTop: 'rgba(235, 240, 255, 0.25)',
    liquidBottom: 'rgba(180, 190, 215, 0.1)',
  },
};

export class Renderer {
  private grainPattern: CanvasPattern | null = null;

  private ensureGrainPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
    if (this.grainPattern) return this.grainPattern;
    const size = 128;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');
    if (!octx) return null;

    const img = octx.createImageData(size, size);
    const data = img.data;
    // Deterministic fine satin micro-grain
    let seed = 1337;
    for (let i = 0; i < data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) | 0;
      const v = ((seed >>> 24) & 0xff);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 8; // ultra-subtle milky satin texture
    }
    octx.putImageData(img, 0, 0);
    this.grainPattern = ctx.createPattern(off, 'repeat');
    return this.grainPattern;
  }

  render(ctx: CanvasRenderingContext2D, layout: LayoutMetrics, state: RenderFrameState): void {
    const { viewW, viewH } = layout;

    // 1. Obsidian background (#07070A) with faint velvet vignette + micro-grain
    ctx.save();
    ctx.fillStyle = '#07070A';
    ctx.fillRect(0, 0, viewW, viewH);

    const bgGrad = ctx.createRadialGradient(
      viewW * 0.5,
      viewH * 0.44,
      Math.min(viewW, viewH) * 0.05,
      viewW * 0.5,
      viewH * 0.48,
      Math.max(viewW, viewH) * 0.72
    );
    bgGrad.addColorStop(0, '#0C0C12');
    bgGrad.addColorStop(0.55, '#08080C');
    bgGrad.addColorStop(1, '#060608');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    const grain = this.ensureGrainPattern(ctx);
    if (grain) {
      ctx.fillStyle = grain;
      ctx.fillRect(0, 0, viewW, viewH);
    }

    if (state.screen === 'title') {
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

    // Top-right mute & timer icons stay steady across level fade transitions
    this.drawTimerToggleIcon(
      ctx,
      layout.timerBtn,
      state.timerMode,
      state.timerHover,
      state.timerPress
    );
    this.drawMuteIcon(ctx, layout.muteBtn, state.muted, state.muteHover, state.mutePress);

    ctx.globalAlpha = clamp(state.sceneAlpha, 0, 1);

    // 2. Top level dots (wordless progression) + optional relaxed timer hairline
    this.drawLevelDots(ctx, layout, state.level);
    if (state.timerMode) {
      this.drawRelaxedTimer(ctx, layout, state);
    }

    // 3. Tubes back layer (matte-black moulded shapes + recessed channels + rim lighting)
    for (let i = 0; i < layout.tubes.length; i++) {
      const tubeLayout = layout.tubes[i];
      const tubeVis = state.tubes[i];
      if (!tubeVis) continue;
      this.drawTubeBack(ctx, tubeLayout, tubeVis, state, layout.ballRadius, grain);
    }

    // 4. Balls inside tubes (zOrder === 0)
    const inTubeBalls = state.balls.filter((b) => b.zOrder === 0);
    for (const ball of inTubeBalls) {
      this.drawBall(ctx, ball, layout.ballRadius, state.fillProgress);
    }

    // 5. Tube front satin glass/ceramic lip sheen, liquid glow overlay & hairline mouths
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

    // 6. Mouth tap ripples
    for (const ripple of state.ripples) {
      const t = layout.tubes[ripple.tubeIndex];
      if (!t) continue;
      const ry = ripple.end === 'top' ? t.topMouthY : t.bottomMouthY;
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

    // 7. Hand cradle hairline arc below tubes
    this.drawHandCradle(ctx, layout, state);

    // 8. Flying & held balls (zOrder === 1) rendered cleanly on top
    const foregroundBalls = state.balls.filter((b) => b.zOrder >= 1);
    for (const ball of foregroundBalls) {
      this.drawBall(ctx, ball, layout.ballRadius, state.fillProgress);
    }

    // 9. Wordless Undo & Restart hairline icons
    this.drawUndoIcon(ctx, layout.undoBtn, state.canUndo, state.undoHover, state.undoPress);
    this.drawRestartIcon(ctx, layout.restartBtn, state.restartHover, state.restartPress);

    // 10. Level 1 muted-grey tapping hand tutorial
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

  private drawTubeBack(
    ctx: CanvasRenderingContext2D,
    tube: TubeLayout,
    vis: TubeVisualState,
    state: RenderFrameState,
    ballR: number,
    grain: CanvasPattern | null
  ): void {
    const { cx, topY, bottomY, width, height } = tube;
    const halfW = width * 0.5;
    const left = cx - halfW;
    const right = cx + halfW;
    const fillAlpha = easeOutCubic(state.fillProgress);
    const liquidColorPalette = BALL_PALETTES[vis.liquidColor];

    // Soft ambient shadow beneath/behind the moulded ceramic tube
    if (fillAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha *= fillAlpha;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
      ctx.shadowBlur = ballR * 1.15;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = ballR * 0.35;

      this.traceTubeBodyPath(ctx, left, topY, width, height, ballR * 0.42);
      ctx.fillStyle = '#0B0B10';
      ctx.fill();
      ctx.restore();

      // Main moulded matte-black ceramic body
      ctx.save();
      ctx.globalAlpha *= fillAlpha;
      this.traceTubeBodyPath(ctx, left, topY, width, height, ballR * 0.42);
      ctx.clip();

      // Soft cylindrical matte-black ceramic gradient
      const bodyGrad = ctx.createLinearGradient(left, 0, right, 0);
      bodyGrad.addColorStop(0, '#111118');
      bodyGrad.addColorStop(0.18, '#1B1B25');
      bodyGrad.addColorStop(0.45, '#15151E');
      bodyGrad.addColorStop(0.78, '#0E0E15');
      bodyGrad.addColorStop(1, '#09090E');
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(left - 2, topY - 2, width + 4, height + 4);

      // Subtle satin micro-grain on the ceramic surface
      if (grain) {
        ctx.fillStyle = grain;
        ctx.fillRect(left, topY, width, height);
      }

      // Inner recessed channel where balls sit
      const channelInset = Math.max(3.5, ballR * 0.2);
      const chLeft = left + channelInset;
      const chW = width - channelInset * 2;
      const chGrad = ctx.createLinearGradient(chLeft, 0, chLeft + chW, 0);
      chGrad.addColorStop(0, '#050508');
      chGrad.addColorStop(0.16, '#0A0A10');
      chGrad.addColorStop(0.5, '#0D0D14');
      chGrad.addColorStop(0.84, '#09090F');
      chGrad.addColorStop(1, '#040407');
      ctx.fillStyle = chGrad;
      ctx.fillRect(chLeft, topY, chW, height);

      // Liquid glow filling from the bottom when tube is solved
      if (vis.liquidLevel > 0.005) {
        this.drawLiquidGlow(ctx, left, topY, width, height, vis.liquidLevel, liquidColorPalette, state.time);
      }

      ctx.restore();

      // Faint rim light along the outer left/top-left moulded contour
      ctx.save();
      ctx.globalAlpha *= fillAlpha;
      const rimGrad = ctx.createLinearGradient(left, topY, right, bottomY);
      const glowBoost = vis.liquidLevel * 0.16;
      rimGrad.addColorStop(0, `rgba(255, 255, 255, ${0.145 + glowBoost})`);
      rimGrad.addColorStop(0.35, `rgba(255, 255, 255, ${0.06 + glowBoost * 0.5})`);
      rimGrad.addColorStop(0.7, 'rgba(255, 255, 255, 0.02)');
      rimGrad.addColorStop(1, 'rgba(255, 255, 255, 0.05)');
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = 1;
      this.traceTubeBodyPath(ctx, left + 0.5, topY + 0.5, width - 1, height - 1, ballR * 0.42);
      ctx.stroke();

      // Subtle vertical satin specular sheen strip on left shoulder
      const sheenX = left + width * 0.11;
      const sheenGrad = ctx.createLinearGradient(0, topY + 12, 0, bottomY - 12);
      sheenGrad.addColorStop(0, 'rgba(255,255,255,0)');
      sheenGrad.addColorStop(0.2, 'rgba(255,255,255,0.038)');
      sheenGrad.addColorStop(0.8, 'rgba(255,255,255,0.025)');
      sheenGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = sheenGrad;
      ctx.lineWidth = Math.max(1.5, ballR * 0.09);
      ctx.beginPath();
      ctx.moveTo(sheenX, topY + ballR * 0.5);
      ctx.lineTo(sheenX, bottomY - ballR * 0.5);
      ctx.stroke();

      ctx.restore();
    }

    // Hairline draw-in outline (animated when new level starts)
    if (state.outlineProgress < 1 || fillAlpha < 0.99) {
      const drawP = easeInOutCubic(state.outlineProgress);
      const fadeOut = 1 - fillAlpha * 0.72;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.26 * fadeOut})`;
      ctx.lineWidth = 1;
      const sideLen = height - ballR * 0.3;
      const drawnLen = sideLen * drawP;
      // Left wall draws top-to-bottom
      ctx.beginPath();
      ctx.moveTo(left, topY + ballR * 0.15);
      ctx.lineTo(left, topY + ballR * 0.15 + drawnLen);
      ctx.stroke();
      // Right wall draws bottom-to-top
      ctx.beginPath();
      ctx.moveTo(right, bottomY - ballR * 0.15);
      ctx.lineTo(right, bottomY - ballR * 0.15 - drawnLen);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawLiquidGlow(
    ctx: CanvasRenderingContext2D,
    left: number,
    topY: number,
    width: number,
    height: number,
    level: number,
    palette: ColorPalette,
    time: number
  ): void {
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
      const wave =
        Math.sin(frac * Math.PI * 2 + time * 2.2) * waveAmp * 0.65 +
        Math.cos(frac * Math.PI * 3 - time * 1.5) * waveAmp * 0.35;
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

    // Luminous hairline meniscus crest at the top of the rising liquid
    if (level < 0.995) {
      ctx.beginPath();
      for (let s = 0; s <= steps; s++) {
        const frac = s / steps;
        const px = left + width * frac;
        const wave =
          Math.sin(frac * Math.PI * 2 + time * 2.2) * waveAmp * 0.65 +
          Math.cos(frac * Math.PI * 3 - time * 1.5) * waveAmp * 0.35;
        if (s === 0) ctx.moveTo(px, surfaceY + wave);
        else ctx.lineTo(px, surfaceY + wave);
      }
      ctx.strokeStyle = `rgba(${palette.glowRgb}, ${0.58 * clamp(level * 4, 0, 1)})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawTubeFrontAndMouths(
    ctx: CanvasRenderingContext2D,
    tube: TubeLayout,
    vis: TubeVisualState,
    state: RenderFrameState,
    ballR: number,
    isGamepadFocused: boolean
  ): void {
    const { cx, topY, bottomY, width, height } = tube;
    const halfW = width * 0.5;
    const left = cx - halfW;
    const fillAlpha = easeOutCubic(state.fillProgress);

    // Subtle colored liquid sheen over the front of the tube when solved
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

    // Draw top & bottom hairline mouths with soft-button dip
    const drawP = easeInOutCubic(state.outlineProgress);
    this.drawMouth(
      ctx,
      cx,
      topY,
      width,
      ballR,
      'top',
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
      'bottom',
      vis.bottomDip,
      vis.bottomHover,
      drawP,
      vis.liquidLevel,
      vis.liquidColor,
      isGamepadFocused
    );
  }

  private drawMouth(
    ctx: CanvasRenderingContext2D,
    cx: number,
    mouthY: number,
    tubeWidth: number,
    ballR: number,
    end: TubeEnd,
    dip: number,
    hover: number,
    drawProgress: number,
    liquidLevel: number,
    liquidColor: BallColor,
    isFocused: boolean
  ): void {
    const dir = end === 'top' ? 1 : -1;
    // Dip shifts mouth inward like a soft rubber button
    const y = mouthY + dir * dip;
    const rx = tubeWidth * 0.48 - Math.abs(dip) * 0.14;
    const ry = Math.max(4.5, ballR * 0.24);

    ctx.save();

    // Faint dark opening interior
    if (drawProgress > 0.35) {
      const openAlpha = clamp((drawProgress - 0.35) / 0.65, 0, 1);
      ctx.fillStyle = `rgba(5, 5, 8, ${0.82 * openAlpha})`;
      ctx.beginPath();
      ctx.ellipse(cx, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hairline mouth ellipse (draws smoothly from 0..2PI during new level)
    const sweep = Math.PI * 2 * clamp(drawProgress, 0, 1);
    if (sweep > 0.02) {
      const baseAlpha = 0.17 + hover * 0.24 + clamp(dip / 8, 0, 1) * 0.18 + (isFocused ? 0.14 : 0);
      ctx.strokeStyle =
        liquidLevel > 0.4
          ? `rgba(${BALL_PALETTES[liquidColor].glowRgb}, ${Math.min(0.6, baseAlpha + liquidLevel * 0.2)})`
          : `rgba(255, 255, 255, ${Math.min(0.55, baseAlpha)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const startAngle = end === 'top' ? -Math.PI * 0.5 : Math.PI * 0.5;
      ctx.ellipse(cx, y, rx, ry, 0, startAngle, startAngle + sweep);
      ctx.stroke();
    }

    // Subtle hairline directional notch outside mouth (minimalist push affordance)
    if (drawProgress > 0.7) {
      const notchAlpha =
        clamp((drawProgress - 0.7) / 0.3, 0, 1) * (0.14 + hover * 0.28 + clamp(dip / 8, 0, 1) * 0.16);
      const notchY = y - dir * (ry + Math.max(7, ballR * 0.34)) + dir * dip * 0.35;
      const notchW = Math.max(4, ballR * 0.2);
      const notchH = Math.max(2.5, ballR * 0.12);

      ctx.strokeStyle = `rgba(255, 255, 255, ${notchAlpha})`;
      ctx.lineWidth = 1;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - notchW, notchY - dir * notchH);
      ctx.lineTo(cx, notchY + dir * notchH);
      ctx.lineTo(cx + notchW, notchY - dir * notchH);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawBall(
    ctx: CanvasRenderingContext2D,
    ball: BallRenderItem,
    radius: number,
    fillProgress: number
  ): void {
    const alpha = clamp(ball.alpha * easeOutCubic(fillProgress), 0, 1);
    if (alpha <= 0.01) return;

    const palette = BALL_PALETTES[ball.color];
    const r = radius;

    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(ball.x, ball.y);
    ctx.scale(ball.scaleX, ball.scaleY);

    // 1. Soft ambient color glow spill
    const haloR = r * 1.68;
    const halo = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, haloR);
    halo.addColorStop(0, `rgba(${palette.glowRgb}, 0.22)`);
    halo.addColorStop(0.55, `rgba(${palette.glowRgb}, 0.07)`);
    halo.addColorStop(1, `rgba(${palette.glowRgb}, 0)`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, haloR, 0, Math.PI * 2);
    ctx.fill();

    // 2. Smooth milky satin sphere gradient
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

    // 3. Subtle translucent bottom bounce rim light (milky alabaster depth)
    const rimGrad = ctx.createRadialGradient(r * 0.22, r * 0.36, r * 0.1, 0, 0, r);
    rimGrad.addColorStop(0, `rgba(${palette.glowRgb}, 0.24)`);
    rimGrad.addColorStop(0.65, 'rgba(255,255,255,0)');
    rimGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rimGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // 4. One soft diffuse highlight in upper-left quadrant
    ctx.save();
    ctx.translate(-r * 0.3, -r * 0.32);
    ctx.rotate(-Math.PI * 0.22);
    const hlGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.44);
    hlGrad.addColorStop(0, 'rgba(255, 255, 255, 0.52)');
    hlGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.16)');
    hlGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = hlGrad;
    ctx.scale(1.18, 0.72);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  private drawHandCradle(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderFrameState
  ): void {
    const { handX, handY, ballRadius } = layout;
    const p = easeOutCubic(state.outlineProgress);
    if (p <= 0.01) return;

    ctx.save();
    const arcR = ballRadius * 1.42;
    const sweep = Math.PI * 0.56 * p;
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.14 * p})`;
    ctx.lineWidth = 1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(handX, handY, arcR, Math.PI * 0.5 - sweep * 0.5, Math.PI * 0.5 + sweep * 0.5);
    ctx.stroke();
    ctx.restore();
  }

  private drawLevelDots(ctx: CanvasRenderingContext2D, layout: LayoutMetrics, level: number): void {
    const { cx, dotsY } = layout;
    // Show clean muted-grey dots for level progression.
    // Levels 1..10: show up to max(5, level) dots? Actually even cleaner:
    // Show `tens` hollow hairline rings + `ones` small filled dots, or for levels 1..10 simply `level` dots
    // with a subtle horizon of dim dots? Prompt: "Level shown as small dots."
    // Showing exact level count as small dots (e.g., 1 dot for level 1, 2 for level 2, up to 10;
    // for level > 10, compact tens-rings + ones-dots) is immediately legible, wordless, and never overflows!
    const tens = Math.floor((level - 1) / 10);
    const ones = ((level - 1) % 10) + 1;
    const totalItems = tens + ones;
    const spacing = 12;
    const startX = cx - ((totalItems - 1) * spacing) * 0.5;

    ctx.save();
    for (let i = 0; i < totalItems; i++) {
      const x = startX + i * spacing;
      if (i < tens) {
        // Group-of-10 hairline ring
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, dotsY, 3.2, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const isCurrent = i === totalItems - 1;
        ctx.fillStyle = isCurrent ? 'rgba(255, 255, 255, 0.58)' : 'rgba(255, 255, 255, 0.22)';
        ctx.beginPath();
        ctx.arc(x, dotsY, isCurrent ? 2.4 : 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawUndoIcon(
    ctx: CanvasRenderingContext2D,
    btn: { x: number; y: number; iconRadius: number },
    enabled: boolean,
    hover: number,
    press: number
  ): void {
    const r = btn.iconRadius;
    const scale = 1 - press * 0.14;
    const alpha = enabled ? 0.34 + hover * 0.32 + press * 0.16 : 0.12;

    ctx.save();
    ctx.translate(btn.x, btn.y + press * 1.5);
    ctx.scale(scale, scale);
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Minimalist curved undo arrow
    ctx.beginPath();
    ctx.arc(0, r * 0.15, r * 0.72, -Math.PI * 0.85, Math.PI * 0.38, false);
    ctx.stroke();

    // Arrowhead at top-left end of arc
    const ax = Math.cos(-Math.PI * 0.85) * r * 0.72;
    const ay = r * 0.15 + Math.sin(-Math.PI * 0.85) * r * 0.72;
    ctx.beginPath();
    ctx.moveTo(ax - r * 0.08, ay - r * 0.42);
    ctx.lineTo(ax - r * 0.12, ay + r * 0.05);
    ctx.lineTo(ax + r * 0.36, ay + r * 0.02);
    ctx.stroke();

    ctx.restore();
  }

  private drawRestartIcon(
    ctx: CanvasRenderingContext2D,
    btn: { x: number; y: number; iconRadius: number },
    hover: number,
    press: number
  ): void {
    const r = btn.iconRadius;
    const scale = 1 - press * 0.14;
    const alpha = 0.34 + hover * 0.32 + press * 0.16;

    ctx.save();
    ctx.translate(btn.x, btn.y + press * 1.5);
    ctx.scale(scale, scale);
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Minimalist open circular arrow
    const startA = -Math.PI * 0.35;
    const endA = Math.PI * 1.32;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.74, startA, endA, false);
    ctx.stroke();

    // Small arrowhead at startA pointing clockwise
    const ax = Math.cos(startA) * r * 0.74;
    const ay = Math.sin(startA) * r * 0.74;
    ctx.beginPath();
    ctx.moveTo(ax - r * 0.36, ay - r * 0.08);
    ctx.lineTo(ax + r * 0.08, ay + r * 0.06);
    ctx.lineTo(ax + r * 0.04, ay - r * 0.38);
    ctx.stroke();

    ctx.restore();
  }

  private drawTutorialHand(
    ctx: CanvasRenderingContext2D,
    tube: TubeLayout,
    end: TubeEnd,
    ballR: number,
    phase: number,
    alpha: number
  ): void {
    // 2.2s smooth tap loop: 0..0.35 hover in, 0.35..0.52 tap down, 0.52..0.75 lift, 0.75..1.0 rest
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

    const mouthY = end === 'top' ? tube.topMouthY : tube.bottomMouthY;
    const s = Math.max(0.75, Math.min(1.15, ballR / 24));

    // Faint expanding hairline tap ring on the mouth
    if (rippleP >= 0 && rippleP <= 1) {
      const rp = easeOutCubic(rippleP);
      ctx.save();
      ctx.globalAlpha *= alpha * (1 - rp) * 0.42;
      ctx.strokeStyle = 'rgba(200, 204, 218, 0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(tube.cx, mouthY, 8 * s + rp * 18 * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Small muted-grey vector hand tapping the mouth
    const handX = tube.cx + 15 * s - tapOffset * 6 * s;
    const handY = mouthY + (end === 'top' ? -13 : 13) * s + tapOffset * (end === 'top' ? 8 : -8) * s;

    ctx.save();
    ctx.globalAlpha *= alpha * 0.58;
    ctx.translate(handX, handY);
    ctx.scale(s, s);
    ctx.rotate(-0.32 - tapOffset * 0.12);

    ctx.strokeStyle = 'rgba(186, 190, 204, 0.9)';
    ctx.fillStyle = 'rgba(130, 134, 148, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Clean minimalist pointing-finger hand silhouette
    ctx.beginPath();
    // Index finger tip at (0, 0)
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(2.4, -0.5, 2.8, 2.5);
    ctx.lineTo(3.2, 10.5);
    // Middle finger knuckle bump
    ctx.quadraticCurveTo(5.8, 9.8, 6.4, 12.2);
    // Ring finger knuckle bump
    ctx.quadraticCurveTo(8.8, 11.6, 9.4, 14.0);
    // Pinky & palm outer edge
    ctx.quadraticCurveTo(11.4, 14.2, 11.2, 17.5);
    ctx.quadraticCurveTo(10.8, 22.8, 5.4, 23.6);
    ctx.quadraticCurveTo(-0.8, 24.0, -3.2, 19.6);
    // Thumb tuck
    ctx.lineTo(-5.8, 15.2);
    ctx.quadraticCurveTo(-7.0, 13.0, -4.8, 12.0);
    ctx.quadraticCurveTo(-3.2, 11.4, -2.2, 13.4);
    // Back up index finger
    ctx.lineTo(-2.4, 2.6);
    ctx.quadraticCurveTo(-2.2, -0.4, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private traceTubeBodyPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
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

  private drawTitleScreen(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderFrameState
  ): void {
    const { viewW, viewH, cx } = layout;
    const minDim = Math.min(viewW, viewH);

    // One softly breathing pearl centered on the obsidian canvas
    const pearlR = clamp(minDim * 0.064, 20, 36);
    const breathWave = Math.sin(state.time * 1.15);
    const pearlScale = 1 + breathWave * 0.032;
    const pearlY = viewH * 0.51 + Math.sin(state.time * 0.95) * 3.2;

    // Extra soft outer breathing halo behind the pearl
    ctx.save();
    const outerHaloR = pearlR * (2.6 + breathWave * 0.22);
    const outerHalo = ctx.createRadialGradient(cx, pearlY, pearlR * 0.4, cx, pearlY, outerHaloR);
    outerHalo.addColorStop(0, `rgba(234, 239, 252, ${0.11 + breathWave * 0.025})`);
    outerHalo.addColorStop(0.55, `rgba(234, 239, 252, ${0.035 + breathWave * 0.01})`);
    outerHalo.addColorStop(1, 'rgba(234, 239, 252, 0)');
    ctx.fillStyle = outerHalo;
    ctx.beginPath();
    ctx.arc(cx, pearlY, outerHaloR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    this.drawBall(
      ctx,
      {
        id: 0,
        color: 'pearl',
        x: cx,
        y: pearlY,
        scaleX: pearlScale,
        scaleY: pearlScale,
        alpha: 1,
        inTube: -1,
        zOrder: 1,
      },
      pearlR,
      1
    );

    // "push through" in thin, lowercase, widely spaced milky-white type
    const titleSize = clamp(minDim * 0.056, 17, 28);
    const titleTracking = titleSize * 0.36;
    const titleY = Math.max(layout.muteBtn.y + 44, pearlY - pearlR * 2.75);

    ctx.save();
    ctx.font = `200 ${titleSize.toFixed(1)}px "Helvetica Neue", "Inter", "Avenir Next", "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(242, 244, 248, 0.88)';
    ctx.textBaseline = 'middle';
    this.drawTrackedText(ctx, 'push through', cx, titleY, titleTracking);

    // Whisper-quiet tap cue below the pearl
    const cueSize = clamp(minDim * 0.028, 10.5, 13);
    const cueTracking = cueSize * 0.28;
    const cueY = Math.min(viewH - 36, pearlY + pearlR * 3.1);
    const cueAlpha = 0.24 + Math.sin(state.time * 1.35) * 0.07;

    ctx.font = `200 ${cueSize.toFixed(1)}px "Helvetica Neue", "Inter", "Avenir Next", "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = `rgba(242, 244, 248, ${cueAlpha.toFixed(3)})`;
    this.drawTrackedText(ctx, 'tap to begin', cx, cueY, cueTracking);
    ctx.restore();
  }

  private drawTrackedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    cx: number,
    y: number,
    tracking: number
  ): void {
    const chars = Array.from(text);
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const totalW =
      widths.reduce((sum, w) => sum + w, 0) + Math.max(0, chars.length - 1) * tracking;
    let cursorX = cx - totalW * 0.5;
    ctx.textAlign = 'left';
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], cursorX, y);
      cursorX += widths[i] + tracking;
    }
  }

  private drawMuteIcon(
    ctx: CanvasRenderingContext2D,
    btn: ButtonLayout,
    muted: boolean,
    hover: number,
    press: number
  ): void {
    const r = btn.iconRadius;
    const scale = 1 - press * 0.14;
    const baseAlpha = muted ? 0.24 : 0.34;
    const alpha = baseAlpha + hover * 0.32 + press * 0.16;

    ctx.save();
    ctx.translate(btn.x, btn.y + press * 1.5);
    ctx.scale(scale, scale);
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Minimalist hairline speaker silhouette (left side)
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
      // Crisp tiny muted 'x' beside speaker
      ctx.beginPath();
      ctx.moveTo(r * 0.32, -r * 0.24);
      ctx.lineTo(r * 0.74, r * 0.24);
      ctx.moveTo(r * 0.74, -r * 0.24);
      ctx.lineTo(r * 0.32, r * 0.24);
      ctx.stroke();
    } else {
      // Two gentle sound-wave arcs
      ctx.beginPath();
      ctx.arc(r * 0.06, 0, r * 0.38, -Math.PI * 0.32, Math.PI * 0.32);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(r * 0.06, 0, r * 0.68, -Math.PI * 0.34, Math.PI * 0.34);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawTimerToggleIcon(
    ctx: CanvasRenderingContext2D,
    btn: ButtonLayout,
    enabled: boolean,
    hover: number,
    press: number
  ): void {
    const r = btn.iconRadius;
    const scale = 1 - press * 0.14;
    const baseAlpha = enabled ? 0.62 : 0.26;
    const alpha = baseAlpha + hover * 0.28 + press * 0.14;

    ctx.save();
    ctx.translate(btn.x, btn.y + press * 1.5);
    ctx.scale(scale, scale);
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Minimalist hairline stopwatch circle
    ctx.beginPath();
    ctx.arc(0, r * 0.08, r * 0.64, 0, Math.PI * 2);
    ctx.stroke();

    // Tiny top crown stem
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, -r * 0.72);
    ctx.lineTo(r * 0.2, -r * 0.72);
    ctx.stroke();

    // Minimalist clock hands
    ctx.beginPath();
    ctx.moveTo(0, r * 0.08);
    ctx.lineTo(0, -r * 0.28);
    ctx.moveTo(0, r * 0.08);
    ctx.lineTo(r * 0.28, r * 0.22);
    ctx.stroke();

    // Subtle active indicator dot below stopwatch when relaxed timer mode is enabled
    if (enabled) {
      ctx.fillStyle = `rgba(242, 244, 248, ${Math.min(0.85, alpha + 0.1)})`;
      ctx.beginPath();
      ctx.arc(0, r * 1.02, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawRelaxedTimer(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderFrameState
  ): void {
    const firstTube = layout.tubes[0];
    const tubeTopY = firstTube ? firstTube.topY : layout.dotsY + 48;
    const barY = Math.min(layout.dotsY + 17, (layout.dotsY + tubeTopY) * 0.5);
    const frac =
      state.timerDuration > 0 ? clamp(state.timerRemaining / state.timerDuration, 0, 1) : 0;

    const barW = clamp(layout.viewW * 0.26, 68, 116);
    const leftX = layout.cx - barW * 0.5;

    ctx.save();

    // Whisper-thin background track
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(leftX, barY);
    ctx.lineTo(leftX + barW, barY);
    ctx.stroke();

    // Active hairline progress (fades gently into warm muted amber when low/expired)
    if (frac > 0.002) {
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
      // Gentle calm amber glow cue on expiry (no harsh fail)
      const pulse = 0.22 + state.timerExpiredPulse * 0.35 + Math.sin(state.time * 1.6) * 0.06;
      ctx.strokeStyle = `rgba(245, 166, 56, ${clamp(pulse, 0.1, 0.6)})`;
      ctx.beginPath();
      ctx.moveTo(leftX, barY);
      ctx.lineTo(leftX + barW, barY);
      ctx.stroke();
    }

    // Tiny muted digits centered cleanly beside the bar
    const secs = Math.max(0, Math.ceil(state.timerRemaining));
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    const label = `${mins}:${rem < 10 ? '0' : ''}${rem}`;

    ctx.font = '300 10px "Helvetica Neue", "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = state.timerExpired
      ? `rgba(245, 175, 82, ${(0.42 + state.timerExpiredPulse * 0.28).toFixed(3)})`
      : 'rgba(242, 244, 248, 0.34)';
    ctx.fillText(label, leftX + barW + 8, barY + 0.5);

    ctx.restore();
  }
}
