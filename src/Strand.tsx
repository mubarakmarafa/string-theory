import { useEffect, useRef } from "react";
import { Rive, RuntimeLoader, Fit, Layout } from "@rive-app/canvas";
import wasm from "@rive-app/canvas/rive.wasm?url";
import { slots, knots } from "./budget.mjs";
import { type Mark, type Point, type Phase, hit, sample } from "./model";
import { createShimmer } from "./shimmer";
import { voiceWave } from "./voiceWave";
import { variant } from "./orb";
import type { Rect } from "./align";
import type { Tuning } from "./Tuning";
import { coil, track, Traveller, tail } from "./thread";

RuntimeLoader.setWasmUrl(wasm);
type Props = {
  phase: Phase;
  tune: Tuning;
  picked: string[];
  marquee?: Rect;
  annotating: boolean;
  strandTip: { current: (Point & { energy: number }) | null };
  marks: Mark[];
  live: { current: Mark | null };
  pointer: { current: Point | null };
  level: { readonly current: number };
  reply: { readonly current: number };
  speaking: { readonly current: boolean };
  areas: { current: Map<string, DOMRect> };
};
const pi = Math.PI;
// Input is sampled independently of the animated spine. A moving tip can never
// change a snap or the geometry sent to the agent.
export function Strand(props: Props) {
  const shine = useRef<HTMLCanvasElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    const el = canvas.current!;
    let raf = 0,
      last = 0,
      prev: Phase = "idle",
      since = 0;
    let dirty = true;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const light = createShimmer(shine.current!);
    const resize = () => {
      rive.resizeDrawingSurfaceToCanvas(Math.min(2, devicePixelRatio));
      dirty = true;
    };
    const rive = new Rive({
      src: "/strand.riv",
      canvas: el,
      autoplay: true,
      stateMachine: "Draw",
      autoBind: true,
      layout: new Layout({ fit: Fit.Fill }),
      onLoad() {
        resize();
        const vm = rive.viewModelInstance!;
        const bind = (key: string) => vm.number(key)!;
        const paths = Array.from({ length: slots }, (_, i) => ({
          alpha: bind("alpha" + i),
          width: bind("width" + i),
          points: Array.from({ length: knots }, (_, k) => [
            bind("x" + i + "_" + k),
            bind("y" + i + "_" + k),
          ]),
        }));
        el.dataset.engine = "rive";

        const frozen: (Mark | undefined)[] = [];
        const strand = new Traveller();
        let button: Element | null = null;
        let disc: DOMRect | undefined;
        let lift = 0;
        let route: ReturnType<typeof track> | undefined;
        let box: ReturnType<typeof track> | undefined,
          lastBox: Rect | undefined;
        let routeKey = "",
          routeBoxes: Map<string, DOMRect> | undefined;
        let lastControls = "",
          lastPicked = "",
          seconds = 0;

        function tick(t: number) {
          raf = requestAnimationFrame(tick);
          const state = latest.current;
          const { phase, marks, pointer, live, areas } = state;
          const boxes = areas.current;
          if (state.marquee !== lastBox) {
            dirty = true;
            lastBox = state.marquee;
            const r = lastBox;
            box = r
              ? track(
                  new DOMRect(
                    r.x,
                    r.y,
                    Math.max(1, r.width),
                    Math.max(1, r.height),
                  ),
                  [],
                  [],
                  0,
                  9,
                  "marquee",
                  true,
                )
              : undefined;
            el.toggleAttribute("data-marquee", !!box);
          }
          const { orb, string } = state.tune;
          const picked = state.picked.join(" ");
          const controls = [
            orb.diameter,
            orb.shape,
            orb.speed,
            string.stroke,
            string.rounding,
            string.gap,
          ].join(":");
          if (
            controls !== lastControls ||
            picked !== lastPicked ||
            (picked && boxes !== routeBoxes)
          ) {
            dirty = true;
            lastPicked = picked;
            lastControls = controls;
          }
          if (prev !== phase) {
            since = t;
            prev = phase;
            dirty = true;
          }
          const age = t - since;
          const dt = Math.min(48, t - last);
          if (
            !dirty &&
            phase === "idle" &&
            !strand.returning &&
            (reduced || (!picked && t - last < 33))
          )
            return;
          last = t;
          if (!reduced) seconds += (dt * orb.speed) / 1000;
          if (dirty) {
            frozen.length = 0;
            if (phase === "idle") {
              button = document.querySelector(".pull");
              disc = button?.querySelector(".ball")?.getBoundingClientRect();
              lift = 0;
            }
          }

          dirty = false;
          const sx = 1200 / innerWidth,
            sy = 800 / innerHeight;
          const paint = (
            i: number,
            pts: Point[],
            alpha: number,
            width: number,
          ) => {
            const path = paths[i];
            path.alpha.value = alpha;
            path.width.value = width * string.stroke * Math.sqrt(sx * sy);
            pts.forEach((p, j) => {
              const [x, y] = path.points[j];
              x.value = p.x * sx;
              y.value = p.y * sy;
            });
          };
          let used = 0;
          const busy = phase === "working",
            review = phase === "review";
          const fade =
            phase === "done" ? Math.min(1, Math.max(0, (age - 1200) / 680)) : 0;
          const energy = reduced
            ? 0
            : Math.max(
                state.level.current,
                state.reply.current * 0.78,
                state.speaking.current ? 0.14 : 0,
              );
          const stroke = live.current;
          const drawing = stroke && stroke.points.length > 1;
          const p = pointer.current;

          // Only the annotation tool leaves freehand ink.
          const preview = drawing && state.annotating ? stroke : null;
          for (const mark of [...marks, preview]) {
            if (!mark || phase === "idle" || used >= slots - 1) continue;
            if (["point", "hover", "link", "group"].includes(mark.kind))
              continue;
            const fixed = phase === "plan" && mark !== stroke;
            if (fixed && frozen[used] === mark) {
              used++;
              continue;
            }
            frozen[used] = fixed ? mark : undefined;
            const ps = mark.points;
            const points = sample(ps, knots).map((p, j) => {
              if (reduced) return p;
              const k = j / (knots - 1);
              const wave = busy ? Math.sin(t * 0.012 - 13 * k) * 3 : 0;
              const drop = review ? Math.min(age / 420, 1) * 6 : fade * 34;
              return { x: p.x, y: p.y + Math.sin(k * pi) * (wave + drop) };
            });
            paint(
              used++,
              mark === stroke
                ? voiceWave(points, t, energy * string.wave)
                : points,
              (1 - fade) * 0.92,
              2.35,
            );
          }

          // Keep the same path slot for the disc, pickup, cursor and card rims.
          const lastMark = marks.at(-1);
          const target =
            lastMark &&
            ["point", "hover", "link", "group"].includes(lastMark.kind)
              ? lastMark
              : undefined;
          const over = p && hit(p, boxes, 18);
          const orbit =
            target &&
            !drawing &&
            (phase !== "plan" || over === target.to || over === target.from);
          const id =
            orbit &&
            (phase === "plan" && over === target.from
              ? target.from
              : target.to);
          const ids =
            box || state.annotating
              ? []
              : phase === "idle"
                ? state.picked
                : !drawing && target?.kind === "group"
                  ? target.through
                  : id
                    ? [id]
                    : [];
          const key = ids.join(" ");
          const wrap =
            phase === "idle" ||
            target?.kind === "group" ||
            target?.kind === "point";
          const geometry =
            key + ":" + string.gap + ":" + string.rounding + ":" + wrap;
          if (routeKey !== geometry || boxes !== routeBoxes) {
            routeKey = geometry;
            routeBoxes = boxes;
            const faces = ids
              .map((k) => boxes.get(k))
              .filter((r): r is DOMRect => !!r);
            const avoid = Array.from(boxes)
              .filter(([id]) => !ids.includes(id))
              .map(([, r]) => r);
            route = faces.length
              ? track(
                  faces[0],
                  faces.slice(1),
                  avoid,
                  string.gap,
                  string.rounding,
                  key,
                  wrap,
                )
              : undefined;
            if (route) el.dataset.orbit = key;
            else delete el.dataset.orbit;
          }
          let path: Point[] = [];
          if (box) {
            path = strand.enclose(box);
          } else if (phase === "idle" && disc && !route) {
            const center = {
              x: disc.x + disc.width / 2,
              y: disc.y + disc.height / 2,
            };
            const raised = button?.matches(":hover, :focus-visible") ? 1 : 0;
            if (!reduced) lift += (raised - lift) * (1 - Math.exp(-dt / 100));
            const radius = disc.width * 0.335;
            path =
              orb.shape === "coil"
                ? coil(center, radius, seconds, lift)
                : variant(orb.shape, center, radius, seconds, lift);
            if (reduced) strand.rest(path);
            else path = strand.home(t, path);
          } else if (drawing && state.annotating) {
            strand.follow(stroke.points.at(-1)!);
          } else if (route || p) {
            if (reduced) {
              path = route?.wrap
                ? route.section(0, route.length)
                : route
                  ? Array.from({ length: knots }, (_, i) =>
                      route!.at((route!.length * i) / (knots - 1)),
                    )
                  : coil(p!, 9, 0);
            } else {
              path = strand.step(
                t,
                dt,
                p ?? strand.path.at(-1) ?? route!.at(0),
                route,
                energy * string.wave,
                string.pace,
                string.tail,
              );
            }
          }
          if (strand.returning !== el.hasAttribute("data-returning"))
            el.toggleAttribute("data-returning", strand.returning);
          const tip = slots - 1;
          if (path.length) {
            const atRest =
              phase === "idle" && !strand.returning && !route && !box;
            // Long wraps share a few adjacent Rive slots to keep tight turns
            // intact. Each slot ends exactly where the next one begins.
            const extent = box?.length ?? (route?.wrap ? route.length : 0);
            const pieces = Math.min(
              tip - used + 1,
              Math.max(1, Math.ceil(extent / 720)),
            );
            // Duplicate the ends of each open section so Rive's vertex
            // rounding can't turn toward the opposite end at a seam.
            const stride = pieces > 1 ? knots - 3 : knots - 1;
            const pts = voiceWave(
              atRest ? path : sample(path, pieces * stride + 1),
              t,
              energy * string.wave * (atRest ? 0.15 : 1),
            );
            if (!reduced && busy) {
              pts.forEach((p, i) => {
                p.y += Math.sin(t * 0.018 + i * 0.34) * 1.65;
              });
            }
            state.strandTip.current = atRest
              ? null
              : { ...pts.at(-1)!, energy };
            light.draw(
              atRest && !energy
                ? []
                : pieces > 1
                  ? sample(tail(pts, 280), knots)
                  : pts,
              t,
              energy,
            );
            const width = atRest
              ? 2.25 + lift * 0.4
              : busy
                ? 3.3
                : box || route?.wrap
                  ? 2.15
                  : 2.65;
            for (let i = 0; i < pieces; i++) {
              const slot = i === pieces - 1 ? tip : used++;
              frozen[slot] = undefined;
              const part =
                pieces === 1
                  ? pts
                  : [
                      pts[i * stride],
                      ...pts.slice(i * stride, (i + 1) * stride + 1),
                      pts[(i + 1) * stride],
                    ];
              paint(slot, part, 1, width);
            }
          } else {
            state.strandTip.current = null;
            light.draw([], t, 0);
            if (paths[tip].alpha.value) paths[tip].alpha.value = 0;
          }
          for (let i = used; i < tip; i++) {
            frozen[i] = undefined;
            if (paths[i].alpha.value !== 0) paths[i].alpha.value = 0;
          }
        }
        tick(performance.now());
        window.addEventListener("resize", resize);
      },
    });
    return () => {
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(raf);
      light.dispose();
      rive.cleanup();
    };
  }, []);
  return (
    <>
      <canvas aria-hidden ref={shine} className="shimmer" hidden />
      <canvas aria-hidden ref={canvas} className={"strand " + props.phase} />
    </>
  );
}
