import {
  graphicName,
  graphicRanges,
  newGraphic,
  spansFor,
  styles,
  validGraphic,
} from "../src/graphics.mjs";
import { addTrack, track } from "../src/sectionLayout.mjs";
import { program } from "../src/timing.mjs";
import { addressedIds, editable } from "./scope.mjs";

const properties = {
  target: {
    type: ["string", "null"],
    description: "Graphic ID to edit. Null creates a new layer.",
  },
  style: {
    type: ["string", "null"],
    enum: [...styles, null],
    description: "Title, rounded text badge, plain bar or dot.",
  },
  text: {
    type: ["string", "null"],
    description: "Exact on-screen words, up to 64 characters.",
  },
  color: {
    type: ["string", "null"],
    description: "Six-digit #rrggbb for lettering, badge fill or shape.",
  },
  over: {
    type: ["array", "null"],
    items: { type: "string" },
    description:
      "Picture IDs, including cut or linked asset IDs. [] follows the whole edit. Null keeps the current targets or uses selected shots.",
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
export const graphicTool = {
  type: "function",
  function: {
    name: "graphic",
    strict: true,
    description:
      "Put text or a simple shape over pictures during playback, or adjust an existing graphic. Each call edits one layer. Unspecified fields are null. Use a note or text card for writing off screen.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties,
      required: Object.keys(properties),
    },
  },
};
const review = (report) => ({ review: true, report });

export function editGraphic(input, args, created) {
  const { board, inspector } = input;
  const { target, ...changes } = args;
  const existing = board.graphics?.find((g) => g.id === target);
  if (
    (target != null && (!existing || !editable(input, target, created))) ||
    (inspector && target !== inspector)
  )
    return review("Which graphic should I change?");
  if (!existing && (board.graphics?.length ?? 0) >= 16)
    return review("There are already 16 graphics. Which one can I reuse?");
  const selected = addressedIds(input.marks) ?? [];
  const inEdit = track(board, "shots")?.items ?? [];
  const shots = selected.filter((id) => inEdit.includes(id));
  if (
    !existing &&
    !board.workspace &&
    selected.some((id) => /^(shot|asset|cut)/.test(id) && !inEdit.includes(id))
  )
    return review(
      "Add the selected picture to Shots before putting a graphic over it.",
    );
  if (
    !existing &&
    board.workspace &&
    selected.some((id) => /^(shot|asset|cut)/.test(id))
  )
    return review("Open the asset to put a graphic on its pictures.");
  const graphic = existing ? { ...existing } : newGraphic(board, shots);
  for (const [key, value] of Object.entries(changes)) {
    if (!Object.hasOwn(properties, key))
      return review("Which graphic setting should I change?");
    if (value != null) graphic[key] = value;
  }
  if (
    !existing &&
    ["title", "badge"].includes(graphic.style) &&
    (typeof changes.text !== "string" || !changes.text.trim())
  )
    return review("What should the title say?");
  if (!validGraphic(graphic, board))
    return review(
      "Can you check the wording, position and timing of that graphic?",
    );
  if (!existing && shots.length && !graphic.over.length) graphic.over = shots;
  if (
    !existing &&
    shots.length &&
    graphic.over.some((id) => !shots.includes(id))
  )
    return review("Which selected pictures should carry the graphic?");
  if (
    (!existing || changes.over != null) &&
    graphic.over.some((id) => !inEdit.includes(id))
  )
    return review("Which pictures in Shots should carry it?");
  const { cues } = program(board);
  if (inEdit.length && !spansFor(graphic, cues).length)
    return review(
      "That graphic falls outside the cut. Which picture should it start on?",
    );
  graphic.text = graphic.text.trim();
  graphic.name = graphicName(graphic);
  const next = { ...board, graphics: [...(board.graphics ?? [])] };
  if (existing) next.graphics[next.graphics.indexOf(existing)] = graphic;
  else {
    next.graphics.push(graphic);
    if (!board.workspace) {
      next.sections =
        board.sections?.map((s) => ({ ...s, items: [...s.items] })) ?? [];
      addTrack(next, "graphics").items.push(graphic.id);
    }
  }
  const placed = track(next, "graphics")?.items.includes(graphic.id);
  const over = graphic.over.map(
    (id) =>
      [...board.shots, ...(board.cuts ?? []), ...(board.assets ?? [])].find(
        (c) => c.id === id,
      ).name,
  );
  const where = !placed
    ? "in scratch"
    : !inEdit.length
      ? "ready for pictures"
      : over.length
        ? "over " + over.join(", ")
        : "across the edit";
  const label = { title: "title", badge: "badge", dot: "circle", bar: "bar" }[
    graphic.style
  ];
  const timing =
    graphic.duration && !graphic.offset
      ? " for the " +
        (graphic.edge === "end" ? "last " : "first ") +
        graphic.duration +
        "s"
      : "";
  const moved =
    existing && (existing.x !== graphic.x || existing.y !== graphic.y);
  const action = existing
    ? moved
      ? "Moved the "
      : "Updated the "
    : "Added a ";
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
    "Optional on-screen titles or shapes. Only when requested. Null leaves a field at its default.",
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
