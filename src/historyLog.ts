import {
  preciseTime,
  type Board,
  type Graphic,
  type Look,
  type Mark,
  type Speech,
} from "./model.ts";
import { frameAt, visibleCards } from "./grounding.mjs";
import { recordedTake, validPicture } from "./sources.mjs";
import { isEffect } from "./tracks.mjs";

export type HistoryStatus =
  "applied" | "answered" | "clarifying" | "draft" | "undone" | "failed";
export type HistoryCapture = {
  board?: Board;
  after?: Board;
  selected?: string[];
  marks?: Pick<Mark, "kind" | "from" | "to" | "through" | "at">[];
  speech?: Speech[];
  playhead?: { id: string; seconds: number; speaking?: boolean };
  text?: string;
  reply?: string;
  status?: HistoryStatus;
  source?: "board" | "inspector" | "create" | "typed";
  typed?: boolean;
  changed?: string[];
  created?: string;
};

type Kind =
  | "shot"
  | "cut"
  | "asset"
  | "line"
  | "music"
  | "graphic"
  | "note"
  | "text"
  | "document"
  | "unknown";
type Role =
  "selected" | "pointed" | "from" | "to" | "frame" | "changed" | "created";
type Named = {
  id?: string;
  name: string;
  kind: Kind;
  roles: Role[];
  detail?: string;
  missing?: true;
};
type Line = { part: "request" | "live" | "reply"; text: string };
type Visit = { at: number; target: number; words?: string };
type Frame = {
  target: number;
  seconds: number;
  sourceSeconds: number;
  name: string;
  sound?: string;
  voice?: string;
};
export type HistoryPick = {
  entry: string;
  part: Line["part"] | "target";
  target?: number;
  line?: number;
};
type Exchange = {
  request: string;
  reply: string;
  source: NonNullable<HistoryCapture["source"]>;
  status: HistoryStatus;
  typed?: true;
  replies?: { after: string; text: string }[];
  visits?: Visit[];
  frame?: Frame;
};
export type HistoryPayload = Exchange & {
  part: HistoryPick["part"];
  quote?: string;
  pointed?: number;
  targets: Named[];
};
type Poster = { image: number; look?: Look };
export type HistoryTarget = Named & {
  id: string;
  life?: symbol;
  pictures?: Poster[];
  take?: string;
  track?: number;
  art?: Pick<Graphic, "style" | "text" | "color">;
};
export type HistoryEntry = Exchange & {
  id: string;
  page: string;
  at: number;
  lines: Line[];
  targets: HistoryTarget[];
};

const perBoard = 60;
const perSession = 120;
const maxTargets = 24;
const maxVisits = 32;
const maxReplies = 8;

function text(value = "", limit = 240) {
  const words = value
    .replace(/\b(?:[a-z]+:\/\/|blob:|data:|www\.)\S+/gi, "[link]")
    .replace(/\s+/g, " ")
    .trim();
  if (words.length <= limit) return words;
  return words.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, "") + "…";
}

// A listener can reply several times before Enter. Its "after" is a short
// suffix of the live captions. Never reconstruct user words from that suffix
// when a correction has since changed the transcript.
function transcript(input: HistoryCapture) {
  const lines: Line[] = [];
  const replies: NonNullable<Exchange["replies"]> = [];
  let request = "";
  const parts = input.speech?.length
    ? input.speech
    : [{ text: input.text, replies: undefined }];
  for (const part of parts) {
    const words = text(part.text, 2000 - request.length - (request ? 1 : 0));
    if (words) request = request ? request + " " + words : words;
    let start = 0;
    for (const reply of part.replies ?? []) {
      if (replies.length === maxReplies) break;
      const answer = text(reply.text);
      if (!answer) continue;
      const after = text(reply.after, 160);
      // Successive caption suffixes can overlap. Their *ends* move forward,
      // even when both replies include the user's first few words.
      const at = after
        ? words.indexOf(after, Math.max(0, start - after.length))
        : -1;
      const end = at < 0 ? words.length : at + after.length;
      const section = words.slice(start, end).trim();
      if (section) lines.push({ part: "request", text: section });
      lines.push({ part: "live", text: answer });
      replies.push({
        after: words
          .slice(Math.max(0, end - 160), end)
          .replace(/^[\uDC00-\uDFFF]/, ""),
        text: answer,
      });
      start = end;
    }
    const rest = words.slice(start).trim();
    if (rest) lines.push({ part: "request", text: rest });
    if (request.length >= 1999) break;
  }
  const reply = text(input.reply, 600);
  if (reply) lines.push({ part: "reply", text: reply });
  return { request, reply, lines, ...(replies.length && { replies }) };
}

type Card = ReturnType<typeof visibleCards>[number];

// A slot is reusable. Check its source as well as its uninterrupted presence
// on this board. A grade, trim or rewritten take can keep its original slot.
function source(card: Card, board: Board) {
  if ("image" in card) return "shot:" + card.image;
  if ("ref" in card)
    return "asset:" + card.ref + "/" + (card.frame?.format ?? "");
  if ("track" in card) return "music:" + card.track;
  if ("first" in card)
    return (
      "cut:" +
      [card.first, card.second]
        .map((id) => id + "/" + board.shots.find((s) => s.id === id)?.image)
        .join(",")
    );
  if ("voice" in card) return "line:" + (card.original ?? card.name);
  if ("style" in card) return "graphic";
  return card.kind;
}

function picture(image: number, look?: Look): Poster {
  if (!look) return { image };
  const { brightness, contrast, saturation, warmth } = look;
  return {
    image,
    look: { name: "", controls: [], brightness, contrast, saturation, warmth },
  };
}

// Only retain what can be shown on a small face. In particular, never take
// the rest of a document, dial samples, drawing points, audio or a media URL.
function miniature(
  card: Card,
  board: Board,
  paused?: string,
): Partial<HistoryTarget> {
  if ("image" in card)
    return { kind: "shot", pictures: [picture(card.image, card.look)] };
  if ("first" in card) {
    const ids = paused ? [paused] : [card.first, card.second];
    const pictures = ids.flatMap((id) => {
      const shot = board.shots.find((s) => s.id === id);
      return shot ? [picture(shot.image, shot.look)] : [];
    });
    return { kind: "cut", pictures };
  }
  if ("ref" in card)
    return {
      kind: "asset",
      pictures: validPicture(card.cover) ? [picture(card.cover)] : [],
      detail: card.frame?.format,
    };
  if ("voice" in card)
    return {
      kind: "line",
      take: recordedTake(card.text, card.voice),
      detail: text(card.text, 120),
    };
  if ("track" in card)
    return {
      kind: "music",
      track: card.track,
      detail: isEffect(card.track)
        ? "Cue at " + preciseTime(card.at ?? 0)
        : "Music",
    };
  if ("style" in card)
    return {
      kind: "graphic",
      art: { style: card.style, text: text(card.text, 64), color: card.color },
      detail: text(card.text, 64) || undefined,
    };
  return { kind: card.kind };
}

type Identity = { source: string; life: symbol };
type Identities = Map<string, Identity>;

function context(
  input: HistoryCapture,
  board: Board,
  before: Identities,
  current: Identities,
) {
  const targets: HistoryTarget[] = [];
  const visits: Visit[] = [];
  const original = new Map(visibleCards(board).map((c) => [c.id, c]));
  const after = input.after ?? board;
  const result =
    after === board
      ? original
      : new Map(visibleCards(after).map((c) => [c.id, c]));
  const paused = frameAt(board, input.playhead);
  const cue = paused?.cue ?? paused?.card;
  const reserved = new Set([cue, input.created].filter(Boolean));

  function add(id: string | undefined, role: Role) {
    if (!id || !/^[a-z][a-z0-9_-]{0,47}$/i.test(id)) return;
    const i = targets.findIndex((target) => target.id === id);
    if (i >= 0) {
      const { roles } = targets[i];
      if (!roles.includes(role)) roles.push(role);
      return i;
    }
    // Keep a paused cue and a newly created result, even for Select All.
    reserved.delete(id);
    if (targets.length + reserved.size >= maxTargets) return;
    const change = role === "created" || role === "changed";
    const scene = change && result.has(id) ? after : board;
    const card = (scene === after ? result : original).get(id);
    const match = (change && result.has(id) ? current : before).get(id);
    const life =
      card && match?.source === source(card, scene) ? match.life : undefined;
    targets.push({
      id,
      name: text(card?.name, 96) || "Unavailable card",
      kind: "unknown",
      roles: [role],
      life,
      ...((!life || current.get(id)?.life !== life) && { missing: true }),
      ...(card &&
        miniature(card, scene, id === cue ? paused?.picture : undefined)),
    });
    return targets.length - 1;
  }

  for (const id of input.selected ?? []) add(id, "selected");
  for (const mark of input.marks ?? []) {
    if (mark.kind === "link") {
      // A long link can cross other cards. Only its two ends were chosen.
      add(mark.from, "from");
      add(mark.to, "to");
    } else if (mark.kind === "group" || mark.kind === "circle") {
      for (const id of mark.through) add(id, "selected");
    } else if (mark.kind === "point" || mark.kind === "hover") {
      add(mark.to ?? mark.from ?? mark.through[0], "pointed");
    } else {
      for (const id of mark.through) add(id, "pointed");
    }
  }

  // Keep returns to the same card in time order, even though each card has
  // only one thumbnail. Times in the reference are offsets, not wall clocks.
  const recorded = input.speech ?? [];
  const start = recorded[0]?.start ?? input.marks?.[0]?.at ?? 0;
  function visit(id: string, when: number, words?: string) {
    if (visits.length === maxVisits || !Number.isFinite(when - start)) return;
    const target = add(id, "pointed");
    if (target === undefined) return;
    const at = Math.max(0, Math.round(when - start));
    const phrase = text(words);
    visits.push({ at, target, ...(phrase && { words: phrase }) });
  }
  for (const segment of recorded)
    for (const focus of segment.focus ?? [])
      visit(focus.id, focus.at, focus.words);
  for (const mark of input.marks ?? []) {
    if (mark.kind !== "hover" && mark.kind !== "point") continue;
    const id = mark.to ?? mark.from ?? mark.through[0];
    const at = Math.max(0, Math.round(mark.at - start));
    if (id && !visits.some((v) => v.at === at && targets[v.target].id === id))
      visit(id, mark.at);
  }
  visits.sort((a, b) => a.at - b.at);

  let frame: Frame | undefined;
  const target = paused && add(cue, "frame");
  if (paused && target !== undefined) {
    const name = (id?: string) =>
      id &&
      text(
        (original.get(id) ?? board.shots.find((s) => s.id === id))?.name,
        96,
      );
    frame = {
      target,
      seconds: paused.seconds,
      sourceSeconds: paused.sourceSeconds,
      name: text(paused.name, 96),
      ...(paused.sound !== paused.picture && { sound: name(paused.sound) }),
      ...(paused.voice && { voice: name(paused.voice) }),
    };
  }
  if (input.created) add(input.created, "created");
  for (const id of input.changed ?? []) {
    // A grade on a private source belongs to its visible cut. Its slot must
    // never look like a second, newly created card or be sent as a target.
    if (board.shots.some((s) => s.id === id && s.hidden)) {
      const cut = board.cuts.find(
        (c) =>
          (c.first === id || c.second === id) &&
          targets.some((t) => t.id === c.id),
      );
      if (cut) add(cut.id, "changed");
      continue;
    }
    add(id, !original.has(id) && result.has(id) ? "created" : "changed");
  }
  return { targets, ...(visits.length && { visits }), ...(frame && { frame }) };
}

// One instance belongs to one mounted studio. Pages share a retention limit,
// never a current selection or an address space. A weak key lets Undo restore
// a card's identity without keeping any discarded board in memory.
export function createHistoryLog() {
  let entries: HistoryEntry[] = [];
  let sequence = 0;
  const pages = new Map<string, Identities>();
  const known = new WeakMap<Card, Identity>();

  function locate(target: HistoryTarget, current: Identities) {
    if (target.life) {
      for (const [id, item] of current) {
        if (item.life !== target.life) continue;
        return id === target.id && !target.missing
          ? target
          : { ...target, id, missing: undefined };
      }
    }
    return target.missing ? target : { ...target, missing: true as const };
  }

  function observe(page: string, board: Board) {
    const prior = pages.get(page);
    const current: Identities = new Map();
    // A picture swap trades the source of two slots but leaves the voice
    // assignments in place. Follow only an unambiguous reciprocal trade.
    // An insertion or deletion on its own must never revive a lost target.
    const trades = board.shots.filter(
      (s) =>
        !s.hidden &&
        prior?.has(s.id) &&
        prior.get(s.id)!.source !== source(s, board),
    );
    for (const card of visibleCards(board)) {
      const key = source(card, board);
      const oldSource = prior?.get(card.id)?.source;
      const pair =
        trades.length === 2 && "image" in card && key !== oldSource
          ? trades.find(
              (s) =>
                s.id !== card.id &&
                prior?.get(s.id)?.source === key &&
                source(s, board) === oldSource,
            )
          : undefined;
      const old = known.get(card) ?? prior?.get(pair?.id ?? card.id);
      const item = old?.source === key ? old : { source: key, life: Symbol() };
      current.set(card.id, item);
      known.set(card, item);
    }
    if (prior) pages.set(page, current);
    let changed = false;
    const next = entries.map((entry) => {
      if (entry.page !== page) return entry;
      let update = false;
      const targets = entry.targets.map((target) => {
        const next = locate(target, current);
        if (next !== target) update = true;
        return next;
      });
      if (!update) return entry;
      changed = true;
      return { ...entry, targets };
    });
    if (changed) entries = next;
    return current;
  }

  function record(page: string, board: Board, input: HistoryCapture) {
    const words = transcript(input);
    const status =
      input.status ??
      (input.changed?.length || input.created ? "applied" : "answered");
    // A single edit can replace the very picture that was pointed to. Keep
    // its original identity for Undo and use the result for new cards only.
    const before = observe(page, board);
    pages.set(page, before);
    const current =
      input.after && input.after !== board && status === "applied"
        ? observe(page, input.after)
        : before;
    const cards = context(input, input.board ?? board, before, current);
    cards.targets = cards.targets.map((target) => locate(target, current));
    if (!words.lines.length && !cards.targets.length) {
      if (!entries.some((e) => e.page === page)) pages.delete(page);
      return;
    }
    const entry: HistoryEntry = {
      id: String(++sequence),
      at: Date.now(),
      page,
      source: input.source ?? "board",
      status,
      ...((input.typed || input.source === "typed") && { typed: true }),
      ...words,
      ...cards,
    };
    const here = entries.filter((e) => e.page === page);
    if (here.length >= perBoard) entries = entries.filter((e) => e !== here[0]);
    entries = [...entries.slice(1 - perSession), entry];
    const retained = new Set(entries.map((e) => e.page));
    for (const key of pages.keys()) if (!retained.has(key)) pages.delete(key);
    return entry.id;
  }
  return {
    get entries() {
      return entries;
    },
    record,
    observe,
    clear(page: string) {
      entries = entries.filter((e) => e.page !== page);
      pages.delete(page);
    },
  };
}

// Only the explicitly referenced exchange crosses the session boundary.
// Targets are addressed by index in this payload. Never expose a stale ID,
// a page key, the source number of an imported image or local UI state.
export function historyPayload(
  entries: HistoryEntry[],
  pick?: HistoryPick,
): HistoryPayload | undefined {
  if (!pick || !["request", "reply", "live", "target"].includes(pick.part))
    return;
  const entry = entries.find((e) => e.id === pick.entry);
  if (!entry) return;
  const {
    request,
    reply,
    source,
    status,
    typed,
    replies,
    frame,
    visits,
    targets,
  } = entry;
  const pointed = pick.part === "target" ? pick.target : undefined;
  if (
    pick.part === "target" &&
    (pointed === undefined || !Number.isInteger(pointed) || !targets[pointed])
  )
    return;
  const line = pick.line === undefined ? undefined : entry.lines[pick.line];
  if (
    pick.line !== undefined &&
    (!Number.isInteger(pick.line) || line?.part !== pick.part)
  )
    return;
  return {
    request,
    reply,
    source,
    status,
    part: pick.part,
    ...(line && { quote: text(line.text) }),
    ...(pointed !== undefined && { pointed }),
    ...(typed && { typed }),
    ...(replies && { replies: replies.map((r) => ({ ...r })) }),
    ...(frame && { frame: { ...frame } }),
    ...(visits && { visits: visits.map((v) => ({ ...v })) }),
    targets: targets.map(({ id, kind, name, roles, detail, missing }) => ({
      ...(missing ? { missing } : { id }),
      kind,
      name,
      roles: roles.slice(),
      ...(detail && { detail }),
    })),
  };
}
