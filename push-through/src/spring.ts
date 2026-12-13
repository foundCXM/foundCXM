/**
 * Smooth damped spring with minimal bounce for heavy, buttery tactile motion.
 * Sub-stepped internally so large frame deltas never destabilize the spring.
 */
export class Spring {
  value: number;
  target: number;
  velocity: number;
  stiffness: number;
  damping: number;

  constructor(initial: number, stiffness = 170, damping = 24) {
    this.value = initial;
    this.target = initial;
    this.velocity = 0;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  snap(val: number): void {
    this.value = val;
    this.target = val;
    this.velocity = 0;
  }

  impulse(vel: number): void {
    this.velocity += vel;
  }

  step(dt: number): number {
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
    if (Math.abs(this.value - this.target) < 0.0005 && Math.abs(this.velocity) < 0.0005) {
      this.value = this.target;
      this.velocity = 0;
    }
    return this.value;
  }

  isSettled(epsilon = 0.01): boolean {
    return Math.abs(this.value - this.target) < epsilon && Math.abs(this.velocity) < epsilon * 2;
  }
}

export function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

export function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function easeOutQuint(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 5);
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
