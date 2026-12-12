import { distance, type Point } from "./model.ts";
import type { track } from "./thread.ts";

type Route = ReturnType<typeof track>;
type Tuning = {
  strength: number;
  radius: number;
  elasticity: number;
  damping: number;
  displacement: number;
  stretch: number;
};

export function rubberWidth(strain: number, thinning: number) {
  return 1 - strain * thinning;
}

function springs(route: Route) {
  const count = Math.min(640, Math.max(32, Math.ceil(route.length / 9)));
  return Array.from({ length: count }, (_, i) => {
    const s = (i * route.length) / count;
    const a = route.at(s - 3),
      b = route.at(s + 3);
    // The contour runs clockwise in screen coordinates.
    const span = distance(a, b) || 1;
    return {
      nx: (b.y - a.y) / span,
      ny: (a.x - b.x) / span,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
    };
  });
}

// Anchor the springs to distances along the rim. The opening can travel
// past the bend without dragging it away from the cursor.
export class Magnet {
  private route?: Route;
  private nodes: ReturnType<typeof springs> = [];
  private moving = false;
  private travel = 0;

  get strain() {
    // Use the furthest spring, so the stroke also relaxes on the return trip.
    const t = Math.min(1, this.travel / 140);
    return t + 0.7 * t * (1 - t);
  }

  reset() {
    if (!this.route) return;
    this.route = undefined;
    this.moving = false;
    this.travel = 0;
    this.nodes = [];
  }

  bend(
    points: Point[],
    route: Route,
    cursor: Point | null,
    candidate: DOMRect | undefined,
    shift: boolean,
    dt: number,
    tuning: Tuning,
  ) {
    if (route !== this.route) this.reset();
    const { length } = route;
    if (points.length < 2 || !length) return points;

    let anchor = 0,
      dx = 0,
      dy = 0,
      pull = 0;
    if (cursor && tuning.strength && tuning.radius) {
      anchor = route.closest(cursor);
      const p = route.at(anchor);
      const d = distance(p, cursor) || 1;
      dx = (cursor.x - p.x) / d;
      dy = (cursor.y - p.y) / d;
      const a = route.at(anchor - 2),
        b = route.at(anchor + 2);
      if ((b.y - a.y) * dx > (b.x - a.x) * dy) {
        // Over a card, use the distance to its edge for the attraction.
        // Aiming near its far edge should still feel like hovering it.
        const gap = candidate
          ? Math.hypot(
              Math.max(
                candidate.x - p.x,
                p.x - candidate.x - candidate.width,
                0,
              ),
              Math.max(
                candidate.y - p.y,
                p.y - candidate.y - candidate.height,
                0,
              ),
            )
          : d;
        const force = tuning.strength / (1 + (gap / tuning.radius) ** 2);
        const bow =
          tuning.displacement * Math.min(1, force * (candidate ? 1 : 0.55));
        const reach =
          shift && candidate
            ? Math.min(
                tuning.stretch,
                gap + Math.min(candidate.width, candidate.height) * 0.2,
              ) * Math.min(1, tuning.strength)
            : 0;
        pull = Math.min(d * 0.8, Math.max(bow, reach));
      }
    }
    if (!pull && !this.moving) return points;
    if (!this.route) {
      this.nodes = springs(route);
      this.route = route;
    }

    const n = this.nodes.length;
    const limit = Math.max(tuning.displacement, pull);
    const width = Math.min(length / 4, 98 + pull * 1.5);
    // Small substeps keep even the stiffest setting stable after a slow frame.
    const seconds = Math.max(0, Math.min(dt, 64)) / 1000;
    const steps = Math.max(1, Math.ceil(seconds * 240));
    const h = seconds / steps;
    this.moving = false;
    this.travel = 0;
    for (let i = 0; i < n; i++) {
      const node = this.nodes[i];
      const arc = Math.abs((i * length) / n - anchor);
      const u = Math.min(arc, length - arc) / width;
      const facing = Math.max(
        0,
        Math.min(1, (node.nx * dx + node.ny * dy) * 2),
      );
      const force = u < 1 ? pull * (1 - u * u) ** 3 * facing : 0;
      if (!force && !node.x && !node.y && !node.vx && !node.vy) continue;
      // When Shift is released let the previous stretch fall away smoothly.
      const cap = Math.max(limit, Math.hypot(node.x, node.y));
      for (let j = 0; j < steps; j++) {
        node.vx +=
          ((force * dx - node.x) * tuning.elasticity -
            node.vx * tuning.damping) *
          h;
        node.vy +=
          ((force * dy - node.y) * tuning.elasticity -
            node.vy * tuning.damping) *
          h;
        node.x += node.vx * h;
        node.y += node.vy * h;
      }
      // Even a lightly damped spring stays outside the selected face.
      if (node.x * node.nx + node.y * node.ny < 0) {
        node.x = node.y = node.vx = node.vy = 0;
        continue;
      }
      const extent = Math.hypot(node.x, node.y);
      if (extent > cap) {
        node.x *= cap / extent;
        node.y *= cap / extent;
        node.vx = node.vy = 0;
      }
      this.travel = Math.max(this.travel, Math.min(extent, cap));
      if (
        Math.abs(node.x) +
          Math.abs(node.y) +
          Math.abs(node.vx) +
          Math.abs(node.vy) >
        0.001
      )
        this.moving = true;
    }
    if (!this.moving) {
      this.travel = 0;
      return points;
    }
    const start = route.closest(points[0]);
    const end = route.closest(points.at(-1)!);
    const span = end - start > 1e-6 ? end - start : end + length - start;
    return points.map((point, i) => {
      const k = ((start + (span * i) / (points.length - 1)) / length) * n;
      const j = Math.floor(k);
      const a = this.nodes[j % n],
        b = this.nodes[(j + 1) % n];
      const f = k - j;
      return {
        x: point.x + a.x + f * (b.x - a.x),
        y: point.y + a.y + f * (b.y - a.y),
      };
    });
  }
}
