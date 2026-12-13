import { poster as sourceFile } from "./photos";
import type { Point } from "./model";

// Only the tone of a picture is needed. Reduce it to one colour per small
// patch, then interpolate between patches. A glint in a photograph should
// not cut a moving strand into a dozen black and white specks.
type Media = HTMLImageElement | HTMLVideoElement;

export function inkSample(layer: HTMLCanvasElement) {
  const ctx = layer.getContext("2d");
  const cache = new WeakMap<Media, { image: HTMLCanvasElement; key: string }>();
  const covers = new Map<string, HTMLImageElement>();
  function reduce(media: Media, scale: number, size: number) {
    const video = media instanceof HTMLVideoElement;
    const width = video ? media.videoWidth : media.naturalWidth;
    const height = video ? media.videoHeight : media.naturalHeight;
    const w = Math.max(1, Math.round((width * scale) / size));
    const h = Math.max(1, Math.round((height * scale) / size));
    const key = [w, h, media.currentSrc, video && media.currentTime].join();
    const old = cache.get(media);
    if (old?.key === key) return old.image;
    const image = old?.image ?? document.createElement("canvas");
    if (image.width !== w) image.width = w;
    if (image.height !== h) image.height = h;
    const small = image.getContext("2d")!;
    small.imageSmoothingQuality = "medium";
    small.drawImage(media, 0, 0, w, h);
    cache.set(media, { image, key });
    return image;
  }

  function source(el: HTMLElement) {
    if (el instanceof HTMLImageElement || el instanceof HTMLVideoElement)
      return el;
    const id = el.dataset.image ?? el.parentElement!.dataset.cover;
    if (!id) return;
    if (!covers.has(id)) {
      const poster = new Image();
      const url = sourceFile(+id);
      if (!url) return;
      poster.src = url;
      covers.set(id, poster);
    }
    return covers.get(id);
  }

  return (
    ink: HTMLCanvasElement,
    paths: Point[][],
    size: number,
    x: number,
    y: number,
    w: number,
    h: number,
    ratio: number,
  ) => {
    if (!ctx) return;
    let painted = false;
    if (size > 0) {
      const pictures = document.querySelectorAll<HTMLElement>(
        ".surface :is(.clip-poster, .frame-poster, .composition-cover .photo, .reel-picture .photo, .ct-face .photo, video)",
      );
      for (const el of pictures) {
        const parent = el.parentElement!;
        if (parent.style.opacity === "0" || el.style.visibility === "hidden")
          continue;
        const view = el
          .closest(".composition-cover, .shot, .reel-picture, .ct-face")
          ?.getBoundingClientRect();
        if (
          !view ||
          !paths.some((path) =>
            path.some(
              (p) =>
                p.x >= view.left &&
                p.x <= view.right &&
                p.y >= view.top &&
                p.y <= view.bottom,
            ),
          )
        )
          continue;
        const frame = source(el);
        if (!frame) continue;
        const video = frame instanceof HTMLVideoElement;
        // Dimensions can arrive before the pixels. Caching that first
        // empty draw would leave the strand unsmoothed until the next resize.
        if (
          video ? frame.readyState < 2 : !frame.complete || !frame.naturalWidth
        )
          continue;
        const fw = video ? frame.videoWidth : frame.naturalWidth;
        const fh = video ? frame.videoHeight : frame.naturalHeight;
        const box = el.getBoundingClientRect();
        const scale = Math.max(box.width / fw, box.height / fh);
        const [ax, ay] = (el.style.objectPosition || "50% 50%")
          .split(" ")
          .map((n) => parseFloat(n) / 100);
        const dw = fw * scale,
          dh = fh * scale;
        const sample = reduce(frame, scale, size);
        if (!painted) {
          if (layer.width !== w) layer.width = w;
          if (layer.height !== h) layer.height = h;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, w, h);
          ctx.setTransform(ratio, 0, 0, ratio, -x, -y);
          painted = true;
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(view.x, view.y, view.width, view.height);
        ctx.clip();
        ctx.filter = el.style.filter || parent.style.filter || "none";
        ctx.drawImage(
          sample,
          box.x + (box.width - dw) * ax,
          box.y + (box.height - dh) * ay,
          dw,
          dh,
        );
        ctx.restore();
      }
    }
    if (painted) {
      // The unmodified picture remains visible everywhere outside Rive's ink.
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "destination-in";
      ctx.drawImage(ink, -x, -y);
      ctx.globalCompositeOperation = "source-over";
    }
    if (layer.hidden === painted) layer.hidden = !painted;
  };
}
