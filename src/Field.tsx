import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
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
import { arrivalDuration, type Arrival } from "./turnProgress";
import "./field.css";

type Props = {
  theme: string;
  links?: readonly Link[];
  strand?: StrandTip;
  camera: View;
  working: readonly string[];
  arrival?: Arrival;
  selection: string;
  layout: Layout;
};
const worker = () => new FieldWorker();

export function Field({
  theme,
  camera,
  working,
  arrival,
  selection,
  layout,
  strand,
  links,
}: Props) {
  const dots = useRef<HTMLCanvasElement>(null);
  const [motion] = useState(() =>
    matchMedia("(prefers-reduced-motion: reduce)"),
  );
  // An edit can arrive in the same frame as a preference change. Read
  // the current value on that render as well as listening for changes.
  const subscribe = useCallback(
    (update: () => void) => {
      motion.addEventListener("change", update);
      return () => motion.removeEventListener("change", update);
    },
    [motion],
  );
  const reduced = useSyncExternalStore(subscribe, () => motion.matches);
  const { pitch, minor, x, y } = grid(camera);
  const active = !reduced && !!working.length && !arrival?.targets.length;
  const [mounted, setMounted] = useState(active);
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
    if (!arrival || reduced || !arrival.targets.length) return;
    const pane = dots.current!.closest(".surface")!;
    const faces = Array.from(
      pane.querySelectorAll<HTMLElement>("[data-id]"),
    ).filter((face) => arrival.targets.includes(face.dataset.id!));
    // A timeline cell has its own edge, but the dots live just outside its
    // composition. A change in a layer should never light the loose source.
    const cards = new Set(
      faces.map((face) => face.closest(".reel-face") ?? face),
    );
    field.current?.ripple(cards, arrival.at);
    const animations = faces
      .filter((face) => !face.matches(":focus-visible"))
      .map((face) => {
        const inside = face.matches(".ct-clip");
        const wave = face.animate(
          [
            { outline: "2px solid transparent", outlineOffset: "-2px" },
            {
              outline: "2.5px solid #37ac83",
              outlineOffset: inside ? "-3px" : "2px",
              offset: 0.22,
            },
            {
              outline: "2px solid #37ac83bf",
              outlineOffset: inside ? "-2px" : "4px",
              offset: 0.55,
            },
            {
              outline: "1px solid transparent",
              outlineOffset: inside ? "-1px" : "14px",
            },
          ],
          { duration: arrivalDuration, id: "saved-edit" },
        );
        wave.currentTime = Math.max(0, performance.now() - arrival.at);
        return wave;
      });
    return () => {
      field.current?.ripple(new Set(), 0);
      animations.forEach((a) => a.cancel());
    };
  }, [arrival, reduced, active, pitch, minor, strand]);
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
    <div
      className={"field" + (mounted && active ? " lit" : "")}
      data-arriving={!reduced && arrival?.targets.length ? "" : undefined}
      aria-hidden
    >
      <canvas
        ref={dots}
        className="field-dots"
        style={{ transform: `translate3d(${x}px, ${y}px, 0)` }}
      />
      {mounted && <Activity camera={camera} targets={working.join(" ")} />}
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
function Activity({ camera, targets }: { camera: View; targets: string }) {
  const [controller] = useState(createSurfaceFieldController);
  const root = useRef<HTMLDivElement>(null),
    silent = useRef<HTMLSpanElement>(null);
  const { pitch } = grid(camera);
  const viewport = {
    x: camera.x - pitch / 2,
    y: camera.y - pitch / 2,
    zoom: 1,
  };
  useLayoutEffect(() => {
    if (!targets) {
      controller.setLinks(null);
      return;
    }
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
      const reach = Math.min(320, Math.max(40, 80 * camera.zoom));
      for (const rect of boxes()) {
        const left = rect.left - origin.left,
          top = rect.top - origin.top;
        const right = rect.right - origin.left,
          bottom = rect.bottom - origin.top;
        const a = { x: left, y: top },
          b = { x: right, y: bottom };
        // Two open paths preserve both corners when the field simplifies its links.
        const light: SurfaceFieldLink = {
          width: 1.86 * reach,
          strength: 0.57,
          motion: "still",
        };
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
  }, [camera.x, camera.y, camera.zoom, targets, controller]);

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
        // Animating the whole grid competes with the opening panel in WebKit.
        breathe={0}
        focusRadius={0}
        cursorPush={0}
        baseOpacity={0.06}
        maxOpacity={0.41}
        tint={0.3}
        tintVar="--control-ink"
        ripplePush={3.5}
        rippleBoost={0.218}
        rippleGrow={0.4}
      />
    </>
  );
}
