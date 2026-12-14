import { addTrack, track } from "./sectionLayout.mjs";
import { isStill, pictureLimit, validPicture } from "./sources.mjs";
import { cutTiming, shotDuration } from "./timing.mjs";

export const graphicLabels = {
  title: "Title",
  badge: "Badge",
  bar: "Bar",
  dot: "Circle",
  wordmark: "Wordmark",
  vignette: "Vignette",
  media: "Overlay",
};
// Media is made from a resolved source card, never from a style string.
export const styles = Object.keys(graphicLabels).filter((s) => s !== "media");
export const hasWords = (style) => style === "title" || style === "badge";
export const fullBleed = (g) =>
  g.style === "vignette" || (g.style === "media" && g.fit === "fill");

/** @param {import("./model").Graphic} g */
export function mediaDuration(g) {
  const pieces = g.media;
  if (!pieces?.length || (pieces.length === 1 && isStill(pieces[0].image)))
    return Infinity;
  return pieces.reduce((t, p) => t + p.duration, 0);
}

/** @param {import("./model").Graphic} g @param {number} elapsed */
export function mediaAt(g, elapsed) {
  if (!g.media || elapsed < 0 || !Number.isFinite(elapsed)) return;
  for (const [index, piece] of g.media.entries()) {
    if (
      elapsed < piece.duration ||
      (g.media.length === 1 && isStill(piece.image))
    )
      return { piece, index, time: piece.trim + elapsed };
    elapsed -= piece.duration;
  }
}

/** @param {import("./model").Board} board @param {string} id
 * @returns {import("./model").MediaPiece[]}
 */
export function mediaPieces(board, id) {
  const piece = (source, duration, trim = 0) => {
    const shot = board.shots.find((s) => s.id === source);
    if (!shot) throw Error("That clip is no longer on the board.");
    return {
      image: shot.image,
      duration,
      trim,
      ...(shot.look && { look: shot.look }),
    };
  };
  const cut = board.cuts?.find((c) => c.id === id);
  if (!cut) return [piece(id, shotDuration(board, id))];
  const timing = cutTiming(board, cut);
  return [
    piece(cut.first, timing.split, timing.start),
    piece(cut.second, timing.end - timing.split),
  ];
}

// The anchor uses available travel, so 100% puts the far edge of the
// lettering at the safe margin even after a change of shape or copy.
export const graphicRanges = {
  x: [0, 100, "Horizontal position from left (0) to right (100)."],
  y: [0, 100, "Vertical position from top (0) to bottom (100)."],
  size: [40, 200, "Scale in percent. Normal is 100."],
  opacity: [0, 100, "Opacity in percent."],
  offset: [0, 600, "Seconds in from the chosen edge."],
  duration: [0, 600, "Seconds visible. 0 fills the available time."],
  fade: [0, 3, "Seconds to fade on and off."],
};
// Only known artwork and numeric sources can reach the renderer.
const graphicFields = new Set([
  "id",
  "name",
  "style",
  "text",
  "color",
  "over",
  "edge",
  ...Object.keys(graphicRanges),
]);
const mediaFields = new Set([...graphicFields, "media", "fit"]);
const grade = ["brightness", "contrast", "saturation", "warmth"];
function validPiece(p) {
  const look = p?.look;
  return (
    !!p &&
    Object.keys(p).every((k) =>
      ["image", "trim", "duration", "look"].includes(k),
    ) &&
    validPicture(p.image) &&
    Number.isFinite(p.trim) &&
    p.trim >= 0 &&
    Number.isFinite(p.duration) &&
    p.duration > 0 &&
    p.duration + p.trim <= pictureLimit(p.image) + 1e-6 &&
    (look === undefined ||
      (look &&
        Object.keys(look).every(
          (k) => grade.includes(k) || k === "name" || k === "controls",
        ) &&
        typeof look.name === "string" &&
        Array.isArray(look.controls) &&
        look.controls.every((k) => grade.includes(k)) &&
        grade.every(
          (k) => Number.isFinite(look[k]) && Math.abs(look[k]) <= 100,
        )))
  );
}

/** @param {string[]} [over] @returns {import("./model").Graphic} */
export function newGraphic(board, over = []) {
  const ids = new Set(board.graphics?.map((g) => g.id));
  const id = Array.from({ length: 16 }, (_, i) => "graphic" + (i + 1)).find(
    (id) => !ids.has(id),
  );
  if (!id) throw Error("This board already has 16 graphics.");
  return {
    id,
    name: "Title",
    style: "title",
    text: "Title",
    color: "#ffffff",
    size: 100,
    opacity: 100,
    x: 0,
    y: 100,
    over,
    edge: "start",
    offset: 0,
    duration: 0,
    fade: 0,
  };
}

// The inspector can audition a loose layer without changing the saved
// board. The tool and the manual placement button commit the same result.
/**
 * @param {import("./model").Board} board
 * @param {string} id
 */
export function includeGraphic(board, id) {
  if (
    board.workspace ||
    !board.graphics?.some((g) => g.id === id) ||
    track(board, "graphics")?.items.includes(id)
  )
    return board;
  const next = {
    ...board,
    sections: board.sections?.map((s) =>
      s.kind === "graphics" ? { ...s, items: [...s.items] } : s,
    ),
  };
  addTrack(next, "graphics").items.push(id);
  return next;
}

/** @param {import("./model").Board} board @param {string} id
 * @param {"front" | "back"} where */
export function stackGraphic(board, id, where) {
  const row = track(board, "graphics");
  if (!row?.items.includes(id)) return board;
  const items = row.items.filter((key) => key !== id);
  if (where === "front") items.push(id);
  else items.unshift(id);
  return {
    ...board,
    sections: board.sections?.map((s) => (s === row ? { ...s, items } : s)),
  };
}

export function validGraphic(g, board) {
  const media = g?.style === "media";
  if (
    !g ||
    (media
      ? !Array.isArray(g.media) ||
        !g.media.length ||
        g.media.length > 2 ||
        !g.media.every(validPiece) ||
        !["inset", "fill"].includes(g.fit)
      : !styles.includes(g.style)) ||
    Object.keys(g).some(
      (key) => !(media ? mediaFields : graphicFields).has(key),
    ) ||
    typeof g.text !== "string" ||
    (hasWords(g.style) && !g.text.trim()) ||
    g.text.length > 64 ||
    typeof g.color !== "string" ||
    !/^#[0-9a-f]{6}$/i.test(g.color) ||
    !["start", "end"].includes(g.edge) ||
    !Array.isArray(g.over) ||
    g.over.length > 68 ||
    new Set(g.over).size !== g.over.length
  )
    return false;
  const targets = new Set(
    [
      ...board.shots.filter((s) => !s.hidden),
      ...(board.cuts ?? []),
      ...(board.assets ?? []),
    ].map((p) => p.id),
  );
  return (
    g.over.every((id) => targets.has(id)) &&
    Object.entries(graphicRanges).every(
      ([key, [min, max]]) =>
        Number.isFinite(g[key]) && g[key] >= min && g[key] <= max,
    )
  );
}

export function graphicName(g) {
  if (g.style === "media") return g.name;
  const label = graphicLabels[g.style];
  return hasWords(g.style)
    ? g.text.trim().replace(/\s+/g, " ").slice(0, 40) || label
    : label;
}

// Consecutive pictures share one interval. If someone moves an unrelated
// picture between them, the graphic will not leak across that picture.
/** @returns {{start:number, end:number}[]} */
export function spansFor(g, cues, ignoreSourceLimit = false) {
  const spans = [];
  for (const cue of cues) {
    if (
      !/^(shot|cut|asset)/.test(cue.id) ||
      (g.over.length && !g.over.includes(cue.id))
    )
      continue;
    const previous = spans.at(-1);
    if (previous?.end === cue.start) previous.end = cue.end;
    else spans.push({ start: cue.start, end: cue.end });
  }
  return spans.flatMap(({ start, end }) => {
    const before = g.edge === "start";
    const a = before ? start + g.offset : start,
      b = before ? end : end - g.offset;
    if (b <= a) return [];
    const duration = Math.min(
      g.duration || Infinity,
      b - a,
      ignoreSourceLimit ? Infinity : mediaDuration(g),
    );
    return [
      { start: before ? a : b - duration, end: before ? a + duration : b },
    ];
  });
}

export function graphicAlpha({ graphic, start, end }, at) {
  if (at < start || at >= end) return 0;
  const fade = Math.min(graphic.fade, (end - start) / 2);
  return (
    (graphic.opacity / 100) *
    (fade ? Math.min(1, (at - start) / fade, (end - at) / fade) : 1)
  );
}
