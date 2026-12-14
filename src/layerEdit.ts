import type { Board, Framing, Graphic } from "./model.ts";
import type { Layer } from "./composition.ts";
import {
  graphicName,
  fullBleed,
  hasWords,
  mediaPieces,
  newGraphic,
  spansFor,
  stackGraphic,
  validGraphic,
} from "./graphics.mjs";
import { addTrack, track } from "./sectionLayout.mjs";
import { program } from "./timing.mjs";

// Show the work where it landed, even on a folded film. Prefer an interval
// containing all the new layers. Never move the actual playback cursor.
export function layerFrame(layers: Layer[], ids: string[]) {
  const spans = layers.filter(
    (l) => ids.includes(l.key) && l.graphic.opacity > 0,
  );
  const edges = [...new Set(spans.flatMap((l) => [l.start, l.end]))].sort(
    (a, b) => a - b,
  );
  let best: number | undefined,
    count = 0,
    width = 0;
  for (let i = 1; i < edges.length; i++) {
    const start = edges[i - 1],
      end = edges[i];
    const visible = spans.filter(
      (s) => s.start <= start && end <= s.end,
    ).length;
    if (
      !visible ||
      visible < count ||
      (visible === count && end - start <= width)
    )
      continue;
    best = (start + end) / 2;
    width = end - start;
    count = visible;
  }
  return best;
}

export type LayerEdit = {
  source?: string;
  target?: string;
  over?: string[];
  stack?: "front" | "back";
  settings?: Partial<Omit<Graphic, "id" | "name" | "over" | "media">>;
};

export type LayerSource = { board: Board; id: string; original?: string };

// Material is resolved from the project, never from pixels, markup or URLs
// supplied by a tool. A placement has its own crop, clock and stack position.
function fresh(board: Board, from?: LayerSource): Graphic {
  const base = newGraphic(board);
  if (!from) return { ...base, x: 50, text: "" };
  const { board: source, id } = from;
  const art = source.graphics?.find((g) => g.id === id);
  if (art) return { ...art, id: base.id, over: [] };
  const card =
    source.shots.find((s) => !s.hidden && s.id === id) ??
    source.cuts.find((c) => c.id === id);
  if (!card) throw Error("Point to a graphic, image or clip on the board.");
  return {
    ...base,
    style: "media",
    fit: "inset",
    media: mediaPieces(source, id),
    name: card.name,
    text: "",
    x: 100,
    y: 0,
  };
}

// The caller provides an isolated composition draft for the entire turn.
// A failed placement discards that draft, including any earlier layers.
export function applyLayer(
  board: Board,
  edit: LayerEdit,
  from?: LayerSource,
  frame?: Framing,
) {
  const { target, over, settings = {}, stack } = edit;
  if (
    ["id", "media", "name", "over"].some((key) =>
      Object.hasOwn(settings, key),
    ) ||
    settings.style === "media" ||
    (stack !== undefined && stack !== "front" && stack !== "back")
  )
    throw Error("Choose a source card and its layer settings.");
  const existing =
    target && track(board, "graphics")?.items.includes(target)
      ? board.graphics?.find((g) => g.id === target)
      : undefined;
  if (target && (!existing || from))
    throw Error("Which layer should I adjust?");
  if (!target && !from && !settings.style)
    throw Error("Which graphic should I put over the picture?");
  const base = existing ?? fresh(board, from);
  if ((existing || from) && settings.style && settings.style !== base.style)
    throw Error("Choose the artwork you want to layer.");
  const layer: Graphic = {
    ...base,
    ...settings,
    id: base.id,
    over: over ?? base.over,
  };
  if (hasWords(layer.style) && !layer.text?.trim())
    throw Error("What should the title say?");
  if ((!existing && !from) || (hasWords(layer.style) && settings.text))
    layer.name = graphicName(layer);
  const sequence = track(board, "shots")?.items ?? [];
  if (
    !validGraphic(layer, board) ||
    layer.over.some((id) => !sequence.includes(id))
  )
    throw Error("Check the layer and which shots it should cover.");
  const spans = spansFor(layer, program(board).cues);
  if (sequence.length && !spans.length)
    throw Error(
      "That timing falls outside the pictures. When should the layer start?",
    );
  // A linked size can already override this position. Apply its adjustment
  // there, leaving the shared layer's coordinates for the other formats.
  if (existing && frame && !fullBleed(layer)) {
    const placement: Framing["placements"][string] = {};
    for (const field of ["x", "y", "size"] as const) {
      if (settings[field] === undefined) continue;
      placement[field] = layer[field];
      layer[field] = existing[field];
    }
    if (Object.keys(placement).length)
      frame.placements[layer.id] = {
        ...frame.placements[layer.id],
        ...placement,
      };
  }
  const graphics = (board.graphics ??= []);
  if (existing) graphics[graphics.indexOf(existing)] = layer;
  else {
    graphics.push(layer);
    addTrack(board, "graphics").items.push(layer.id);
    if (from?.original) (board.instances ??= {})[layer.id] = from.original;
  }
  if (stack) board.sections = stackGraphic(board, layer.id, stack).sections;
  return layer;
}
