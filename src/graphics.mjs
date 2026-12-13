import { addTrack, track } from "./sectionLayout.mjs";

export const graphicLabels = {
  title: "Title",
  badge: "Badge",
  bar: "Bar",
  dot: "Circle",
  wordmark: "Wordmark",
  vignette: "Vignette",
};
export const styles = Object.keys(graphicLabels);
export const hasWords = (style) => style === "title" || style === "badge";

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
// Art is identified solely by style. A saved layer cannot carry a file,
// URL or markup to be interpreted by the renderer.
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

export function validGraphic(g, board) {
  if (
    !g ||
    !styles.includes(g.style) ||
    Object.keys(g).some((key) => !graphicFields.has(key)) ||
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
  const label = graphicLabels[g.style];
  return hasWords(g.style)
    ? g.text.trim().replace(/\s+/g, " ").slice(0, 40) || label
    : label;
}

// Consecutive pictures share one interval. If someone moves an unrelated
// picture between them, the graphic will not leak across that picture.
/** @returns {{start:number, end:number}[]} */
export function spansFor(g, cues) {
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
    const duration = g.duration ? Math.min(g.duration, b - a) : b - a;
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
