import { objects, type AssetCard, type Board, type Framing } from "./model.ts";
import { copyPage, floatCard, sectionOf, type Page } from "./sections.ts";
import { canvasSource } from "./sectionLayout.mjs";
import {
  refresh,
  removeCards,
  type Change,
  type Workspace,
} from "./workspace.ts";

// The canvas owns the loose work. A composition owns just its tracks.
// An open section projects the two sets of cards into one address space so
// a mark, a selection and an agent request can cross the edge of the edit.
const collections = [
  "shots",
  "lines",
  "cuts",
  "music",
  "graphics",
  "notes",
  "assets",
] as const;
const limits = {
  shots: 32,
  lines: 32,
  cuts: 4,
  music: 16,
  graphics: 16,
  notes: 32,
  assets: 32,
};
type Rename = (key: string) => string;
export function expanded(page: Page) {
  return page.board.assets?.find((a) => a.id === page.surface?.open);
}

// Only local addresses change. An instance always points back to a card on
// the canvas, whose ID belongs to a different address space.
function remapBoard(b: Board, key: Rename): Board {
  const list = (ids: string[]) => ids.map(key);
  const update = <T extends { id: string }>(card: T) => ({
    ...card,
    id: key(card.id),
  });
  return {
    ...b,
    ...(b.instances && {
      instances: Object.fromEntries(
        Object.entries(b.instances).map(([id, source]) => [key(id), source]),
      ),
    }),
    cover: b.cover && key(b.cover),
    shots: b.shots.map((s) => ({
      ...update(s),
      line: key(s.line),
      voiceEnd: s.voiceEnd && key(s.voiceEnd),
    })),
    cuts: b.cuts.map((c) => ({
      ...update(c),
      first: key(c.first),
      second: key(c.second),
      line: c.line && key(c.line),
      voiceEnd: c.voiceEnd && key(c.voiceEnd),
    })),
    lines: b.lines.map(update),
    music: b.music?.map((m) => ({
      ...update(m),
      duck: m.duck?.lines ? { ...m.duck, lines: list(m.duck.lines) } : m.duck,
    })),
    notes: b.notes?.map(update),
    assets: b.assets?.map(update),
    graphics: b.graphics?.map((g) => ({ ...update(g), over: list(g.over) })),
    sections: b.sections?.map((s) => ({ ...s, items: list(s.items) })),
  };
}

function renameSource(pages: Workspace, ref: string): Workspace {
  const src = pages[ref],
    b = src.board,
    root = pages.home.board;
  const names = new Map<string, string>();
  // Leave existing addresses alone whenever possible, including holes in
  // numbering. Each source can have an independent first shot.
  for (const kind of collections) {
    const taken = new Set(root[kind]?.map((c) => c.id));
    const reserved = new Set(b[kind]?.map((c) => c.id));
    for (const { id } of b[kind] ?? []) {
      if (!taken.has(id)) continue;
      const prefix = id.replace(/\d+$/, "");
      let n = 1;
      while (taken.has(prefix + n) || reserved.has(prefix + n)) n++;
      if (n > limits[kind])
        throw Error(
          "There isn’t room to open this composition. Free up space on the canvas first.",
        );
      names.set(id, prefix + n);
      reserved.add(prefix + n);
    }
  }
  if (!names.size) return pages;
  const key: Rename = (id) => names.get(id) ?? id;
  const mapped = remapBoard(b, key);
  // A crop key can pass through another composition before it reaches the
  // edited shot. Only translate the segment owned by the renamed source.
  function path(owner: string, address: string) {
    const parts = address.split(".");
    for (const [index, id] of parts.entries()) {
      if (owner === ref) {
        parts[index] = key(id);
        break;
      }
      const link = pages[owner]?.board.assets?.find((a) => a.id === id);
      if (!link) break;
      owner = link.ref;
    }
    return parts.join(".");
  }
  function remap<T>(owner: string, entries: Record<string, T>) {
    return Object.fromEntries(
      Object.entries(entries).map(([id, value]) => [path(owner, id), value]),
    );
  }
  function frame(a: AssetCard) {
    if (!a.frame) return a;
    const f: Framing = {
      ...a.frame,
      crops: remap(a.ref, a.frame.crops),
      placements: remap(a.ref, a.frame.placements),
    };
    return { ...a, frame: f };
  }
  const result = {
    ...pages,
    [ref]: {
      ...src,
      board: mapped,
      layout: remap(ref, src.layout),
      parked: Object.fromEntries(
        Object.entries(src.parked ?? {}).map(([k, v]) => [key(k), key(v)]),
      ),
    },
  };
  for (const [name, p] of Object.entries(result)) {
    if (p.board.assets?.some((a) => a.frame))
      result[name] = {
        ...p,
        board: { ...p.board, assets: p.board.assets.map(frame) },
      };
  }
  return result;
}

// Keep the source media of a joined clip, even if the two original cards
// are sitting loose on the other side of the composition boundary.
function partition(board: Board, inside: boolean): Board {
  const has = (id: string) => !!sectionOf(board, id) === inside;
  const keep = ({ id }: { id: string }) => has(id);
  const cuts = board.cuts.filter(keep);
  const required = new Set(cuts.flatMap((c) => [c.first, c.second]));
  const attach = <
    T extends {
      id: string;
      line?: string;
      voiceEnd?: string;
      voiceDelay?: number;
    },
  >(
    s: T,
  ) => {
    if (s.line && !has(s.line))
      return { ...s, line: "", voiceEnd: undefined, voiceDelay: undefined };
    if (s.voiceEnd && !has(s.voiceEnd)) return { ...s, voiceEnd: s.id };
    return s;
  };
  const shots = board.shots.flatMap((s) => {
    if (keep(s) && !s.hidden) return [attach(s)];
    return required.has(s.id)
      ? [
          {
            ...s,
            hidden: true,
            line: "",
            voiceEnd: undefined,
            voiceDelay: undefined,
          },
        ]
      : [];
  });
  return {
    title: board.title,
    workspace: !inside,
    ...(inside && board.instances && { instances: board.instances }),
    sections: inside ? board.sections : [],
    cover: inside && board.cover && has(board.cover) ? board.cover : undefined,
    shots,
    cuts: cuts.map(attach),
    lines: board.lines.filter(keep),
    assets: board.assets?.filter(keep),
    music: board.music?.filter(keep).map((m) => {
      if (!m.duck?.lines) return m;
      const lines = m.duck.lines.filter(has);
      return { ...m, duck: lines.length ? { ...m.duck, lines } : undefined };
    }),
    graphics: board.graphics
      ?.filter(keep)
      .map((g) => ({ ...g, over: g.over.filter(has) })),
    notes: board.notes?.filter(keep),
  };
}

function close(pages: Workspace): Workspace {
  const p = pages.home;
  const title = p.surface?.title ?? p.board.title ?? "Untitled project";
  if (!p.surface?.open) return { ...pages, home: { ...p, surface: { title } } };
  const board = { ...partition(p.board, false), title };
  return {
    ...pages,
    home: { ...p, board, description: "", surface: { title } },
  };
}

// A drop, a toolbar click and an agent edit all cross this boundary. Give
// newly placed media their own track IDs in one pass, so a simultaneous
// voice cue or overlay follows the instance and the original stays put.
function preserveSources(view: Page, previous: Page): Page {
  // Removing a picture can also release its voice or its last overlay.
  // Only return loose cards for material without a surviving source.
  const members = new Set(previous.board.sections?.flatMap((s) => s.items));
  while (members.size) {
    const lifted = [...members].filter((id) => {
      const source = canvasSource(previous.board, id);
      return source && view.layout[source] && view.layout[id];
    });
    if (!lifted.length) break;
    view = removeCards(view, lifted);
    for (const id of lifted) members.delete(id);
  }

  const b = view.board;
  const names = new Map<string, string>();
  for (const kind of collections) {
    const used = new Set(b[kind]?.map((card) => card.id));
    for (const card of b[kind] ?? []) {
      const id = card.id;
      if (!sectionOf(b, id) || sectionOf(previous.board, id)) continue;
      // A composition brought directly from Assets also needs a face on
      // the canvas to open its source. Fresh media made in an edit do not.
      if (!previous.layout[id] && kind !== "assets") continue;
      if ("ref" in card && card.ref === expanded(previous)?.ref)
        throw Error("A composition can’t play inside itself.");
      const prefix = id.replace(/\d+$/, "");
      let n = 1;
      while (used.has(prefix + n)) n++;
      if (n > limits[kind])
        throw Error(
          "The composition is full. Remove an item from this track first.",
        );
      const fresh = prefix + n;
      used.add(fresh);
      names.set(id, fresh);
    }
  }
  if (!names.size) return view;

  const mapped = remapBoard(b, (id) => names.get(id) ?? id);
  const instances = { ...b.instances };
  for (const kind of collections) {
    const cards: { id: string }[] | undefined = mapped[kind];
    if (!cards) continue;
    const originals = b[kind]!;
    for (const [index, card] of originals.entries()) {
      const id = card.id;
      const placed = names.get(id);
      if (!placed) {
        // Loose work can have its own links to the original footage.
        if (!sectionOf(b, id)) cards[index] = card;
        continue;
      }
      const instance = cards[index];
      cards[index] = previous.board[kind]?.find((c) => c.id === id) ?? card;
      // Keep the draw order of the original cards as well as their layout.
      cards.push(instance);
      instances[placed] = id;
      if (previous.layout[id]) view.layout[id] = previous.layout[id];
      else floatCard(view, id);
    }
  }
  mapped.instances = instances;
  view.board = mapped;
  const pinned = previous.surface?.placed?.filter((id) => names.has(id));
  if (pinned?.length && view.surface)
    view.surface = {
      ...view.surface,
      placed: [...new Set([...(view.surface.placed ?? []), ...pinned])],
    };
  return view;
}

// The agent addressed the loose card. Subsequent instructions such as
// “trim that one” refer to its newly added occurrence in the edit.
export function placedTargets(before: Board, after: Board, ids: string[]) {
  const added = new Map(
    Object.entries(after.instances ?? {})
      .filter(([id]) => !before.instances?.[id])
      .map(([id, source]) => [source, id]),
  );
  return ids.map((id) => added.get(id) ?? id);
}

export function saveSurface(
  pages: Workspace,
  page: Page,
  child?: Change["child"],
): Workspace {
  const active = expanded(pages.home);
  const view = active
    ? preserveSources(copyPage(page), pages.home)
    : copyPage(page);
  const next: Workspace = { ...pages, home: view };
  if (child) next[child.ref] = child.page;
  if (active) {
    const src = pages[active.ref];
    const board = partition(view.board, true);
    next[active.ref] = {
      ...src,
      board,
      layout: {},
      description: view.description,
      parked: undefined,
    };
    if (!expanded(view)) {
      // Removing a composition from the canvas leaves its source in Assets.
      return refresh(close(next));
    }
  }
  return refresh(next);
}

export function showComposition(original: Workspace, id?: string): Workspace {
  if (original.home.surface && original.home.surface.open === id)
    return original;
  let pages = close(original);
  const target = pages.home.board.assets?.find((a) => a.id === id);
  if (!target) return pages;
  pages = renameSource(pages, target.ref);
  const root = pages.home,
    source = pages[target.ref],
    s = source.board,
    b = root.board;
  const view = copyPage(root);
  view.surface = { title: root.surface!.title, open: id };
  view.description = source.description;
  view.board = {
    ...s,
    workspace: false,
    shots: [...s.shots, ...b.shots],
    cuts: [...s.cuts, ...b.cuts],
    lines: [...s.lines, ...b.lines],
    assets: [...(b.assets ?? []), ...(s.assets ?? [])],
    notes: [...(b.notes ?? []), ...(s.notes ?? [])],
    graphics: [...(s.graphics ?? []), ...(b.graphics ?? [])],
    music: [...(s.music ?? []), ...(b.music ?? [])],
  };
  view.parked = { ...source.parked, ...root.parked };
  for (const { id } of objects(view.board)) {
    if (view.layout[id] || sectionOf(view.board, id)) continue;
    if (source.layout[id]) view.layout[id] = source.layout[id];
    else floatCard(view, id);
  }
  // Existing links came from the source. Only a subsequent drop creates
  // a new instance on its picture row.
  return saveSurface({ ...pages, home: view }, view);
}

export function initialSurface(pages: Workspace) {
  if (pages.home.surface) return pages;
  return showComposition(pages, pages.home.board.assets?.[0]?.id);
}
