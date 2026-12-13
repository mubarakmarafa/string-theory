import { useLayoutEffect, useRef } from "react";
import { connection, gather, pulse, type Link } from "./fieldLinks";
import { grid, type View } from "./fieldGrid";

// Measure only on camera, card or layout changes. A pulse can run in the
// gap between faces without reading layout or updating React.
export function FieldLink({
  link,
  camera,
  reduced,
}: {
  camera: View;
  link: Link;
  reduced: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const born = useRef(0);
  const { x: panX, y: panY, zoom } = camera;
  const { from, to } = link;
  useLayoutEffect(() => {
    const { x, y, pitch, minor } = grid({ x: panX, y: panY, zoom });
    const el = canvas.current!;
    const ctx = el.getContext("2d");
    const pane = el.closest(".surface")!;
    const face = (id: string) =>
      pane.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    const a = face(from),
      b = face(to);
    el.hidden = true;
    if (!a || !b || !ctx) return;
    const radius = parseFloat(getComputedStyle(a).borderTopLeftRadius) * zoom;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      const line = connection(
        a.getBoundingClientRect(),
        b.getBoundingClientRect(),
        radius,
      );
      el.hidden = !line;
      if (!line) return;
      const rect = pane.getBoundingClientRect();
      const { start, end } = line;

      const pad = 2 * pitch;
      const left = Math.floor(
        Math.max(rect.left, Math.min(start.x, end.x) - pad),
      );
      const top = Math.floor(
        Math.max(rect.top, Math.min(start.y, end.y) - pad),
      );
      const width = Math.ceil(
        Math.min(rect.right, Math.max(start.x, end.x) + pad) - left,
      );
      const height = Math.ceil(
        Math.min(rect.bottom, Math.max(start.y, end.y) + pad) - top,
      );
      if (width <= 0 || height <= 0) {
        el.hidden = true;
        return;
      }
      const ratio = Math.min(devicePixelRatio, 2);
      el.style.left = left - rect.left + "px";
      el.style.top = top - rect.top + "px";
      el.style.width = width + "px";
      el.style.height = height + "px";
      if (el.width !== Math.ceil(width * ratio))
        el.width = Math.ceil(width * ratio);
      if (el.height !== Math.ceil(height * ratio))
        el.height = Math.ceil(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, -left * ratio, -top * ratio);
      const cells = gather(
        line,
        { x: rect.x + x, y: rect.y + y },
        pitch,
        minor,
      );
      const paper = getComputedStyle(pane).backgroundColor;
      const ink = getComputedStyle(el).color;
      const accent = getComputedStyle(el).getPropertyValue("--control-ink");
      const dot = (x: number, y: number, r: number) => {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      };
      let last = -Infinity;
      const draw = (now: number) => {
        if (!reduced) frame = requestAnimationFrame(draw);
        if (now - last < 30) return;
        last = now;
        if (!born.current) born.current = now;
        const age = now - born.current;
        const t = reduced ? 1 : 1 - Math.max(0, 1 - age / 440) ** 3;
        ctx.clearRect(left, top, width, height);
        ctx.globalAlpha = 1;
        ctx.fillStyle = paper;
        for (const c of cells) dot(c.x, c.y, 5.7);
        for (const c of cells) {
          const bead = c.along !== undefined;
          const wave =
            !reduced && c.along !== undefined ? pulse(c.along, age) : 0;
          ctx.fillStyle = bead ? accent : ink;
          const rest = 0.168 * c.alpha;
          ctx.globalAlpha =
            rest + ((bead ? 0.78 + wave * 0.22 : rest * 0.64) - rest) * t;
          dot(
            c.x + (c.target.x - c.x) * t,
            c.y + (c.target.y - c.y) * t,
            0.8 + (bead ? t * (0.78 + wave * 0.68) : 0),
          );
        }
      };
      draw(performance.now());
    };
    const size = new ResizeObserver(measure);
    const move = new MutationObserver(measure);
    size.observe(pane);
    const tiles = [a, b].map((card) => card.closest("[data-card]") ?? card);
    size.observe(a);
    size.observe(b);
    // Undo and inline expansion can animate a transform without changing
    // the style attribute again. Read the final positions when it settles.
    const settle = (event: Event) => {
      if (event.currentTarget === event.target) measure();
    };
    for (const tile of tiles) {
      move.observe(tile, { attributeFilter: ["style"] });
      tile.addEventListener("transitionend", settle);
      tile.addEventListener("transitioncancel", settle);
    }
    return () => {
      for (const tile of tiles) {
        tile.removeEventListener("transitionend", settle);
        tile.removeEventListener("transitioncancel", settle);
      }
      size.disconnect();
      move.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [from, to, panX, panY, zoom, reduced]);
  return <canvas ref={canvas} className="field-link" />;
}
