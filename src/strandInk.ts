import type { Point } from "./model";
import { inkSample } from "./inkSample";

// All three passes use the white pixels of the same Rive frame. The browser
// combines them with the backdrop without a screenshot or pixel readback.
export function strandInk(source: HTMLCanvasElement, masks: HTMLElement) {
  const sample = inkSample(
    masks.querySelector<HTMLCanvasElement>(".ink-sample")!,
  );
  const paths: Point[][] = [];
  let patch = 0;
  const layers = Array.from(
    masks.querySelectorAll<HTMLCanvasElement>("canvas:not(.ink-sample)"),
    (c) => c.getContext("2d"),
  );
  let left = 0,
    right = 0,
    top = 0,
    bottom = 0;
  let active = false,
    pending = false;
  let position = "";
  const available =
    layers.every(Boolean) && CSS.supports("mix-blend-mode", "color-dodge");
  function begin(enabled: boolean, sampleSize: number) {
    active = enabled && available;
    patch = sampleSize;
    paths.length = 0;
    left = innerWidth;
    top = innerHeight;
    right = bottom = 0;
  }
  function include(points: Point[]) {
    if (!active) return;
    paths.push(points);
    for (const p of points) {
      left = Math.min(left, p.x);
      top = Math.min(top, p.y);
      right = Math.max(right, p.x);
      bottom = Math.max(bottom, p.y);
    }
  }

  function finish(coiled: boolean) {
    // The opening is always dark. A white coil needs no other passes.
    source.toggleAttribute("data-white", active && coiled);
    pending =
      active &&
      !coiled &&
      right > 0 &&
      bottom > 0 &&
      left < innerWidth &&
      top < innerHeight;
    if (!pending && !masks.hidden) {
      masks.hidden = true;
      // A marquee can cover a whole Retina display. Release the large
      // textures once the coil is home or the mode changes.
      for (const c of masks.querySelectorAll("canvas")) {
        if (c.width * c.height > 512 * 512) c.width = c.height = 1;
      }
    }
  }

  function paint() {
    if (!pending || !source.isConnected || !source.width || !source.height)
      return;
    pending = false;
    // Copy only the region occupied by ink. Grow in blocks to avoid
    // reallocating three backing stores on every tick of a small curl.
    const ratio = Math.min(devicePixelRatio, 2);
    const x = Math.max(0, Math.floor((left - 12) * ratio));
    const y = Math.max(0, Math.floor((top - 12) * ratio));
    const block = (v: number) => Math.ceil(v / 128) * 128;
    const w = Math.min(source.width, block((right + 12) * ratio - x));
    const h = Math.min(source.height, block((bottom + 12) * ratio - y));
    if (w < 1 || h < 1) return;
    sample(source, paths, patch, x, y, w, h, ratio);
    const origin = [x, y, w, h, ratio].join();
    if (origin !== position) {
      position = origin;
      masks.style.setProperty("--ink-x", x / ratio + "px");
      masks.style.setProperty("--ink-y", y / ratio + "px");
      masks.style.setProperty("--ink-w", w / ratio + "px");
      masks.style.setProperty("--ink-h", h / ratio + "px");
    }
    for (const ctx of layers) {
      if (!ctx) continue;
      const el = ctx.canvas;
      if (el.width !== w) el.width = w;
      if (el.height !== h) el.height = h;
      ctx.globalCompositeOperation = "copy";
      ctx.drawImage(source, -x, -y);
    }
    if (masks.hidden) masks.hidden = false;
  }
  return {
    begin,
    include,
    finish,
    // The advance callback runs just before Rive paints. A microtask sees
    // that finished frame in time for the same browser composite.
    advance() {
      if (pending) queueMicrotask(paint);
    },
  };
}
