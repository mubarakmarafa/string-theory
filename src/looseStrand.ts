import type { Point } from "./model.ts";

export const followDefaults = { lag: 56, damping: 0.88 };
// A slow trackpad can leave several frames between successive pixels.
// Hold the last bearing through those gaps before winding back up.
const settle = 120;
export const arcLength = (radius: number) => 2 * Math.PI * radius * 0.56;
const bearing = (from: Point, to: Point) =>
  Math.atan2(to.y - from.y, to.x - from.x);

// Only the strand has inertia. Hits, speech anchors and the cursor all
// continue to use the raw pointer, even during a sudden change of direction.
export class LooseStrand {
  private previous: Point;
  private mass: Point;
  private vx = 0;
  private vy = 0;
  private heading: number;
  private trailing: number;
  private aimX = 0;
  private aimY = 0;
  private still = Infinity;
  private age = 0;
  private tension = 0;
  private unfurl = 0;
  private drag = 0;

  constructor(pointer: Point, from: Point, radius: number, tail: number) {
    this.previous = pointer;
    this.mass = { ...pointer };
    this.heading = this.trailing =
      bearing(pointer, from) + Math.min(tail, arcLength(radius)) / (2 * radius);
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
    // Follow the mouse between samples. A bounded integration step keeps
    // the spring stable on slow frames and at the fastest dial setting.
    const n = Math.max(1, Math.ceil(dt / 4)),
      h = dt / n;
    const w = 2 / lag;
    const m = this.mass,
      prev = this.previous;
    const stepX = (p.x - prev.x) / n,
      stepY = (p.y - prev.y) / n;
    const step = Math.hypot(stepX, stepY);
    // Remember the last few pixels of travel. Alternating one-pixel steps
    // on a diagonal should have one bearing even on a slow trackpad.
    const memory = Math.exp(-step / 5);
    const ease = 1 - Math.exp(-h / (lag * 0.5));
    const stretch = 1 - Math.exp(-h / (lag * 0.76));
    for (let j = 1; j <= n; j++) {
      const x = prev.x + stepX * j;
      const y = prev.y + stepY * j;
      this.vx += ((x - m.x) * w * w - 2 * damping * w * this.vx) * h;
      this.vy += ((y - m.y) * w * w - 2 * damping * w * this.vy) * h;
      m.x += this.vx * h;
      m.y += this.vy * h;
      const reach = Math.hypot(m.x - x, m.y - y);
      // Displacement chooses how much the string stretches, never whether
      // it trails. Even a subpixel step stops rotation until the hand rests.
      if (step) {
        this.still = 0;
        this.aimX = this.aimX * memory - stepX;
        this.aimY = this.aimY * memory - stepY;
      } else this.still += h;
      const following = this.still < settle;
      if (!following) this.aimX = this.aimY = 0;
      const delta = Math.atan2(this.aimY, this.aimX) - this.heading;
      const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
      // Fold on a reversal before paying out on the other side.
      const aligned = following ? 0.5 + 0.5 * Math.cos(delta) : 0;
      this.tension += (aligned - this.tension) * ease;
      this.unfurl += (this.tension - this.unfurl) * ease;
      this.drag += (34 * Math.tanh(reach / 76) * aligned - this.drag) * stretch;
      this.heading += following
        ? Math.tanh(turn) * (1 - Math.exp(-h / (27 + this.unfurl * 28)))
        : (1 - this.unfurl) * h * pace * (0.0015 + voice * 0.0009);
      this.trailing += (this.heading - this.trailing) * (1 - Math.exp(-h / 73));
    }
    this.previous = p;

    const pull = this.unfurl;
    const r = radius + 3.5 * voice + Math.sin(t * 0.0032);
    const gap = r + pull * this.drag;
    const length = Math.min(
      tail,
      arcLength(radius) * (1 - 0.16 * pull) + this.drag * 1.45,
    );
    const curve = (length / r) * (1 - pull);
    const bend = Math.tanh(this.trailing - this.heading);
    this.age += dt;
    const drawn = Math.min(1, this.age / 220);
    const a = this.heading + curve * (drawn - 0.5);
    let x = p.x + gap * Math.cos(a),
      y = p.y + gap * Math.sin(a);
    // Lay the strand from the near tip to the slower, loose end. Changing
    // the tangent instead of scaling a circle preserves the paid-out length.
    const count = 40,
      ds = (drawn * length) / count;
    const path = new Array<Point>(count + 1);
    path[count] = { x, y };
    for (let i = 1; i <= count; i++) {
      const u = (i - 0.5) / count;
      const angle =
        a -
        (Math.PI / 2) * (1 - pull) -
        u * curve * drawn +
        pull * (bend * u * 1.4 + 0.22 * Math.sin(Math.PI * (1.6 * u - 0.35)));
      x += ds * Math.cos(angle);
      y += ds * Math.sin(angle);
      path[count - i] = { x, y };
    }
    return { path, length, drawn };
  }
}
