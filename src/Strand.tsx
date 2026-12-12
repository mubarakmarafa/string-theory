import { useEffect, useRef } from "react";
import { Rive, RuntimeLoader, Fit, Layout } from "@rive-app/canvas";
import wasm from "@rive-app/canvas/rive.wasm?url";
import { slots, knots } from "./budget.mjs";
import { type Mark, type Point, type Phase, mix, sample } from "./model";

RuntimeLoader.setWasmUrl(wasm);
type Props = {
  phase: Phase;
  marks: Mark[];
  live: { current: Mark | null };
  pointer: { current: Point | null };
  listening: boolean;
};
const pi = Math.PI;
// Input is sampled independently of the animated spine. A moving tip can never
// change a snap or the geometry sent to the agent.
export function Strand(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    const el = canvas.current!;
    let raf = 0,
      last = 0,
      lead: Point | undefined,
      prev: Phase = "idle",
      since = 0;
    let dirty = true;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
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
        let old: Props | undefined;
        const frozen: (Mark | undefined)[] = [];
        let reel: DOMRect | undefined;
        function tick(t: number) {
          raf = requestAnimationFrame(tick);
          const state = latest.current;
          const { phase, marks, pointer, live, listening } = state;
          if (prev !== phase) {
            since = t;
            prev = phase;
            dirty = true;
            lead = undefined;
          }
          const age = t - since;
          const dt = Math.min(48, t - last);
          last = t;
          if (!dirty && old === state && phase === "idle") return;
          if (dirty || old?.listening !== listening) {
            frozen.length = 0;
            reel = document.querySelector(".reel")?.getBoundingClientRect();
          }
          old = state;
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
          for (const mark of [...marks, live.current]) {
            if (!mark || phase === "idle" || used >= slots - 1) continue;
            const fixed =
              phase === "plan" &&
              mark !== live.current &&
              mark.voice === undefined;
            if (fixed && frozen[used] === mark) {
              used++;
              continue;
            }
            frozen[used] = fixed ? mark : undefined;
            const ps = mark.points,
              first = ps[0];
            let points = sample(ps, knots);
            if (mark.kind === "point" || mark.kind === "hover")
              points = points.map((_, i) => ({
                x: first.x + Math.cos(i * 0.106) * 10,
                y: first.y + Math.sin(i * 0.106) * 9,
              }));
            const busy = phase === "working",
              review = phase === "review",
              done = phase === "done";
            const fade = done
              ? Math.min(1, Math.max(0, (age - 1200) / 680))
              : 0;
            const tension = review ? Math.min(age / 420, 1) : 0;
            const moved = points.map((p, j) => {
              if (reduced) return p;
              const k = j / (knots - 1);
              const wave = busy
                ? Math.sin(t * 0.012 - 13 * k) * 5
                : mark.voice !== undefined
                  ? Math.sin(t * 0.007 - 38 * k) * 1.65
                  : 0;
              const drop =
                tension * (mark.kind === "link" ? 24 : 4) + fade * 34;
              return { x: p.x, y: p.y + Math.sin(k * pi) * (wave + drop) };
            });
            paint(
              used++,
              moved,
              1 - fade,
              busy ? 4 + Math.sin(t * 0.008) * 0.8 : 3.15,
            );
          }
          if (phase === "plan" && pointer.current && !live.current) {
            const p = pointer.current;
            const origin = reel
              ? { x: reel.left + reel.width / 2, y: reel.top + reel.height / 2 }
              : { x: innerWidth / 2, y: innerHeight - 65 };
            lead = mix(lead ?? origin, p, reduced ? 1 : 1 - Math.exp(-dt / 54));
            const tether = marks.length === 0;
            frozen[used] = undefined;
            const start = tether ? origin : lead;
            const curl = (listening ? 20 : 12) * (reduced ? 0 : 1);
            const pts = Array.from({ length: knots }, (_, j) => {
              const k = j / (knots - 1),
                a = k * 5 + t * 0.0035,
                u = mix(start, p, k);
              return {
                x:
                  u.x +
                  (tether
                    ? Math.sin(k * pi) *
                      ((lead!.x - p.x) * 0.35 +
                        24 * Math.sin(6 * k + (reduced ? 0 : t * 0.002)))
                    : Math.cos(a) * curl * (1 - k)),
                y:
                  u.y +
                  (tether
                    ? Math.sin(k * pi) *
                      ((lead!.y - p.y) * 0.35 +
                        26 +
                        curl * Math.cos(7 * k + t * 0.003))
                    : Math.sin(a) * curl * (1 - k)),
              };
            });
            paint(used++, pts, tether ? 0.77 : 1, tether ? 2.6 : 3);
          }
          for (let i = used; i < slots; i++) {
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
      rive.cleanup();
    };
  }, []);
  return (
    <canvas aria-hidden ref={canvas} className={"strand " + props.phase} />
  );
}
