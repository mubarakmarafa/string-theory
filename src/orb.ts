import { knots } from "./budget.mjs";
import { sample, type Point } from "./model.ts";

const turn = 2 * Math.PI;

// One stroke around the capsule, through its cradle and out at the cable.
// Keep the two passes up the right arm coincident as the tip pays out.
function microphone(center: Point, radius: number, beat: number, lift: number) {
  const elbow = -5.7 + 0.65 * Math.sin(beat - 0.8);
  const rim = -1.65 - 1.32 * Math.sin(beat) - 2.25 * lift;
  const cable = 2.2 + 2.45 * Math.cos(beat) + 3.1 * lift;
  const angle = 0.035 + 0.045 * Math.sin(beat - 1.9) - 0.115 * lift;
  const cos = (radius / 15.4) * Math.cos(angle),
    sin = (radius / 15.4) * Math.sin(angle);
  const point = (x: number, y: number) => ({
    x: center.x + x * cos - y * sin,
    y: center.y + x * sin + y * cos,
  });
  let x = -4,
    y = -2;
  const path = [point(x, y)];
  function curve(
    steps: number,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    endX: number,
    endY: number,
  ) {
    for (let i = 1; i <= steps; i++) {
      const t = i / steps,
        s = 1 - t;
      const at = (a: number, b: number, c: number, d: number) =>
        a * s * s * s + 3 * b * s * s * t + 3 * c * s * t * t + d * t * t * t;
      path.push(point(at(x, ax, bx, endX), at(y, ay, by, endY)));
    }
    x = endX;
    y = endY;
  }
  curve(9, -4, -5, -4.6, -11, 0, -11);
  curve(9, 4.6, -11, 4, -5, 4, -2);
  curve(9, 4, 3.5, -4, 3.5, -4, -2);
  curve(6, -4, elbow, -8.5, elbow, -8.5, -1);
  curve(7, -8.5, 3, -5, 6, 0, 6);
  curve(8, 5, 6, 8.5, 3, 8.5, rim);
  // Double the furthest point to keep a round cap on this tight bend.
  path.push(path.at(-1)!);
  curve(8, 8.5, 3, 5, 6, 0, 6);
  curve(6, 0, 9, -0.4, 11.2, cable, 11.2);
  return path.length === knots ? path : sample(path, knots);
}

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
  shape: "mic" | "loop" | "orbit",
  center: Point,
  radius: number,
  seconds: number,
  lift: number,
): Point[] {
  const beat = (seconds * turn) / 6;
  if (shape === "mic") return microphone(center, radius, beat, lift);
  const draw = shape === "loop" ? loop(beat, lift) : orbit(beat, lift);
  return Array.from({ length: knots }, (_, i) => {
    const p = draw(i / (knots - 1));
    return { x: center.x + p.x * radius, y: center.y + p.y * radius };
  });
}
