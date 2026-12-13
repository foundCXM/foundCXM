import { BallColor, BallEntity, Move, PuzzleState, TubeEnd } from './types';

export const BALLS_PER_TUBE = 4;

const TUBE_COLORS_2: BallColor[] = ['amber', 'teal'];
const TUBE_COLORS_3: BallColor[] = ['amber', 'violet', 'teal'];

/** Mulberry32 deterministic PRNG */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function oppositeEnd(end: TubeEnd): TubeEnd {
  return end === 'top' ? 'bottom' : 'top';
}

export function getLevelParams(level: number): { tubeCount: number; shufflePushes: number } {
  if (level <= 1) {
    return { tubeCount: 2, shufflePushes: 3 };
  }
  // Level 2 -> 3 tubes, 4 pushes; Level 3 -> 5 pushes; slowly ramping up
  const shufflePushes = Math.min(2 + level, 18);
  return { tubeCount: 3, shufflePushes };
}

export function isTubeSolved(tube: BallEntity[]): boolean {
  if (tube.length !== BALLS_PER_TUBE) return false;
  const first = tube[0].color;
  if (first === 'pearl') return false;
  for (let i = 1; i < tube.length; i++) {
    if (tube[i].color !== first) return false;
  }
  return true;
}

export function isColorsTubeSolved(tube: BallColor[]): boolean {
  if (tube.length !== BALLS_PER_TUBE) return false;
  const first = tube[0];
  if (first === 'pearl') return false;
  for (let i = 1; i < tube.length; i++) {
    if (tube[i] !== first) return false;
  }
  return true;
}

export function isPuzzleSolved(tubes: BallEntity[][], held: BallEntity): boolean {
  if (held.color !== 'pearl') return false;
  for (let i = 0; i < tubes.length; i++) {
    if (!isTubeSolved(tubes[i])) return false;
  }
  return true;
}

function isColorsSolved(tubes: BallColor[][], held: BallColor): boolean {
  if (held !== 'pearl') return false;
  for (let i = 0; i < tubes.length; i++) {
    if (!isColorsTubeSolved(tubes[i])) return false;
  }
  return true;
}

function stateHash(tubes: BallColor[][], held: BallColor): string {
  return held + '|' + tubes.map((t) => t.join(',')).join('/');
}

function applyColorPush(tubes: BallColor[][], held: BallColor, move: Move): BallColor {
  const tube = tubes[move.tubeIndex];
  if (move.end === 'top') {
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

export function generateLevel(level: number): PuzzleState {
  const { tubeCount, shufflePushes } = getLevelParams(level);
  const colors = tubeCount === 2 ? TUBE_COLORS_2 : TUBE_COLORS_3;
  const rng = createRng(level * 2654435761 + 1013904223);

  let bestTubes: BallColor[][] = [];
  let bestHeld: BallColor = 'pearl';
  let bestLastMove: Move | null = null;

  for (let attempt = 0; attempt < 24; attempt++) {
    const tubes: BallColor[][] = colors.map((c) => Array.from({ length: BALLS_PER_TUBE }, () => c));
    let held: BallColor = 'pearl';
    const visited = new Set<string>([stateHash(tubes, held)]);
    const moves: Move[] = [];

    let stuck = false;
    for (let step = 0; step < shufflePushes; step++) {
      const candidates: Move[] = [];
      const prev = moves.length > 0 ? moves[moves.length - 1] : null;

      for (let t = 0; t < tubeCount; t++) {
        for (const end of ['top', 'bottom'] as const) {
          // Never immediately undo the previous move
          if (prev && prev.tubeIndex === t && prev.end === oppositeEnd(end)) {
            continue;
          }
          // Avoid pushing the same tube 3 times in a row in the same direction
          if (
            moves.length >= 2 &&
            moves[moves.length - 1].tubeIndex === t &&
            moves[moves.length - 1].end === end &&
            moves[moves.length - 2].tubeIndex === t &&
            moves[moves.length - 2].end === end
          ) {
            continue;
          }
          // Prefer moves that reach a fresh state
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

      // Encourage spreading pushes across all tubes (especially untouched tubes)
      const touched = new Set(moves.map((m) => m.tubeIndex));
      const weighted: Move[] = [];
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

  // Fallback guarantee if all random attempts failed (should never happen)
  if (bestTubes.length === 0) {
    bestTubes = colors.map((c) => Array.from({ length: BALLS_PER_TUBE }, () => c));
    bestHeld = 'pearl';
    const fallbackMoves: Move[] = [
      { tubeIndex: 0, end: 'top' },
      { tubeIndex: 1, end: 'bottom' },
      { tubeIndex: 0, end: 'top' },
    ];
    for (const m of fallbackMoves) {
      bestHeld = applyColorPush(bestTubes, bestHeld, m);
    }
    const last = fallbackMoves[fallbackMoves.length - 1];
    bestLastMove = { tubeIndex: last.tubeIndex, end: oppositeEnd(last.end) };
  }

  let nextId = 1;
  const entityTubes: BallEntity[][] = bestTubes.map((col, tIdx) =>
    col.map((color, sIdx) => ({
      id: nextId++,
      color,
      tubeIndex: tIdx,
      slotIndex: sIdx,
    }))
  );
  const heldEntity: BallEntity = {
    id: nextId++,
    color: bestHeld,
    tubeIndex: -1,
    slotIndex: -1,
  };

  return {
    level,
    tubeCount,
    tubes: entityTubes,
    held: heldEntity,
    initialTubes: bestTubes.map((col) => col.slice()),
    initialHeld: bestHeld,
    solutionHint: bestLastMove,
  };
}

export function buildEntitiesFromSnapshot(
  level: number,
  initialTubes: BallColor[][],
  initialHeld: BallColor,
  solutionHint: Move | null
): PuzzleState {
  let nextId = 1;
  const entityTubes: BallEntity[][] = initialTubes.map((col, tIdx) =>
    col.map((color, sIdx) => ({
      id: nextId++,
      color,
      tubeIndex: tIdx,
      slotIndex: sIdx,
    }))
  );
  const heldEntity: BallEntity = {
    id: nextId++,
    color: initialHeld,
    tubeIndex: -1,
    slotIndex: -1,
  };

  return {
    level,
    tubeCount: initialTubes.length,
    tubes: entityTubes,
    held: heldEntity,
    initialTubes: initialTubes.map((col) => col.slice()),
    initialHeld,
    solutionHint,
  };
}
