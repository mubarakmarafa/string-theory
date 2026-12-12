import { knots } from "./budget.mjs";
import type { Point } from "./model.ts";

const turn = 2 * Math.PI;

// Slightly uneven turns keep the outer end easy to follow as it pays out.
function orbit(beat: number, lift: number) {
  const back = -1.2 + 0.25 * Math.sin(beat - 0.8);
  const tip = -0.65 + 0.52 * Math.sin(beat) + 0.38 * lift;
  return (u: number) => {
    const a = back + u * (tip - back) + (u - 1) * 1.75 * turn;
    const r = 0.15 + u * (0.81 + 0.04 * lift);
    const bow =
      1 + 0.047 * Math.sin(2 * a - beat) + 0.028 * Math.cos(3 * a + beat);
    return { x: r * bow * Math.cos(a), y: r * bow * Math.sin(a) };
  };
}

// One ascending stroke, a loop and a flick. Both joins share a tangent.
function loop(beat: number, lift: number) {
  const sway = Math.sin(beat) * 0.08;
  const flex = Math.sin(beat - 0.9) * 0.09;
  const crest = 0.36 + sway;
  const foot = -0.12 + flex;
  return (u: number) => {
    const i = u < 0.38 ? 0 : u < 0.78 ? 1 : 2;
    const t =
      i === 0 ? u / 0.38 : i === 1 ? (u - 0.38) / 0.4 : (u - 0.78) / 0.22;
    const s = 1 - t;
    const cubic = (a: number, b: number, c: number, d: number) =>
      a * s * s * s + 3 * b * s * s * t + 3 * c * s * t * t + d * t * t * t;
    if (i === 0)
      return {
        x: cubic(-0.88, -0.28, crest + 0.57, crest),
        y: cubic(0.39 + flex, 0.12, -0.66, -0.88),
      };
    if (i === 1)
      return {
        x: cubic(crest, crest - 0.57, foot - 0.78, foot),
        y: cubic(-0.88, -1.1, 0.9, 0.81),
      };
    return {
      x: cubic(foot, foot + 0.39, 0.51, 0.88 + lift * 0.07),
      y: cubic(0.81, 0.765, 0.25 + sway, 0.15 + flex - 0.25 * lift),
    };
  };
}

export function variant(
  shape: "loop" | "orbit",
  center: Point,
  radius: number,
  seconds: number,
  lift: number,
): Point[] {
  const beat = (seconds * turn) / 6;
  const draw = shape === "loop" ? loop(beat, lift) : orbit(beat, lift);
  return Array.from({ length: knots }, (_, i) => {
    const p = draw(i / (knots - 1));
    return { x: center.x + p.x * radius, y: center.y + p.y * radius };
  });
}
