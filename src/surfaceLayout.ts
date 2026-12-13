import { clearSpace, sizeOf, type Page } from "./sections.ts";
import { expanded } from "./surface.ts";
import { trackHeight, trackRects } from "./trackGeometry.ts";
import type { AssetCard } from "./model";
import type { Rect } from "./align";
import type { Layout } from "./useCanvas";
import type { Resolve } from "./composition";

export const frameWidth = 712,
  frameMargin = 14,
  barHeight = 50,
  screenHeight = 385;
export const tracksTop = barHeight + screenHeight + 12;
export const innerWidth = frameWidth - 2 * frameMargin;
export function foldedSize(asset: AssetCard) {
  const ratio = asset.frame?.format;
  if (ratio === "9:16") return { width: 226, height: 416 };
  if (ratio === "4:5") return { width: 262, height: 360 };
  if (ratio === "1:1") return { width: 270, height: 302 };
  return { width: 368, height: 250 };
}

// Keep the user's coordinates underneath expansion. Only the cards touching
// the larger face need to move, and closing it puts those cards back.
export function makeRoom(
  layout: Layout,
  rects: Record<string, Rect>,
  id: string,
  space: Rect,
  placed: readonly string[] = [],
) {
  const output = { ...layout };
  const obstacles: Rect[] = [space];
  const displaced: string[] = [];
  output[id] = { x: space.x, y: space.y, z: layout[id]?.z ?? 0 };
  for (const [other, box] of Object.entries(rects)) {
    // A deliberate overlap belongs to the person arranging the board.
    // Treating that drop as a new obstacle would send its neighbour flying.
    if (other === id || placed.includes(other)) continue;
    if (
      box.x < space.x + space.width + 16 &&
      box.x + box.width + 16 > space.x &&
      box.y < space.y + space.height + 16 &&
      box.y + box.height + 16 > space.y
    )
      displaced.push(other);
    else obstacles.push(box);
  }
  for (const other of displaced) {
    const box = rects[other],
      at = clearSpace(box, obstacles, 22);
    output[other] = { ...at, z: layout[other].z };
    obstacles.push({ ...box, ...at });
  }
  return output;
}

export function surfaceLayout(
  page: Page,
  timeline: boolean,
  resolve?: Resolve,
) {
  const { board } = page;
  const active = expanded(page);
  let layout = { ...page.layout };
  const rects: Record<string, Rect> = {};
  for (const [id, p] of Object.entries(layout)) {
    const a = board.assets?.find((a) => a.id === id);
    rects[id] = { ...p, ...(a ? foldedSize(a) : sizeOf(id, false, board)) };
  }
  if (active && rects[active.id]) {
    const at = rects[active.id];
    const width = frameWidth;
    const height =
      tracksTop + trackHeight(board, timeline, resolve) + frameMargin;
    const opened = {
      x: at.x + (at.width - width) / 2,
      y: at.y + (at.height - height) / 2,
      width,
      height,
    };
    layout = makeRoom(layout, rects, active.id, opened, page.surface?.placed);
    for (const [id, p] of Object.entries(layout))
      rects[id] = { ...rects[id], ...p };
    rects[active.id] = opened;
    const members = trackRects(board, timeline, innerWidth, resolve);
    for (const [id, slot] of Object.entries(members)) {
      const p = {
        x: opened.x + frameMargin + slot.x,
        y: opened.y + tracksTop + slot.y,
        z: layout[active.id].z,
      };
      layout[id] = p;
      rects[id] = { ...slot, ...p };
    }
  }
  return { layout, rects };
}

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
      id === page.surface?.open && original
        ? {
            x: original.x + p.x - shown[id].x,
            y: original.y + p.y - shown[id].y,
            z: p.z,
          }
        : p;
  }
  return next;
}
