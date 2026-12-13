import type { Point } from "./model.ts";

export const followDefaults = { lag: 56, damping: 0.88 };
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
  private age = 0;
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
    for (let j = 1; j <= n; j++) {
      const x = prev.x + ((p.x - prev.x) * j) / n;
      const y = prev.y + ((p.y - prev.y) * j) / n;
      this.vx += ((x - m.x) * w * w - 2 * damping * w * this.vx) * h;
      this.vy += ((y - m.y) * w * w - 2 * damping * w * this.vy) * h;
      m.x += this.vx * h;
      m.y += this.vy * h;
      const dx = m.x - x,
        dy = m.y - y;
      const d2 = dx * dx + dy * dy;
      const weight = d2 / (d2 + 12 * 12);
      const delta = Math.atan2(dy, dx) - this.heading;
      const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
      // Fold on a reversal before paying out on the other side.
      const aligned = 0.5 + 0.5 * Math.cos(delta);
      const reach = Math.sqrt(d2);
      const ease = 1 - Math.exp(-h / (lag * 0.76));
      this.unfurl += ((d2 / (d2 + 18 * 18)) * aligned - this.unfurl) * ease;
      this.drag += (34 * Math.tanh(reach / 76) * aligned - this.drag) * ease;
      this.heading +=
        weight *
          Math.tanh(turn) *
          (1 - Math.exp(-h / (27 + this.unfurl * 28))) +
        (1 - weight) * h * pace * (0.0015 + voice * 0.0009);
      this.trailing += (this.heading - this.trailing) * (1 - Math.exp(-h / 73));
    }
    this.previous = p;

    const pull = this.unfurl;
    const r = radius + 3.5 * voice + Math.sin(t * 0.0032);
    const gap = r + pull * this.drag;
    const length = Math.min(tail, arcLength(radius) + this.drag * 1.15);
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
