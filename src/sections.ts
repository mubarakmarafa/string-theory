import { assignLine } from "./narration.mjs";
import { formatSizes } from "./frames.mjs";
import {
  objects,
  type Board,
  type Section,
  type Point,
  type SectionKind,
} from "./model.ts";
import type { Layout } from "./useCanvas";
import type { Rect } from "./align";

import {
  width,
  gap,
  inset,
  heading,
  stride,
  heights,
  sectionBox,
  track,
  addTrack,
} from "./sectionLayout.mjs";
export {
  names,
  width,
  gap,
  inset,
  heading,
  stride,
  sectionBox,
  track,
  addTrack,
} from "./sectionLayout.mjs";

export type Page = {
  board: Board;
  layout: Layout;
  description: string;
  // The active film supplies the local row addresses. More than one film
  // can be visible, in the order the user opened them. Older saves only
  // have "open", which is enough to restore a single film.
  surface?: {
    title: string;
    open?: string;
    opened?: string[];
    placed?: string[];
  };
  // An exclusive read moved out with a picture can travel back with it.
  // Moving a read out by hand does not opt into that behavior.
  parked?: Record<string, string>;
};
export type Drop = { kind: SectionKind; index: number; destination?: string };
export function openFilms(page: Page): string[] {
  const { open, opened } = page.surface ?? {};
  if (!open) return [];
  return [...new Set([...(opened ?? []), open])].filter(
    (id) => page.layout[id] && page.board.assets?.some((a) => a.id === id),
  );
}
export const cardSize = { width: 416, height: 310 };
export function sectionOf(board: Board, id: string) {
  return board.sections?.find((s) => s.items.includes(id));
}
export function accepts(id: string): SectionKind | undefined {
  if (id.startsWith("shot") || id.startsWith("cut") || id.startsWith("asset"))
    return "shots";
  if (id.startsWith("line")) return "voice";
  if (id.startsWith("music")) return "music";
  if (id.startsWith("graphic")) return "graphics";
}
export function sizeOf(id: string, placed = false, board?: Board) {
  if (id.startsWith("asset") && !placed) {
    const frame = board?.assets?.find((a) => a.id === id)?.frame;
    if (!frame) return cardSize;
    const { width, height } = formatSizes[frame.format];
    return { width, height: height + 76 };
  }
  const kind = accepts(id);
  return { width, height: kind ? heights[kind] : 184 };
}
export function slot(s: Section, index: number) {
  return {
    x: s.x + inset + (index % 4) * stride,
    y: s.y + heading + Math.floor(index / 4) * (heights[s.kind] + gap),
  };
}
export function positions(page: Page): Layout {
  const layout = { ...page.layout };
  for (const section of page.board.sections ?? [])
    section.items.forEach((id, i) => {
      layout[id] = { ...slot(section, i), z: 0 };
    });
  return layout;
}

// A composition is stored by its folded corner. A drag or agent move
// translates that corner by the same distance as the open preview.
export function onDropLayout(
  page: Page,
  shown: Layout,
  dragged: Layout,
  ids: string[],
) {
  const next = { ...page.layout };
  for (const id of ids) {
    const p = dragged[id],
      original = page.layout[id];
    if (!p) continue;
    next[id] =
      openFilms(page).includes(id) && original && shown[id]
        ? {
            x: original.x + p.x - shown[id].x,
            y: original.y + p.y - shown[id].y,
            z: p.z,
          }
        : p;
  }
  return next;
}

export function findDrop(
  board: Board,
  kind: SectionKind | undefined,
  p?: Point,
): Drop | undefined {
  const section = kind && track(board, kind);
  if (!p || !section) return;
  const { x, y, width, height } = sectionBox(section);
  if (p.x < x || p.y < y || p.x > x + width || p.y > y + height) return;
  const row = Math.max(
    0,
    Math.floor((p.y - y - heading + gap / 2) / (heights[section.kind] + gap)),
  );
  const col = Math.min(
    4,
    Math.max(0, Math.round((p.x - x - inset + gap / 2) / stride)),
  );
  return {
    kind: section.kind,
    index: Math.min(section.items.length, row * 4 + col),
  };
}

function intersects(a: Rect, b: Rect, pad = 0) {
  return (
    a.x < b.x + b.width + pad &&
    a.y < b.y + b.height + pad &&
    a.x + a.width + pad > b.x &&
    a.y + a.height + pad > b.y
  );
}

// Check edges of the obstacles instead of searching a pixel grid. A loose
// card may overlap another loose card, but it never conceals a section title.
export function clearSpace(box: Rect, avoid: Rect[], pad = gap): Point {
  const clear = (r: Rect) => !avoid.some((o) => intersects(r, o, pad));
  const { x, y, width: w, height: h } = box;
  if (clear(box)) return { x, y };
  let best: Point | undefined,
    cost = Infinity;
  const xs = [x],
    ys = [y];
  for (const o of avoid) {
    xs.push(o.x + o.width + pad, o.x - w - pad);
    ys.push(o.y + o.height + pad, o.y - h - pad);
  }
  for (const left of xs)
    for (const top of ys) {
      const d = (left - x) ** 2 + (top - y) ** 2;
      if (d >= cost) continue;
      const option = { width: w, height: h, x: left, y: top };
      if (clear(option)) {
        best = { x: left, y: top };
        cost = d;
      }
    }
  return best ?? { x, y };
}
export function emptyPage(
  title: string,
  description = "",
  workspace = false,
): Page {
  const board: Board = {
    workspace,
    title,
    shots: [],
    lines: [],
    cuts: [],
    music: [],
    notes: [],
    assets: [],
    sections: [],
  };
  if (!workspace) {
    addTrack(board, "shots");
    addTrack(board, "voice");
    centerSections(board);
  }
  return { board, description, layout: {} };
}
export function centerSections(board: Board) {
  const sections = board.sections ?? [];
  const boxes = sections.map(sectionBox);
  let y =
    -(boxes.reduce((a, b) => a + b.height, 0) + gap * (sections.length - 1)) /
    2;
  const x = -Math.max(0, ...boxes.map((b) => b.width)) / 2;
  sections.forEach((s, i) => {
    s.x = x;
    s.y = y;
    y += boxes[i].height + gap;
  });
}

export function floatCard(page: Page, id: string, center?: Point) {
  const size = sizeOf(id, false, page.board);
  const boxes = page.surface ? [] : (page.board.sections ?? []).map(sectionBox);
  for (const [key, p] of Object.entries(page.layout))
    if (key !== id) boxes.push({ ...sizeOf(key, false, page.board), ...p });
  // Let new versions sit side by side for comparison. A drag always wins
  // over this initial placement, and existing cards never get rearranged.
  const version = page.board.assets?.find((a) => a.id === id && a.frame);
  if (!center && version) {
    const siblings =
      page.board.assets?.filter(
        (a) => a.ref === version.ref && page.layout[a.id] && a.id !== id,
      ) ?? [];
    const last = siblings.at(-1);
    if (last) {
      const { x, y } = page.layout[last.id];
      center = {
        x: x + sizeOf(last.id, false, page.board).width + 32 + size.width / 2,
        y: y + size.height / 2,
      };
    }
  }
  if (!center && page.board.workspace && id.startsWith("asset")) {
    const first = page.board.assets?.find((a) => page.layout[a.id]);
    const anchor = first && page.layout[first.id];
    if (anchor) {
      for (let i = 1; i <= boxes.length + 1; i++) {
        const x = anchor.x + (i % 3) * (size.width + 32);
        const y = anchor.y + Math.floor(i / 3) * (size.height + 32);
        if (!boxes.some((r) => intersects({ x, y, ...size }, r, 24))) {
          center = { x: x + size.width / 2, y: y + size.height / 2 };
          break;
        }
      }
    }
  }
  center ??= { x: 0, y: 0 };
  const origin = {
    x: center.x - size.width / 2,
    y: center.y - size.height / 2,
    ...size,
  };
  const z = 1 + Math.max(0, ...Object.values(page.layout).map((p) => p.z));
  page.layout[id] = { ...clearSpace(origin, boxes, 24), z };
}

function reflow(page: Page) {
  if (page.surface) {
    for (const section of page.board.sections ?? []) {
      for (const id of section.items) delete page.layout[id];
    }
    return;
  }
  const sections = page.board.sections ?? [];
  // A fifth picture grows its section by one row. Move only the sections
  // below it and keep the user's horizontal alignment intact.
  const boxes: Rect[] = [];
  for (const s of sections.toSorted((a, b) => a.y - b.y)) {
    const box = sectionBox(s);
    for (const prev of boxes)
      if (intersects(box, prev, gap)) box.y = prev.y + prev.height + gap;
    s.y = box.y;
    boxes.push(box);
  }
  // Reserve all the stationary cards first, even the ones added last.
  // Only cards displaced by a section should lose their chosen position.
  const obstacles = [...boxes];
  const displaced: [string, Rect][] = [];
  for (const [id, p] of Object.entries(page.layout)) {
    if (sectionOf(page.board, id)) {
      delete page.layout[id];
      continue;
    }
    const box = { ...p, ...sizeOf(id, false, page.board) };
    if (boxes.some((b) => intersects(b, box, 8))) displaced.push([id, box]);
    else obstacles.push(box);
  }
  for (const [id, box] of displaced) {
    const position = clearSpace(box, obstacles, gap);
    page.layout[id] = { ...position, z: page.layout[id].z };
    obstacles.push({ ...box, ...position });
  }
}
export function moveSection(
  page: Page,
  kind: SectionKind,
  delta: Point,
  preview = false,
) {
  const next = copyPage(page);
  const s = track(next.board, kind)!;
  const target = { ...sectionBox(s), x: s.x + delta.x, y: s.y + delta.y };
  const obstacles = next.board.sections!.filter((t) => t !== s).map(sectionBox);
  const p = preview ? target : clearSpace(target, obstacles);
  s.x = p.x;
  s.y = p.y;
  if (!preview) reflow(next);
  return next;
}
export function copyPage(page: Page): Page {
  // Inspector dials carry 101 samples. Keep those immutable during a drag.
  const b = page.board;
  return {
    ...page,
    board: {
      ...b,
      ...(b.instances && { instances: { ...b.instances } }),
      shots: b.shots.map((s) => ({ ...s })),
      cuts: b.cuts.map((c) => ({ ...c })),
      lines: b.lines.slice(),
      sections: b.sections?.map((s) => ({ ...s, items: s.items.slice() })),
      notes: b.notes?.slice(),
      assets: b.assets?.slice(),
      music: b.music?.slice(),
      ...(b.graphics && { graphics: b.graphics.slice() }),
    },
    layout: { ...page.layout },
    parked: { ...page.parked },
  };
}

function voiceSlots(board: Board) {
  const pictures = [...board.shots, ...board.cuts];
  return (track(board, "shots")?.items ?? []).flatMap((id) =>
    pictures.filter((p) => p.id === id),
  );
}

// A fresh picture can pick up a waiting read. Explicit links win over slot
// order. Reordering pictures carries their voices with them.
function pair(board: Board, edited: SectionKind, inserted: string[]) {
  const slots = voiceSlots(board),
    lines = track(board, "voice")?.items ?? [];
  if (!slots.length || !lines.length) return;
  if (edited === "voice") {
    const present = lines.filter((id) => inserted.includes(id));
    // Dropping a line at a new position is an explicit timing change.
    for (const id of present) {
      const index = lines.indexOf(id);
      const slot = slots[index];
      if (!slot) continue;
      const old = slot.line;
      const previous = slots.find((s) => s.line === id);
      if (previous && previous !== slot) {
        assignLine(previous, old ?? "");
      }
      assignLine(slot, id);
    }
  }
  const available = lines.filter((id) => !slots.some((s) => s.line === id));
  for (const s of slots) {
    if (s.line && lines.includes(s.line)) continue;
    if (available.length && (edited === "voice" || inserted.includes(s.id))) {
      assignLine(s, available.shift()!);
    }
  }
}

// A narration in the section should be audible. When its last picture
// leaves or is given a new read, keep the displaced line on the canvas for reuse.
// Boards created for voice alone play every line in section order.
function moveUnusedReads(page: Page, before: Board) {
  const { board } = page;
  const voice = track(board, "voice");
  if (!voice?.items.length) return;
  const playing = voiceSlots(board);
  const previous = voiceSlots(before);
  const pictures = !!track(board, "shots")?.items.length;
  const old = new Set(previous.map((s) => s.line));
  const unused = voice.items.filter(
    (id) => (pictures || old.has(id)) && !playing.some((s) => s.line === id),
  );
  if (!unused.length) return;
  const slots = positions(page);
  voice.items = voice.items.filter((id) => !unused.includes(id));
  for (const id of unused) {
    for (const shot of previous) {
      if (shot.line !== id || playing.some((p) => p.id === shot.id)) continue;
      const source = [...board.shots, ...board.cuts].find(
        (p) => p.id === shot.id,
      );
      if (source?.line === id) (page.parked ??= {})[shot.id] = id;
    }
    const { x, y } = slots[id];
    floatCard(page, id, { x: x + width / 2, y: y + heights.voice / 2 });
  }
}

function bringBack(page: Page, id: string, index: number) {
  const voice = addTrack(page.board, "voice");
  if (!voice.items.includes(id)) voice.items.splice(index, 0, id);
  delete page.layout[id];
}

// Use the free column beside the edit when moving a clip to the canvas. Wait for
// both rows to shrink, then line up a picture and its read with their peers.
function parkBeside(page: Page, source: Section, id: string) {
  const frame = page.surface?.open && page.layout[page.surface.open];
  if (frame) {
    floatCard(page, id, { x: frame.x + 690, y: frame.y + 80 });
    const line = page.parked?.[id];
    if (line && !sectionOf(page.board, line))
      floatCard(page, line, { x: frame.x + 690, y: frame.y + 315 });
    return;
  }
  const row = track(page.board, source.kind)!;
  const read = page.parked?.[id];
  const voice = read && track(page.board, "voice");
  const right = (s: Section) => s.x + sectionBox(s).width;
  const x = (voice ? Math.max(right(row), right(voice)) : right(row)) + 32;
  function position(item: string, section: Section) {
    const size = sizeOf(item, false, page.board);
    floatCard(page, item, {
      x: x + size.width / 2,
      y: section.y + heading + size.height / 2,
    });
  }
  position(id, row);
  if (read && voice && !voice.items.includes(read)) position(read, voice);
}

// Only a deliberate drop or an explicit section action changes membership.
// Source clips, draft controls and the other boards stay intact.
export function place(
  page: Page,
  ids: string[],
  destination?: Drop,
  dragged?: Layout,
): Page {
  const next = copyPage(page),
    { board } = next;
  const members = new Set(ids);
  if (!members.size) return page;
  const original = positions(page);
  if (destination && ids.some((id) => accepts(id) !== destination.kind))
    throw Error("Those cards belong in different sections.");
  const target = destination && addTrack(board, destination.kind);
  const index =
    destination && target
      ? target.items
          .slice(0, destination.index)
          .filter((id) => !members.has(id)).length
      : 0;
  for (const s of board.sections ?? [])
    s.items = s.items.filter((id) => !members.has(id));
  if (target) {
    target.items.splice(index, 0, ...ids);
    for (const id of ids) delete next.layout[id];
    if (target.kind === "shots") {
      const slots = voiceSlots(board);
      for (const [i, shot] of slots.entries()) {
        const read = next.parked?.[shot.id];
        if (!read) continue;
        if (read === shot.line && board.lines.some((l) => l.id === read))
          bringBack(next, read, i);
        delete next.parked![shot.id];
      }
    }
    if (target.kind === "shots" || target.kind === "voice")
      pair(board, target.kind, ids);
  } else if (dragged) {
    for (const id of ids) {
      const pos = dragged[id] ?? original[id];
      if (pos) next.layout[id] = { ...pos };
      else floatCard(next, id);
    }
  }
  moveUnusedReads(next, page.board);
  if (next.surface?.open) {
    // Opening a composition moves neighbours temporarily. A deliberate
    // drag after that should preserve the whole group exactly as dropped.
    // Forget the exceptions on moving the composition or rejoining a row.
    const pinned = new Set(next.surface.placed);
    if (members.has(next.surface.open)) pinned.clear();
    else
      for (const id of members) {
        if (dragged && !target) pinned.add(id);
        else pinned.delete(id);
      }
    next.surface = {
      ...next.surface,
      placed: pinned.size ? [...pinned] : undefined,
    };
  }
  if (!target && !dragged) {
    for (const id of ids) {
      const source = sectionOf(page.board, id);
      if (source) parkBeside(next, source, id);
      else if (!next.layout[id]) floatCard(next, id);
    }
  }
  reflow(next);
  return next;
}

export function enroll(page: Page, ids: string[], include: boolean): Page {
  let next = page;
  for (const id of ids) {
    const kind = accepts(id);
    if (!include || !kind || next.board.workspace) {
      next = place(next, [id]);
      continue;
    }
    const row = track(next.board, kind);
    if (row?.items.includes(id)) continue;
    if (kind === "voice") {
      // An automatic add should fill a gap, never evict another shot’s
      // assigned read. Only a deliberate drop chooses a replacement slot.
      const slots = voiceSlots(next.board);
      let index = slots.findIndex((s) => s.line === id);
      if (index < 0)
        index = slots.findIndex((s) => !s.line || !row?.items.includes(s.line));
      if (index >= 0) {
        next = copyPage(next);
        const picture = voiceSlots(next.board)[index];
        assignLine(picture, id);
        bringBack(next, id, index);
        reflow(next);
        continue;
      }
      if (slots.length) {
        if (!next.layout[id]) {
          next = copyPage(next);
          floatCard(next, id);
        }
        continue;
      }
    }
    next = place(next, [id], { kind, index: row?.items.length ?? 0 });
  }
  return next;
}

// Keep the original association when a line moves to the canvas.
// It goes silent there. A new explicit link brings it back to the voice row.
export function reconcile(page: Page, before: Board): Page {
  const next = copyPage(page),
    { board } = next;
  const ids = new Set(objects(board).map((c) => c.id));
  for (const k of Object.keys(next.layout))
    if (!ids.has(k)) delete next.layout[k];
  for (const s of board.sections ?? [])
    s.items = s.items.filter((id) => ids.has(id));
  for (const [id, line] of Object.entries(next.parked ?? {}))
    if (!ids.has(id) || !ids.has(line)) delete next.parked![id];
  for (const [i, s] of voiceSlots(board).entries()) {
    const prior = [...before.shots, ...before.cuts].find((c) => c.id === s.id);
    if (
      s.line &&
      ids.has(s.line) &&
      prior?.line !== s.line &&
      !sectionOf(board, s.line)
    )
      bringBack(next, s.line, i);
  }
  moveUnusedReads(next, before);
  for (const id of ids)
    if (!sectionOf(board, id) && !next.layout[id]) floatCard(next, id);
  reflow(next);
  return next;
}
