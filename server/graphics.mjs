import {
  graphicLabels,
  graphicName,
  graphicRanges,
  hasWords,
  includeGraphic,
  newGraphic,
  spansFor,
  stackGraphic,
  styles,
  validGraphic,
} from "../src/graphics.mjs";
import { addTrack, track } from "../src/sectionLayout.mjs";
import { program } from "../src/timing.mjs";
import { addressedIds, editable } from "./scope.mjs";

const properties = {
  target: {
    type: ["string", "null"],
    description:
      "Reuse the indicated graphic ID, including a loose card. Null creates a new layer.",
  },
  style: {
    type: ["string", "null"],
    enum: [...styles, null],
    description:
      "Title, text badge, bar, dot, built-in white Alder wordmark (logo) or full-frame vignette (lens). Leave null to keep the artwork.",
  },
  text: {
    type: ["string", "null"],
    description: "Exact words for title or badge only, up to 64 characters.",
  },
  color: {
    type: ["string", "null"],
    description: "Six-digit #rrggbb for title, badge, bar or dot only.",
  },
  over: {
    type: ["array", "null"],
    items: { type: "string" },
    description:
      "Place in Graphics over these shot, cut or linked composition IDs. Use [] for the whole edit with no pictures selected. Null keeps existing placement or uses selected shots for a new or loose layer.",
  },
  edge: {
    type: ["string", "null"],
    enum: ["start", "end", null],
    description: "Time from the start or end of the chosen pictures.",
  },
  ...Object.fromEntries(
    Object.entries(graphicRanges).map(
      ([field, [minimum, maximum, description]]) => [
        field,
        { type: ["number", "null"], minimum, maximum, description },
      ],
    ),
  ),
};
const edits = {
  ...properties,
  fit: {
    type: ["string", "null"],
    enum: ["inset", "fill", null],
    description: "On an existing media layer, show an inset or fill the frame.",
  },
  stack: {
    type: ["string", "null"],
    enum: ["back", "front", null],
    description: "Move behind or in front of the other layers.",
  },
};
export const graphicTool = {
  type: "function",
  function: {
    name: "graphic",
    strict: true,
    description:
      "Place or adjust one graphic over pictures. Reuse a selected graphic by target ID, even when loose. Set over to put it into Graphics. A vignette fills every format. Only adjust its opacity, timing and targets. Unspecified fields are null. Use a note or text card for writing off screen.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: edits,
      required: Object.keys(edits),
    },
  },
};
const review = (report) => ({ review: true, report });

export function editGraphic(input, args, created) {
  const { board, inspector } = input;
  const { target, stack, ...changes } = args;
  const existing = board.graphics?.find((g) => g.id === target);
  if (
    (target != null && (!existing || !editable(input, target, created))) ||
    (inspector && target !== inspector)
  )
    return review("Which graphic should I change?");
  if (!existing && (board.graphics?.length ?? 0) >= 16)
    return review("There are already 16 graphics. Which one can I reuse?");
  const selected = new Set(addressedIds(input.marks));
  // A direct string from a loose graphic to a picture can be the only
  // gesture. Intermediate cards on that path are not destinations.
  if (existing)
    for (const m of input.marks) {
      if (m.kind !== "link") continue;
      if (m.from === target) selected.add(m.to);
      if (m.to === target) selected.add(m.from);
    }
  const inEdit = track(board, "shots")?.items ?? [];
  const shots = [...selected].filter((id) => /^(shot|asset|cut)/.test(id));
  const wasPlaced = track(board, "graphics")?.items.includes(target);
  const placing =
    !existing || changes.over != null || (!wasPlaced && shots.length > 0);
  if (placing && board.workspace && (existing || shots.length))
    return review("Expand a composition to put a graphic on its pictures.");
  if (placing && shots.some((id) => !inEdit.includes(id)))
    return review(
      "Add the selected picture to Shots before putting a graphic over it.",
    );
  const graphic = existing ? { ...existing } : newGraphic(board);
  for (const [key, value] of Object.entries(changes)) {
    if (!Object.hasOwn(edits, key))
      return review("Which graphic setting should I change?");
    if (value != null) graphic[key] = value;
  }
  if (
    !existing &&
    hasWords(graphic.style) &&
    (typeof changes.text !== "string" || !changes.text.trim())
  )
    return review("What should the title say?");
  if (
    placing &&
    shots.length &&
    (changes.over == null ||
      (Array.isArray(changes.over) && !changes.over.length))
  )
    graphic.over = shots;
  if (!validGraphic(graphic, board))
    return review(
      "Can you check the wording, position and timing of that graphic?",
    );
  if (
    graphic.style === "vignette" &&
    (changes.x != null ||
      changes.y != null ||
      changes.size != null ||
      changes.color != null ||
      changes.text?.trim())
  )
    return review(
      "The vignette fills the frame. Adjust its opacity, timing or target pictures.",
    );
  if (
    graphic.style === "wordmark" &&
    (changes.color != null || changes.text?.trim())
  )
    return review(
      "The wordmark is fixed artwork. Use a title for custom words or color.",
    );
  if (placing && shots.length && graphic.over.some((id) => !shots.includes(id)))
    return review("Which selected pictures should carry the graphic?");
  if (placing && graphic.over.some((id) => !inEdit.includes(id)))
    return review("Which pictures in Shots should carry it?");
  if (
    (placing || wasPlaced) &&
    inEdit.length &&
    !spansFor(graphic, program(board).cues).length
  )
    return review(
      "That graphic falls outside the cut. Which picture should it start on?",
    );
  graphic.text = graphic.text.trim();
  graphic.name = graphicName(graphic);
  const updated = { ...board, graphics: [...(board.graphics ?? [])] };
  if (existing) updated.graphics[updated.graphics.indexOf(existing)] = graphic;
  else updated.graphics.push(graphic);
  let next = placing ? includeGraphic(updated, graphic.id) : updated;
  const placed = track(next, "graphics")?.items.includes(graphic.id);
  if (stack != null) {
    if (!placed || !["front", "back"].includes(stack))
      return review("Which layer in the composition should I move?");
    next = stackGraphic(next, graphic.id, stack);
  }
  const over = graphic.over.map(
    (id) =>
      [...board.shots, ...(board.cuts ?? []), ...(board.assets ?? [])].find(
        (c) => c.id === id,
      ).name,
  );
  const where = !placed
    ? "on the canvas"
    : !inEdit.length
      ? "ready for pictures"
      : over.length
        ? "over " + over.join(over.length === 2 ? " and " : ", ")
        : "across the edit";
  const label = graphicLabels[graphic.style].toLowerCase();
  const timing =
    graphic.duration && !graphic.offset
      ? " for the " +
        (graphic.edge === "end" ? "last " : "first ") +
        graphic.duration +
        "s"
      : "";
  const moved =
    existing && (existing.x !== graphic.x || existing.y !== graphic.y);
  const action = !existing
    ? "Added a "
    : placed && !wasPlaced
      ? "Placed the "
      : moved
        ? "Moved the "
        : "Updated the ";
  return {
    board: next,
    changed: [graphic.id],
    created: existing ? undefined : graphic.id,
    report: action + label + " " + where + (placed ? timing : "") + ".",
  };
}

// A new edit has no IDs yet. Numbering refers to the requested sequence,
// including when the same source appears more than once.
const { target: _target, ...creation } = properties;
const plan = {
  ...creation,
  over: {
    type: ["array", "null"],
    items: { type: "integer", minimum: 1, maximum: 8 },
    description:
      "One-based positions in the NEW shot list. [] covers the edit.",
  },
};
export const draftGraphics = {
  type: ["array", "null"],
  maxItems: 8,
  description:
    "Optional titles, shapes, white wordmark or full-frame vignette. Only when requested. For a vignette use only opacity, timing and targets. Null leaves a field at its default.",
  items: {
    type: "object",
    properties: plan,
    required: Object.keys(plan),
    additionalProperties: false,
  },
};
export function draftLayers(clips, layers) {
  if (layers == null || (Array.isArray(layers) && !layers.length)) return {};
  if (!Array.isArray(layers) || layers.length > 8 || !clips.length)
    return review("Which pictures should carry the graphics?");
  const shots = clips.map(({ image, duration }, i) => ({
    id: "shot" + (i + 1),
    image,
    duration,
  }));
  let board = { shots, lines: [], cuts: [], sections: [] };
  addTrack(board, "shots").items = shots.map((s) => s.id);
  for (const layer of layers) {
    if (
      !layer ||
      typeof layer !== "object" ||
      Array.isArray(layer) ||
      Object.keys(layer).some((k) => !Object.hasOwn(plan, k))
    )
      return review("Which on-screen graphic should I add?");
    const indices = layer.over ?? [];
    if (
      !Array.isArray(indices) ||
      indices.some((n) => !Number.isInteger(n) || n < 1 || n > shots.length)
    )
      return review("Which picture in the new edit should carry the graphic?");
    const result = editGraphic(
      { board, marks: [] },
      { ...layer, target: null, over: indices.map((n) => shots[n - 1].id) },
    );
    if (result.review) return result;
    board = result.board;
  }
  return { graphics: board.graphics };
}
