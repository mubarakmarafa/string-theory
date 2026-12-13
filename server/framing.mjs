import { formats, centre, validFrame } from "../src/frames.mjs";
import { addressedIds, editable } from "./scope.mjs";

const id = {
  type: "string",
  description: "Picture or graphic key in this version’s parts.",
};
const field = (description) => ({
  type: ["number", "null"],
  minimum: 0,
  maximum: 100,
  description,
});
const adjustment = {
  part: id,
  x: field(
    "0 left, 50 centre, 100 right. For a picture, this is the part of the source kept in view.",
  ),
  y: field("0 top, 50 centre, 100 bottom."),
  scale: {
    type: ["number", "null"],
    description: "Percent. Picture zoom 100–250, graphic size 40–200.",
  },
  reset: {
    type: "boolean",
    description: "True only to forget this part’s overrides.",
  },
};
export function versionSources(input) {
  const selected = addressedIds(input.marks);
  const assets = (input.board.assets ?? []).filter(
    (a) => a.count && a.cover >= 0 && (!selected || selected.includes(a.id)),
  );
  const sources = assets.map((a) => a.id);
  if (
    !input.board.workspace &&
    !assets.length &&
    input.outputs?.current?.pictures?.length
  )
    sources.unshift("current");
  return sources;
}
export function versionTool(input, tool) {
  const sources = versionSources(input);
  if (!sources.length) return;
  const changes = {
    ...adjustment,
    format: {
      type: ["string", "null"],
      enum: [...formats, null],
      description: "Null applies this adjustment to all requested versions.",
    },
  };
  return tool(
    "versions",
    "Create one or more linked aspect ratios of a composition, keeping the entire cut, voice, music and graphics. For social sizes and reframing, not a new cut. Use alone.",
    {
      source: { type: "string", enum: sources },
      formats: {
        type: "array",
        items: { type: "string", enum: formats },
        minItems: 1,
        maxItems: 4,
      },
      changes: {
        type: ["array", "null"],
        maxItems: 12,
        description: "Optional local crop or title placement when requested.",
        items: {
          type: "object",
          properties: changes,
          required: Object.keys(changes),
          additionalProperties: false,
        },
      },
    },
  );
}
const properties = {
  target: { type: "string", description: "Existing version card ID." },
  ...adjustment,
};
export const reframeTool = {
  type: "function",
  function: {
    name: "reframe",
    strict: true,
    description:
      "Reposition or resize one shot or graphic only in an existing version. Use the key in its parts. Leave unchanged values null.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties,
      required: Object.keys(properties),
    },
  },
};
const review = (report) => ({ review: true, report });
function adjust(frame, parts, { part, x, y, scale, reset }) {
  const picture = parts?.pictures?.find((p) => p.key === part);
  const graphic = parts?.graphics?.find((g) => g.key === part);
  if (!picture && !graphic) return;
  const group = picture ? "crops" : "placements";
  const map = { ...frame[group] };
  if (reset === true) delete map[part];
  else {
    if (x == null && y == null && scale == null) return;
    const next = { ...(picture ? (picture.crop ?? centre) : {}), ...map[part] };
    if (x != null) next.x = x;
    if (y != null) next.y = y;
    if (scale != null) next[picture ? "zoom" : "size"] = scale;
    map[part] = next;
  }
  const result = { ...frame, [group]: map };
  return validFrame(result) ? result : undefined;
}
export function proposeVersions(input, args) {
  const { source, formats: ratios, changes } = args;
  if (!versionSources(input).includes(source))
    return review("Which composition should get another format?");
  const asset = input.board.assets?.find((a) => a.id === source);
  const parts = input.outputs?.[source];
  const other = asset
    ? input.board.assets
        .filter((a) => a.ref === asset.ref)
        .map((a) => a.frame?.format)
    : (parts?.existing ?? []);
  if (
    !Array.isArray(ratios) ||
    !ratios.length ||
    new Set(ratios).size !== ratios.length ||
    ratios.some((r) => !formats.includes(r))
  )
    return review(
      "Which format should I make? Try portrait, square, 4:5 or wide.",
    );
  if (ratios.some((r) => other.includes(r)))
    return review(
      "A version in that format already exists. Adjust its framing instead?",
    );
  if (
    changes != null &&
    (!Array.isArray(changes) ||
      changes.length > 12 ||
      changes.some(
        (c) => !c || (c.format != null && !ratios.includes(c.format)),
      ))
  )
    return review("Which version should I adjust?");
  const frames = [];
  for (const format of ratios) {
    let frame = { format, crops: {}, placements: {} };
    for (const change of changes ?? []) {
      if (change.format != null && change.format !== format) continue;
      frame = adjust(frame, parts, change);
      if (!frame) return review("Which picture or title should be reframed?");
    }
    frames.push(frame);
  }
  return {
    report:
      "Linked " +
      ratios.join(" and ") +
      " to " +
      (asset?.name ?? input.board.title) +
      ".",
    authoring: { type: "versions", source, formats: ratios, frames },
  };
}
export function reframe(input, args) {
  const { target, part } = args;
  const { board } = input;
  const asset = board.assets?.find((a) => a.id === target);
  if (!asset?.frame || !editable(input, target))
    return review("Select the version you want to adjust.");
  const parts = input.outputs?.[target];
  const frame = adjust(asset.frame, parts, args);
  if (!frame)
    return review("Which shot or graphic should I adjust in this version?");
  const name = [...parts.pictures, ...parts.graphics].find(
    (p) => p.key === part,
  ).name;
  const report =
    (args.reset ? "Reset " : "Reframed ") + name + " in " + frame.format + ".";
  if (JSON.stringify(frame) === JSON.stringify(asset.frame))
    return { board, changed: [], report };
  return {
    board: {
      ...board,
      assets: board.assets.map((a) => (a === asset ? { ...a, frame } : a)),
    },
    changed: [asset.id],
    report,
  };
}
