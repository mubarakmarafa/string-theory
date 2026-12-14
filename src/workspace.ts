import {
  initial,
  material,
  objects,
  preciseTime,
  voices,
  type AssetCard,
  type Format,
  type Framing,
  type Graphic,
  type Board,
  type Point,
  type NoteCard,
} from "./model.ts";
import type { LibraryEntry } from "./Library";
import { formats, formatName } from "./frames.mjs";
import { newGraphic } from "./graphics.mjs";
import { applyLayer, type LayerEdit, type LayerSource } from "./layerEdit.ts";
import { assignLine, placeRead } from "./narration.mjs";
import { isStill, pictures } from "./sources.mjs";
import {
  trackNames as musicNames,
  trackLength,
  isEffect,
  archivedTrack,
} from "./tracks.mjs";
import { initialDuck } from "./mixSpec.mjs";
import {
  program,
  cutTiming,
  shotDuration,
  placementProblem,
} from "./timing.mjs";
import {
  centerSections,
  copyPage,
  emptyPage,
  addTrack,
  track,
  place,
  floatCard,
  enroll,
  positions,
  onDropLayout,
  reconcile,
  sectionOf,
  sizeOf,
  accepts,
  findDrop,
  type Drop,
  type Page,
} from "./sections.ts";

export type Workspace = Record<string, Page>;
type Ingredient = LibraryEntry & {
  groupId: string;
  source?: string;
  local?: string;
  canInclude?: boolean;
  frame?: Framing;
  sourceMuted?: boolean;
  duration?: number;
  order?: number;
  line?: string;
  track?: number;
};
export type Draft = {
  type: "compose";
  name: string;
  description: string;
  shots: {
    source: string | null;
    image: number;
    duration: number;
    words: string;
    sourceMuted?: boolean;
    voice: number;
  }[];
  music: number | null;
  graphics?: Graphic[];
  duckDb?: number;
};
export type Writing = {
  type: "write";
  kind: NoteCard["kind"] | "line";
  id: string | null;
  name: string;
  text: string;
  voice: number;
  include: boolean;
};
export type Direction =
  | Draft
  | { type: "assemble"; destination: string; ids: string[] }
  | { type: "overlay"; destination: string; layers: LayerEdit[] }
  | { type: "versions"; source: string; formats: Format[]; frames?: Framing[] }
  | Writing
  | {
      type: "place" | "reuse";
      reads?: {
        line: string;
        first: string;
        through: string | null;
        delay?: number | null;
      }[];
      ids: string[];
      include: boolean;
      duckDb?: number;
    };
export type Change = {
  page: Page;
  created?: string;
  changed: string[];
  hint?: string;
  child?: { ref: string; page: Page };
  assembly?: {
    destination: string;
    names: string[];
    layers?: string[];
    edits?: LayerEdit[];
  };
};
export const home = "home";
export { musicNames };
export const storageKey = "studio.workspace.1";

function nextId(list: { id: string }[], prefix: string, limit = 32) {
  for (let i = 1; i <= limit; i++)
    if (!list.some((o) => o.id === prefix + i)) return prefix + i;
  throw Error(
    "This board has reached its limit for these cards. Try a new composition.",
  );
}

export function starter() {
  const demo = emptyPage(
    "Sola — Summer spot",
    "A 30-second spot for sparkling blood orange soda, from the grove to the coast.",
  );
  demo.board.cover = "shot4";
  demo.board.shots = initial.shots.map((s) => ({
    ...s,
    duration: shotDuration(initial, s.id),
  }));
  demo.board.lines = initial.lines.map((l) => ({ ...l, original: l.text }));
  track(demo.board, "shots")!.items = demo.board.shots.map((s) => s.id);
  track(demo.board, "voice")!.items = demo.board.lines.map((l) => l.id);
  centerSections(demo.board);
  const root = emptyPage("Workspace", "", true);
  const pages = { home: root, a1: demo };
  root.board.assets = [assetInfo("a1", demo, "asset1")];
  floatCard(root, "asset1");
  return pages as Workspace;
}

export function coverShot(board: Board) {
  const shots = (track(board, "shots")?.items ?? []).flatMap((id) => {
    const cut = board.cuts.find((c) => c.id === id);
    return board.shots.filter((s) => s.id === (cut?.first ?? id));
  });
  return shots.find((s) => s.id === board.cover) ?? shots[0];
}

export function assetInfo(
  ref: string,
  page: Page,
  id: string,
  frame?: Framing,
): AssetCard {
  const { board, description } = page;
  const { cues, duration } = program(board);
  const items = track(board, "shots")?.items ?? [];
  return {
    ref,
    id,
    name: frame ? formatName(board.title!, frame.format) : board.title!,
    ...(frame && { frame }),
    description,
    duration,
    count: items.length,
    voice:
      cues.some((c) => !!c.line) ||
      !!board.assets?.some((a) => a.voice && items.includes(a.id)),
    cover:
      coverShot(board)?.image ??
      board.assets?.find((a) => items.includes(a.id))?.cover ??
      -1,
  };
}

// Change the shared title at its source. Every view (including the
// projected timeline) then gets the same name and its own aspect ratio.
export function nameComposition(
  pages: Workspace,
  ref: string,
  name: string,
  description = pages[ref]?.description,
) {
  if (!pages[ref] || !name.trim())
    throw Error("Choose a composition and a name.");
  const rename = (p: Page) => ({
    ...p,
    description,
    board: { ...p.board, title: name.trim() },
  });
  const open = pages.home.surface?.open;
  const active = pages.home.board.assets?.find((a) => a.id === open);
  return refresh({
    ...pages,
    [ref]: rename(pages[ref]),
    home: ref === active?.ref ? rename(pages.home) : pages.home,
  });
}

// Local IDs can be used again after deletion. Drop just the overrides whose
// cards disappeared. Parked cards still exist, so they keep their framing.
export type RemovedFraming = Record<string, Framing>;
function linkedFrame(
  pages: Workspace,
  owner: string,
  asset: AssetCard,
  history?: { restore?: RemovedFraming; removed: RemovedFraming },
) {
  const frame = asset.frame;
  if (!frame) return;
  const key = [owner, asset.id, asset.ref, frame.format].join("/");
  const restore = history?.restore?.[key];
  const removed: Framing = { format: frame.format, crops: {}, placements: {} };
  function exists(path: string) {
    let board = pages[asset.ref]?.board;
    for (const id of path.split(".")) {
      if (id.startsWith("asset")) {
        const nested = board.assets?.find((a) => a.id === id);
        if (!nested) return false;
        board = pages[nested.ref].board;
      } else return objects(board).some((c) => c.id === id);
    }
    return false;
  }
  let changed = false;
  function keep<T>(
    current: Record<string, T>,
    saved: Record<string, T> | undefined,
    lost: Record<string, T>,
  ) {
    const next = { ...saved, ...current };
    for (const id in next)
      if (!exists(id)) {
        lost[id] = next[id];
        delete next[id];
        changed = true;
      }
    return next;
  }
  const crops = keep(frame.crops, restore?.crops, removed.crops);
  const placements = keep(
    frame.placements,
    restore?.placements,
    removed.placements,
  );
  if (changed && history) history.removed[key] = removed;
  return changed || restore ? { ...frame, crops, placements } : frame;
}

// Refresh only the small description on each link. The contents live once,
// so a second appearance of a composition never becomes a stale duplicate.
export function refresh(
  pages: Workspace,
  history?: { restore?: RemovedFraming; removed: RemovedFraming },
): Workspace {
  const next = { ...pages },
    seen = new Set<string>(),
    active = new Set<string>();
  function visit(ref: string): Page {
    let page = next[ref];
    if (!page || active.has(ref))
      throw Error("That link would lead back to the same board.");
    if (seen.has(ref)) return page;
    active.add(ref);
    // A source can be deleted while its composition is folded. The cut
    // still plays, but a later card reusing that ID must never own it.
    const links = page.board.instances;
    if (links) {
      const members = new Set(page.board.sections?.flatMap((s) => s.items));
      const live = Object.entries(links).filter(
        ([id, source]) => members.has(id) && next.home.layout[source],
      );
      if (live.length !== Object.keys(links).length) {
        const board = { ...page.board };
        if (live.length) board.instances = Object.fromEntries(live);
        else delete board.instances;
        page = next[ref] = { ...page, board };
      }
    }
    let changed = false;
    const assets = page.board.assets?.map((a) => {
      const current = assetInfo(
        a.ref,
        visit(a.ref),
        a.id,
        linkedFrame(next, ref, a, history),
      );
      if (JSON.stringify(a) === JSON.stringify(current)) return a;
      changed = true;
      return current;
    });
    active.delete(ref);
    seen.add(ref);
    if (changed) next[ref] = { ...page, board: { ...page.board, assets } };
    return next[ref];
  }
  for (const id in next) visit(id);
  return next;
}

export function savedWorkspace(key: string): Workspace | undefined {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const pages = JSON.parse(raw) as Workspace;
      if (
        (pages.home.board.workspace || pages.home.surface) &&
        Object.values(pages).every(
          (p) => p.layout && p.board.sections && p.board.assets,
        )
      )
        return refresh(pages);
    }
  } catch {
    /* Browsers can disallow storage. The in-memory board still works. */
  }
  return undefined;
}

// A board may occur in several places. Never let the user paste one of
// its ancestors back into it, even via a different route through the library.
export function wouldLoop(pages: Workspace, current: string, source: string) {
  const seen = new Set<string>();
  function visits(id: string): boolean {
    if (id === current) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return !!pages[id]?.board.assets?.some((a) => visits(a.ref));
  }
  return visits(source);
}
export function contents(pages: Workspace, current: string): Ingredient[] {
  const items: Ingredient[] = [];
  const here = pages[current].board;
  const active = here.assets?.find(
    (a) => a.id === pages[current].surface?.open,
  )?.ref;
  // A composition can have a loose original and an instance on a track.
  // The shelf represents the original, including its exact format.
  function existing(ref: string, format?: Format) {
    const matches = here.assets?.filter(
      (a) => a.ref === ref && a.frame?.format === format,
    );
    return matches?.find((a) => !sectionOf(here, a.id)) ?? matches?.[0];
  }
  for (const [ref, page] of Object.entries(pages)) {
    const { board } = page;
    const group = board.title!;
    const info = assetInfo(ref, page, "");
    if (ref !== home && ref !== current) {
      const cyclic = wouldLoop(pages, current, ref);
      const present = existing(ref);
      items.push({
        key: ref + "_board",
        group,
        groupId: ref,
        kind: "asset",
        name: group,
        detail:
          "Composition · " +
          (info.duration ? preciseTime(info.duration) : "Empty"),
        local: present?.id,
        duration: info.duration,
        disabled: cyclic
          ? "Contains this composition"
          : present
            ? "Already on board"
            : undefined,
        image: info.cover,
        look: coverShot(board)?.look,
      });
    }
    // A version borrows the same edit. Its local crop travels as a starting
    // point when I bring this particular format onto another board.
    for (const asset of board.assets ?? []) {
      if (
        !asset.frame ||
        ref === current ||
        asset.ref === current ||
        !pages[asset.ref]
      )
        continue;
      const present = existing(asset.ref, asset.frame.format);
      items.push({
        key: ref + "_" + asset.id + "_view",
        group,
        groupId: asset.ref,
        kind: "asset",
        name: asset.name,
        detail:
          "Linked version · " +
          asset.frame.format +
          " · " +
          preciseTime(asset.duration),
        image: asset.cover,
        duration: asset.duration,
        frame: asset.frame,
        local: present?.id,
        disabled: wouldLoop(pages, current, asset.ref)
          ? "Contains this composition"
          : present
            ? "Already on board"
            : undefined,
      });
    }
    const { cues } = program(board);
    for (const shot of board.shots.filter((s) => !s.hidden)) {
      const duration = shotDuration(board, shot.id);
      const index = cues.findIndex((c) => c.id === shot.id);
      items.push({
        key: ref + "_" + shot.id,
        group,
        groupId: ref,
        kind: "shot",
        source: shot.id,
        name: shot.name,
        detail: isStill(shot.image)
          ? "Image"
          : "Shot · " + preciseTime(duration),
        image: shot.image,
        look: shot.look,
        sourceMuted: shot.sourceMuted,
        duration,
        order: index < 0 ? undefined : index + 1,
        line: board.lines.find((l) => l.id === cues[index]?.line)?.text,
      });
    }
    for (const cut of board.cuts) {
      const s = board.shots.find((s) => s.id === cut.first);
      const duration = cutTiming(board, cut).end;
      items.push({
        key: ref + "_" + cut.id,
        group,
        groupId: ref,
        kind: "cut",
        source: cut.id,
        name: cut.name,
        detail: "Joined clip · " + preciseTime(duration),
        image: s?.image,
        look: s?.look,
        duration,
      });
    }
    for (const line of board.lines)
      items.push({
        key: ref + "_" + line.id,
        group,
        groupId: ref,
        kind: "line",
        source: line.id,
        name: line.name,
        detail: voices[line.voice] + " · " + line.text,
        text: line.text,
      });
    for (const note of board.notes ?? [])
      items.push({
        key: ref + "_" + note.id,
        group,
        groupId: ref,
        kind: note.kind,
        source: note.id,
        name: note.name,
        detail: note.text,
        text: note.text,
      });
    for (const g of board.graphics ?? [])
      items.push({
        key: ref + "_" + g.id,
        group,
        groupId: ref,
        kind: "graphic",
        source: g.id,
        name: g.name,
        detail: "Graphic · " + g.style,
        text: g.text,
      });
    for (const m of board.music ?? [])
      items.push({
        key: ref + "_" + m.id,
        group,
        groupId: ref,
        kind: "music",
        source: m.id,
        name: m.name,
        track: m.track,
        detail:
          (isEffect(m.track) ? "Sound" : "Music") +
          " · " +
          Math.round(m.volume * 100) +
          "%",
        duration: trackLength(m.track),
      });
  }
  // Each example has its own rushes. Keep recovery possible after removing
  // the last copy of a source without crowding the shelf with duplicates.
  const citrus = !!pages.a1;
  musicNames.forEach((name, i) => {
    const originalTrack = i < 2;
    if (
      originalTrack !== citrus ||
      archivedTrack(i) ||
      items.some((o) => o.track === i)
    )
      return;
    const duration = trackLength(i);
    items.push({
      key: "builtin_music" + i,
      kind: "music",
      name,
      group: "Sounds",
      groupId: "builtin",
      track: i,
      detail:
        (isEffect(i)
          ? "Sound"
          : i === 0
            ? "Bright percussion"
            : i === 1
              ? "Soft keys"
              : "Music") +
        " · " +
        preciseTime(duration),
      duration,
    });
  });
  material.shots.forEach((s) => {
    if (s.image < 4 !== citrus || pictures[s.image].archived) return;
    if (!items.some((o) => o.kind === "shot" && o.image === s.image)) {
      const duration = shotDuration(material, s.id);
      items.push({
        key: "builtin_" + s.id,
        kind: "shot",
        name: s.name,
        group: "Footage",
        groupId: "builtin",
        source: s.id,
        image: s.image,
        duration,
        detail: isStill(s.image) ? "Image" : "Shot · " + preciseTime(duration),
      });
    }
  });
  // IDs are unique on this surface, but other compositions can each have
  // their own shot1. Only the expanded source shares its track IDs here.
  for (const item of items) {
    if (
      item.source &&
      (item.groupId === current ||
        (item.groupId === active && sectionOf(here, item.source)))
    )
      item.local = item.source;
    if (
      item.kind === "asset" &&
      active &&
      wouldLoop(pages, active, item.groupId)
    )
      item.canInclude = false;
  }
  return items;
}

// An expanded composition projects its tracks onto the sheet. Keep one
// library address per item, including in the middle of a staged edit.
export function libraryEntries(pages: Workspace) {
  const all = contents(pages, home);
  const page = pages.home;
  if (!page.surface?.open) return all;
  const source = new Set(page.board.sections?.flatMap((s) => s.items));
  return all.filter(
    (e) => !(e.groupId === home && e.source && source.has(e.source)),
  );
}

export function catalog(
  items: Ingredient[],
  selected: string[] = [],
  library?: string,
) {
  const focus = new Set(selected);
  const pointed = library && items.find((item) => item.key === library);
  if (pointed && pointed.kind === "asset") focus.add(pointed.groupId);
  // Keep the request bounded even on a large workspace. The running order
  // of a selected asset is more useful than an older board’s loose variants.
  const priority = (item: Ingredient) => {
    if (item.key === library) return -1;
    if (item.groupId === "builtin") return 0;
    if (focus.has(item.groupId) && item.order !== undefined) return 1;
    if (focus.has(item.groupId)) return 2;
    return item.kind === "asset" ? 3 : 4;
  };
  return items
    .filter(
      (i) =>
        !i.disabled ||
        (i.kind === "asset" && i.disabled === "Already on board"),
    )
    .toSorted((a, b) => priority(a) - priority(b))
    .slice(0, 96)
    .map(
      ({
        key,
        group,
        groupId,
        name,
        kind,
        track,
        image,
        duration,
        order,
        sourceMuted,
        frame,
        line,
        text,
        local,
        canInclude,
      }) => ({
        id: key,
        board: group,
        groupId,
        name,
        kind,
        track,
        image,
        duration,
        order,
        sourceMuted,
        line,
        ...(key === library && local && { local }),
        ...(key === library && canInclude === false && { canInclude }),
        ...(frame && { format: frame.format }),
        text: kind === "line" || (key === library && !local) ? text : undefined,
      }),
    );
}

function music(board: Board, track: number) {
  const all = (board.music ??= []),
    id = nextId(all, "music", 16);
  all.push({
    id,
    name: musicNames[track],
    track,
    volume: isEffect(track) ? 0.9 : 0.28,
  });
  return id;
}
function ingredient(pages: Workspace, entry: Ingredient) {
  return entry.groupId === "builtin" ? material : pages[entry.groupId].board;
}
function copyTo(
  pages: Workspace,
  page: Page,
  entry: Ingredient,
  current: string,
) {
  if (entry.disabled) throw Error(entry.disabled);
  const b = page.board;
  if (entry.kind === "asset") {
    const all = (b.assets ??= []),
      id = nextId(all, "asset");
    if (
      all.some(
        (a) =>
          a.ref === entry.groupId && a.frame?.format === entry.frame?.format,
      )
    )
      throw Error("That composition is already on the canvas.");
    all.push(assetInfo(entry.groupId, pages[entry.groupId], id, entry.frame));
    return id;
  }
  if (!entry.source && entry.kind === "music") return music(b, entry.track!);
  const source = ingredient(pages, entry);
  function copyShot(from: string, hidden = false) {
    const shot = source.shots.find((s) => s.id === from)!;
    const id = nextId(b.shots, "shot");
    b.shots.push({
      ...shot,
      id,
      line: "",
      voiceEnd: undefined,
      voiceDelay: undefined,
      duration: shotDuration(source, from),
      hidden,
    });
    return id;
  }
  const old = entry.source!;
  if (entry.kind === "shot") return copyShot(old);
  if (entry.kind === "cut") {
    const cut = source.cuts.find((c) => c.id === old)!;
    const id = nextId(b.cuts, "cut", 4);
    b.cuts.push({
      ...cut,
      id,
      first: copyShot(cut.first, true),
      second: copyShot(cut.second, true),
      line: "",
      voiceEnd: undefined,
      voiceDelay: undefined,
    });
    return id;
  }
  if (entry.kind === "line") {
    const l = source.lines.find((l) => l.id === old)!;
    const id = nextId(b.lines, "line");
    b.lines.push({ ...l, id, original: l.text });
    return id;
  }
  if (entry.kind === "graphic") {
    const original = source.graphics!.find((g) => g.id === old)!;
    // Picture IDs belong to their source composition.
    const { id } = newGraphic(b);
    (b.graphics ??= []).push({
      ...original,
      id,
      over: entry.groupId === current ? original.over.slice() : [],
    });
    return id;
  }
  if (entry.kind === "music") {
    const id = music(b, entry.track!);
    const original = source.music!.find((c) => c.id === old)!;
    // A line ID on a different board could refer to an unrelated take.
    b.music![b.music!.length - 1] = {
      ...original,
      id,
      duck: original.duck?.lines ? undefined : original.duck,
    };
    return id;
  }
  const notes = (b.notes ??= []),
    id = nextId(notes, "note");
  notes.push({ ...source.notes!.find((c) => c.id === old)!, id });
  return id;
}

function compose(
  pages: Workspace,
  current: string,
  draft: Draft,
  library: Ingredient[],
): Change {
  const page = copyPage(pages[current]);
  // A removed document can still be present in another board's redo history.
  const ref = "a" + crypto.randomUUID().slice(0, 12).replace("-", "");
  const child = emptyPage(
    draft.name.trim() || "Untitled composition",
    draft.description.trim(),
  );
  const b = child.board;
  for (const part of draft.shots) {
    const entry = library.find((e) => e.key === part.source);
    const src = entry ? ingredient(pages, entry) : page.board;
    const shot =
      src.shots.find((s) => s.id === (entry?.source ?? part.source)) ??
      material.shots[part.image];
    const id = nextId(b.shots, "shot");
    const local = entry?.local ?? (entry ? undefined : part.source);
    if (local && pages.home.layout[local] && shot.id === local)
      (b.instances ??= {})[id] = local;
    let line = "";
    if (part.words.trim()) {
      line = nextId(b.lines, "line");
      b.lines.push({
        ...initial.lines[0],
        id: line,
        name: "Line " + line.slice(4),
        text: part.words,
        original: part.words,
        voice: part.voice,
      });
      track(b, "voice")!.items.push(line);
    }
    b.shots.push({
      ...shot,
      id,
      duration: part.duration,
      line,
      voiceEnd: undefined,
      voiceDelay: undefined,
      hidden: false,
      sourceMuted: part.sourceMuted ?? shot.sourceMuted,
    });
    track(b, "shots")!.items.push(id);
  }
  if (draft.music !== null) {
    addTrack(b, "music").items.push(music(b, draft.music));
    if (draft.duckDb)
      b.music!.at(-1)!.duck = { ...initialDuck, depth: draft.duckDb };
  }
  if (draft.graphics?.length) {
    b.graphics = draft.graphics;
    addTrack(b, "graphics").items = draft.graphics.map((g) => g.id);
  }
  centerSections(b);
  const assets = (page.board.assets ??= []),
    id = nextId(assets, "asset");
  assets.push(assetInfo(ref, child, id));
  floatCard(page, id);
  return { page, created: id, changed: [id], child: { ref, page: child } };
}

// Creating a fifth read is useful even when all four shots have a voice.
// Keep it available and tell the editor how to choose a replacement.
export function voiceHint(board: Board, ids: string[]) {
  if (
    board.workspace ||
    !ids.some((id) => accepts(id) === "voice" && !sectionOf(board, id))
  )
    return;
  return track(board, "voice")?.items.length
    ? "Voiceover is full. Drop this take onto the line you want to replace."
    : "Add a shot first, then drag this take into Voiceover.";
}

export function versionChoices(board: Board, source: AssetCard) {
  return formats.filter(
    (format) =>
      !board.assets?.some(
        (a) => a.ref === source.ref && a.frame?.format === format,
      ),
  );
}
export function versions(
  pages: Workspace,
  current: string,
  source: string,
  ratios: Format[],
  frames?: Framing[],
): Change {
  const page = copyPage(pages[current]),
    assets = page.board.assets ?? [];
  const original = assets.find((a) => a.id === source);
  if (!original || !original.count || original.cover < 0)
    throw Error("Choose a composition that has pictures.");
  const choices = versionChoices(page.board, original);
  if (
    !ratios.length ||
    new Set(ratios).size !== ratios.length ||
    ratios.some((r) => !choices.includes(r))
  )
    throw Error("Choose another format. Each version has its own card.");
  const changed = ratios.map((format) => {
    const id = nextId(assets, "asset");
    const frame: Framing = frames?.find((f) => f.format === format) ?? {
      format,
      crops: {},
      placements: {},
    };
    assets.push(assetInfo(original.ref, pages[original.ref], id, frame));
    floatCard(page, id);
    return id;
  });
  return { page, created: changed[0], changed };
}

// The open tracks are a projection. A different composition owns its own
// page, so edit that page directly without swapping what's on the canvas.
function assemble(
  pages: Workspace,
  current: string,
  action: Extract<Direction, { type: "assemble" | "overlay" }>,
  library: Ingredient[],
): Change {
  const view = pages[current];
  const assets = view.board.assets ?? [];
  const target = assets.find((a) => a.id === action.destination);
  if (!target || !pages[target.ref] || sectionOf(view.board, target.id))
    throw Error("Choose a composition and the cards to add.");
  const active = assets.find((a) => a.id === view.surface?.open);
  const open = active?.ref === target.ref;
  const draft = copyPage(open ? view : pages[target.ref]);
  const names: string[] = [];
  const applied = (page: Page, layers?: string[]): Change => ({
    page: open ? page : view,
    ...(!open && { child: { ref: target.ref, page } }),
    changed: [target.id],
    assembly: {
      destination: target.id,
      names,
      ...(action.type === "overlay" && { layers, edits: action.layers }),
    },
  });
  if (action.type === "overlay") {
    if (!action.layers.length || action.layers.length > 8)
      throw Error("Choose up to eight layers.");
    const linked = assets.some(
      (a) => a.id !== target.id && a.ref === target.ref,
    );
    const frame = target.frame && {
      ...target.frame,
      placements: { ...target.frame.placements },
    };
    const layers = action.layers.map((edit) => {
      let from: LayerSource | undefined;
      if (edit.source) {
        const item = library.find((e) => e.key === edit.source);
        if (item && (!item.source || item.disabled))
          throw Error("Choose an image, clip or graphic in Assets.");
        const id = item?.source ?? edit.source;
        const origin = item ? item.local : id;
        from = {
          board: item ? ingredient(pages, item) : view.board,
          id,
          original: origin && view.layout[origin] ? origin : undefined,
        };
      }
      const local = linked || (edit.target && frame?.placements[edit.target]);
      const layer = applyLayer(
        draft.board,
        edit,
        from,
        local ? frame : undefined,
      );
      names.push(layer.name);
      return layer.id;
    });
    if (!open) {
      const loose =
        view.board.graphics?.filter((g) => !sectionOf(view.board, g.id))
          .length ?? 0;
      if (loose + (draft.board.graphics?.length ?? 0) > 16)
        throw Error("Remove a graphic to make room for this layer.");
    }
    const change = applied(draft, layers);
    if (
      frame &&
      layers.some((id) => frame.placements[id] !== target.frame?.placements[id])
    ) {
      const page = open ? draft : copyPage(view);
      page.board.assets = page.board.assets?.map((a) =>
        a.id === target.id ? { ...a, frame } : a,
      );
      change.page = page;
    }
    return change;
  }
  if (!action.ids.length) throw Error("Which cards should I add?");
  const added = action.ids.map((id) => {
    const card = assets.find((a) => a.id === id);
    const entry: Ingredient | undefined = card
      ? {
          key: id,
          group: card.name,
          groupId: card.ref,
          kind: "asset",
          name: card.name,
          detail: "",
          frame: card.frame,
        }
      : library.find((e) => e.local === id || e.key === id);
    if (!entry || ["note", "text", "document"].includes(entry.kind))
      throw Error("Point to the media you want to add again.");
    if (entry.kind === "asset" && wouldLoop(pages, target.ref, entry.groupId))
      throw Error("A composition can’t play inside itself.");
    if (open && sectionOf(view.board, id))
      throw Error(entry.name + " is already in " + target.name + ".");
    names.push(entry.name);
    // saveSurface makes the linked instance when a composition on the
    // canvas enters the open picture row. All other cards get local IDs.
    if (open && card) return id;
    const placed = copyTo(pages, draft, entry, target.ref);
    const origin = card?.id ?? entry.local;
    if (origin && view.layout[origin])
      (draft.board.instances ??= {})[placed] = origin;
    return placed;
  });
  // Place pictures before reads, without changing the order in each track.
  const ordered = added.toSorted(
    (a, b) => Number(accepts(a) === "voice") - Number(accepts(b) === "voice"),
  );
  const next = enroll(draft, ordered, true);
  if (added.some((id) => !sectionOf(next.board, id)))
    throw Error("Which voiceover should this take replace?");
  const issue = placementProblem(next.board, added);
  if (issue) throw Error(issue);
  return applied(next);
}

export function author(
  pages: Workspace,
  current: string,
  action: Direction,
  library: Ingredient[],
  at?: Point,
  drop?: Drop,
): Change {
  if (action.type === "assemble" || action.type === "overlay")
    return assemble(pages, current, action, library);
  if (action.type === "versions")
    return versions(
      pages,
      current,
      action.source,
      action.formats,
      action.frames,
    );
  if (action.type === "compose")
    return compose(pages, current, action, library);
  let page = copyPage(pages[current]);
  const b = page.board;
  if (action.type === "place") {
    // Reserve named pictures for their reads before filling any empty slots.
    // If a placement conflicts, throw away this copy and leave the edit intact.
    const reads = action.reads ?? [];
    const lines = action.ids.filter((id) => accepts(id) === "voice");
    let next = enroll(
      page,
      reads.length
        ? action.ids.filter((id) => !lines.includes(id))
        : action.ids,
      action.include,
    );
    const changed = new Set(action.ids);
    if (reads.length) {
      addTrack(next.board, "voice");
      for (const { line, first, through, delay } of reads) {
        const result = placeRead(next.board, line, first, through, delay);
        if (!("board" in result)) throw Error(result.report);
        for (const id of result.changed) changed.add(id);
        next = reconcile({ ...next, board: result.board }, next.board);
      }
      next = enroll(next, lines, true);
    }
    return {
      page: next,
      changed: [...changed],
      hint: action.include
        ? (voiceHint(next.board, action.ids) ??
          placementProblem(next.board, [...changed]))
        : undefined,
    };
  }
  const ids: string[] = [];
  if (action.type === "write") {
    if (action.kind === "line") {
      const id = nextId(b.lines, "line");
      b.lines.push({
        ...initial.lines[0],
        id,
        name: action.name || "Line " + id.slice(4),
        text: action.text,
        original: action.text,
        voice: action.voice,
      });
      ids.push(id);
    } else {
      const list = (b.notes ??= []),
        id = action.id ?? nextId(list, "note");
      const n: NoteCard = {
        kind: action.kind,
        id,
        name:
          action.name ||
          { note: "Note", text: "Text", document: "Document" }[action.kind],
        text: action.text,
      };
      if (action.id) {
        b.notes = list.map((c) => (c.id === id ? n : c));
        return { page, changed: [id] };
      }
      list.push(n);
      ids.push(id);
    }
  } else {
    for (const key of action.ids) {
      const entry = library.find((e) => e.key === key);
      if (!entry) throw Error("That item is no longer in the library.");
      const placed = copyTo(pages, page, entry, current);
      ids.push(placed);
      if (
        (drop || action.include) &&
        entry.local &&
        pages.home.layout[entry.local] &&
        page.surface?.open
      )
        (b.instances ??= {})[placed] = entry.local;
      if (
        entry.kind === "music" &&
        !isEffect(entry.track) &&
        action.duckDb != null
      )
        b.music!.at(-1)!.duck = action.duckDb
          ? { ...initialDuck, depth: action.duckDb }
          : undefined;
    }
  }
  if (drop) page = place(page, ids, drop);
  else if (action.include && !b.workspace) page = enroll(page, ids, true);
  else for (const id of ids) floatCard(page, id, at);
  return {
    page,
    changed: ids,
    created: ids[0],
    hint: action.include || drop ? voiceHint(page.board, ids) : undefined,
  };
}

export function addPhotos(
  current: Page,
  imported: { name: string; image: number }[],
  at?: Point,
  destination?: Drop,
): Change {
  const page = copyPage(current);
  const ids = imported.map(({ name, image }) => {
    const id = nextId(page.board.shots, "shot");
    page.board.shots.push({
      ...initial.shots[0],
      id,
      image,
      name,
      line: "",
      duration: 4,
    });
    return id;
  });
  const drop = page.surface ? destination : findDrop(page.board, "shots", at);
  if (!drop) for (const id of ids) floatCard(page, id, at);
  return {
    page: drop ? place(page, ids, drop) : page,
    created: ids[0],
    changed: ids,
  };
}

export function addGraphic(page: Page, ids: string[] = []): Change {
  const next = copyPage(page);
  const members = track(next.board, "shots")?.items ?? [];
  const graphic = newGraphic(
    next.board,
    ids.filter((id) => members.includes(id)),
  );
  (next.board.graphics ??= []).push(graphic);
  return {
    page: enroll(next, [graphic.id], !next.board.workspace),
    changed: [graphic.id],
    created: graphic.id,
  };
}

export function removeCards(current: Page, ids: string[]) {
  const page = copyPage(current);
  const b = page.board;
  const keep = ({ id }: { id: string }) => !ids.includes(id);
  b.cuts = b.cuts.filter(keep);
  const required = new Set(b.cuts.flatMap((c) => [c.first, c.second]));
  b.shots = b.shots
    .filter((s) => required.has(s.id) || (!s.hidden && keep(s)))
    .map((s) => (keep(s) ? s : { ...s, hidden: true }));
  for (const s of [...b.shots, ...b.cuts]) {
    if (s.line && ids.includes(s.line)) {
      assignLine(s, "");
    }
    if (s.voiceEnd && ids.includes(s.voiceEnd)) s.voiceEnd = s.id;
  }
  b.lines = b.lines.filter(keep);
  b.notes = b.notes?.filter(keep);
  b.music = b.music?.filter(keep).map((song) => {
    if (!song.duck?.lines) return song;
    const lines = song.duck.lines.filter((id) => !ids.includes(id));
    return {
      ...song,
      duck: lines.length ? { ...song.duck, lines } : undefined,
    };
  });
  b.assets = b.assets?.filter(keep);
  const unpin: string[] = [];
  b.graphics = b.graphics?.filter(keep).map((g) => {
    if (!g.over.some((id) => ids.includes(id))) return g;
    const over = g.over.filter((id) => !ids.includes(id));
    // Losing the last target must never promote a caption to every shot.
    if (!over.length) unpin.push(g.id);
    return { ...g, over };
  });
  if (unpin.length) {
    const row = track(b, "graphics");
    if (row) row.items = row.items.filter((id) => !unpin.includes(id));
  }
  return reconcile(page, current.board);
}

// Agent moves use exactly the same world coordinates as the cards.
// Drop the returned positions through the same placement rules as a drag.
export function applyEdit(
  page: Page,
  board: Board,
  offsets?: Page["layout"],
  shown?: Page["layout"],
  insets?: Record<string, Point>,
): Page {
  const next = reconcile({ ...page, board }, page.board);
  if (!offsets) return next;
  // The agent echoes the entire sheet. Compare it with what we sent,
  // including the temporary room made for an open composition.
  const original = shown ?? positions(page);
  const moved = objects(board).filter(({ id }) => {
    const p = offsets[id],
      old = original[id];
    return (
      p &&
      (!old || Math.abs(old.x - p.x) > 0.01 || Math.abs(old.y - p.y) > 0.01)
    );
  });
  if (page.surface) {
    // Membership on the sheet changes only through the tracks.
    const ids = moved
      .map((card) => card.id)
      .filter((id) => !sectionOf(next.board, id));
    return ids.length
      ? place(
          next,
          ids,
          undefined,
          onDropLayout(page, original, offsets, ids, insets),
        )
      : next;
  }
  let result = next;
  for (const { id } of moved) {
    const p = offsets[id];
    const { width, height } = sizeOf(id, !!sectionOf(board, id), board);
    const destination = findDrop(result.board, accepts(id), {
      x: p.x + width / 2,
      y: p.y + height / 2,
    });
    result = place(result, [id], destination, offsets);
  }
  return result;
}
