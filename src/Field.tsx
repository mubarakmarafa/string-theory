import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  createSurfaceFieldController,
  SurfaceField,
  type SurfaceFieldLink,
} from "surface-field";
import FieldWorker from "surface-field/worker?worker";
import { drawGrid, grid, type StrandTip, type View } from "./fieldGrid";
import type { Layout } from "./useCanvas";
import { FieldLink } from "./FieldLink";
import type { Link } from "./fieldLinks";
import "./field.css";

type Props = {
  theme: string;
  links?: readonly Link[];
  strand?: StrandTip;
  camera: View;
  working: readonly string[];
  changed: readonly string[];
  selection: string;
  layout: Layout;
};
const worker = () => new FieldWorker();

export function Field({
  theme,
  camera,
  working,
  changed,
  selection,
  layout,
  strand,
  links,
}: Props) {
  const dots = useRef<HTMLCanvasElement>(null);
  const [motion] = useState(() =>
    matchMedia("(prefers-reduced-motion: reduce)"),
  );
  const [reduced, setReduced] = useState(motion.matches);
  const { pitch, minor, x, y } = grid(camera);
  const active = !reduced && !!(working.length || changed.length);
  const [mounted, setMounted] = useState(active);
  useEffect(() => {
    const update = () => setReduced(motion.matches);
    motion.addEventListener("change", update);
    return () => motion.removeEventListener("change", update);
  }, [motion]);
  const field = useRef<ReturnType<typeof drawGrid>>(undefined);
  useLayoutEffect(() => {
    const layer = drawGrid(
      dots.current!,
      pitch,
      minor,
      reduced || active,
      strand,
    );
    field.current = layer;
    return () => layer?.dispose();
  }, [pitch, minor, reduced, active, strand]);
  useLayoutEffect(() => {
    field.current?.select();
  }, [selection, layout, camera.x, camera.y, camera.zoom]);
  useEffect(() => {
    if (active) {
      setMounted(true);
      return;
    }
    if (!mounted) return;
    const timer = setTimeout(() => setMounted(false), 450);
    return () => clearTimeout(timer);
  }, [active, mounted]);
  return (
    <div className={"field" + (mounted && active ? " lit" : "")} aria-hidden>
      <canvas
        ref={dots}
        className="field-dots"
        style={{ transform: `translate3d(${x}px, ${y}px, 0)` }}
      />
      {mounted && (
        <Activity
          camera={camera}
          targets={(changed.length ? changed : working).join(" ")}
          results={changed.length > 0}
        />
      )}
      {links?.map((link) => (
        <FieldLink
          key={link.from + ":" + link.to + ":" + theme}
          link={link}
          camera={camera}
          reduced={reduced}
        />
      ))}
    </div>
  );
}

// Use the same lattice for the working field, with no extra parallax.
// A hidden interaction root keeps ordinary clicks from creating ripples.
function Activity({
  camera,
  targets,
  results,
}: {
  camera: View;
  targets: string;
  results: boolean;
}) {
  const [controller] = useState(createSurfaceFieldController);
  const root = useRef<HTMLDivElement>(null),
    silent = useRef<HTMLSpanElement>(null);
  const [ripple, setRipple] = useState<{
    x: number;
    y: number;
    at: number;
  } | null>(null);
  const [breathe, setBreathe] = useState(true);
  const { pitch } = grid(camera);
  const viewport = {
    x: camera.x - pitch / 2,
    y: camera.y - pitch / 2,
    zoom: 1,
  };
  useEffect(() => {
    const timer = setTimeout(() => setBreathe(false), 4000);
    return () => clearTimeout(timer);
  }, []);
  useLayoutEffect(() => {
    if (!targets) return;
    const field = root.current!;
    const pane = field.closest(".surface")!;
    const ids = new Set(targets.split(" "));
    const boxes = () =>
      Array.from(pane.querySelectorAll<HTMLElement>("[data-id]"))
        .filter((el) => ids.has(el.dataset.id!))
        .map((el) => el.getBoundingClientRect());
    const update = () => {
      const origin = field.getBoundingClientRect();
      const links: SurfaceFieldLink[] = [];
      const reach = Math.min(
        320,
        Math.max(40, (results ? 140 : 80) * camera.zoom),
      );
      for (const rect of boxes()) {
        const left = rect.left - origin.left,
          top = rect.top - origin.top;
        const right = rect.right - origin.left,
          bottom = rect.bottom - origin.top;
        const a = { x: left, y: top },
          b = { x: right, y: bottom };
        // Two open paths preserve both corners when the field simplifies its links.
        const light = { width: 1.86 * reach, strength: 0.57 };
        links.push(
          { points: [a, { x: right, y: top }, b], ...light },
          { points: [b, { x: left, y: bottom }, a], ...light },
        );
      }
      controller.setLinks(links);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(field);
    return () => observer.disconnect();
  }, [camera.x, camera.y, camera.zoom, targets, results, controller]);
  useEffect(() => {
    if (!results) return;
    const timers = targets
      .split(" ")
      .slice(0, 3)
      .map((id, index) =>
        setTimeout(
          () => {
            const field = root.current!;
            const card = field
              .closest(".surface")
              ?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
            if (!card) return;
            const r = card.getBoundingClientRect(),
              box = field.getBoundingClientRect();
            setRipple({
              x: r.x + r.width / 2 - box.x,
              y: r.y + r.height / 2 - box.y,
              at: performance.now(),
            });
          },
          240 + index * 140,
        ),
      );
    return () => timers.forEach(clearTimeout);
  }, [results, targets]);

  return (
    <>
      <span hidden ref={silent} />
      <SurfaceField
        className="field-live"
        containerRef={root}
        interactionRoot={silent}
        controller={controller}
        worker={worker}
        gap={pitch}
        viewport={viewport}
        wander={false}
        breathe={breathe ? 0.35 : 0}
        focusRadius={0}
        cursorPush={0}
        baseOpacity={0.06}
        maxOpacity={0.41}
        tint={0.3}
        tintVar="--control-ink"
        ripple={ripple}
        ripplePush={3.5}
        rippleBoost={0.218}
        rippleGrow={0.4}
      />
    </>
  );
}
