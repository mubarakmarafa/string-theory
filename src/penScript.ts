import type { Point } from "./model.ts";
import { letters } from "./handwritingPaths.ts";

export const leading = 31;
export const baseline = 21;
const split =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : undefined;

// Offsets always refer to the textarea's UTF-16 value, even for a base
// character followed by several code points.
export type Cell = Point & {
  from: number;
  to: number;
  width: number;
  paths: Point[][];
  joined?: boolean;
  fallback?: string;
};

export type Script = {
  cells: Cell[];
  end: Point;
  width: number;
  height: number;
};

// Coordinates relative to the optical centre above (or below) a letter.
const accents: Record<string, number[][]> = {
  "\u0300": [[-1.8, -5, 0.9, -1.4]],
  "\u0301": [[3, -5, -0.6, -1.4]],
  "\u0302": [[-3, -1.6, 0.6, -4.8, 3, -1.5]],
  "\u0303": [[-3.4, -2, -1.9, -3.7, 0.8, -2.4, 2.3, -2, 3.7, -3.6]],
  "\u0304": [[-2.8, -2.3, 3, -2.6]],
  "\u0306": [[-2.6, -4.1, -1.7, -2, 0.7, -1.5, 3, -4]],
  "\u0307": [[0.7, -2.6, 0.6, -2.1]],
  "\u0308": [
    [-1.5, -2.6, -1.6, -2],
    [2.9, -2.8, 2.8, -2.2],
  ],
  "\u0309": [[-1.5, -4.5, 0.8, -5.9, 2.4, -5, 0.5, -2.1]],
  "\u030a": [
    [1, -5.1, -0.8, -4, -1, -2.3, 0.3, -1.4, 2.1, -2.6, 2.2, -4.4, 0.9, -5.1],
  ],
  "\u030b": [
    [0.6, -5, -1.9, -1.4],
    [4.3, -5, 1.6, -1.4],
  ],
  "\u030c": [[-2.2, -4.7, -0.1, -1.6, 3.5, -4.9]],
  "\u0323": [[-1.2, 3.8, -1.3, 4.4]],
  "\u0326": [[-0.6, 2.5, -1, 4.8, -2.5, 6.6]],
  "\u0327": [[0, 0.5, -1, 2.1, 0.3, 3, -0.2, 4.3, -2.6, 4.9]],
  "\u0328": [[1, 0.1, -1, 2.4, -0.3, 4, 1.3, 4]],
};

const alternates: Record<string, string> = {
  "’": "'",
  "”": '"',
  "−": "–",
  "‐": "-",
  "‑": "-",
};

function letter(segment: string) {
  if (/^\s+$/.test(segment))
    return { base: "", advance: segment === "\t" ? 30 : 8, strokes: [] };
  const [base, accent, extra] = (alternates[segment] ?? segment).normalize(
    "NFD",
  );
  const source = letters[base];
  if (extra || !source || (accent && !accents[accent])) {
    // Never split a shaped word or guess a lookalike. Emoji and ideographs
    // can sit in the same line as script. Other writing systems use the
    // native text layout for the whole note, preserving direction and joins.
    if (/^\p{Script=Latin}/u.test(segment))
      return { base: "", advance: 14, strokes: [], fallback: segment };
    if (
      !/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{P}\p{S}]/u.test(
        segment,
      )
    )
      return;
    return { base: "", advance: 19, strokes: [], fallback: segment };
  }
  const [advance, ...strokes] = source;
  if (accent) {
    const below = /[\u0323\u0326\u0327\u0328]/.test(accent);
    if (!below && (base === "i" || base === "j")) strokes.pop();
    // A Czech or Slovak caron beside an ascender is a short downstroke.
    if (accent === "\u030c" && /[dltL]/.test(base)) {
      const x = advance + (base === "l" ? 2.8 : 1);
      strokes.push([x, -17.5, x - 0.6, -15.3, x - 2.2, -13.2]);
    } else {
      const high = base === base.toUpperCase() || /[bdfhklt]/.test(base);
      const x = advance / 2 + (high ? 1.6 : 1);
      const y = below ? 0 : high ? -18.1 : -10.4;
      for (const mark of accents[accent])
        strokes.push(mark.map((n, i) => n + (i % 2 ? y : x)));
    }
  }
  return { base, advance, strokes };
}

// A centripetal spline keeps the hand's small loops intact when the next
// knot is far away. At a reversal the hand comes to a stop.
function smooth(knots: Point[]) {
  const points = [knots[0]];
  const lengths = knots.map((b, i) => {
    const a = knots[i - 1] ?? b;
    return Math.sqrt(Math.hypot(a.x - b.x, a.y - b.y));
  });
  const tangent = knots.map((b, i) => {
    const a = knots[i - 1] ?? b,
      c = knots[i + 1] ?? b;
    const u = lengths[i] || 1,
      v = lengths[i + 1] || 1;
    const dx = (b.x - a.x) / u,
      dy = (b.y - a.y) / u;
    const ex = (c.x - b.x) / v,
      ey = (c.y - b.y) / v;
    if (dx * ex + dy * ey < -0.6 * u * v) return { x: 0, y: 0 };
    return {
      x: (dx * v + ex * u) / (u + v),
      y: (dy * v + ey * u) / (u + v),
    };
  });
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1],
      b = knots[i],
      span = lengths[i];
    const n = Math.ceil((span * span) / 1.2);
    for (let k = 1; k <= n; k++) {
      const t = k / n,
        u = 1 - t;
      const b1 = (1 + 2 * t) * u * u,
        b2 = (1 + 2 * u) * t * t;
      const c1 = t * u * u * span,
        c2 = u * t * t * span;
      points.push({
        x: a.x * b1 + b.x * b2 + tangent[i - 1].x * c1 - tangent[i].x * c2,
        y: a.y * b1 + b.y * b2 + tangent[i - 1].y * c1 - tangent[i].y * c2,
      });
    }
  }
  return points;
}

// Form an entry stroke from the preceding exit. For round letters, arrive
// over the shoulder instead of drawing a diagonal through the counter.
function connect(start: Point, knots: Point[], base: string) {
  const end = knots[0];
  const x = end.x - start.x,
    y = end.y - start.y;
  if (/[acdgqoæœø]/.test(base)) {
    const oval = /[oœø]/.test(base);
    knots.unshift({
      x: end.x - (oval ? 2.7 : 4),
      y: end.y - (oval ? -1.1 : 0.9),
    });
  } else if (base === "t") knots.unshift({ x: end.x - 2.2, y: end.y + 6 });
  else if (Math.abs(y) > 3 && x > 1)
    knots.unshift({ x: start.x + x * 0.6, y: start.y + y * 0.38 });
  knots.unshift(start);
}

export function script(
  value: string,
  width: number,
  reply = false,
): Script | undefined {
  // Native wrapping and scrolling take over for a large paste. Bound both
  // the cost of segmenting it and the number of paths in a single note.
  if (value.length > 480 || !split || width < (reply ? 60 : 40)) return;
  const chars = [];
  if (reply) chars.push({ segment: "↳", index: -1 });
  for (const { segment, index } of split.segment(value))
    chars.push({ segment, index });
  const parts = [];
  for (const { segment, index } of chars) {
    const glyph = letter(segment);
    if (!glyph) return;
    parts.push({ ...glyph, segment, index, to: index + segment.length });
  }
  const left = reply ? 4 + letters["↳"][0] : 4;
  const cells: Cell[] = [];
  let x = 4,
    y = baseline,
    right = 4,
    last: Point | undefined;
  function newline() {
    x = left;
    y += leading;
    last = undefined;
  }
  for (const [i, part] of parts.entries()) {
    const { base, strokes, advance, segment, index, to, fallback } = part;
    if (/^[\r\n\u2028\u2029]+$/.test(segment)) {
      if (y >= baseline + leading * 7) return;
      cells.push({ x, y, width: 0, from: index, to, paths: [] });
      newline();
      continue;
    }
    if (i && /\s/.test(parts[i - 1].segment) && !/\s/.test(segment)) {
      let length = 0;
      for (let j = i; j < parts.length && !/\s/.test(parts[j].segment); j++)
        length += parts[j].advance;
      if (x > left && x + length > width - 4 && length <= width - left - 4)
        newline();
    }
    if (x > left && x + advance > width - 4) newline();
    if (y > baseline + leading * 7) return;
    // Local variation stays fixed when the next keystroke arrives.
    const angle = i * 4.93 + (reply ? 2.1 : 0.3);
    const skew = 0.031 * Math.sin(angle) + (reply ? 0.051 : 0);
    const scale = 1 + 0.041 * Math.sin(angle * 0.69);
    const lift = 0.42 * Math.sin(angle * 0.36) + 0.18 * Math.cos(angle * 2.76);
    const joined = /^[a-zßæœıøł]$/.test(base);
    const paths = strokes.map((stroke, order) => {
      const knots: Point[] = [];
      for (let k = 0; k < stroke.length; k += 2) {
        knots.push({
          x: x + stroke[k] - skew * stroke[k + 1],
          y: y + lift + scale * stroke[k + 1],
        });
      }
      if (!order && last && joined) connect(last, knots, base);
      return smooth(knots);
    });
    last =
      joined || /^[AEHKMU]$/.test(base)
        ? paths[/[HK]/.test(base) ? 1 : 0].at(-1)
        : undefined;
    cells.push({
      x,
      y,
      from: index,
      to,
      width: advance,
      paths,
      fallback,
      joined,
    });
    x += advance;
    right = Math.max(x, right);
  }
  return {
    cells,
    end: { x, y },
    width: right + 4,
    height: y - baseline + leading,
  };
}

const decimal = (n: number) => Math.round(n * 10) / 10;
export const xy = (p: Point) => decimal(p.x) + "," + decimal(p.y);

// Sweep a round nib along the sampled centre line. A little more pressure
// on the way down opens up the counters without thinning the whole hand.
export function inkPath(path: Point[]) {
  if (path.length < 2) return "";
  const left = [],
    right = [];
  let start = "",
    end = "";
  for (const [i, p] of path.entries()) {
    const a = path[i - 1] ?? p,
      b = path[i + 1] ?? p;
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (!length) continue;
    const r = path.length < 3 ? 1 : 0.79 + (0.16 * dy) / length;
    const x = (r * dy) / length,
      y = (r * dx) / length;
    left.push(xy({ x: p.x + x, y: p.y - y }));
    right.push(xy({ x: p.x - x, y: p.y + y }));
    if (!i || i === path.length - 1) {
      const cap = "A" + decimal(r) + "," + decimal(r) + " 0 0 1 ";
      if (i) end = cap;
      else start = cap;
    }
  }
  return left.length
    ? "M" +
        left.join(" ") +
        end +
        right.reverse().join("L") +
        start +
        left[0] +
        "Z"
    : "";
}

export function caret(line: Script, offset: number) {
  return line.cells.find((cell) => cell.from >= offset) ?? line.end;
}

export function nearest(line: Script, point: Point) {
  let offset = 0,
    best = Infinity;
  for (const cell of [
    ...line.cells,
    { ...line.end, from: line.cells.at(-1)?.to ?? 0 },
  ]) {
    if (cell.from < 0) continue;
    const distance =
      Math.abs(cell.x - point.x) +
      1000 * Math.abs(Math.round((cell.y - point.y) / leading));
    if (distance < best) {
      offset = cell.from;
      best = distance;
    }
  }
  return offset;
}
