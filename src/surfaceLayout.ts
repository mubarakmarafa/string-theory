import { openFilms, sizeOf, type Page } from "./sections.ts";
import { expanded } from "./surface.ts";
import { trackHeight, trackRects } from "./trackGeometry.ts";
import { settleCards } from "./cardLayout.ts";
import type { AssetCard, Point } from "./model";
import type { Rect } from "./align";
import type { Layout } from "./useCanvas";
import type { Resolve } from "./composition";

export const frameWidth = 712,
  frameMargin = 14,
  barHeight = 50,
  screenHeight = 385;
export const tracksTop = barHeight + screenHeight + 12;
export const innerWidth = frameWidth - 2 * frameMargin;

// A card's selectable artwork may be smaller than its footprint. Placement
// and spatial references need the entire card, including titles and tracks.
export function worldBounds(rects: Record<string, Rect>) {
  return Object.fromEntries(
    Object.entries(rects).map(([id, r]) => [id, [r.x, r.y, r.width, r.height]]),
  );
}
export function foldedSize(asset: AssetCard) {
  const ratio = asset.frame?.format;
  if (ratio === "9:16") return { width: 226, height: 416 };
  if (ratio === "4:5") return { width: 262, height: 360 };
  if (ratio === "1:1") return { width: 270, height: 302 };
  return { width: 368, height: 250 };
}

export function surfaceLayout(
  page: Page,
  timeline: boolean,
  resolve?: Resolve,
) {
  const { board } = page;
  const active = expanded(page);
  const opened = openFilms(page);
  const folded: Record<string, Rect> = {};
  const insets: Record<string, Point> = {};
  for (const [id, p] of Object.entries(page.layout)) {
    const a = board.assets?.find((a) => a.id === id);
    folded[id] = { ...p, ...(a ? foldedSize(a) : sizeOf(id, false, board)) };
  }
  const desired = { ...folded };
  for (const id of opened) {
    const asset = board.assets!.find((a) => a.id === id)!;
    const content = id === active?.id ? board : resolve?.(asset.ref);
    if (!content) continue;
    const at = folded[id];
    const height =
      tracksTop + trackHeight(content, timeline, resolve) + frameMargin;
    const dx = (frameWidth - at.width) / 2,
      dy = (height - at.height) / 2;
    insets[id] = { x: dx, y: dy };
    desired[id] = { x: at.x - dx, y: at.y - dy, width: frameWidth, height };
  }
  const rects = settleCards(desired, {
    folded,
    opened,
    held: page.surface?.placed,
  });
  function positions(boxes: Record<string, Rect>, base: Layout) {
    const output = { ...base };
    for (const [id, { x, y }] of Object.entries(boxes))
      output[id] = { x, y, z: base[id].z };
    return output;
  }
  const layout = positions(rects, page.layout);
  // Only the active timeline contributes individual row targets. Its
  // neighbours still reserve their full preview and all visible lanes.
  if (active && rects[active.id]) {
    const frame = rects[active.id];
    const members = trackRects(board, timeline, innerWidth, resolve);
    for (const [id, slot] of Object.entries(members)) {
      const p = {
        x: frame.x + frameMargin + slot.x,
        y: frame.y + tracksTop + slot.y,
        z: layout[active.id].z,
      };
      layout[id] = p;
      rects[id] = { ...slot, ...p };
    }
  }
  function dragging(next: Layout, held: readonly string[], media: boolean) {
    const goals = { ...desired };
    const homes = { ...folded };
    for (const id of held) {
      if (!goals[id]) continue;
      const { x, y } = next[id];
      goals[id] = { ...goals[id], x, y };
      homes[id] = {
        ...homes[id],
        x: x + (insets[id]?.x ?? 0),
        y: y + (insets[id]?.y ?? 0),
      };
    }
    // Don't let a potential drop target run away from the pointer. During
    // this gesture only, media can pass over a fixed, open preview.
    const receiving = media && !opened.some((id) => held.includes(id));
    if (receiving) for (const id of opened) goals[id] = rects[id];
    return positions(
      settleCards(goals, {
        opened,
        folded: homes,
        held: receiving ? [...held, ...opened] : held,
        preview: receiving,
      }),
      next,
    );
  }
  return { layout, rects, insets, dragging };
}
