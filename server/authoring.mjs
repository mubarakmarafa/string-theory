import {
  cast,
  pictures,
  validPicture,
  localImage,
  pictureLimit,
} from "../src/sources.mjs";
import { isEffect, trackNames } from "../src/tracks.mjs";
import { formats } from "../src/frames.mjs";
import { maxVoiceDelay, validDelay } from "../src/narration.mjs";
import { layerScope, overlayPlan, overlayTool } from "./overlay.mjs";
import { draftGraphics, draftLayers } from "./graphics.mjs";
import { versionTool, proposeVersions } from "./framing.mjs";
import { footage, visibleCards } from "../src/grounding.mjs";
import { referencedFilms } from "../src/direction.mjs";
import { addressedIds, gestureOrder } from "./scope.mjs";
import { spotIndex } from "./pointing.mjs";
import { canvasSource } from "../src/sectionLayout.mjs";

const scores = [...trackNames.keys()].filter((i) => !isEffect(i));
const kinds = ["note", "text", "document", "line"];
const libraryKinds = [...kinds, "asset", "shot", "cut", "music", "graphic"];
const short = (value, n = 64) =>
  typeof value === "string" ? value.slice(0, n) : undefined;

function available(item) {
  return (
    item &&
    !item.disabled &&
    typeof item.name === "string" &&
    typeof item.id === "string" &&
    /^[a-zA-Z0-9_-]{1,96}$/.test(item.id) &&
    libraryKinds.includes(item.kind)
  );
}

function describe(entry) {
  return {
    id: entry.id,
    kind: entry.kind,
    name: short(entry.name),
    board: short(entry.board),
    groupId: short(entry.groupId),
    image: Number.isInteger(entry.image) ? entry.image : undefined,
    track: Number.isInteger(entry.track) ? entry.track : undefined,
    duration: Number.isFinite(entry.duration) ? entry.duration : undefined,
    order: Number.isInteger(entry.order) ? entry.order : undefined,
    line: short(entry.line, 120),
    sourceMuted: entry.sourceMuted === true || undefined,
    text: entry.kind === "line" ? short(entry.text, 120) : undefined,
  };
}

// The key comes from a specific row in Assets. Never infer a card from
// a similar title, a shared image, or the numeric end of a foreign ID.
export function libraryItem({ board, catalog, library, inspector, brief }) {
  if (
    inspector ||
    brief ||
    typeof library !== "string" ||
    !Array.isArray(catalog)
  )
    return;
  const matches = catalog.filter((item) => item?.id === library);
  const [entry] = matches;
  if (matches.length !== 1 || !available(entry)) return;
  const item = describe(entry);
  if (item.kind === "asset") {
    if (
      !item.groupId ||
      (entry.format === undefined
        ? library !== item.groupId + "_board"
        : !formats.includes(entry.format) ||
          !/_asset[1-9]\d*_view$/.test(library))
    )
      return;
    const copies = (board.assets ?? []).filter(
      (a) => a.ref === entry.groupId && a.frame?.format === entry.format,
    );
    const source =
      copies.find(
        (a) => !board.sections?.some((s) => s.items.includes(a.id)),
      ) ?? copies[0];
    if (entry.local !== undefined && entry.local !== source?.id) return;
    if (source) item.local = source.id;
    if (entry.canInclude === false) item.canInclude = false;
    if (entry.format) item.format = short(entry.format, 8);
  } else if (entry.local !== undefined) {
    const card = visibleCards(board).find((c) => c.id === entry.local);
    if (
      !card ||
      !item.groupId ||
      item.groupId === "builtin" ||
      (item.groupId !== "home" && entry.board !== board.title) ||
      library !== item.groupId + "_" + card.id ||
      (card.kind ?? card.id.replace(/\d+$/, "")) !== item.kind ||
      card.name !== entry.name ||
      (item.kind === "shot" && card.image !== item.image) ||
      (item.kind === "music" && card.track !== item.track) ||
      (item.kind === "line" && card.text !== item.text)
    )
      return;
    item.local = card.id;
  } else if (["text", "document", "note", "graphic"].includes(item.kind)) {
    item.text = short(entry.text, 8000);
  }
  return item;
}

// The full drafts stay on the client unless the user points to one.
export function readCatalog(input, picked = libraryItem(input)) {
  const { catalog: items = [], board } = input;
  const linked = new Set(
    board.assets?.map((a) => a.ref + "@" + (a.frame?.format ?? "")),
  );
  return items
    .filter(
      (item) =>
        available(item) &&
        (item.id === picked?.id ||
          !(
            item.kind === "asset" &&
            linked.has(item.groupId + "@" + (item.format ?? ""))
          )),
    )
    .slice(0, 96)
    .map((entry) => (entry.id === picked?.id ? picked : describe(entry)));
}

const name = {
  type: "string",
  description: "Short clear name, up to 42 characters.",
};
const voice = {
  type: "integer",
  enum: cast.map((_, i) => i),
  description: "0 for Mara, 1 for Leo, 2 for Nell.",
};
const text = { type: "string" };
const include = {
  type: "boolean",
  description:
    "True to play in the expanded composition. False for a loose card or if no composition is expanded.",
};
const duckDb = {
  type: ["number", "null"],
  minimum: 0,
  maximum: 24,
  description:
    "When adding music, how many dB to lower it during speech. 9 if requested without a number. Otherwise null.",
};
const shot = {
  source: {
    type: ["string", "null"],
    description:
      "A local shot ID or catalog shot ID, null when using raw prepared footage.",
  },
  image: {
    type: "integer",
    description:
      "Picture index matching the source. Use the exact id and index for an imported image.",
  },
  duration: {
    type: "number",
    minimum: 0.25,
    maximum: 8,
    description: "How many seconds to show this shot.",
  },
  sourceMuted: {
    type: "boolean",
    description:
      "Silence the camera audio on this shot. True for silent, muted or music-only cuts. Otherwise keep the source setting, false by default. A voiceover already replaces camera audio.",
  },
  words: {
    type: "string",
    description:
      "Start one read here. Put the entire sentence on its first shot only. For continuation or silence use empty string.",
  },
  voice,
};
const list = (ids) => ({
  type: "array",
  minItems: 1,
  maxItems: 32,
  items: { ...text, enum: ids },
});
const media = (card) => !card.id.startsWith("note");

// A destination can be pointed out after a selection. Keep that gesture
// distinct from the clips to put in it, even when both are called "this".
function assemblyScope(input, catalog) {
  const { board, marks } = input;
  const picked = catalog.find((c) => c.id === input.library);
  const focus = new Set(addressedIds(marks));
  for (const m of marks) {
    if (m.kind !== "link") continue;
    if (m.from) focus.add(m.from);
    if (m.to) focus.add(m.to);
  }
  const pointed = marks
    .filter((m) => m.kind === "hover")
    .flatMap((m) => m.through);
  const assets = board.assets ?? [];
  const destinations = assets.filter(
    (a) => focus.has(a.id) || pointed.includes(a.id),
  );
  const words = [input.step?.instruction, ...input.speech.map((s) => s.text)]
    .join(" ")
    .toLowerCase();
  const current = destinations.length
    ? destinations
    : assets.filter(
        (a) =>
          a.name &&
          words.includes(a.name.toLowerCase()) &&
          assets.every(
            (b) =>
              a.id === b.id || a.name.toLowerCase() !== b.name.toLowerCase(),
          ),
      );
  const prior = referencedFilms(input.history);
  const candidates = current.length
    ? current
    : assets.filter((a) => prior.includes(a.id));
  const sources = visibleCards(board).filter(media);
  // A selected composition may be the only explicit mark. Hovering over
  // footage then names the inputs. Otherwise keep the selection's scope.
  if (![...focus].some((id) => id !== picked?.local && !id.startsWith("asset")))
    for (const id of pointed) focus.add(id);
  const hasSources = [...focus].some((id) => !id.startsWith("asset"));
  const choices = sources.filter(
    (s) =>
      (!hasSources || focus.has(s.id)) &&
      (candidates.length !== 1 || s.ref !== candidates[0].ref),
  );
  if (
    picked &&
    !picked.local &&
    ["shot", "cut", "line", "music", "graphic", "asset"].includes(picked.kind)
  )
    choices.push(picked);
  return {
    destinations: candidates,
    sources: choices,
    picked: picked?.local ?? picked?.id,
  };
}

// An unqualified “add these” can use the current cut. A pointed, named
// or quoted destination still wins, including a different folded film.
function sequenceScope(input, assembly) {
  const { board, expanded, marks } = input;
  const destinations = assembly.destinations.length
    ? assembly.destinations
    : (board.assets ?? []).filter((a) => a.id === expanded);
  const target = destinations.length === 1 ? destinations[0] : undefined;
  const sources = assembly.sources.filter(
    (s) => !target || s.ref !== target.ref,
  );
  const chosen = gestureOrder(marks).filter((id) => id !== target?.id);
  const order =
    target &&
    !input.library &&
    !input.step &&
    chosen.length &&
    chosen.every(
      (id) => /^(shot|cut)\d+$/.test(id) && sources.some((s) => s.id === id),
    )
      ? chosen
      : undefined;
  return { ...assembly, sources, destinations, order };
}

// Two assets can both have a shot1. When an asset is selected, bind the
// decision to its library group. An unselected lookup stays read-only.
function footageFor(input, catalog) {
  const selected = addressedIds(input.marks);
  const picked = catalog.find((c) => c.id === input.library);
  const targeted = picked?.kind === "shot" || picked?.kind === "asset";
  const inScope = (card) => (selected ? selected.includes(card.id) : !targeted);
  const local = input.board.shots.filter((s) => !s.hidden && inScope(s));
  const refs = new Map(
    input.board.assets?.filter(inScope).map((a) => [a.ref, a.count]),
  );
  if (picked?.kind === "asset" && !refs.has(picked.groupId))
    refs.set(picked.groupId, 0);
  const scoped = Boolean(targeted || (selected && (local.length || refs.size)));
  // A linked composition's library group also contains work in progress.
  // Only ordered shots are on its timeline. Loose shots remain available
  // through reuse or by selecting those individual cards directly.
  const included = (c) =>
    refs.has(c.groupId) && (c.order > 0 || refs.get(c.groupId) === undefined);
  const sources = [
    ...local,
    ...catalog.filter(
      (c) =>
        c.kind === "shot" &&
        !c.local &&
        (!scoped || c.id === input.library || included(c)),
    ),
  ];
  return { scoped, sources };
}

export function authoringTools(input, catalog, tool) {
  const { sources } = footageFor(input, catalog);
  const source = {
    ...shot.source,
    enum: [...new Set(sources.map((s) => s.id)), null],
  };
  const actions = [
    tool(
      "compose",
      "Create a blank composition or an independent recut. Preserve selected source IDs, order and words unless asked otherwise. Blank means shots=[] and music=null. Use alone.",
      {
        name,
        description: {
          ...text,
          description:
            "Short brief for this composition, up to 400 characters.",
        },
        shots: {
          type: "array",
          maxItems: 8,
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              ...shot,
              source,
              image: {
                ...shot.image,
                enum: [
                  ...new Set([
                    ...pictures.keys(),
                    ...sources.map((s) => s.image).filter(localImage),
                  ]),
                ],
              },
            },
            required: Object.keys(shot),
          },
        },
        graphics: draftGraphics,
        duckDb,
        music: {
          type: ["integer", "null"],
          enum: [...scores, null],
          description:
            "Soundtrack index, or null unless the user requests music.",
        },
      },
    ),
  ];
  if (input.brief) return actions;
  const assembly = assemblyScope(input, catalog);
  const overlay = overlayTool(layerScope(input, assembly), tool);
  if (overlay) actions.push(overlay);
  const sequence = sequenceScope(input, assembly);
  if (sequence.destinations.length && sequence.sources.length)
    actions.push(
      tool(
        "assemble",
        "Append shots in sequence, add sound or include other track material in a composition, even when collapsed. For a layer on top of the picture use overlay. Keeps originals. Use alone.",
        {
          destination: {
            ...text,
            enum: sequence.destinations.map((a) => a.id),
          },
          ids: {
            ...list(sequence.sources.map((s) => s.id)),
            minItems: sequence.order ? 0 : 1,
            description: sequence.order
              ? "Use [] for the exact gesture order (" +
                sequence.order.join(", ") +
                "). Supply IDs only for a subset or an explicit different order."
              : "Source IDs in playback order. Exclude the destination.",
          },
        },
      ),
    );
  const selected = addressedIds(input.marks);
  const originals = (input.board.assets ?? [])
    .filter((a) => !a.frame && (!selected || selected.includes(a.id)))
    .map((a) => a.id);
  if (originals.length)
    actions.push(
      tool(
        "rename_composition",
        "Name an existing original composition. Linked versions keep the new title and their own ratio. Use alone.",
        { target: { type: "string", enum: originals }, name },
      ),
    );
  const version = versionTool(input, tool);
  if (version) actions.push(version);
  actions.push(
    tool(
      "write_card",
      "Create one note, text card, document or new voice line. To edit an existing written card supply its ID and complete replacement. For an existing voice line use replace_words or rewrite. Use alone.",
      {
        kind: { ...text, enum: kinds },
        id: {
          type: ["string", "null"],
          description:
            "Existing local written card ID to revise, null to create.",
        },
        name,
        text: {
          ...text,
          description:
            "Complete content. For voice lines keep to 16 words and 120 characters.",
        },
        voice,
        include,
      },
    ),
  );
  const keys = catalog
    .filter((c) => !input.library || c.id === input.library)
    .map((c) => c.id);
  if (keys.length)
    actions.push(
      tool(
        "reuse",
        "Bring the chosen items from Assets. A composition stays linked. Other items become editable copies. An item already here uses its existing card. Use alone.",
        { ids: list(keys), include, duckDb },
      ),
    );
  const playable = visibleCards(input.board).filter(media);
  if (!input.board.workspace && playable.length) {
    const lines = input.board.lines.map((l) => l.id);
    const pictures = playable
      .filter((c) => /^(shot|cut)/.test(c.id))
      .map((c) => c.id);
    const reads =
      lines.length && pictures.length
        ? {
            reads: {
              type: ["array", "null"],
              maxItems: 32,
              description:
                "If adding narration with pictures, bind each read to the requested picture here. Otherwise null. Silent shots may be deliberate.",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["line", "first", "through", "delay"],
                properties: {
                  line: { type: "string", enum: lines },
                  delay: {
                    type: ["number", "null"],
                    minimum: 0,
                    maximum: maxVoiceDelay,
                    description:
                      "Optional pause in seconds after this picture starts. Null keeps the existing timing.",
                  },
                  first: {
                    type: "string",
                    enum: pictures,
                    description: "Start the line on this picture.",
                  },
                  through: {
                    type: ["string", "null"],
                    enum: [...pictures, null],
                    description:
                      "Last picture for the voice, or null to continue until the next line.",
                  },
                },
              },
            },
          }
        : {};
    actions.push(
      tool(
        "place",
        "Add canvas cards to the expanded composition in order, or remove their instances from its tracks. Originals stay on the canvas. Include picture and line IDs together, using reads for explicit timing. Use alone.",
        { ids: list(playable.map((c) => c.id)), include, ...reads },
      ),
    );
  }
  return actions;
}

export function authoringContext(catalog) {
  return {
    catalog,
    footage: footage.flatMap((picture, image) =>
      pictures[image].archived
        ? []
        : [
            {
              image,
              picture,
              seconds: pictures[image].seconds,
              still: pictures[image].still,
            },
          ],
    ),
    scores: scores.map((track) => ({ track, name: trackNames[track] })),
  };
}

const cleanTitle = (s) =>
  typeof s === "string" && !!s.trim() && s.length <= 42 && !/[\r\n]/.test(s);
const validIds = (ids) =>
  Array.isArray(ids) &&
  ids.length &&
  ids.length <= 32 &&
  new Set(ids).size === ids.length;
const validVoice = (value) => Number.isInteger(value) && !!cast[value];

// These operations create or address local workspace IDs. The planner
// and dispatcher must agree about which ones need their own step.
const workspaceCalls = new Set([
  "compose",
  "assemble",
  "overlay",
  "versions",
  "rename_composition",
  "write_card",
  "reuse",
  "place",
]);
export const isWorkspaceCall = (call) => workspaceCalls.has(call.name);

// Creation happens in the client transaction that also owns placement,
// membership and undo. Return only checked data, never an arbitrary board.
export function author(input, calls, catalog) {
  if (!calls.some(isWorkspaceCall)) return;
  const { board } = input;
  const [{ name: type, args }] = calls;
  const landing =
    args.spot == null ? undefined : spotIndex(input.spots, args.spot);
  if (
    landing !== undefined &&
    (landing < 0 ||
      !["write_card", "reuse", "compose", "versions"].includes(type) ||
      args.id ||
      args.include)
  )
    return {
      board,
      changed: [],
      review: true,
      report: "Point to a spot for the new card on the canvas.",
    };
  const reply = (report, authoring) => ({
    board,
    changed: [],
    review: !authoring,
    report,
    ...(authoring && { authoring }),
    ...(authoring && landing !== undefined && { landing }),
  });
  if (
    calls.some((c) => c.name === "overlay") &&
    !input.inspector &&
    !input.brief &&
    input.speech.some((s) => s.text?.trim())
  )
    return overlayPlan(
      input,
      layerScope(input, assemblyScope(input, catalog)),
      calls,
      reply,
    );
  if (
    calls.length !== 1 ||
    input.inspector ||
    !input.speech.some((s) => s.text?.trim()) ||
    (input.brief && type !== "compose")
  )
    return reply(
      "I couldn’t verify the destinations for these changes. Nothing changed.",
    );
  const selected = addressedIds(input.marks);
  const inScope = (id) => !selected || selected.includes(id);
  const library = new Map(catalog.map((entry) => [entry.id, entry]));

  if (type === "rename_composition") {
    const source = board.assets?.find((a) => a.id === args.target && !a.frame);
    if (!source || !inScope(source.id))
      return reply("Which original composition should I rename?");
    if (!cleanTitle(args.name))
      return reply("What should I call it? Titles can be up to 42 characters.");
    const title = args.name.trim();
    if (title === source.name)
      return {
        ...reply("It’s already called " + title + "."),
        unchanged: true,
      };
    return reply("Renamed " + source.name + " to " + title + ".", {
      type,
      target: source.id,
      name: title,
    });
  }
  if (type === "versions") {
    const proposal = proposeVersions(input, args);
    return reply(proposal.report, proposal.authoring);
  }
  if (type === "assemble") {
    const scope = sequenceScope(input, assemblyScope(input, catalog));
    const target = scope.destinations.find((a) => a.id === args.destination);
    if (!target) return reply("Which composition should I add these to?");
    const ids =
      Array.isArray(args.ids) && !args.ids.length ? scope.order : args.ids;
    if (
      !validIds(ids) ||
      (scope.picked &&
        scope.picked !== target.id &&
        !ids.includes(scope.picked))
    )
      return reply("Which cards should go in " + target.name + "?");
    const cards = ids.map((id) => scope.sources.find((s) => s.id === id));
    if (
      cards.some(
        (s) =>
          !s ||
          s.id === target.id ||
          s.ref === target.ref ||
          (s.kind === "asset" && s.groupId === target.ref),
      )
    )
      return reply("Which other cards should go in " + target.name + "?");
    const allShots = cards.every(
      (c) => c.kind === "shot" || c.id.startsWith("shot"),
    );
    const subject =
      cards.length === 1
        ? cards[0].name
        : cards.length + (allShots ? " shots" : " items");
    return reply("Added " + subject + " to " + target.name + ".", {
      type,
      destination: target.id,
      ids,
    });
  }
  const { duckDb: reduction } = args;
  if (
    reduction != null &&
    (!Number.isFinite(reduction) || reduction < 0 || reduction > 24)
  )
    return reply("How much should I lower the music, up to 24 dB?");
  const dip = reduction != null ? { duckDb: reduction } : {};
  if (type === "compose") {
    const { name, description, shots, music } = args;
    if (
      !cleanTitle(name) ||
      typeof description !== "string" ||
      description.length > 400 ||
      ![...scores, null].includes(music) ||
      !Array.isArray(shots) ||
      shots.length > 8
    )
      return reply(
        "What should I call this composition, with up to eight shots?",
      );
    const { scoped, sources } = footageFor(input, catalog);
    const clips = [];
    for (const s of shots) {
      if (
        !s ||
        (s.sourceMuted !== undefined && typeof s.sourceMuted !== "boolean") ||
        !Number.isFinite(s.duration) ||
        s.duration < 0.25 ||
        s.duration > 8 ||
        typeof s.words !== "string" ||
        s.words.length > 120 ||
        !validVoice(s.voice) ||
        !validPicture(s.image)
      )
        return reply("Can we use shorter shots and lines in this version?");
      if (s.duration > pictureLimit(s.image))
        return reply(
          pictures[s.image].name +
            " has " +
            pictureLimit(s.image) +
            "s of footage. Which shot should fill the rest?",
        );
      let source = sources.find((c) => c.id === s.source);
      if (s.source === null && scoped) {
        const matches = sources.filter((c) => c.image === s.image);
        if (matches.length === 1) source = matches[0];
      }
      if (
        (s.source !== null || scoped || localImage(s.image)) &&
        (!source || source.image !== s.image)
      )
        return reply("Which available shots should I use for this version?");
      clips.push({
        source: source?.id ?? null,
        image: s.image,
        duration: s.duration,
        ...(s.sourceMuted !== undefined ? { sourceMuted: s.sourceMuted } : {}),
        words: s.words.trim(),
        voice: s.voice,
      });
    }
    const layers = draftLayers(clips, args.graphics);
    if (layers.review) return reply(layers.report);
    const duration = clips.reduce((sum, s) => sum + s.duration, 0);
    const detail = duration
      ? Number(duration.toFixed(2)) + "s"
      : music === null
        ? "empty"
        : "music only";
    return reply("Created " + name.trim() + " · " + detail + ".", {
      type,
      name: name.trim(),
      description: description.trim(),
      shots: clips,
      ...layers,
      music,
      ...(music !== null ? dip : {}),
    });
  }

  if (type === "write_card") {
    const { kind, id, name, text, voice, include } = args;
    if (
      !kinds.includes(kind) ||
      !cleanTitle(name) ||
      !validVoice(voice) ||
      typeof include !== "boolean" ||
      typeof text !== "string" ||
      !text.trim() ||
      text.length > (kind === "line" ? 120 : 8000)
    )
      return reply("What short title and wording should I use?");
    if (id !== null) {
      const prior = board.notes?.find((n) => n.id === id && n.kind === kind);
      if (!prior || !inScope(id) || (input.library && !selected))
        return reply("Which written card should I revise?");
      if (!selected?.includes(id) && prior.text.length > 320)
        return reply("Select that card so I can read the whole text first.");
    }
    return reply((id ? "Revised " : "Created ") + name.trim() + ".", {
      type: "write",
      kind,
      id,
      name: name.trim(),
      text: text.trim(),
      voice,
      include: kind === "line" && !board.workspace && include,
    });
  }

  let { ids } = args;
  const { include } = args;
  if (!validIds(ids) || typeof include !== "boolean")
    return reply("Which cards should I use?");
  const picked = library.get(input.library);
  if (input.library && !picked)
    return reply("Which item in Assets do you mean?");
  if (picked?.canInclude === false && include)
    return reply(
      "That composition would play itself. Use its individual shots instead?",
    );
  if (type === "reuse" && picked) {
    if (ids.length !== 1 || ids[0] !== picked.id)
      return reply("Should I use " + picked.name + " from Assets?");
    if (picked.local) {
      if (
        !include ||
        board.workspace ||
        !media({ id: picked.local }) ||
        board.sections?.some((s) => s.items.includes(picked.local))
      )
        return {
          board,
          changed: [],
          unchanged: true,
          review: false,
          report: picked.name + " is already on the canvas.",
        };
      ids = [picked.local];
    }
  }
  if (type === "reuse" && !picked?.local) {
    const entries = ids.map((id) => library.get(id));
    if (entries.some((item) => !item))
      return reply("Which item in Assets do you mean?");
    if (
      reduction != null &&
      !entries.some((e) => e.kind === "music" && !isEffect(e.track))
    )
      return reply("Which music should dip under the voice?");
    const title =
      entries.length === 1 ? entries[0].name : ids.length + " items";
    return reply("Added " + title + ".", {
      type,
      ids,
      ...dip,
      include: !board.workspace && include,
    });
  }

  const cards = visibleCards(board).filter(media);
  const reads = args.reads ?? [];
  if (!Array.isArray(reads) || reads.length > 32 || (!include && reads.length))
    return reply("Which lines should play with these pictures?");
  const targets = new Set();
  const starts = new Set();
  const shots = board.sections?.find((s) => s.kind === "shots")?.items ?? [];
  const canAnchor = (id) =>
    /^(shot|cut)/.test(id) &&
    cards.some((c) => c.id === id) &&
    (shots.includes(id) || ids.includes(id)) &&
    inScope(id);
  for (const r of reads) {
    if (
      !board.lines.some((l) => l.id === r?.line) ||
      !inScope(r.line) ||
      (r.delay != null && !validDelay(r.delay)) ||
      !canAnchor(r.first) ||
      (r.through != null && !canAnchor(r.through)) ||
      targets.has(r.line) ||
      starts.has(r.first)
    )
      return reply("Which picture should each selected line start on?");
    targets.add(r.line);
    starts.add(r.first);
  }
  const selectedIds = [...new Set([...ids, ...targets])];
  if (
    board.workspace ||
    (picked && (!picked.local || !selectedIds.includes(picked.local))) ||
    !ids.every((id) => inScope(id) && cards.some((c) => c.id === id))
  )
    return reply("Which selected cards should play in the composition?");
  const destination = board.title || "the composition";
  const subject = (items) =>
    items.length === 1
      ? cards.find((c) => c.id === items[0]).name
      : items.length +
        (items.every((id) => id.startsWith("shot")) ? " shots" : " items");
  if (!include) {
    const members = new Set(board.sections?.flatMap((s) => s.items));
    const chosen = new Set();
    for (const id of ids) {
      if (members.has(id)) chosen.add(id);
      else {
        const matches = [...members].filter(
          (key) => canvasSource(board, key) === id,
        );
        if (matches.length > 1)
          return reply(
            "Which use of " +
              subject([id]) +
              " should I remove? Point to it on the timeline.",
          );
        if (matches.length) chosen.add(matches[0]);
      }
    }
    if (!chosen.size)
      return {
        board,
        changed: [],
        unchanged: true,
        review: false,
        report:
          subject(ids) +
          (ids.length === 1 ? " isn’t" : " aren’t") +
          " in " +
          destination +
          ".",
      };
    const removed = [...chosen].filter((id) => canvasSource(board, id));
    const moved = [...chosen].filter((id) => !canvasSource(board, id));
    const report = [
      removed.length &&
        "Removed " + subject(removed) + " from " + destination + ".",
      moved.length && "Moved " + subject(moved) + " to the canvas.",
    ]
      .filter(Boolean)
      .join(" ");
    return reply(report, { type: "place", ids: [...chosen], include: false });
  }
  const timing = reads.length
    ? " Reads start on " +
      reads.map((r) => cards.find((c) => c.id === r.first).name).join(", ") +
      "."
    : "";
  return reply(
    "Added " + subject(selectedIds) + " to " + destination + "." + timing,
    {
      type: "place",
      ids: selectedIds,
      include,
      ...(reads.length && {
        reads: reads.map(({ line, first, through, delay }) => ({
          line,
          ...(delay != null && { delay }),
          first,
          through: through ?? null,
        })),
      }),
    },
  );
}
