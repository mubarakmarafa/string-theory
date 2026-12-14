import { distance, mix, type Point } from "./model.ts";

type Bounds = Pick<DOMRect, "top" | "bottom" | "left" | "right">;

export function waitingSpot(
  p: Point,
  area: Bounds,
  margin: number,
  obstacle?: Bounds,
) {
  const clamp = (v: number, low: number, high: number) =>
    Math.max(low + margin, Math.min(high - margin, v));
  const x = clamp(p.x, area.left, area.right);
  const y = clamp(p.y, area.top, area.bottom);
  if (
    !obstacle ||
    x <= obstacle.left - margin ||
    x >= obstacle.right + margin ||
    y <= obstacle.top - margin ||
    y >= obstacle.bottom + margin
  )
    return { x, y };
  // Leave room for the entire loop. At the bottom of the canvas, for
  // instance, there usually isn't room to wait below the toolbar.
  return (
    [
      { x, y: obstacle.top - margin },
      { x: obstacle.left - margin, y },
      { x: obstacle.right + margin, y },
      { x, y: obstacle.bottom + margin },
    ]
      .filter(
        (q) =>
          q.x >= area.left + margin &&
          q.x <= area.right - margin &&
          q.y >= area.top + margin &&
          q.y <= area.bottom - margin,
      )
      .sort((a, b) => distance(p, a) - distance(p, b))[0] ?? { x, y }
  );
}

// Only the loose end takes this detour. Returning over the far side of a
// panel should catch the string up smoothly, even on a short pointer jump.
export class StrandReach {
  private last?: Point;
  private anchor?: Point;
  private easing = false;
  private returning = 0;
  reset() {
    this.last = this.anchor = undefined;
    this.easing = false;
    this.returning = 0;
  }
  step(
    p: Point,
    dt: number,
    area: Bounds,
    margin: number,
    blocked?: Bounds | true,
    reduced = false,
  ) {
    let goal = p;
    if (blocked) {
      this.anchor ??= this.last ?? p;
      goal = waitingSpot(
        this.anchor,
        area,
        margin,
        blocked === true ? undefined : blocked,
      );
      this.easing = true;
      this.returning = 0;
    } else this.anchor = undefined;
    if (this.easing && this.last && !reduced) {
      const d = distance(this.last, goal);
      if (!blocked) this.returning += dt;
      const ease = blocked ? 54 : Math.max(0.01, 38 - this.returning * 0.2);
      const fraction = Math.min(
        1 - Math.exp(-dt / ease),
        (2.4 * dt) / Math.max(d, 1),
      );
      if (d > 0.5 && fraction < 1) goal = mix(this.last, goal, fraction);
      else if (!blocked) this.easing = false;
    } else if (!blocked) this.easing = false;
    return (this.last = goal);
  }
}
