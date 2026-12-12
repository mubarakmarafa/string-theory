import { useEffect, useRef } from "react";
import { Rive, RuntimeLoader, Fit, Layout } from "@rive-app/canvas";
import wasm from "@rive-app/canvas/rive.wasm?url";
import { slots, knots } from "./budget.mjs";
import { type Mark, type Point, type Phase, hit, sample } from "./model";
import { createShimmer } from "./shimmer";
import { voiceWave } from "./voiceWave";
import { coil, track, Traveller } from "./thread";

RuntimeLoader.setWasmUrl(wasm);
type Props = {
  phase: Phase;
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
        let start: DOMRect | undefined;

        function tick(t: number) {
          raf = requestAnimationFrame(tick);
          const state = latest.current;
          const { phase, marks, pointer, live, areas } = state;
          const boxes = areas.current;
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
            (reduced || t - last < 33)
          )
            return;
          last = t;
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
            path.width.value = width * Math.sqrt(sx * sy);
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
          const from = drawing ? hit(stroke.points[0], boxes) : undefined;
          // A drag starting on a card lets the field show the relationship.
          // A stroke starting in open space leaves freehand ink.
          const preview = drawing && !from ? stroke : null;
          for (const mark of [...marks, preview]) {
            if (!mark || phase === "idle" || used >= slots - 1) continue;
            if (["point", "hover", "link"].includes(mark.kind)) continue;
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
              mark === stroke ? voiceWave(points, t, energy) : points,
              (1 - fade) * 0.92,
              2.35,
            );
          }

          // Keep the same path slot for the disc, pickup, cursor and card rims.
          const lastMark = marks.at(-1);
          const target =
            lastMark && ["point", "hover", "link"].includes(lastMark.kind)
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
          const a = id ? boxes.get(id) : undefined;
          if (start !== a) {
            start = a;
            route = a ? track(a) : undefined;
          }
          let path: Point[] = [];
          if (phase === "idle" && disc) {
            const center = {
              x: disc.x + disc.width / 2,
              y: disc.y + disc.height / 2,
            };
            const raised = button?.matches(":hover, :focus-visible") ? 1 : 0;
            if (!reduced) lift += (raised - lift) * (1 - Math.exp(-dt / 100));
            path = coil(
              center,
              disc.width * 0.335,
              reduced ? 0 : t / 1000,
              lift,
            );
            if (reduced) strand.rest(path);
            else path = strand.home(t, path);
          } else if (drawing && !from) {
            strand.follow(stroke.points.at(-1)!);
          } else if (route || p) {
            if (reduced) {
              path = route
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
                energy,
              );
            }
          }
          if (strand.returning !== el.hasAttribute("data-returning"))
            el.toggleAttribute("data-returning", strand.returning);
          const tip = slots - 1;
          if (path.length) {
            const atRest = phase === "idle" && !strand.returning;
            const pts = atRest
              ? voiceWave(path, t, energy * 0.15)
              : voiceWave(sample(path, knots), t, energy);
            if (!reduced && busy) {
              pts.forEach((p, i) => {
                p.y += Math.sin(t * 0.018 + i * 0.34) * 1.65;
              });
            }
            state.strandTip.current = atRest
              ? null
              : { ...pts.at(-1)!, energy };
            light.draw(atRest && !energy ? [] : pts, t, energy);
            paint(tip, pts, 1, atRest ? 2.25 + lift * 0.4 : busy ? 3.3 : 2.65);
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
