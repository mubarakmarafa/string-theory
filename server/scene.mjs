import { cast, validPicture } from "../src/sources.mjs";
import { trackLength } from "../src/tracks.mjs";
import { validDelay } from "../src/narration.mjs";
import { validFrame } from "../src/frames.mjs";
import { validGraphic } from "../src/graphics.mjs";
import { validMix } from "../src/mixSpec.mjs";
import { validCheckpoint } from "../src/planValidation.mjs";
import { validHistory } from "./history.mjs";
import { libraryItem } from "./authoring.mjs";
import { visibleCards } from "../src/grounding.mjs";
import { validSpots } from "./pointing.mjs";

// IDs are local to the board in this particular request. The library has
// separate keys. Neither can grant access to another board on the server.
function group(cards, prefix, limit) {
  return (
    Array.isArray(cards) &&
    cards.length <= limit &&
    new Set(cards.map((c) => c?.id)).size === cards.length &&
    cards.every((card) => {
      if (typeof card?.id !== "string" || typeof card.name !== "string")
        return false;
      const n = Number(card.id.slice(prefix.length));
      return (
        Number.isInteger(n) && n > 0 && n <= limit && card.id === prefix + n
      );
    })
  );
}

const finite = (value, min, max) =>
  Number.isFinite(value) && value >= min && value <= max;

const validRead = (line) =>
  typeof line.text === "string" &&
  line.text.length <= 120 &&
  Number.isInteger(line.voice) &&
  !!cast[line.voice];

// An alternate script or a different speaker can leave a saved take
// dormant. Only the reference and playback metadata belong in this scene.
function validPerformance(take) {
  return (
    take &&
    typeof take.id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      take.id,
    ) &&
    validRead(take) &&
    finite(take.seconds, 0, 31) &&
    take.seconds > 0 &&
    (take.off === undefined || typeof take.off === "boolean") &&
    Object.keys(take).every((key) =>
      ["id", "seconds", "text", "voice", "off"].includes(key),
    )
  );
}

export function validScene(input) {
  const { board, speech, marks, catalog = [], outputs } = input;
  if (
    outputs != null &&
    (Object.keys(outputs).length > 9 ||
      Object.entries(outputs).some(
        ([id, parts]) =>
          !/^(current|asset[1-9]\d*)$/.test(id) ||
          !Array.isArray(parts?.pictures) ||
          parts.pictures.length > 48 ||
          !Array.isArray(parts.graphics) ||
          parts.graphics.length > 32 ||
          (parts.layers !== undefined &&
            (!Array.isArray(parts.layers) || parts.layers.length > 16)) ||
          (parts.existing !== undefined && !Array.isArray(parts.existing)) ||
          [...parts.pictures, ...parts.graphics, ...(parts.layers ?? [])].some(
            (p) => typeof p?.key !== "string" || typeof p?.name !== "string",
          ),
      ))
  )
    return false;
  if (
    (input.step !== undefined &&
      (input.inspector || input.brief || !validCheckpoint(input.step))) ||
    !board ||
    !Array.isArray(marks) ||
    marks.length > 9 ||
    !Array.isArray(speech) ||
    !speech.every(
      (s) =>
        typeof s?.text === "string" &&
        (s.focus === undefined || Array.isArray(s.focus)),
    ) ||
    !Array.isArray(catalog) ||
    catalog.length > 96 ||
    (input.brief && input.inspector)
  )
    return false;
  const {
    shots,
    lines,
    cuts = [],
    notes = [],
    music = [],
    graphics = [],
    assets = [],
    sections = [],
  } = board;
  if (
    !group(shots, "shot", 32) ||
    !group(lines, "line", 32) ||
    !group(cuts, "cut", 4) ||
    !group(notes, "note", 32) ||
    !group(music, "music", 16) ||
    !group(graphics, "graphic", 16) ||
    !group(assets, "asset", 32)
  )
    return false;

  const pictures = new Set(shots.map((s) => s.id));
  const voices = new Set(lines.map((l) => l.id));
  const stops = new Set([...pictures, ...cuts.map((c) => c.id)]);
  const hasLine = ({ line, voiceEnd, voiceDelay }) =>
    (voiceDelay === undefined || (line && validDelay(voiceDelay))) &&
    (line === undefined || line === "" || voices.has(line)) &&
    (voiceEnd === undefined || (line && stops.has(voiceEnd)));
  if (
    !shots.every(
      (s) =>
        (s.sourceMuted === undefined || typeof s.sourceMuted === "boolean") &&
        validPicture(s.image) &&
        (s.duration === undefined ||
          (s.duration > 0 && finite(s.duration, 0, 8))) &&
        hasLine(s),
    ) ||
    !cuts.every(
      (c) =>
        hasLine(c) &&
        pictures.has(c.first) &&
        pictures.has(c.second) &&
        c.first !== c.second &&
        finite(c.offset, -1.5, 1.5),
    ) ||
    !lines.every(
      (l) =>
        validRead(l) &&
        (l.performance === undefined || validPerformance(l.performance)),
    ) ||
    !notes.every(
      (n) =>
        ["text", "document", "note"].includes(n.kind) &&
        typeof n.text === "string" &&
        n.text.length <= 8000,
    ) ||
    !graphics.every((g) => validGraphic(g, board)) ||
    !music.every(
      (m) =>
        Number.isInteger(m.track) &&
        trackLength(m.track) > 0 &&
        validMix(m, voices),
    ) ||
    !assets.every(
      (a) =>
        typeof a.ref === "string" &&
        (a.frame === undefined || validFrame(a.frame)) &&
        Number.isFinite(a.duration) &&
        a.duration >= 0,
    )
  )
    return false;

  const visible = new Set(visibleCards(board).map((c) => c.id));
  if (board.instances !== undefined) {
    const placed = new Set(
      Array.isArray(sections) ? sections.flatMap((s) => s?.items) : [],
    );
    if (
      !board.instances ||
      typeof board.instances !== "object" ||
      Array.isArray(board.instances) ||
      Object.entries(board.instances).some(
        ([id, source]) =>
          !placed.has(id) ||
          !visible.has(source) ||
          placed.has(source) ||
          (id.replace(/\d+$/, "") !== source.replace(/\d+$/, "") &&
            !(
              graphics.some((g) => g.id === id && g.style === "media") &&
              /^(shot|cut)\d+$/.test(source)
            )),
      )
    )
      return false;
  }
  if (
    (input.expanded !== undefined &&
      (board.workspace || !assets.some((a) => a.id === input.expanded))) ||
    !Array.isArray(sections) ||
    sections.length > 4 ||
    (board.workspace && (!board.sections || sections.length)) ||
    new Set(sections.map((s) => s?.kind)).size !== sections.length
  )
    return false;
  for (const section of sections) {
    const { items, kind } = section ?? {};
    if (
      !["shots", "voice", "music", "graphics"].includes(kind) ||
      !Array.isArray(items) ||
      items.includes(input.expanded) ||
      new Set(items).size !== items.length ||
      !items.every(
        (id) =>
          visible.has(id) &&
          (kind === "shots"
            ? /^(shot|cut|asset)/.test(id)
            : kind === "voice"
              ? voices.has(id)
              : kind === "graphics"
                ? id.startsWith("graphic")
                : id.startsWith("music")),
      )
    )
      return false;
  }
  // Secondary timeline references can be pointed at but never become
  // editable local IDs, history targets, sources or inspector targets.
  const other = new Set();
  if (input.otherStrips !== undefined) {
    if (
      input.brief ||
      input.inspector ||
      !Array.isArray(input.otherStrips) ||
      input.otherStrips.length > 96
    )
      return false;
    for (const strip of input.otherStrips) {
      const { id, name, parent } = strip ?? {};
      if (
        typeof id !== "string" ||
        typeof name !== "string" ||
        name.length > 240 ||
        other.has(id) ||
        !parent ||
        parent.id === input.expanded ||
        !assets.some((a) => a.id === parent.id && a.name === parent.name) ||
        sections.some((s) => s.items.includes(parent.id)) ||
        !id.startsWith(parent.id + "/") ||
        !/^(shots:(shot|cut|asset)|music:music|voice:line|graphics:graphic)[1-9]\d*$/.test(
          parent.track + ":" + id.slice(parent.id.length + 1),
        )
      )
        return false;
      other.add(id);
    }
  }
  const addressable = (id) => visible.has(id) || other.has(id);
  return (
    (input.library === undefined || !!libraryItem(input)) &&
    (input.history === undefined ||
      (!input.inspector &&
        !input.brief &&
        validHistory(input.history, visible))) &&
    (!input.inspector || visible.has(input.inspector)) &&
    (input.spots === undefined ||
      (!input.inspector && !input.brief && validSpots(input.spots, marks))) &&
    marks.every(
      (m) =>
        typeof m?.kind === "string" &&
        (m.shape === undefined ||
          ["pen", "circle", "rectangle", "arrow"].includes(m.shape)) &&
        Array.isArray(m.through) &&
        (m.playback === undefined ||
          (m.kind === "group" &&
            (m.playback === false ||
              (m.playback === true && m.through.length === 1)))) &&
        m.through.every(addressable) &&
        (!m.from || addressable(m.from)) &&
        (!m.to || addressable(m.to)),
    )
  );
}
