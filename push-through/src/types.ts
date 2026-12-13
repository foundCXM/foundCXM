export type BallColor = 'amber' | 'violet' | 'teal' | 'pearl';

export type TubeEnd = 'top' | 'bottom';

export type GameScreen = 'title' | 'playing';

export interface Move {
  tubeIndex: number;
  end: TubeEnd;
}

export interface BallEntity {
  id: number;
  color: BallColor;
  /** Where this ball logically lives: tubeIndex >= 0 means in tube at slot 0..3, -1 means in hand */
  tubeIndex: number;
  slotIndex: number;
}

export interface PuzzleState {
  level: number;
  tubeCount: number;
  tubes: BallEntity[][];
  held: BallEntity;
  initialTubes: BallColor[][];
  initialHeld: BallColor;
  solutionHint: Move | null;
}

export type LevelPhase = 'drawing' | 'playing' | 'celebrating' | 'fading_out';

export interface GameStateSnapshot {
  screen: GameScreen;
  level: number;
  phase: LevelPhase;
  score: number;
  moves: number;
  tubeCount: number;
  solvedTubes: number;
  isSolved: boolean;
  canUndo: boolean;
  tutorialVisible: boolean;
  heldColor: BallColor;
  tubes: BallColor[][];
  muted: boolean;
  timerMode: boolean;
  timerRemaining: number;
  timerDuration: number;
  timerExpired: boolean;
  lives: number;
  player: {
    heldColor: BallColor;
    moves: number;
    level: number;
  };
}

export interface GameHandle {
  state: GameStateSnapshot;
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  start(): void;
  push(tubeIndex: number, end: TubeEnd): boolean;
  undo(): boolean;
  restart(): void;
  toggleMute(): boolean;
  toggleTimerMode(): boolean;
  loadLevel(level: number): void;
  getHitTargets(): {
    mouths: Array<{ tubeIndex: number; end: TubeEnd; x: number; y: number; r: number }>;
    undo: { x: number; y: number; r: number };
    restart: { x: number; y: number; r: number };
    mute: { x: number; y: number; r: number };
    timer: { x: number; y: number; r: number };
  };
}

declare global {
  interface Window {
    game?: GameHandle;
    pillowfort?: {
      storage?: {
        get?<T = unknown>(key: string, defaultValue?: T): Promise<T | null>;
        set?<T>(key: string, value: T): Promise<T>;
        getItem?(key: string): Promise<string | null> | string | null;
        setItem?(key: string, value: string): Promise<void> | void;
      };
      gamepad?: {
        setControls?(config: unknown): void;
      };
    };
  }
}
