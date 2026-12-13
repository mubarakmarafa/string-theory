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
import { draftGraphics, draftLayers } from "./graphics.mjs";
import { versionTool, proposeVersions } from "./framing.mjs";
import { footage, visibleCards } from "../src/grounding.mjs";
import { addressedIds } from "./scope.mjs";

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
  const version = versionTool(input, tool);
  if (version) actions.push(version);
  actions.push(
    tool(
      "write_card",
      "Create one note, text card, document or new voice line. To edit an existing written card supply its ID and complete replacement. For an existing voice line use rewrite. Use alone.",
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
        "Add local cards to the current edit in order, or set them aside. Include picture and line IDs together, using reads for explicit timing. Existing members stay put. Use alone.",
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

// Creation happens in the client transaction that also owns placement,
// membership and undo. Return only checked data, never an arbitrary board.
export function author(input, calls, catalog) {
  if (
    !calls.some((c) =>
      ["compose", "versions", "write_card", "reuse", "place"].includes(c.name),
    )
  )
    return;
  const { board } = input;
  const reply = (report, authoring) => ({
    board,
    changed: [],
    review: !authoring,
    report,
    ...(authoring && { authoring }),
  });
  const [{ name: type, args }] = calls;
  if (
    calls.length !== 1 ||
    input.inspector ||
    !input.speech.some((s) => s.text?.trim()) ||
    (input.brief && type !== "compose")
  )
    return reply("Can we make one new thing at a time?");
  const selected = addressedIds(input.marks);
  const inScope = (id) => !selected || selected.includes(id);
  const library = new Map(catalog.map((entry) => [entry.id, entry]));

  if (type === "versions") {
    const proposal = proposeVersions(input, args);
    return reply(proposal.report, proposal.authoring);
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
  const subject =
    selectedIds.length === 1
      ? cards.find((c) => c.id === selectedIds[0]).name
      : selectedIds.length + " cards";
  const timing = reads.length
    ? " Reads start on " +
      reads.map((r) => cards.find((c) => c.id === r.first).name).join(", ") +
      "."
    : "";
  return reply(
    (include ? "Included " : "Set aside ") + subject + "." + timing,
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
