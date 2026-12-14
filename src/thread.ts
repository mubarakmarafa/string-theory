import { LooseStrand, arcLength, followDefaults } from "./looseStrand.ts";
import { contour } from "./contour.ts";
import { knots } from "./budget.mjs";
import { distance, mix, type Point } from "./model.ts";

const turn = Math.PI * 2;
export const defaultOrbitRadius = 22;

export function stillOrbit(center: Point, radius: number, tailLength: number) {
  const arc = Math.min(arcLength(radius), tailLength) / radius;
  return Array.from({ length: knots }, (_, i) => {
    const a = Math.PI * 1.25 + (i / (knots - 1) - 0.5) * arc;
    return {
      x: center.x + radius * Math.cos(a),
      y: center.y + radius * Math.sin(a),
    };
  });
}

// Look across a short coil at an angle. One end pays out slightly
// before the other catches up, keeping both tips outside the turns.
export function coil(center: Point, radius: number, seconds: number, lift = 0) {
  const beat = (seconds * turn) / 6;
  const front = 1.68 + 0.93 * Math.sin(beat);
  const back = 1.52 + 0.94 * Math.sin(beat - 0.91) - 2.5 * turn;
  const tilt = -0.82 + 0.065 * Math.sin(beat - 0.55) - lift * 0.12;
  const cos = Math.cos(tilt),
    sin = Math.sin(tilt);
  // Equal angles put more vertices around the tight bends.
  return Array.from({ length: knots }, (_, i) => {
    const u = i / (knots - 1);
    const across = u - 0.5;
    const angle = back + u * (front - back);
    const taper = across * across;
    const x = (0.95 - 0.9 * taper) * Math.cos(angle);
    const y =
      (0.296 - 0.06 * taper) * Math.sin(angle) + across * (1.42 + 0.12 * lift);
    return {
      x: center.x + radius * (x * cos - y * sin),
      y: center.y + radius * (x * sin + y * cos),
    };
  });
}

// Trim by distance, so fast mouse moves and slow trackpad moves carry
// the same amount of thread. The tip is always the last sample.
export function tail(path: Point[], length: number) {
  for (let i = path.length - 1; i > 0; i--) {
    const a = path[i],
      b = path[i - 1],
      segment = distance(a, b);
    if (segment > length)
      return [mix(a, b, length / segment), ...path.slice(i)];
    length -= segment;
  }
  return path;
}

function rim(box: DOMRect, inset: number, radius: number) {
  const r = Math.min(radius, box.width / 2 + inset, box.height / 2 + inset);
  const x = box.x - inset,
    y = box.y - inset,
    w = box.width + 2 * inset,
    h = box.height + 2 * inset;
  const corners = [
    [x + w - r, y + r],
    [x + w - r, y + h - r],
    [x + r, y + h - r],
    [x + r, y + r],
  ];
  const path: Point[] = [];
  for (let k = 0; k < 4; k++) {
    const [cx, cy] = corners[k];
    for (let j = 0; j <= 10; j++) {
      const theta = ((k - 1 + j / 10) * turn) / 4;
      path.push({ x: cx + r * Math.cos(theta), y: cy + r * Math.sin(theta) });
    }
  }
  path.push(path[0]);
  return path;
}

// Both outlines run clockwise. Keep contact at the corners and let the
// longer straight runs bow out. The zero slope at either end avoids kinks.
function loosen(path: Point[], tautness: number) {
  if (tautness >= 1) return path;
  const relaxed: Point[] = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i];
    const length = distance(a, b);
    if (
      length > 32 &&
      (Math.abs(a.x - b.x) < 0.01 || Math.abs(a.y - b.y) < 0.01)
    ) {
      const depth = (1 - tautness) * Math.min(18, (length - 32) * 0.075);
      for (let j = 1; j < 16; j++) {
        const p = mix(a, b, j / 16);
        const k = (depth * Math.sin((Math.PI * j) / 16) ** 2) / length;
        relaxed.push({ x: p.x + (b.y - a.y) * k, y: p.y - (b.x - a.x) * k });
      }
    }
    relaxed.push(b);
  }
  return relaxed;
}

// Membership comes from the gesture. The outline is purely visual.
export function track(
  a: DOMRect,
  rest: DOMRect[] = [],
  avoid: DOMRect[] = [],
  gap = 5,
  radius = 19,
  key = "",
  wrap = rest.length > 0,
  tautness = 1,
  opening = 36,
) {
  const points = loosen(
    rest.length > 0
      ? contour([a, ...rest], gap, avoid, radius)
      : rim(a, gap, radius),
    tautness,
  );
  const rimPath = perimeter(points);
  return {
    ...rimPath,
    wrap,
    key,
    opening: Math.min(opening, rimPath.length * 0.28),
  };
}

function perimeter(points: Point[]) {
  const lengths = [0];
  for (let i = 1; i < points.length; i++)
    lengths.push(lengths[i - 1] + distance(points[i - 1], points[i]));
  const length = lengths.at(-1)!;
  function at(offset: number) {
    const d = ((offset % length) + length) % length;
    let lo = 0,
      hi = points.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (lengths[mid] <= d) lo = mid;
      else hi = mid;
    }
    return mix(
      points[lo],
      points[hi],
      (d - lengths[lo]) / (lengths[hi] - lengths[lo]),
    );
  }
  function closest(p: Point) {
    let best = Infinity,
      offset = 0;
    for (let i = 1; i < points.length; i++) {
      const start = points[i - 1],
        end = points[i],
        len = lengths[i] - lengths[i - 1];
      if (!len) continue;
      const dot =
        (p.x - start.x) * (end.x - start.x) +
        (p.y - start.y) * (end.y - start.y);
      const k = Math.max(0, Math.min(1, dot / (len * len)));
      const d = distance(mix(start, end, k), p);
      if (d < best) {
        best = d;
        offset = lengths[i - 1] + len * k;
      }
    }
    return offset;
  }
  // Retain the real corners as the gap in the loop travels past them.
  function section(tip: number, span: number) {
    const begin = (((tip - span) % length) + length) % length;
    const path = [at(begin)];
    for (let lap = 0; lap <= 1; lap++) {
      for (let i = 1; i < points.length; i++) {
        const d = lengths[i] + lap * length;
        if (d > begin && d < begin + span) path.push(points[i]);
      }
    }
    path.push(at(tip));
    return path;
  }
  return {
    length,
    at,
    closest,
    section,
  };
}

function pathLength(path: Point[]) {
  return path.reduce(
    (len, p, i) => (i ? len + distance(p, path[i - 1]) : 0),
    0,
  );
}

// Draw only as far as the travelling tip. Keep a fractional last segment
// so slow movement through a bend doesn't jump from vertex to vertex.
function prefix(path: Point[], progress: number) {
  if (progress >= 1) return path;
  const u = (path.length - 1) * progress;
  const i = Math.floor(u);
  return [...path.slice(0, i + 1), mix(path[i], path[i + 1], u - i)];
}

function tangent(a: Point, b: Point, reach: number) {
  return mix(a, b, -reach / Math.max(distance(a, b), 0.01));
}

// Leave the rim along its tangent and bend into the first turn of the coil.
// The coil keeps moving, so use its current coordinates on every frame.
function tripHome(
  path: Point[],
  destination: Point[],
  start: number,
  drawTime: number,
) {
  const a = path.at(-1)!;
  const span = distance(a, destination[0]);
  const b = tangent(a, path.at(-2) ?? a, Math.min(112, span * 0.32));
  const travel = Math.min(650, 240 + span * 0.55);
  const initial = pathLength(path);
  const trailing = Math.min(165, 65 + span * 0.2);
  return (t: number, home: Point[]) => {
    const fly = Math.min(1, (t - start) / travel);
    const wind = Math.max(0, (t - start - travel) / drawTime);
    if (wind >= 1) return home;
    const d = home[0];
    const c = tangent(d, home[1], Math.min(64, span * 0.22));
    const arc = Array.from({ length: 49 }, (_, i) => {
      const u = i / 48;
      const mid = mix(b, c, u);
      return mix(mix(mix(a, b, u), mid, u), mix(mid, mix(c, d, u), u), u);
    });
    const approach = prefix(arc, fly * fly * (2 - fly));
    const wound = prefix(home, wind * (2 - wind));
    const length = initial + (trailing - initial) * fly;
    return tail(
      [...path, ...approach.slice(1), ...(wind ? wound.slice(1) : [])],
      length * (1 - wind) + pathLength(wound),
    );
  };
}

type Rim = ReturnType<typeof track>;

// Start at the edge facing the card that changed. Find the longest run
// that belongs to both outlines. It can stay on the board throughout.
export function redraw(
  path: Point[],
  next: Rim,
  aim: Point,
  timing: { draw: number; retract: number; ease: number },
) {
  const old = perimeter([...path, path[0]]);
  const gap = distance(path[0], path.at(-1)!);
  const departure = old.closest(aim);
  const steps = Math.min(512, Math.ceil(old.length / 5));
  let first = 0,
    last = 0,
    run = 0;
  for (let i = 0; i <= steps; i++) {
    const s = (i / steps) * old.length;
    const p = old.at(departure + s);
    const d = next.closest(p);
    if (distance(p, next.at(d)) > 3) {
      run = ((i + 1) / steps) * old.length;
    } else if (s - run > last - first) {
      first = run;
      last = s;
    }
  }
  const begin = next.closest(old.at(departure + first));
  const end = next.closest(old.at(departure + last));
  const span = Math.min(
    next.length - next.opening,
    (end - begin + next.length) % next.length,
  );
  const extend = (next.length - next.opening - span) / 2;
  // The opening takes the shorter way around before the tips peel back.
  const from = old.length - gap / 2;
  const travel =
    ((departure - from + 1.5 * old.length) % old.length) - old.length / 2;
  const seek = Math.min(85, Math.abs(travel) / 4);
  const duration = seek + timing.retract + timing.draw;
  const ease = (u: number) => 1 - (1 - Math.min(1, u)) ** timing.ease;
  return {
    duration,
    offset: begin - extend,
    frame(ms: number) {
      if (ms <= 0) return path;
      if (ms < seek)
        return old.section(
          from + travel * ease(ms / seek) - gap / 2,
          old.length - gap,
        );
      if (ms < seek + timing.retract) {
        const k = ease((ms - seek) / timing.retract);
        const a = gap / 2 + (first - gap / 2) * k,
          b = old.length - gap / 2 + (last - old.length + gap / 2) * k;
        return old.section(departure + b, b - a);
      }
      const d = extend * ease((ms - seek - timing.retract) / timing.draw);
      return next.section(begin + span + d, span + 2 * d);
    },
  };
}

export class Traveller {
  path: Point[] = [];
  private lead?: Point;
  private loose?: LooseStrand;
  private hand?: Point;
  private thinning = 0;
  get looseWidth() {
    return 1 - this.thinning;
  }
  private approach: Point[] = [];
  private lifted = 0;
  private restLength = 0;
  private route?: ReturnType<typeof track>;
  private offset = 0;
  private landing = 0;
  private origin?: Point;
  private trip?: ReturnType<typeof tripHome>;
  private box?: Pick<ReturnType<typeof track>, "at" | "length">;
  private settling?: typeof this.box;
  private coverage = 1;

  // A marquee is already paid out. Keep the whole loop on release and
  // bring each part of its perimeter in to the matching part of the rim.
  enclose(box: ReturnType<typeof track>) {
    this.follow(box.at(0));
    this.box = box;
    this.path = box.section(0, box.length);
    return this.path;
  }
  private redraw?: ReturnType<typeof redraw>;
  reshape(
    path: Point[],
    route: Rim,
    aim: Point,
    timing: Parameters<typeof redraw>[3],
    t: number,
  ) {
    this.follow(path.at(-1)!);
    this.route = route;
    this.landing = t;
    this.coverage = 1;
    this.redraw = redraw(path, route, aim, timing);
  }
  get drawingEnds() {
    return !!this.redraw;
  }
  get onRim() {
    return this.wrapped;
  }
  private wrapped = false;
  get returning() {
    return !!this.trip;
  }

  home(t: number, points: Point[], drawTime = 320) {
    this.redraw = undefined;
    this.box = undefined;
    if (this.lead && this.path.length) {
      this.trip ??= tripHome(this.path, points, t, drawTime);
      this.path = this.trip(t, points);
      if (this.path !== points) return this.path;
    }
    this.rest(points);
    return this.path;
  }
  rest(points: Point[]) {
    this.hand = undefined;
    this.thinning = 0;
    this.redraw = undefined;
    this.trip = undefined;
    this.path = points;
    this.lead = undefined;
    this.loose = undefined;
    this.route = undefined;
  }
  follow(point: Point) {
    this.hand = undefined;
    this.thinning = 0;
    this.redraw = undefined;
    this.box = undefined;
    this.settling = undefined;
    this.trip = undefined;
    this.path = [point];
    this.lead = point;
    this.loose = undefined;
    this.route = undefined;
    this.lifted = -Infinity;
  }
  step(
    t: number,
    dt: number,
    p: Point,
    route: ReturnType<typeof track> | undefined,
    energy: number,
    {
      pace = 1,
      tail: tailLength = 92,
      orbitRadius = defaultOrbitRadius,
      follow = followDefaults,
      followLag = follow.lag,
      followDamping = follow.damping,
    }: {
      pace?: number;
      tail?: number;
      orbitRadius?: number;
      follow?: typeof followDefaults;
      followLag?: number;
      followDamping?: number;
    } = {},
    coverage = 1,
    waiting = false,
  ) {
    // Measure the hand, never the orbit, voice wave or magnetic rim.
    const speed =
      !waiting && !route && this.hand && dt > 0
        ? (distance(this.hand, p) * 1000) / dt
        : 0;
    this.hand = waiting || route ? undefined : p;
    const amount =
      (Math.min(1, speed / follow.fullSpeed) * follow.thinning) / 100;
    this.thinning +=
      (amount - this.thinning) *
      (1 - Math.exp(-dt / (amount > this.thinning ? 52 : 98)));
    this.wrapped = false;
    if (route || this.trip) this.loose = undefined;
    // A new pickup can intercept a return anywhere along its route.
    if (this.trip) {
      this.trip = undefined;
      this.lead = this.path.at(-1);
      this.route = undefined;
      this.lifted = -Infinity;
    }
    if (!this.lead) {
      this.lifted = t;
      this.restLength = pathLength(this.path);
      this.lead = this.path.at(-1) ?? p;
    }
    // Draw the tail into the last visible point before that same tip takes off.
    const age = t - this.lifted;
    if (age < 135 && this.path.length) {
      this.path = tail(
        this.path,
        Math.max(8, this.restLength * Math.pow(1 - age / 145, 1.5)),
      );
      return this.path;
    }
    if (this.redraw) {
      const change = this.redraw;
      if (route === this.route && t - this.landing < change.duration) {
        this.path = change.frame(t - this.landing);
        this.lead = this.path.at(-1);
        return this.path;
      }
      this.offset = change.offset;
      this.landing = t - 650;
      this.redraw = undefined;
    }
    // During a move or zoom, keep the same phase along the changing rim.
    if (
      route &&
      this.route &&
      route.key &&
      route.key === this.route.key &&
      this.route !== route
    ) {
      this.offset *= route.length / this.route.length;
      this.route = route;
    }
    if (this.route !== route || this.box) {
      this.coverage = coverage;
      this.settling = route?.wrap ? this.box : undefined;
      this.box = undefined;
      this.route = route;
      this.origin = this.path.at(-1) ?? p;
      this.offset = route?.closest(this.origin) ?? 0;
      this.restLength = pathLength(this.path);
      this.landing = t;
      this.lead = this.origin;
    }
    const keep = this.restLength * Math.max(0, 1 - (t - this.landing) / 180);
    let tip: Point;
    if (route) {
      const progress = Math.min(1, (t - this.landing) / 180);
      if (this.settling) {
        const box = this.settling;
        const u = Math.min(1, (t - this.landing) / 240);
        const ease = u * u * (3 - 2 * u);
        const opening = route.opening * ease;
        const count = Math.min(
          640,
          Math.max(64, Math.ceil(Math.max(route.length, box.length) / 6)),
        );
        this.path = Array.from({ length: count + 1 }, (_, i) => {
          const k = i / count;
          return mix(
            box.at(k * box.length),
            route.at(this.offset + opening + k * (route.length - opening)),
            ease,
          );
        });
        this.lead = this.path.at(-1);
        if (u === 1) {
          this.settling = undefined;
          this.offset += opening;
          this.landing = t - 650;
        }
        return this.path;
      }
      if (route.wrap && progress === 1) {
        this.wrapped = true;
        const u = Math.min(1, (t - this.landing - 180) / 470);
        const wrap = 1 - (1 - u) ** 3;
        // Tighten the existing arc on click without restarting the pickup.
        this.coverage += (coverage - this.coverage) * (1 - Math.exp(-dt / 64));
        const span = (route.length - route.opening) * this.coverage;
        this.offset += dt * pace * Math.min(0.46, route.length / 2600) * wrap;
        this.path = route.section(
          this.offset + span * wrap,
          Math.min(span, 48 + span * wrap),
        );
        this.lead = this.path.at(-1);
        return this.path;
      }
      this.offset += dt * pace * Math.min(0.84, route.length / 1550) * progress;
      tip = mix(
        this.origin!,
        route.at(this.offset),
        progress * progress * (3 - 2 * progress),
      );
    } else {
      // A jump across the board should still pull from the last visible
      // tip. Keep the old wrap in place until that length has reeled in.
      if (this.loose && distance(this.lead, p) > Math.max(100, dt * 6)) {
        this.loose = undefined;
        this.lead = this.path.at(-1)!;
      }
      if (!this.loose) {
        const travel = distance(this.lead, p);
        const reach = Math.min(80, 3 * dt);
        if (travel > orbitRadius + reach || keep > tailLength) {
          if (travel > orbitRadius) {
            this.lead = mix(
              this.lead,
              p,
              Math.min(reach, travel - orbitRadius) / travel,
            );
            this.path.push(this.lead);
          }
          this.path = tail(this.path, Math.max(keep, tailLength));
          return this.path;
        }
        this.loose = new LooseStrand(p, this.lead, orbitRadius, tailLength);
        this.approach = this.path;
      }
      this.lead = p;
      const { path, length, drawn } = this.loose.step(
        t,
        dt,
        p,
        energy,
        {
          ...follow,
          radius: orbitRadius,
          tail: tailLength,
          lag: followLag,
          damping: followDamping,
        },
        waiting,
      );
      this.path = drawn < 1 ? tail([...this.approach, ...path], length) : path;
      return this.path;
    }
    if (!this.path.length || distance(tip, this.path.at(-1)!) > 0.25)
      this.path.push(tip);
    const length = Math.min(
      320,
      route.length * 0.32,
      48 + Math.max(0, t - this.landing - 160) * 0.45,
    );
    this.path = tail(this.path, Math.max(keep, length));
    return this.path;
  }
}
