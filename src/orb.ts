import { knots } from "./budget.mjs";
import { mix, type Point } from "./model.ts";

const turn = 2 * Math.PI;

// The capsule and cradle follow the round microphone. One strand goes
// down the stand, up around the capsule and back along the same stem.
// Its two ends are the tips of the cradle.
function microphoneRoute() {
  const points: Point[] = [{ x: 5, y: 14.375 }];
  function curve(
    n: number,
    a: number,
    b: number,
    c: number,
    d: number,
    x: number,
    y: number,
  ) {
    const start = points.at(-1)!;
    for (let i = 1; i <= n; i++) {
      const t = i / n,
        s = 1 - t;
      const at = (p: number, q: number, r: number, u: number) =>
        s * s * s * p + 3 * s * s * t * q + 3 * s * t * t * r + t * t * t * u;
      points.push({ x: at(start.x, a, c, x), y: at(start.y, b, d, y) });
    }
  }
  function line(n: number, x: number, y: number) {
    const start = points.at(-1)!;
    for (let i = 1; i <= n; i++) points.push(mix(start, { x, y }, i / n));
  }
  curve(9, 6.36458, 16.8349, 8.98811, 18.5, 12, 18.5);
  line(3, 12, 21);
  points.push(points.at(-1)!);
  line(7, 12, 14.5);
  curve(6, 9.79086, 14.5, 8, 12.7091, 8, 10.5);
  line(3, 8, 7);
  curve(6, 8, 4.79086, 9.79086, 3, 12, 3);
  curve(6, 14.2091, 3, 16, 4.79086, 16, 7);
  line(3, 16, 10.5);
  curve(6, 16, 12.7091, 14.2091, 14.5, 12, 14.5);
  line(4, 12, 18.5);
  curve(9, 15.0122, 18.5, 17.6351, 16.8358, 19, 14.375);
  const glyph = points.slice();
  // The right tip continues along its tangent, over the top, back to
  // the left tip. A moving window on this path never needs a pen lift.
  curve(20, 22.95, 7.25, 19.7, -0.75, 12, -0.75);
  curve(20, 4.3, -0.75, 1.05, 7.25, 5, 14.375);
  const lap = points.length - 1;
  points.push(...glyph.slice(1));
  return { points, lap, end: glyph.length - 1 };
}
const mic = microphoneRoute();

function microphone(
  center: Point,
  radius: number,
  seconds: number,
  lift: number,
) {
  const { points, lap, end } = mic;
  const t = (seconds % 6) - 4.35;
  const ease = (time: number) => {
    const u = Math.max(0, Math.min(1, time));
    return u * u * (3 - 2 * u);
  };
  // Let the back leave first. A short arc stays in sight between passes.
  const back = lap * ease(t / 1.16);
  const front = end + lap * ease((t - 0.23) / 1.42);
  const scale = (radius / 12.55) * (1 + 0.045 * lift);
  return Array.from({ length: knots }, (_, i) => {
    const k = back + ((front - back) * i) / (knots - 1);
    const j = Math.min(points.length - 2, Math.floor(k));
    const p = mix(points[j], points[j + 1], k - j);
    return {
      x: center.x + (p.x - 12) * scale,
      y: center.y + (p.y - 12) * scale - 0.32 * lift,
    };
  });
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
  if (shape === "mic") return microphone(center, radius, seconds, lift);
  const draw = shape === "loop" ? loop(beat, lift) : orbit(beat, lift);
  return Array.from({ length: knots }, (_, i) => {
    const p = draw(i / (knots - 1));
    return { x: center.x + p.x * radius, y: center.y + p.y * radius };
  });
}
