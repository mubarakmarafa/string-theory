import type { Graphic } from "./model";

const margin = 0.06;

// At 100%, fit both axes inside 40% of the title-safe area. Keeping
// the source ratio here lets tall logos and wide clips use the same grip.
export function mediaScale(g: Graphic) {
  return (1 - 2 * margin) * 0.4 * (g.size / 100);
}

export function mediaBox(
  g: Graphic,
  width: number,
  height: number,
  ratio: number,
) {
  if (g.fit === "fill") return { x: 0, y: 0, width, height };
  const w = Math.min(width, height * ratio) * mediaScale(g);
  const h = w / ratio;
  const place = (frame: number, size: number, percent: number) =>
    margin * frame + ((frame * (1 - 2 * margin) - size) * percent) / 100;
  return {
    x: place(width, w, g.x),
    y: place(height, h, g.y),
    width: w,
    height: h,
  };
}
