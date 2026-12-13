import type { Point } from "./model.ts";

export const followDefaults = { lag: 56, damping: 0.88 };
export const arcLength = (radius: number) => 2 * Math.PI * radius * 0.56;

// A slow trackpad can leave several frames between successive pixels.
const settle = 120;
const count = 40;
// Wind the near tip a little farther so the free end stays on course.
const wind = Math.PI / 4;

// Only the strand has inertia. Hits, speech anchors and the cursor all
// continue to use the raw pointer, even during a sudden change of direction.
export class LooseStrand {
  private previous: Point;
  private mass: Point;
  private vx = 0;
  private vy = 0;
  private angles: number[];
  private aimX = 0;
  private aimY = 0;
  private still = Infinity;
  private age = 0;
  private travel = 0;
  private pull = 0;
  private length = Infinity;

  constructor(pointer: Point, from: Point, radius: number, tail: number) {
    this.previous = pointer;
    this.mass = { ...pointer };
    const angle = Math.atan2(from.y - pointer.y, from.x - pointer.x);
    this.angles = Array(count + 1).fill(
      angle - wind + Math.min(tail, arcLength(radius)) / (2 * radius),
    );
  }

  step(
    t: number,
    dt: number,
    p: Point,
    voice: number,
    settings: {
      radius: number;
      tail: number;
      pace: number;
      lag: number;
      damping: number;
    },
  ) {
    const { radius, tail, pace, lag, damping } = settings;
    // Follow between samples in small, stable spring steps.
    const n = Math.max(1, Math.ceil(dt / 4)),
      h = dt / n;
    const w = 2 / lag;
    const m = this.mass,
      prev = this.previous;
    const stepX = (p.x - prev.x) / n,
      stepY = (p.y - prev.y) / n;
    const step = Math.hypot(stepX, stepY);
    const memory = Math.exp(-step / 5);
    const ease = 1 - Math.exp(-h / (lag * 0.5));
    const rest = arcLength(radius);
    let drag = 0,
      moving = 0,
      curl = 0,
      heading = 0;
    const a = this.angles;
    for (let j = 1; j <= n; j++) {
      const x = prev.x + stepX * j;
      const y = prev.y + stepY * j;
      this.vx += ((x - m.x) * w * w - 2 * damping * w * this.vx) * h;
      this.vy += ((y - m.y) * w * w - 2 * damping * w * this.vy) * h;
      m.x += this.vx * h;
      m.y += this.vy * h;
      const reach = Math.hypot(m.x - x, m.y - y);
      drag = 34 * Math.tanh(reach / 76);

      // A single pixel stops the orbit. Only motion away from the
      // existing strand pays it out. Slow, steady travel still counts.
      this.still = step ? 0 : this.still + h;
      const away = -stepX * Math.cos(a[0]) - stepY * Math.sin(a[0]);
      this.travel = Math.min(
        Math.max(0, 1 - this.still / 210),
        this.travel * Math.exp(-h / 4000) + Math.max(0, away) / rest,
      );
      this.pull += (this.travel - this.pull) * ease;

      // Average a few pixels of direction. Tiny corrections to a slack
      // strand should barely turn it. Keep the angles continuous across ±π.
      const gap = radius + drag * 0.75;
      if (step) {
        this.aimX = this.aimX * memory - stepX;
        this.aimY = this.aimY * memory - stepY;
        const delta = Math.atan2(this.aimY, this.aimX) - a[0];
        const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
        const slack = 4 * Math.exp((-reach * reach) / 1.5) - 0.3;
        const turnRadius = radius * (1 + (1 - this.pull) * slack);
        a[0] +=
          Math.min((1.25 * step) / turnRadius, h / 22) *
          Math.tanh((turn * turnRadius) / (gap / 2 - 4));
      } else if (this.still >= settle) {
        this.aimX = this.aimY = 0;
        a[0] += (1 - this.pull) * h * pace * (0.0015 + voice * 0.0009);
      }

      // Carry tangents down the string by distance. Each section receives
      // the bend from its neighbour as the hand covers that length.
      const spacing = Math.min(tail, rest + drag) / count;
      const relax = ease * (1 - this.pull) ** 2;
      for (let i = 1; i <= count; i++) {
        const span = i === 1 ? gap / 2 : spacing;
        a[i] += (a[i - 1] - a[i]) * (step / (span + step));
        a[i] += (a[0] - a[i]) * relax;
      }

      // Gather at a tight turn. Pay the length back as the two ends
      // line up, or let the returning coil take it up when stopped.
      const turn = a[0] - a[count];
      const bend = Math.min(1, Math.abs(turn) / Math.PI);
      const fold = bend ** 4;
      moving = this.pull * (1 - fold);
      curl = 1 - this.pull + this.pull * fold * Math.sign(turn);
      // Ease into a bend while the middle is catching up. Once the
      // strand has folded, let the two ends point back along the path.
      const skew = a[0] + a[count] - 2 * a[count / 2];
      heading = a[0] + (1 - this.pull) * wind - (moving * skew * bend) / 2;
      const payout =
        Math.max(0, step * Math.cos(turn)) +
        ((1 - this.pull) * h * rest) / settle;
      this.length = Math.min(
        tail,
        this.length + payout,
        rest * (1 - 0.16 * moving - 0.4 * bend * bend) + drag * 1.55 * moving,
      );
    }
    this.previous = p;
    const length = this.length;
    const r = radius + 3.5 * voice + Math.sin(t * 0.0032);
    this.age += dt;
    const drawn = Math.min(1, this.age / 220);
    const arc = length / r;
    const base = heading + curl * arc * (drawn - 0.5);

    // The spring can open up a gap behind the dot. As the hand passes
    // back through the curl, keep that offset from pulling either tip in.
    const dx = m.x - p.x,
      dy = m.y - p.y;
    const d = Math.max(0.001, Math.hypot(dx, dy));
    const cos = Math.cos(base),
      sin = Math.sin(base);
    const along = Math.max(0, (dx * cos + dy * sin) / d);
    const offset = drag * 0.75;
    const follow =
      (along * (Math.min(3, offset) + moving * Math.max(0, offset - 3))) / d;
    let x = p.x + dx * follow + r * cos,
      y = p.y + dy * follow + r * sin;
    const ds = (drawn * length) / count;
    const path = new Array<Point>(count + 1);
    path[count] = { x, y };
    for (let i = 1; i <= count; i++) {
      const u = (i - 0.5) / count;
      const angle =
        base -
        curl * (Math.PI / 2 + u * arc * drawn) +
        moving * (a[i] - a[0] + 0.22 * Math.sin(Math.PI * (1.6 * u - 0.35)));
      x += ds * Math.cos(angle);
      y += ds * Math.sin(angle);
      path[count - i] = { x, y };
    }
    return { path, length, drawn };
  }
}
