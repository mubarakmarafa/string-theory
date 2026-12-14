import { graphicTool } from "./graphics.mjs";
import {
  graphicRanges,
  graphicLabels,
  hasWords,
  styles,
} from "../src/graphics.mjs";
import { track } from "../src/sectionLayout.mjs";
import { addressedIds, previousEdit } from "./scope.mjs";

// Destination addresses belong to the outer canvas. Picture and layer
// addresses belong to the destination, even when it shares no visible rows.
export function layerScope(input, assembly) {
  const { board, expanded } = input;
  const row = track(board, "shots")?.items ?? [];
  const canvases = (board.assets ?? []).filter((a) => !row.includes(a.id));
  let destinations = assembly.destinations.filter((a) => canvases.includes(a));
  if (!destinations.length) {
    const recent = previousEdit(input)?.placement?.destination;
    destinations = canvases.filter(
      (a) => a.id === expanded || a.id === recent || canvases.length === 1,
    );
  }
  const sources = assembly.sources.filter(
    (s) =>
      /^(shot|cut|graphic)\d+$/.test(s.id) ||
      ["graphic", "shot", "cut"].includes(s.kind),
  );
  return { destinations, sources, picked: assembly.picked };
}
const nullable = (values) => ({
  type: ["string", "null"],
  enum: [...values, null],
});
const {
  target: _target,
  over: _over,
  ...settings
} = graphicTool.function.parameters.properties;

export function overlayTool(scope, tool) {
  const { destinations, sources } = scope;
  if (!destinations.length) return;
  const properties = {
    source: {
      ...nullable(sources.map((s) => s.id)),
      description:
        "Existing image, clip or graphic card to put ABOVE the picture. Use its exact ID. Null to create a new graphic or adjust a layer.",
    },
    target: {
      type: ["string", "null"],
      description:
        "Only for adjusting a layer already on this composition. Use its local graphic key. Null for a new placement.",
    },
    over: {
      type: ["array", "null"],
      items: { type: "string" },
      description:
        "Keys from this destination's picture row only. [] for the whole cut. Null uses the indicated shots, or keeps existing timing. Never put the composition or the overlay source here.",
    },
    ...settings,
    style: {
      ...settings.style,
      description: "For new artwork only. Set to null when using a source.",
    },
    fit: {
      ...settings.fit,
      description:
        "For clips and photos only. Inset preserves proportions, 100% size fits in 40% of the safe area. Fill covers the whole frame.",
    },
  };
  return tool(
    "overlay",
    "Put a graphic, title, still or silent video layer onto a composition, open or folded. No change to the shot order or length. Unspecified settings are null. Use alone.",
    {
      destination: {
        type: "string",
        enum: destinations.map((a) => a.id),
        description: "Composition to change.",
      },
      layers: {
        type: "array",
        minItems: 1,
        maxItems: 8,
        description:
          "Layers in paint order, back to front. One per new source or adjustment.",
        items: {
          type: "object",
          properties,
          additionalProperties: false,
          required: Object.keys(properties),
        },
      },
    },
  );
}

function layerSettings(fields) {
  const result = {};
  for (const [name, value] of Object.entries(fields)) {
    if (value == null) continue;
    if (Object.hasOwn(graphicRanges, name)) {
      const [min, max] = graphicRanges[name];
      if (!Number.isFinite(value) || value < min || value > max) return;
    } else if (name === "color") {
      if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) return;
    } else if (name === "text") {
      if (typeof value !== "string" || value.length > 64 || !value.trim())
        return;
    } else if (name === "edge") {
      if (!["start", "end"].includes(value)) return;
    } else if (name === "style") {
      if (!styles.includes(value)) return;
    } else if (name === "fit") {
      if (!["inset", "fill"].includes(value)) return;
    } else return;
    result[name] = value;
  }
  return result;
}
export function overlayPlan(input, scope, calls, reply) {
  const { board, marks, expanded, outputs } = input;
  const destination = calls[0].args?.destination;
  const film = scope.destinations.find((a) => a.id === destination);
  if (
    !film ||
    calls.some(
      (c) => c.name !== "overlay" || c.args?.destination !== destination,
    )
  )
    return reply("Which composition should carry these layers?");
  const open =
    film.id === expanded ||
    board.assets?.some((a) => a.id === expanded && a.ref === film.ref);
  const output = outputs?.[destination];
  const pictures = new Set(
    open
      ? track(board, "shots")?.items
      : output?.pictures.map((p) => p.key.split(".")[0]),
  );
  const placed = open
    ? board.graphics?.filter((g) =>
        track(board, "graphics")?.items.includes(g.id),
      )
    : (output?.layers ?? output?.graphics);
  const selected = new Set(addressedIds(marks));
  for (const mark of marks)
    if (mark.kind === "link") selected.add(mark.from).add(mark.to);
  const items = calls.flatMap((c) => c.args.layers);
  if (
    !items.length ||
    items.length > 8 ||
    calls.some((c) => !Array.isArray(c.args.layers))
  )
    return reply("Which layers should I use?");
  const layers = [],
    names = [];
  const edited = new Set();
  for (const item of items) {
    if (!item || typeof item !== "object" || Array.isArray(item))
      return reply("Which layer do you mean?");
    const { source, target, over, stack, ...fields } = item;
    const card = scope.sources.find((s) => s.id === source);
    const previous =
      target && placed?.find((g) => (open ? g.id : g.key) === target);
    const patch = layerSettings(fields);
    if (!patch || (stack != null && !["front", "back"].includes(stack)))
      return reply("Can you check that layer’s placement and timing?");
    if (source != null && !card)
      return reply("Which graphic, photo or clip should go on top?");
    if (target != null) {
      if (
        source != null ||
        !/^graphic[1-9]\d*$/.test(target) ||
        !previous ||
        edited.has(target)
      )
        return reply("Which existing layer should I change?");
      edited.add(target);
    } else if (!card && !patch.style)
      return reply("What should the graphic show?");
    if (patch.style && patch.style === (card ?? previous)?.style)
      delete patch.style;
    if ((card || previous) && patch.style)
      return reply("Should I use the selected artwork or make a new graphic?");
    const style = patch.style ?? card?.style ?? previous?.style;
    if (hasWords(style) && !target && !card && !patch.text)
      return reply("What should the title say?");
    if (
      style === "vignette" &&
      (patch.x != null ||
        patch.y != null ||
        patch.size != null ||
        patch.color ||
        patch.text)
    )
      return reply(
        "The vignette fills the frame. Try changing its opacity or timing.",
      );
    if (style === "wordmark" && (patch.text || patch.color))
      return reply(
        "The wordmark is fixed white. Use a title for custom lettering.",
      );
    const anchors = open
      ? [...selected].filter((id) => id !== source && pictures.has(id))
      : [];
    const keys = over ?? (target ? undefined : anchors);
    if (
      keys !== undefined &&
      (!Array.isArray(keys) ||
        keys.length > 68 ||
        keys.some(
          (id) =>
            typeof id !== "string" ||
            (!pictures.has(id) &&
              !output?.pictures.some(
                (p) => p.key === id && pictures.has(id.split(".")[0]),
              )),
        ))
    )
      return reply("Which shots in " + film.name + " should it appear over?");
    const ids = keys && [...new Set(keys.map((id) => id.split(".")[0]))];
    if (
      ids?.length &&
      anchors.length &&
      ids.some((id) => !anchors.includes(id))
    )
      return reply("Which selected shots should carry this layer?");
    const name = card?.name ?? previous?.name ?? graphicLabels[style];
    names.push(name || "layer");
    layers.push({
      ...(source && { source }),
      ...(target && { target }),
      ...(ids && { over: ids }),
      ...(stack && { stack }),
      settings: patch,
    });
  }
  if (
    scope.picked &&
    scope.picked !== destination &&
    !layers.some((l) => l.source === scope.picked || l.target === scope.picked)
  )
    return reply("How should I use the item you picked in Assets?");
  const verb = edited.size ? "Updated " : "Layered ";
  const what = names.length === 1 ? names[0] : names.length + " layers";
  return reply(
    verb +
      what +
      " on " +
      film.name +
      "." +
      (film.count ? "" : " Add a shot to see it."),
    { type: "overlay", destination, layers },
  );
}
