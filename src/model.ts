import { visibleCards as objects } from "./grounding.mjs";
import { wordsForCards, type Rest } from "./pointing.ts";

export type Point = { x: number; y: number };
export type Mark = {
  points: Point[];
  shape?: import("./annotation").Tool;
  from?: string;
  to?: string;
  through: string[];
  kind: string;
  at: number;
  end: number;
  voice?: number;
  // A paused frame can accompany a direction without being a selection.
  playback?: boolean;
  uncertain?: boolean;
  landing?: Point;
};
export type Speech = {
  start: number;
  end: number;
  text: string;
  replies?: { after: string; text: string }[];
  focus: { id: string; at: number; words?: string }[];
  stops?: Rest[];
};
export type Phase = "idle" | "plan" | "working" | "done" | "review" | "retake";
export const keys = { pull: "/", voice: "/" };
import { cast, pictures, summer } from "./sources.mjs";
export { timings } from "./timing.mjs";
export const voices = cast;
export const names = pictures.slice(0, 4).map((p) => p.name);
export const lines = summer;
export const adjustments = [
  "brightness",
  "contrast",
  "saturation",
  "warmth",
] as const;
export type Adjustment = (typeof adjustments)[number];
export type Look = Record<Adjustment, number> & {
  name: string;
  controls: Adjustment[];
};
export const neutral: Look = {
  name: "Image",
  controls: [...adjustments],
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
};
export type Sound = Partial<Record<"rate" | "volume" | "start", number>>;
// Two performances can share every word and the same cast. Only a local
// reference travels with the edit, so undo and copies can recall either.
export type PerformanceTake = {
  id: string;
  seconds: number;
  text: string;
  voice: number;
  off?: boolean;
};
export type Control<T> = { name: string; amount: number; samples: T[] };
export type CutMix = {
  offset: number;
  fade?: number;
  volume?: number;
  before?: number;
  after?: number;
  fadeIn?: number;
  fadeOut?: number;
};
export type Cut = CutMix & {
  id: string;
  name: string;
  first: string;
  second: string;
  voiceEnd?: string;
  voiceDelay?: number;
  dials?: Control<Partial<CutMix>>[];
};
// A placement carries only the picture edit. It shares its source pixels
// with the original card and never imports that card's voice or soundtrack.
export type MediaPiece = {
  image: number;
  trim: number;
  duration: number;
  look?: Look;
};
export type Graphic = Point & {
  id: string;
  name: string;
  style: "title" | "badge" | "bar" | "dot" | "wordmark" | "vignette" | "media";
  media?: MediaPiece[];
  fit?: "inset" | "fill";
  text: string;
  color: string;
  size: number;
  opacity: number;
  over: string[];
  edge: "start" | "end";
  offset: number;
  duration: number;
  fade: number;
};
export type SectionKind = "shots" | "voice" | "music" | "graphics";
export type Section = Point & {
  id: string;
  kind: SectionKind;
  name: string;
  items: string[];
};
export type NoteCard = {
  id: string;
  kind: "note" | "text" | "document";
  name: string;
  text: string;
};
export type Ducking = {
  depth: number;
  attack: number;
  release: number;
  floor: number;
  lines?: string[];
};
export type MusicCard = {
  at?: number;
  duck?: Ducking;
  fadeIn?: number;
  fadeOut?: number;
  id: string;
  name: string;
  track: number;
  volume: number;
};
export type Format = "9:16" | "1:1" | "4:5" | "16:9";
export type Crop = Point & { zoom: number };
export type Framing = {
  format: Format;
  crops: Record<string, Crop>;
  placements: Record<string, Partial<Pick<Graphic, "x" | "y" | "size">>>;
};
export type AssetCard = {
  frame?: Framing;
  id: string;
  name: string;
  ref: string;
  description: string;
  duration: number;
  count: number;
  voice: boolean;
  cover: number;
};
const prepared = {
  cuts: [] as Cut[],
  shots: names.map((name, i) => ({
    id: "shot" + (i + 1),
    name,
    image: i,
    look: undefined as Look | undefined,
    dials: undefined as
      Control<Partial<Record<Adjustment, number>>>[] | undefined,
    line: "line" + (i + 1),
  })),
  lines: lines.map((text, i) => ({
    id: "line" + (i + 1),
    text,
    name: "Line " + (i + 1),
    voice: 0,
    sound: undefined as Sound | undefined,
    wording: undefined as
      { name: string; on: boolean; other: string } | undefined,
    dials: undefined as Control<Sound>[] | undefined,
  })),
};
export type Board = {
  shots: ((typeof prepared.shots)[number] & {
    duration?: number;
    hidden?: boolean;
    sourceMuted?: boolean;
    voiceEnd?: string;
    voiceDelay?: number;
  })[];
  lines: ((typeof prepared.lines)[number] & {
    original?: string;
    performance?: PerformanceTake;
  })[];
  cuts: (Cut & { line?: string })[];
  title?: string;
  workspace?: boolean;
  cover?: string;
  assets?: AssetCard[];
  sections?: Section[];
  // A track uses a local ID for timing and controls. The value is the
  // original loose card on the project canvas, even when this edit is folded.
  instances?: Record<string, string>;
  notes?: NoteCard[];
  music?: MusicCard[];
  graphics?: Graphic[];
};
export const initial: Board = prepared;
// The source shelf is independent of any particular edit. In particular,
// removing a shot from a project should not throw away the original.
export const material: Board = {
  shots: pictures.map((p, image) => ({
    ...prepared.shots[0],
    id: "shot" + (image + 1),
    name: p.name,
    image,
    duration: p.seconds,
    line: "",
  })),
  lines: [],
  cuts: [],
};
export { objects };
export function describe(board: Board, id: string) {
  return objects(board).find((o) => o.id === id)?.name ?? "";
}
export const distance = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.y - b.y);
export const time = (t: number) =>
  Math.floor(t / 60) + ":" + String(Math.floor(t) % 60).padStart(2, "0");
export function preciseTime(t: number) {
  const seconds = Math.round(t * 100) / 100;
  return time(seconds) + String(seconds).replace(/^\d+/, "");
}
export const mix = (a: Point, b: Point, k: number) => ({
  x: a.x + (b.x - a.x) * k,
  y: a.y + (b.y - a.y) * k,
});
export function sample(points: Point[], count: number) {
  const lengths = [0];
  for (let i = 1; i < points.length; i++)
    lengths.push(lengths[i - 1] + distance(points[i - 1], points[i]));
  const total = lengths.at(-1)!;
  if (!total) return Array<Point>(count).fill(points[0]);
  let i = 1;
  return Array.from({ length: count }, (_, j) => {
    const d = (total * j) / (count - 1);
    while (i < lengths.length - 1 && lengths[i] < d) i++;
    return mix(
      points[i - 1],
      points[i],
      (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1),
    );
  });
}
// One line can be heard at two different times. Preserve both entrances
// for hit testing, but keep a single semantic ID in the instruction.
type Box = [string, DOMRect];
type Bounds = Map<string, DOMRect> & { instances?: Box[] };
export function cardBounds(entries: Box[]): Bounds {
  const bounds: Bounds = new Map(entries);
  if (bounds.size !== entries.length) bounds.instances = entries;
  return bounds;
}
export function hit(p: Point, boxes: Bounds, slop = 0, remember = false) {
  let best = Infinity,
    id: string | undefined;
  let face: DOMRect | undefined;
  for (const [name, r] of boxes.instances ?? boxes) {
    const d = Math.hypot(
      Math.max(r.x - p.x, 0, p.x - r.right),
      Math.max(r.y - p.y, 0, p.y - r.bottom),
    );
    if (d <= slop && d < best) {
      best = d;
      id = name;
      face = r;
    }
  }
  if (remember && boxes.instances && id && face) boxes.set(id, face);
  return id;
}
function encloses(path: Point[], p: Point) {
  let inside = false;
  for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
    const a = path[i],
      b = path[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}
export function classify(mark: Mark, boxes: Bounds, annotating = false): Mark {
  const ps = mark.points,
    a = ps[0],
    b = ps.at(-1)!;
  const from = hit(a, boxes),
    to = hit(b, boxes, 18);
  const dx = Math.max(...ps.map((p) => p.x)) - Math.min(...ps.map((p) => p.x));
  const dy = Math.max(...ps.map((p) => p.y)) - Math.min(...ps.map((p) => p.y));
  const closed =
    Math.max(dx, dy) > 30 && distance(a, b) < Math.max(dx, dy) * 0.35;
  const through = new Set<string>();
  for (const p of ps) {
    const id = hit(p, boxes, 14);
    if (id) through.add(id);
  }
  if (closed) {
    // Grazing the next card in a tight row shouldn't add it to a group.
    const inside = [];
    for (const [id, r] of boxes.instances ?? boxes)
      if (encloses(ps, { x: r.x + r.width / 2, y: r.y + r.height / 2 }))
        inside.push(id);
    through.clear();
    for (const id of inside) through.add(id);
  }
  const kind = closed
    ? "circle"
    : !annotating && from && to && from !== to
      ? "link"
      : dx + dy < 9
        ? "point"
        : dx > dy * 4
          ? "underline"
          : "stroke";
  // A near miss between cards is a tentative snap. Keep the inferred
  // destination visible until the author accepts or repairs it.
  const uncertain = kind === "link" && !hit(b, boxes);
  return {
    ...mark,
    from,
    to,
    through: [...through],
    kind,
    uncertain,
    end: Date.now(),
  };
}

// Speech can correct a snap without another drag. Only a single changed
// assignment can disambiguate the endpoints of a single submitted link.
export function resolvedLink(
  mark: Mark,
  before: Board,
  after: Board,
  boxes: Map<string, DOMRect>,
): Mark {
  const changed = after.shots.filter((s, i) => s.line !== before.shots[i].line);
  if (changed.length !== 1) return mark;
  const shot = changed[0];
  const reversed = before.lines.some((l) => l.id === mark.from);
  const [from, to] = reversed ? [shot.line, shot.id] : [shot.id, shot.line];
  if (mark.from === from && mark.to === to) return mark;
  const a = boxes.get(from),
    b = boxes.get(to);
  if (!a || !b) return mark;
  const center = (box: DOMRect) => ({
    x: box.left + box.width / 2,
    y: box.top + box.height / 2,
  });
  return {
    ...mark,
    from,
    to,
    through: [from, to],
    points: [center(a), center(b)],
    uncertain: false,
  };
}

// Focus is evidence about timing. Keep the uncut transcript as well, since
// someone can point before or after they say a word like "this".
export function alignSpeech(
  segment: Speech,
  words: { start: number; text: string }[],
) {
  const remaining = wordsForCards(segment, words);
  const visits = segment.focus;
  if (!visits.length || !remaining.length) return;
  let index = 0;
  for (const word of remaining) {
    const at = segment.start + word.start * 1000;
    while (index + 1 < visits.length && visits[index + 1].at <= at) index++;
    const visit = visits[index];
    visit.words = (visit.words ?? "") + word.text;
  }
  for (const visit of visits) visit.words = visit.words?.trim();
}

export function wordsAt(mark: Mark, segment: Speech) {
  if (mark.kind !== "hover") return segment.text;
  const visits = segment.focus.filter((f) => f.id === mark.to);
  return (
    visits
      .map((f) => f.words)
      .filter(Boolean)
      .join(" … ") || segment.text
  );
}

// Keep the original pointing times. A correction inside one visit belongs
// to that visit. Across a boundary we no longer know when the new words
// were spoken, so let wordsAt use the full revised direction there.
export function reviseSpeech(segment: Speech, input: string): Speech {
  const text = input.replace(/\s+/g, " ").trim();
  const before = segment.text;
  if (!text || text === before) return segment;
  const delta = text.length - before.length;
  let first = 0,
    last = before.length;
  while (first < before.length && before[first] === text[first]) first++;
  while (
    last > first &&
    last + delta > first &&
    before[last - 1] === text[last + delta - 1]
  )
    last--;

  let offset = 0;
  const focus = segment.focus.map((visit) => {
    if (!visit.words) return visit;
    const start = before.indexOf(visit.words, offset);
    if (start < 0) return { ...visit, words: undefined };
    const end = start + visit.words.length;
    offset = end;
    if (start <= first && last <= end)
      return {
        ...visit,
        words: text.slice(start, end + delta).trim() || undefined,
      };
    if (end <= first || start >= last) return visit;
    return { ...visit, words: undefined };
  });
  return {
    ...segment,
    text,
    focus,
    ...(segment.stops && {
      stops: segment.stops.map(({ words: _, ...stop }) => stop),
    }),
  };
}
