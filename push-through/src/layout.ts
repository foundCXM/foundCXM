import { BALLS_PER_TUBE } from './puzzle';
import { TubeEnd } from './types';

export interface TubeLayout {
  index: number;
  cx: number;
  topY: number;
  bottomY: number;
  width: number;
  height: number;
  slotY: number[];
  topMouthY: number;
  bottomMouthY: number;
  mouthHitRadius: number;
}

export interface ButtonLayout {
  x: number;
  y: number;
  iconRadius: number;
  hitRadius: number;
}

export interface LayoutMetrics {
  viewW: number;
  viewH: number;
  cx: number;
  ballRadius: number;
  slotPitch: number;
  tubes: TubeLayout[];
  handX: number;
  handY: number;
  dotsY: number;
  undoBtn: ButtonLayout;
  restartBtn: ButtonLayout;
  muteBtn: ButtonLayout;
  timerBtn: ButtonLayout;
  scale: number;
}

export function computeLayout(viewW: number, viewH: number, tubeCount: number): LayoutMetrics {
  const safeW = Math.max(240, viewW);
  const safeH = Math.max(280, viewH);
  const cx = safeW * 0.5;
  const isShort = safeH < 460;

  // Reserve breathing room at top (for host menu & level dots) and bottom (for held pearl & icons)
  const topReserve = isShort ? Math.max(38, safeH * 0.13) : Math.max(54, safeH * 0.13);
  const bottomReserve = isShort ? Math.max(76, safeH * 0.24) : Math.max(118, safeH * 0.24);
  const availH = Math.max(120, safeH - topReserve - bottomReserve);

  // Horizontal budget: keep portrait proportions even on wide desktop screens
  const maxBoardW = Math.min(safeW * 0.88, safeH * 0.62, 460);

  // Determine ballRadius from both vertical and horizontal constraints
  // Vertical: 4 slots (pitch ~ 2.16r) + top/bottom mouth clearance (~ 2.2r) => ~ 11.4r total tube height + mouth breathing
  const maxBallFromH = availH / 11.4;

  // Horizontal: tubeCount tubes of width ~ 2.52r + gaps of ~ 1.25r between tubes
  const totalWidthInR = tubeCount * 2.52 + (tubeCount - 1) * 1.25;
  const maxBallFromW = maxBoardW / totalWidthInR;

  const ballRadius = Math.max(10, Math.min(maxBallFromH, maxBallFromW, 34));
  const slotPitch = ballRadius * 2.16;
  const tubeWidth = ballRadius * 2.56;
  const tubeHeight = slotPitch * BALLS_PER_TUBE + ballRadius * 0.72;
  const tubeGap = ballRadius * 1.25;

  // Vertical placement of tubes
  const tubesCenterY = topReserve + availH * 0.49;
  const tubeTopY = tubesCenterY - tubeHeight * 0.5;
  const tubeBottomY = tubesCenterY + tubeHeight * 0.5;

  const totalTubesW = tubeCount * tubeWidth + (tubeCount - 1) * tubeGap;
  const startX = cx - totalTubesW * 0.5 + tubeWidth * 0.5;

  const tubes: TubeLayout[] = [];
  const mouthHitRadius = Math.max(24, ballRadius * 1.55);

  for (let i = 0; i < tubeCount; i++) {
    const tCx = startX + i * (tubeWidth + tubeGap);
    const slotY: number[] = [];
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
      mouthHitRadius,
    });
  }

  // Level dots centered cleanly above the tubes
  const dotsY = Math.max(22, Math.min(tubeTopY - ballRadius * 2.1, topReserve * 0.56));

  // Held pearl below the tubes (clamped so it never clips bottom edge on short screens)
  const minBottomMargin = Math.max(28, ballRadius * 1.75);
  const desiredHandY = tubeBottomY + Math.max(ballRadius * 2.45, bottomReserve * 0.5);
  const handY = Math.min(safeH - minBottomMargin, desiredHandY);
  const handX = cx;

  // Undo (left) and Restart (right) icons flanking the held pearl cleanly
  const iconRadius = Math.max(9.5, Math.min(ballRadius * 0.46, 13));
  const hitRadius = Math.max(24, iconRadius * 2.4);
  const maxSafeOffset = Math.max(ballRadius * 2.6, cx - hitRadius - 8);
  const btnOffset = Math.min(
    maxSafeOffset,
    Math.max(ballRadius * 3.8, Math.min(maxBoardW * 0.36, 138))
  );

  const undoBtn: ButtonLayout = {
    x: cx - btnOffset,
    y: handY,
    iconRadius,
    hitRadius,
  };

  const restartBtn: ButtonLayout = {
    x: cx + btnOffset,
    y: handY,
    iconRadius,
    hitRadius,
  };

  // Top-right minimalist icons: Mute (far right) and optional Relaxed Timer toggle (to its left)
  const topIconR = Math.max(9, Math.min(ballRadius * 0.42, 11.5));
  const topHitR = Math.max(22, topIconR * 2.2);
  const rightMargin = Math.max(28, Math.min(safeW * 0.07, 42));
  const topBtnY = Math.max(28, dotsY);
  const topBtnSpacing = Math.max(44, topHitR * 2.05);

  const muteBtn: ButtonLayout = {
    x: safeW - rightMargin,
    y: topBtnY,
    iconRadius: topIconR,
    hitRadius: topHitR,
  };

  const timerBtn: ButtonLayout = {
    x: muteBtn.x - topBtnSpacing,
    y: topBtnY,
    iconRadius: topIconR,
    hitRadius: topHitR,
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
    scale: ballRadius / 26,
  };
}

export function getMouthPosition(tube: TubeLayout, end: TubeEnd): { x: number; y: number } {
  return {
    x: tube.cx,
    y: end === 'top' ? tube.topMouthY : tube.bottomMouthY,
  };
}
