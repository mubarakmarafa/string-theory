import { knots } from "./budget.mjs";
import { distance, mix, type Point } from "./model.ts";

const turn = Math.PI * 2;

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

function rim(box: DOMRect, top: boolean) {
  const inset = 5,
    r = 19;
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
  const seam = { x: x + w / 2, y: top ? y : y + h };
  const path = [seam];
  for (let i = 0; i < 4; i++) {
    const k = (i + (top ? 0 : 2)) % 4;
    const [cx, cy] = corners[k];
    for (let j = 0; j <= 10; j++) {
      const theta = ((k - 1 + j / 10) * turn) / 4;
      path.push({ x: cx + r * Math.cos(theta), y: cy + r * Math.sin(theta) });
    }
  }
  path.push(seam);
  return path;
}

export function bridge(a: DOMRect, b: DOMRect) {
  const same = Math.abs(a.y - b.y) < 10;
  const start = {
    x: a.x + a.width / 2,
    y: same || a.y > b.y ? a.y - 5 : a.bottom + 5,
  };
  const end = {
    x: b.x + b.width / 2,
    y: same || b.y > a.y ? b.y - 5 : b.bottom + 5,
  };
  const gutter = same ? start.y - 44 : (start.y + end.y) / 2 + 8;
  const points = Array.from({ length: 33 }, (_, i) => {
    const k = i / 32;
    const y1 = start.y + (gutter - start.y) * k,
      y2 = gutter + (end.y - gutter) * k;
    return {
      x: start.x + (end.x - start.x) * k * k * (3 - 2 * k),
      y: (1 - k) ** 2 * y1 + 2 * k * (1 - k) * gutter + k * k * y2,
    };
  });
  return points;
}

// One continuous route can visit two cards without drawing through their content.
export function track(a: DOMRect, b?: DOMRect) {
  const points = rim(a, !b || a.y >= b.y - 10);
  if (b) {
    const link = bridge(a, b);
    points.push(...link, ...rim(b, b.y >= a.y - 10), ...link.reverse());
  }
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
  return { length, at, closest };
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
function tripHome(path: Point[], destination: Point[], start: number) {
  const a = path.at(-1)!;
  const span = distance(a, destination[0]);
  const b = tangent(a, path.at(-2) ?? a, Math.min(112, span * 0.32));
  const travel = Math.min(650, 240 + span * 0.55);
  const initial = pathLength(path);
  const trailing = Math.min(165, 65 + span * 0.2);
  return (t: number, home: Point[]) => {
    const fly = Math.min(1, (t - start) / travel);
    const wind = Math.max(0, (t - start - travel) / 320);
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

export class Traveller {
  path: Point[] = [];
  private lead?: Point;
  private angle = 0;
  private lifted = 0;
  private restLength = 0;
  private route?: ReturnType<typeof track>;
  private offset = 0;
  private landing = 0;
  private origin?: Point;
  private trip?: ReturnType<typeof tripHome>;
  get returning() {
    return !!this.trip;
  }

  home(t: number, points: Point[]) {
    if (this.lead && this.path.length) {
      this.trip ??= tripHome(this.path, points, t);
      this.path = this.trip(t, points);
      if (this.path !== points) return this.path;
    }
    this.rest(points);
    return this.path;
  }
  rest(points: Point[]) {
    this.trip = undefined;
    this.path = points;
    this.lead = undefined;
    this.route = undefined;
  }
  follow(point: Point) {
    this.trip = undefined;
    this.path = [point];
    this.lead = point;
    this.route = undefined;
    this.lifted = -Infinity;
  }
  step(
    t: number,
    dt: number,
    p: Point,
    route: ReturnType<typeof track> | undefined,
    listening: boolean,
  ) {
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
    if (this.route !== route) {
      this.route = route;
      this.origin = this.path.at(-1) ?? p;
      this.offset = route?.closest(this.origin) ?? 0;
      this.restLength = pathLength(this.path);
      this.landing = t;
      this.lead = this.origin;
    }
    const k = 1 - Math.exp(-dt / 35);
    let tip: Point;
    if (route) {
      const progress = Math.min(1, (t - this.landing) / 180);
      this.offset += dt * Math.min(0.84, route.length / 1550) * progress;
      tip = mix(
        this.origin!,
        route.at(this.offset),
        progress * progress * (3 - 2 * progress),
      );
    } else {
      const maxStep = Math.min(80, 3 * dt);
      this.lead = mix(
        this.lead,
        p,
        Math.min(k, maxStep / Math.max(1, distance(this.lead, p))),
      );
      this.angle += dt * (listening ? 0.007 : 0.0046);
      const r = (listening ? 15 : 11.5) + 1.6 * Math.sin(t * 0.0032);
      tip = {
        x: this.lead.x + r * Math.cos(this.angle),
        y: this.lead.y + r * Math.sin(this.angle),
      };
    }
    if (!this.path.length || distance(tip, this.path.at(-1)!) > 0.25)
      this.path.push(tip);
    const length = route
      ? Math.min(
          320,
          route.length * 0.32,
          48 + Math.max(0, t - this.landing - 160) * 0.45,
        )
      : Math.min(92, 47 + distance(this.lead, p) * 0.75);
    const keep = this.restLength * Math.max(0, 1 - (t - this.landing) / 180);
    this.path = tail(this.path, Math.max(keep, length));
    return this.path;
  }
}
