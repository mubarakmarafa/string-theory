import { useEffect, useRef } from "react";
import { Rive, RuntimeLoader, Fit, Layout } from "@rive-app/canvas";
import wasm from "@rive-app/canvas/rive.wasm?url";
import { slots, knots } from "./budget.mjs";
import { type Mark, type Point, type Phase, hit, sample } from "./model";
import { createShimmer } from "./shimmer";
import { arrivalDuration, type Arrival } from "./turnProgress";
import { strandInk } from "./strandInk";
import { arrowCenterOffset, CanvasPointer } from "./CanvasPointer";
import { voiceWave } from "./voiceWave";
import { variant } from "./orb";
import { drawerRim } from "./drawerRim";
import { StrandReach } from "./strandReach";
import type { Tuning } from "./Tuning";
import { Magnet, rubberWidth } from "./magnet";
import { coil, stillOrbit, track, Traveller, tail } from "./thread";
import "./strand.css";

RuntimeLoader.setWasmUrl(wasm);
type Props = {
  phase: Phase;
  arrival?: Arrival;
  executing: boolean;
  taskTargets?: string[];
  retained?: string[];
  sidebar: boolean;
  history: boolean;
  pen: { readonly current: Point | null };
  drawer: { readonly current: HTMLButtonElement | null };
  boundary: { readonly current: Element | true | null };
  tune: Tuning;
  pointing: boolean;
  writtenPick?: Mark;
  pointerPaused: boolean;
  cursor: { current: Point | null };
  shift: { current: boolean };
  arranging: boolean;
  strandTip: { current: (Point & { energy: number }) | null };
  marks: Mark[];
  live: { current: Mark | null };
  pointer: { current: Point | null };
  level: { readonly current: number };
  reply: { readonly current: number };
  speaking: { readonly current: boolean };
  areas: { current: Map<string, DOMRect> };
};
// A grouped result includes the labels and open tracks that travelled
// with each card. Keep pointing and individual edits on their original
// faces so a caption never becomes an extra hit target.
function resultBoxes(
  surface: HTMLElement,
  ids: string[],
  boxes: Map<string, DOMRect>,
) {
  if (ids.length < 2) return boxes;
  const bounds = new Map(boxes);
  for (const tile of surface.querySelectorAll<HTMLElement>(
    ".tile[data-card]",
  )) {
    const id = tile.dataset.card!;
    if (ids.includes(id)) bounds.set(id, tile.getBoundingClientRect());
  }
  return bounds;
}

function restingRim(
  ids: string[],
  boxes: Map<string, DOMRect>,
  string: Tuning["string"],
) {
  const faces = ids.map((id) => boxes.get(id)).filter((r): r is DOMRect => !!r);
  if (!faces.length) return "";
  const avoid = Array.from(boxes)
    .filter(([id]) => !ids.includes(id))
    .map(([, r]) => r);
  const rim = track(
    faces[0],
    faces.slice(1),
    avoid,
    string.gap,
    string.rounding,
    "",
    true,
    string.tautness,
    string.opening,
  );
  return (
    "M" +
    rim
      .section(0, rim.length - rim.opening)
      .map(({ x, y }) => x.toFixed(1) + "," + y.toFixed(1))
      .join(" ")
  );
}

const pi = Math.PI;
// Input is sampled independently of the animated spine. A moving tip can never
// change a snap or the geometry sent to the agent.
export function Strand(props: Props) {
  const trace = useRef<SVGPathElement>(null);
  const shine = useRef<HTMLCanvasElement>(null);
  const masks = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    const el = canvas.current!;
    const ink = strandInk(el, masks.current!);
    const reference = drawerRim();
    let raf = 0,
      last = 0,
      prev: Phase = "idle",
      since = 0;
    let dirty = true;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = motion.matches;
    let light = createShimmer(shine.current!);
    const changeMotion = () => {
      reduced = motion.matches;
      light.dispose();
      light = createShimmer(shine.current!);
      dirty = true;
    };
    motion.addEventListener("change", changeMotion);
    // The opening changes size independently of the viewport. Follow it
    // through a reply or a reversal without measuring the layout at rest.
    const dock = el.closest("main")!.querySelector<HTMLElement>(".dock")!;
    const sheet = el.closest("main")!.querySelector<HTMLElement>(".surface")!;
    let pane = sheet.getBoundingClientRect();
    let measureOpening = true;
    // The shelf can slide underneath the last Rive frame between paints.
    // Register the resting ink with its button on those intervening frames.
    // This translation never applies to a travelling or picked-up strand.
    let prepared: DOMRect | undefined;
    let painted: DOMRect | undefined;
    function registerOpening() {
      const target =
        painted && dock.querySelector(".pull")?.getBoundingClientRect();
      if (!painted || !target) {
        el.style.removeProperty("translate");
        return;
      }
      const dx = target.x + (target.width - painted.width) / 2 - painted.x;
      const dy = target.y + (target.height - painted.height) / 2 - painted.y;
      el.style.translate =
        Math.abs(dx) + Math.abs(dy) > 0.1 ? dx + "px " + dy + "px" : "";
    }
    const opening = new ResizeObserver(() => {
      measureOpening = true;
      if (painted) registerOpening();
    });
    opening.observe(dock);
    opening.observe(sheet);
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
      onAdvance() {
        ink.advance();
        if (painted !== prepared) {
          painted = prepared;
          registerOpening();
        }
      },
      onLoad() {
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
        const reach = new StrandReach();
        const magnet = new Magnet();
        let strain = 0;
        let outline: Point[] | undefined;
        let members: string[] = [];
        let entered = "",
          hovering = "",
          changedAt = 0;
        let button: Element | null = null;
        let disc: DOMRect | undefined;
        let bounds = dock.getBoundingClientRect();
        let lift = 0,
          docked = 1;
        let route: ReturnType<typeof track> | undefined;
        let routeKey = "",
          routeBoxes: Map<string, DOMRect> | undefined;
        let imprintKey = "",
          imprintControls = "",
          imprintBoxes: Map<string, DOMRect> | undefined;
        let lastControls = "",
          seconds = 0;

        function tick(t: number) {
          raf = requestAnimationFrame(tick);
          const state = latest.current;
          const { phase, marks, pointer, live, areas } = state;
          const boxes = areas.current;
          const { orb, string } = state.tune;
          const controls = [
            state.sidebar,
            state.history,
            dock.dataset.state,
            orb.diameter,
            orb.shape,
            orb.speed,
            string.stroke,
            string.orbitRadius,
            string.tail,
            string.ink,
            string.sampleSize,
            string.rounding,
            string.gap,
            string.tautness,
            string.opening,
          ].join(":");
          // A new direction can borrow the live strand before Keep.
          // Leave a still impression on the actual result, using the same
          // contour and the same camera as the strand on the board.
          const imprint = trace.current;
          if (imprint) {
            const retained = state.retained;
            const traceKey = retained?.join(" ") ?? "";
            if (
              traceKey !== imprintKey ||
              boxes !== imprintBoxes ||
              controls !== imprintControls
            ) {
              imprintKey = traceKey;
              imprintBoxes = boxes;
              imprintControls = controls;
              const outline = retained?.length
                ? restingRim(
                    retained,
                    resultBoxes(sheet, retained, boxes),
                    string,
                  )
                : "";
              if (outline) imprint.setAttribute("d", outline);
              else imprint.removeAttribute("d");
            }
          }
          if (controls !== lastControls) {
            dirty = true;
            lastControls = controls;
          }
          if (measureOpening || dirty) {
            bounds = dock.getBoundingClientRect();
            pane = sheet.getBoundingClientRect();
            measureOpening = false;
            if (phase === "idle") dirty = true;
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
            !state.pen.current &&
            phase === "idle" &&
            !strand.returning &&
            (reduced || t - last < 33)
          )
            return;
          last = t;
          // On return the incoming end draws the whole microphone. Only
          // start its idle loop once that end has reached the other arm.
          if (
            orb.shape === "mic" &&
            (phase !== "idle" || strand.returning || reduced || !orb.speed)
          )
            seconds = 0;
          else if (!reduced) seconds += (dt * orb.speed) / 1000;
          if (dirty) {
            frozen.length = 0;
            if (phase === "idle") {
              button = dock.querySelector(".pull");
              disc = (
                button ?? dock.querySelector(".dock-center")
              )?.getBoundingClientRect();
              if (!button) lift = 0;
            }
          }

          dirty = false;
          const completed = phase === "done" && !!state.taskTargets?.length;
          ink.begin(!completed && string.ink === "value", string.sampleSize);
          const sx = 1200 / innerWidth,
            sy = 800 / innerHeight;
          const paint = (
            i: number,
            pts: Point[],
            alpha: number,
            width: number,
          ) => {
            const path = paths[i];
            if (alpha > 0) ink.include(pts);
            path.alpha.value = alpha;
            path.width.value = width * string.stroke * Math.sqrt(sx * sy);
            pts.forEach((p, j) => {
              const [x, y] = path.points[j];
              x.value = p.x * sx;
              y.value = p.y * sy;
            });
          };
          let used = 0;
          light.signal(
            reduced || phase === "idle"
              ? null
              : dock.querySelector<HTMLCanvasElement>(".turn-glow"),
            t,
          );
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
          const pointerPoint = pointer.current;
          // Borrow the strand for this row without changing any marks.
          // The original selection takes it back on re-entry to the board.
          const row = state.drawer.current;
          const pointingAtRow =
            (state.sidebar || row?.matches(".turn-pick")) &&
            phase === "plan" &&
            !stroke &&
            !state.pen.current &&
            row?.isConnected &&
            !row.disabled;
          const rim = reference(
            pointingAtRow ? row : null,
            t,
            state.tune.hover.delay,
            string.gap,
          );
          const inPanel =
            pointingAtRow ||
            (state.sidebar &&
              phase === "plan" &&
              !!pointerPoint &&
              (pointerPoint.x < pane.left || pointerPoint.x > pane.right));

          // Only the annotation tool leaves freehand ink.
          const preview = drawing ? stroke : null;
          for (const mark of [...marks, preview]) {
            if (!mark || phase === "idle" || used >= slots - 1) continue;
            if (
              ["point", "hover", "group"].includes(mark.kind) ||
              (mark.kind === "link" && mark.shape !== "arrow")
            )
              continue;
            const fixed = phase === "plan" && mark !== stroke;
            if (fixed && frozen[used] === mark) {
              ink.include(mark.points);
              used++;
              continue;
            }
            frozen[used] = fixed ? mark : undefined;
            // A rounded Rive vertex shortens a long stroke at either end.
            // Repeat the endpoints after the wave to pin both to the pen.
            const points = sample(mark.points, knots - 2).map((p, j) => {
              if (reduced) return p;
              const k = j / (knots - 3);
              const wave = busy ? Math.sin(t * 0.01 - 13 * k) * 1.6 : 0;
              const drop = review ? Math.min(age / 420, 1) * 6 : fade * 34;
              return { x: p.x, y: p.y + Math.sin(k * pi) * (wave + drop) };
            });
            const line =
              mark === stroke
                ? voiceWave(points, t, energy * string.wave)
                : points;
            paint(used++, [line[0], ...line, line.at(-1)!], 1 - fade, 2.35);
          }

          // Keep the same path slot for the disc, pickup, cursor and card rims.
          // A hover can guide a loose end, but can never add to a selection.
          const target = state.writtenPick ?? marks.at(-1);
          // Follow the actual outcome. The selection can be larger than
          // the change, or the tool can have made an entirely new card.
          const work = state.taskTargets?.filter((id) => boxes.has(id));
          const chosen = work?.length
            ? work
            : phase !== "idle" &&
                !inPanel &&
                !state.pointing &&
                (target?.kind === "group" || target?.kind === "point")
              ? target.through
              : [];
          const cursor =
            state.arranging || inPanel ? null : state.cursor.current;
          const over = cursor
            ? (hit(cursor, boxes, 0, !chosen.length) ?? "")
            : "";
          const free =
            phase === "plan" && !inPanel && !drawing && !chosen.length;
          const loose =
            phase === "plan" &&
            !chosen.length &&
            !rim &&
            !stroke &&
            !state.pen.current;
          const blocked = loose && !pointingAtRow && state.boundary.current;
          const waiting = !!blocked;
          if (waiting !== el.hasAttribute("data-waiting"))
            el.toggleAttribute("data-waiting", waiting);
          // Snaps and ink always use the original hand position. Only the
          // travelling line waits at the edge of controls or the window.
          let p = pointerPoint;
          if (p && loose) {
            const reachArea = state.sidebar
              ? {
                  left: state.history ? pane.left : 0,
                  top: pane.top,
                  right: state.history ? innerWidth : pane.right,
                  bottom: pane.bottom,
                }
              : pane;
            const avoid = !blocked
              ? undefined
              : blocked === true
                ? true
                : blocked === dock
                  ? bounds
                  : blocked.getBoundingClientRect();
            const margin =
              Math.max(string.orbitRadius, string.follow.swirlSize * 1.25) + 8;
            // Follow the body of the arrow so a turn clears its back edge.
            // Pointer hits, pen strokes and the native cursor keep their tip.
            const center =
              state.tune.surface.systemCursor || state.pointerPaused || waiting
                ? p
                : { x: p.x + arrowCenterOffset, y: p.y + arrowCenterOffset };
            p = reach.step(center, dt, reachArea, margin, avoid, reduced);
          } else reach.reset();
          const { hover, magnet: pull } = state.tune;
          if (!free || waiting) {
            entered = hovering = "";
          } else {
            if (entered !== over) {
              entered = over;
              changedAt = t;
            }
            if (t - changedAt >= (over ? hover.delay : hover.release))
              hovering = over;
          }
          const anchored = chosen.length > 0 && !drawing;
          const attract = anchored && phase === "plan";
          const candidate =
            attract && over && !chosen.includes(over) ? over : "";
          const extending = state.shift.current || !!state.writtenPick;
          const previewId = extending && !reduced ? candidate : "";
          if ((el.dataset.preview ?? "") !== previewId) {
            if (previewId) el.dataset.preview = previewId;
            else delete el.dataset.preview;
          }
          const destination =
            phase !== "plan" &&
            (target?.kind === "hover" || target?.kind === "link")
              ? target.to
              : undefined;
          const ids = anchored
            ? chosen
            : hovering
              ? [hovering]
              : destination
                ? [destination]
                : [];
          // The hand may already be on another card while the previous edit
          // lands. Never transfer its green glint to an unrelated subject.
          const { arrival } = state;
          const freeEnd = !rim && !drawing && !ids.length && !over;
          const onResult =
            arrival &&
            ids.length &&
            ids.every((id) => arrival.targets.includes(id));
          const elapsed = arrival
            ? Math.max(0, (t - arrival.at) / arrivalDuration)
            : 1;
          const cue =
            elapsed < 1 && (freeEnd || onResult)
              ? Math.sin(Math.pow(elapsed, 0.65) * pi) *
                (onResult ? 0.75 : 0.86)
              : state.executing && (freeEnd || busy)
                ? -0.32
                : 0;
          const key = rim?.key ?? ids.join(" ");
          const hint = rim && !rim.picked ? key : hovering;
          const wrap =
            !!rim || anchored || !!hovering || (review && !!destination);
          const geometry = [
            key,
            completed,
            rim?.rect.x ?? (hovering ? boxes.get(hovering)?.x : ""),
            rim?.rect.y ?? (hovering ? boxes.get(hovering)?.y : ""),
            rim?.rect.width,
            rim?.rect.height,
            rim?.gap,
            string.gap,
            string.rounding,
            string.tautness,
            string.opening,
            wrap,
          ].join(":");
          if ((el.dataset.hover ?? "") !== hint) {
            if (hint) el.dataset.hover = hint;
            else delete el.dataset.hover;
          }
          if (routeKey !== geometry || boxes !== routeBoxes) {
            routeKey = geometry;
            routeBoxes = boxes;
            const bounds = completed ? resultBoxes(sheet, ids, boxes) : boxes;
            const faces = rim
              ? [rim.rect]
              : ids.map((k) => bounds.get(k)).filter((r): r is DOMRect => !!r);
            const avoid = rim
              ? []
              : Array.from(boxes)
                  .filter(([id]) => !ids.includes(id))
                  .map(([, r]) => r);
            route = faces.length
              ? track(
                  faces[0],
                  faces.slice(1),
                  avoid,
                  rim?.gap ?? string.gap,
                  rim ? Math.min(rim.radius, string.rounding) : string.rounding,
                  key,
                  wrap,
                  string.tautness,
                  rim ? Math.min(22, string.opening) : string.opening,
                )
              : undefined;
          }
          const orbit = route && !hint ? key : "";
          if (
            outline &&
            attract &&
            route &&
            route.key !== members.join(" ") &&
            chosen.some((id) => members.includes(id))
          ) {
            const changed =
              chosen.find((id) => !members.includes(id)) ??
              members.find((id) => !chosen.includes(id));
            const card = changed && boxes.get(changed);
            if (card)
              strand.reshape(
                outline,
                route,
                { x: card.x + card.width / 2, y: card.y + card.height / 2 },
                state.tune.wrapping,
                t,
              );
          }
          if (!attract && outline) magnet.reset();
          members = attract ? chosen : [];
          outline = undefined;
          if ((el.dataset.orbit ?? "") !== orbit) {
            if (orbit) el.dataset.orbit = orbit;
            else delete el.dataset.orbit;
          }
          const coverage = hint ? hover.coverage : 1;
          let path: Point[] = [];
          // Once a change lands, let the reply finish in ink while Rive
          // stays on the result, even during a long handwritten answer.
          const nib = completed ? null : state.pen.current;
          if (nib) {
            // The pen draws the stroke itself. Keep the traveller at its
            // moving endpoint so pickup and return share the same line.
            strand.follow(nib);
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
            // A selection belongs to its board. During navigation, the
            // destination starts with the string already at the dock.
            if (
              reduced ||
              document.documentElement.dataset.travel ||
              document.documentElement.dataset.drawer
            )
              strand.rest(path);
            else
              path = strand.home(
                t,
                path,
                orb.shape === "mic" ? 440 : undefined,
              );
          } else if (drawing) {
            strand.follow(stroke.points.at(-1)!);
          } else if (route || p) {
            if (reduced) {
              path = route?.wrap
                ? route.section(0, (route.length - route.opening) * coverage)
                : route
                  ? Array.from({ length: knots }, (_, i) =>
                      route!.at((route!.length * i) / (knots - 1)),
                    )
                  : stillOrbit(p!, string.orbitRadius, string.tail);
            } else {
              path = strand.step(
                t,
                dt,
                p ?? strand.path.at(-1) ?? route!.at(0),
                route,
                energy * string.wave,
                string,
                coverage,
                waiting,
              );
            }
          }
          if (reduced && strand.returning) strand.rest(path);
          if (strand.returning !== el.hasAttribute("data-returning"))
            el.toggleAttribute("data-returning", strand.returning);
          const tip = slots - 1;
          const atRest = phase === "idle" && !strand.returning && !route;
          if (path.length) {
            // Long wraps share a few adjacent Rive slots to keep tight turns
            // intact. Each slot ends exactly where the next one begins.
            const extent = route?.wrap ? route.length : 0;
            const pieces = Math.min(
              tip - used + 1,
              Math.max(1, Math.ceil(extent / 720)),
            );
            // Duplicate the ends of each open section so Rive's vertex
            // rounding can't turn toward the opposite end at a seam.
            const stride = pieces > 1 ? knots - 3 : knots - 1;
            const spine = atRest ? path : sample(path, pieces * stride + 1);
            const bent =
              attract && !reduced && route && strand.onRim
                ? magnet.bend(
                    spine,
                    route,
                    cursor,
                    boxes.get(candidate),
                    !!previewId,
                    dt,
                    state.writtenPick && !state.shift.current && candidate
                      ? { ...pull, stretch: pull.stretch * 0.4 }
                      : pull,
                  )
                : spine;
            if (attract && !reduced && route && strand.onRim) {
              outline = bent;
            }
            const tension =
              attract && strand.onRim && !reduced ? magnet.strain : 0;
            strain = strand.drawingEnds
              ? strain * Math.exp(-dt / 105)
              : tension;
            const pts = voiceWave(
              bent,
              t,
              energy * string.wave * (atRest ? 0.15 : 1),
            );
            if (!reduced && busy) {
              pts.forEach((p, i) => {
                p.y += Math.sin(t * 0.009 + i * 0.23) * 0.95;
              });
            }
            state.strandTip.current = atRest
              ? null
              : { ...pts.at(-1)!, energy };
            light.draw(
              reduced || (atRest && !energy && !cue)
                ? []
                : pieces > 1
                  ? sample(tail(pts, 280), knots)
                  : pts,
              t,
              energy,
              cue,
            );
            let width = atRest
              ? 2.25 + lift * 0.4
              : busy || completed
                ? 2.05
                : route?.wrap
                  ? 2.15 * rubberWidth(strain, pull.thinning)
                  : 2.65 *
                    (!reduced && phase === "plan" && !route
                      ? strand.looseWidth
                      : 1);
            if (orb.shape === "mic" && disc) {
              // The small microphone needs a finer line. Let it thicken
              // during pickup and slim down as it reaches the button again.
              const tip = path.at(-1)!;
              const home =
                phase === "idle" &&
                tip.x >= disc.left &&
                tip.x <= disc.right &&
                tip.y >= disc.top &&
                tip.y <= disc.bottom;
              const blend = reduced ? 1 : 1 - Math.exp(-dt / 68);
              docked += (Number(home) - docked) * blend;
              const fine = Math.min(1.65, disc.width / 33) + lift * 0.1;
              width += (fine - width) * docked;
            }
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
            state.strandTip.current = nib ? { ...nib, energy } : null;
            light.draw([], t, 0);
            if (paths[tip].alpha.value) paths[tip].alpha.value = 0;
          }
          for (let i = used; i < tip; i++) {
            frozen[i] = undefined;
            if (paths[i].alpha.value !== 0) paths[i].alpha.value = 0;
          }
          prepared = atRest ? disc : undefined;
          ink.finish(atRest);
        }
        // Resizing starts Rive's render loop. Queue the spine first so
        // each paint sees this frame's bend, especially on a reversal.
        tick(performance.now());
        resize();
        window.addEventListener("resize", resize);
      },
    });
    return () => {
      reference(null, 0, 0, 0);
      window.removeEventListener("resize", resize);
      motion.removeEventListener("change", changeMotion);
      opening.disconnect();
      cancelAnimationFrame(raf);
      light.dispose();
      rive.cleanup();
    };
  }, []);
  return (
    <>
      <div aria-hidden className="shimmer-frame">
        <canvas ref={shine} className="shimmer" hidden />
      </div>
      <div
        aria-hidden
        className={"ink-masks " + props.phase}
        ref={masks}
        hidden
      >
        <canvas className="ink-sample" hidden />
        <canvas className="ink-luma" />
        <canvas className="ink-burn" />
        <canvas className="ink-dodge" />
      </div>
      <svg className="turn-trace" aria-hidden>
        <path ref={trace} />
      </svg>
      <CanvasPointer
        pointing={props.pointing}
        planning={props.phase === "plan"}
        paused={props.pointerPaused}
        system={props.tune.surface.systemCursor}
      >
        <canvas
          aria-hidden
          ref={canvas}
          className={"strand " + props.phase}
          data-result={
            (props.phase === "done" && !!props.taskTargets?.length) || undefined
          }
        />
      </CanvasPointer>
    </>
  );
}
