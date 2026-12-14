import type { Point } from "./model.ts";

export const followDefaults = {
  lag: 56,
  damping: 0.88,
  distance: 26,
  length: 65,
  stretch: 50,
  thinning: 28,
  fullSpeed: 1400,
  orbitDelay: 210,
  orbitSpeed: 1,
  swirlSize: 18,
  swirlSpeed: 1,
};
export type FollowSettings = typeof followDefaults;
export const arcLength = (radius: number) => 2 * Math.PI * radius * 0.56;

const gather = 120;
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
  private waiting = 0;
  private drift = 0;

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
    settings: FollowSettings & {
      radius: number;
      tail: number;
    },
    waiting = false,
  ) {
    const { radius, tail, orbitSpeed, lag, damping, stretch, orbitDelay } =
      settings;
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
      drag = Math.tanh(reach / 76);
      this.waiting +=
        (+waiting - this.waiting) * (1 - Math.exp(-h / (waiting ? 160 : 65)));
      if (waiting) this.drift += h * 0.001 * settings.swirlSpeed;

      // A single pixel stops the orbit. Only motion away from the
      // existing strand pays it out. Slow, steady travel still counts.
      this.still = step ? 0 : this.still + h;
      // A pause can be longer than the spring's settling time. Leave the
      // direction intact until it's time to gather the last bit of slack.
      const settle = waiting ? gather : orbitDelay;
      const loose = Math.min(
        1,
        Math.max(0, (settle - this.still) / Math.min(210, settle)),
      );
      const away = -stepX * Math.cos(a[0]) - stepY * Math.sin(a[0]);
      this.travel = Math.min(
        loose,
        this.travel * Math.exp(-h / 4000) + Math.max(0, away) / rest,
      );
      this.pull += (this.travel - this.pull) * ease;

      // Average a few pixels of direction. Tiny corrections to a slack
      // strand should barely turn it. Keep the angles continuous across ±π.
      const gap = radius + drag * settings.distance;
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
        const spin = waiting
          ? settings.swirlSpeed * (0.79 + 0.18 * Math.sin(this.drift * 1.7))
          : orbitSpeed;
        a[0] += (1 - this.pull) * h * spin * (0.0015 + voice * 0.0009);
      }

      // Carry tangents down the string by distance. Each section receives
      // the bend from its neighbour as the hand covers that length.
      const extended = settings.length + stretch * drag;
      const spacing =
        Math.min(Math.max(tail, extended), rest + drag * 34) / count;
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
        ((1 - this.pull) * h * rest) / gather;
      this.length = Math.min(
        this.length + payout,
        Math.max(
          12,
          (1 - moving) *
            (Math.min(tail, rest) * (1 - this.waiting) +
              rest * 1.18 * this.waiting) +
            moving * extended -
            0.4 * rest * bend * bend,
        ),
      );
    }
    this.previous = p;
    const length = this.length;
    const r = radius + 3.5 * voice + (1 - this.waiting) * Math.sin(t * 0.0032);
    this.age += dt;
    const drawn = Math.min(1, this.age / 220);
    const arc = length / r;
    const base = heading + curl * arc * (drawn - 0.5);

    // The spring can open up a gap behind the tip. As the hand passes
    // back through the curl, keep that offset from pulling either tip in.
    const dx = m.x - p.x,
      dy = m.y - p.y;
    const d = Math.max(0.001, Math.hypot(dx, dy));
    const cos = Math.cos(base),
      sin = Math.sin(base);
    const along = Math.max(0, (dx * cos + dy * sin) / d);
    const offset = drag * settings.distance;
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
    // Keep the same stroke and endpoints at the boundary. The loop leans,
    // narrows and rolls in on itself, centred on the last reachable spot.
    // Ramp the distortion out as soon as the hand comes back.
    if (this.waiting > 0.001) {
      const amount = this.waiting * (1 - moving);
      const phase = this.drift;
      const size = settings.swirlSize * (1 + 0.085 * Math.sin(phase * 2.1));
      const tilt = 0.31 * Math.sin(phase * 0.93);
      const crossing = 0.17 * Math.cos(phase * 1.3);
      for (const point of path) {
        const dx = point.x - p.x,
          dy = point.y - p.y;
        const d = Math.max(r, Math.hypot(dx, dy));
        const u = dx / d,
          v = dy / d;
        // Fold one side of the curve through the other. Its crossing
        // drifts a little from pass to pass, like an unfinished figure eight.
        const a = u + 0.07 * Math.sin(phase);
        const b = v * (1.04 * u + crossing) + 0.1 * Math.cos(phase * 1.6);
        point.x += (size * (a - b * tilt) - (point.x - p.x)) * amount;
        point.y += (size * (b + a * tilt) - (point.y - p.y)) * amount;
      }
    }
    return { path, length, drawn };
  }
}
