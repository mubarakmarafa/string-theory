import { inspectKeys } from "./shortcuts";
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  AudioLines,
  Clapperboard,
  Layers,
  Mic,
  MusicNote,
  Plus,
  TriangleAlert,
} from "./icons";
import { type Board, type SectionKind, preciseTime } from "./model";
import { type Resolve } from "./composition";
import { type ReadInterval } from "./music";
import { type Drop } from "./sections";
import type { Landing, Offer } from "./timelineDrop";
import { canvasSource, removalLabel } from "./sectionLayout.mjs";
import { linePeaks } from "./performanceAudio";
import { trackLength } from "./tracks.mjs";
import { preparedSeconds } from "./timing.mjs";
import { Photo } from "./Photo";
import { Waveform } from "./Waveform";
import musicSamples from "./music-peaks.json";
import {
  type Axis,
  type Row,
  type Strip,
  fractionAt,
  hundredths,
  insertAt,
  rail,
  retime,
  rowGap,
  rulerHeight,
  secondsAt,
  stripRange,
  tracksFor,
} from "./trackGeometry";
import "./composition-tracks.css";

export { trackHeight, trackRects } from "./trackGeometry";

type Props = {
  closing?: boolean;
  board: Board;
  resolve?: Resolve;
  timeline: boolean;
  seconds: number;
  playing?: boolean;
  reads?: ReadInterval[];
  seek: (seconds: number, selecting?: boolean) => void;
  picked: string[];
  select: (id: string, shift: boolean) => void;
  inspect: (id: string) => void;
  reorder: (ids: string[], drop: Drop) => void;
  change: (next: Board) => void;
  notice: (text: string) => void;
  drop?: Offer;
  add?: (kind: SectionKind) => void;
  remove?: (id: string) => void;
  filmId: string;
  addressable: boolean;
  across?: {
    hit: (
      kind: SectionKind,
      x: number,
      y: number,
    ) => Landing | "shared" | undefined;
    highlight: (clip: string, destination?: Landing) => void;
    copy: (clip: string, destination: Landing) => void;
  };
};

const headings = {
  shots: "Shots",
  voice: "Voice",
  graphics: "Graphics",
  music: "Music",
  effects: "Sounds",
};
const icons = {
  shots: Clapperboard,
  voice: Mic,
  music: MusicNote,
  effects: AudioLines,
  graphics: Layers,
};
const pct = (n: number) => n * 100 + "%";
const fraction = (x: number, box: DOMRect) =>
  Math.max(0, Math.min(1, (x - box.left) / box.width));

const views = new WeakMap<Element, ReturnType<typeof tracksFor>>();
function point(element: Element | null, x: number) {
  const root =
    element?.closest(".composition-tracks") ??
    element?.querySelector(".composition-tracks");
  const ruler = root?.querySelector(".ct-ruler");
  const view = root && views.get(root);
  if (!view || !ruler) return;
  return { ...view, position: fraction(x, ruler.getBoundingClientRect()) };
}

// The same mapping handles a drag from the canvas and one inside the edit.
// Measure the transformed ruler each time, even when the camera is zoomed.
export function trackDrop(
  element: Element | null,
  clientX: number,
  kind: SectionKind,
): Landing | undefined {
  const hit = point(element, clientX);
  if (!hit) return;
  const lane = hit.rows.find((row) => row.kind === kind);
  return {
    kind,
    index: lane ? insertAt(hit.axis, lane, hit.position) : 0,
    seconds:
      kind === "music"
        ? hundredths(secondsAt(hit.axis, hit.position))
        : undefined,
  };
}

function markers(axis: Axis) {
  const { duration, slots } = axis;
  if (slots.length)
    return slots
      .filter((_, i) => !(i % Math.ceil(slots.length / 8)))
      .map((c) => c.start);
  const step =
    [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find(
      (s) => duration / s <= 9,
    ) ?? duration / 8;
  return Array.from({ length: Math.ceil(duration / step) }, (_, i) => i * step);
}

// Budget one tabular digit per character and half a digit per separator.
// The label can disappear at a tight fit without moving its tick or the
// pointer's time axis. Always reserve the end clock at the right edge.
const clockWidth = (label: string) =>
  label.length - (label.includes(".") ? 1 : 0.5);

function Ruler({
  axis,
  seconds,
  seek,
}: Pick<Props, "seconds" | "seek"> & { axis: Axis }) {
  const { duration, slots } = axis;
  const steps = markers(axis);
  const end = preciseTime(duration);
  const fine = slots.length ? 0 : 5;
  function adjust(e: KeyboardEvent) {
    const step = e.shiftKey ? 1 : 0.1;
    const to = {
      ArrowLeft: seconds - step,
      ArrowRight: seconds + step,
      ArrowUp: seconds + step,
      ArrowDown: seconds - step,
      Home: 0,
      End: duration,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    seek(Math.max(0, Math.min(duration - 0.001, to)));
  }
  return (
    <div
      className="ct-ruler"
      role="slider"
      tabIndex={duration ? 0 : -1}
      aria-label="Scrub composition"
      aria-valuenow={+seconds.toFixed(2)}
      aria-valuemin={0}
      aria-valuemax={duration}
      aria-valuetext={preciseTime(seconds)}
      aria-disabled={!duration}
      onKeyDown={adjust}
    >
      {steps.map((t, i) => {
        const position = fractionAt(axis, t);
        const next =
          steps[i + 1] ??
          (slots.length ? duration : t + (steps[1] || duration));
        const width = slots.length
          ? fractionAt(axis, next) - position
          : (next - t) / duration;
        const label = preciseTime(t);
        return (
          <span
            key={i}
            className="ct-tick"
            style={{ left: pct(position), width: pct(width) }}
            aria-hidden
          >
            <span
              style={
                {
                  "--clock": clockWidth(label) + "ch",
                  "--room": `min(${100 * width}cqi, ${100 * (1 - position)}cqi - ${clockWidth(end)}ch)`,
                } as CSSProperties
              }
            >
              {label}
            </span>
            {Array.from({ length: fine ? fine - 1 : 0 }, (_, j) => (
              <i key={j} style={{ left: pct((j + 1) / fine) }} />
            ))}
          </span>
        );
      })}
      {!!duration && (
        <span className="ct-end" aria-hidden>
          {end}
        </span>
      )}
    </div>
  );
}

const StripFace = memo(function StripFace({
  board,
  row,
  axis,
  clip,
}: {
  board: Board;
  row: Row;
  axis: Axis;
  clip: Strip;
}) {
  const { id, start, end, name } = clip;
  if (row.waiting)
    return <span className="ct-text">{name} · Outside edit</span>;
  if (row.kind === "shots") {
    const cut = board.cuts.find((c) => c.id === id);
    const source = board.shots.find((s) => s.id === (cut?.first ?? id));
    const image =
      source?.image ?? board.assets?.find((a) => a.id === id)?.cover;
    const second = cut && board.shots.find((s) => s.id === cut.second);
    return (
      <>
        {image !== undefined && image >= 0 ? (
          <Photo image={image} look={source?.look} />
        ) : (
          <AudioLines />
        )}
        {second && (
          <span className="ct-second">
            <Photo image={second.image} look={second.look} />
          </span>
        )}
        <span className="ct-length">{+(end - start).toFixed(2)}s</span>
      </>
    );
  }
  if (row.kind === "graphics") return <span className="ct-text">{name}</span>;
  const line = board.lines.find((l) => l.id === id);
  const song = board.music?.find((m) => m.id === id);
  const samples = song ? musicSamples[song.track] : line && linePeaks(line);
  if (!samples) return <span className="ct-text">{name}</span>;
  // Sample only the audible part, taking account of trim, playback rate
  // and the unequal time scale of adjacent storyboard thumbnails.
  const offset = line?.sound?.start ?? 0;
  const length = song
    ? trackLength(song.track)
    : (preparedSeconds(line) ?? end - start);
  const skip = offset / (line?.sound?.rate ?? 1);
  const { left, width } = stripRange(axis, row, clip);
  const bars = Math.max(2, Math.round(width * 225));
  const indexAt = (i: number) => {
    const sec = secondsAt(axis, left + (width * i) / bars);
    return Math.min(
      samples.length - 1,
      Math.max(
        0,
        Math.floor(
          (samples.length * (sec - start + skip)) / (length + skip || 1),
        ),
      ),
    );
  };
  const peaks = Array.from({ length: bars }, (_, i) => {
    const from = indexAt(i);
    return Math.max(...samples.slice(from, Math.max(from + 1, indexAt(i + 1))));
  });
  return <Waveform samples={peaks} bars={bars} music={!!song} />;
});

type Target = { row: Row; clip: Strip };
type Drag = {
  pointer: number;
  x: number;
  y: number;
  box: DOMRect;
  target?: Target;
  moved: boolean;
};
type Intent =
  | { kind: "remove" }
  | { kind: "shared" }
  | { kind: "copy"; drop: Landing }
  | { kind: "time"; seconds: number }
  | { kind: "order"; index: number };
type Preview = { target: Target; intent: Intent };
const timed = ({ row, clip }: Target) =>
  !!clip.anchor || row.role === "effects";

export function CompositionTracks({
  closing,
  board,
  resolve,
  timeline,
  seconds,
  seek,
  playing,
  reads,
  picked,
  inspect,
  select,
  reorder,
  change,
  notice,
  drop,
  add,
  remove,
  filmId,
  addressable,
  across,
}: Props) {
  const view = useMemo(
    () => tracksFor(board, timeline, resolve, reads),
    [board, timeline, resolve, reads],
  );
  // Keep hit-testing against the unedited ruler. Opening space under a
  // still pointer must never move the nearest cut to the other side.
  const insertion = drop?.insertion;
  const painted = insertion?.board ?? board;
  const { axis, rows } = useMemo(
    () => (insertion ? tracksFor(insertion.board, timeline, resolve) : view),
    [insertion, timeline, resolve, view],
  );
  const ruler = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const offered = useRef<Landing | undefined>(undefined);
  const [preview, show] = useState<Preview>();
  const [active, setActive] = useState(false);

  function cancel() {
    if (offered.current && drag.current?.target) {
      offered.current = undefined;
      across?.highlight(drag.current.target.clip.id);
    }
    drag.current = null;
    show(undefined);
    setActive(false);
  }
  useEffect(() => {
    if (!active) return;
    function key(e: globalThis.KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }
    window.addEventListener("keydown", key, { capture: true });
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", key, { capture: true });
      window.removeEventListener("blur", cancel);
    };
  }, [active]);

  function scrub(x: number, box: DOMRect) {
    if (axis.duration)
      seek(Math.min(axis.duration - 0.001, secondsAt(axis, fraction(x, box))));
  }
  function begin(e: PointerEvent, target?: Target) {
    if (e.defaultPrevented || e.button || !e.isPrimary || !ruler.current)
      return;
    e.preventDefault();
    e.stopPropagation();
    // preventDefault above stops the browser moving focus away from a
    // previous inspector button. Transfer it explicitly so Space and the
    // timing shortcuts belong to the strip just picked.
    const focusTarget = target
      ? (e.currentTarget as HTMLElement)
      : ruler.current.querySelector<HTMLElement>('[role="slider"]');
    focusTarget?.focus({ preventScroll: true });
    if (target) focusTarget?.setAttribute("data-pointer-focus", "");
    e.currentTarget.setPointerCapture(e.pointerId);
    const box = ruler.current.getBoundingClientRect();
    drag.current = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      box,
      target,
      moved: false,
    };
    setActive(true);
    if (!target) scrub(e.clientX, box);
  }
  function intent(e: PointerEvent, g: Drag, target: Target): Intent {
    const { row, clip } = target;
    const drop = across?.hit(row.kind, e.clientX, e.clientY);
    if (drop === "shared") return { kind: "shared" };
    if (drop) return { kind: "copy", drop };
    if (remove) {
      const bounds = e.currentTarget.getBoundingClientRect();
      if (
        e.clientY < bounds.top - 24 ||
        e.clientY > bounds.bottom + 24 ||
        e.clientX < bounds.left - 36 ||
        e.clientX > bounds.right + 36
      )
        return { kind: "remove" };
    }
    if (timed(target)) {
      const start =
        fractionAt(axis, clip.start) + (e.clientX - g.x) / g.box.width;
      return { kind: "time", seconds: hundredths(secondsAt(axis, start)) };
    }
    return {
      kind: "order",
      index: insertAt(axis, row, fraction(e.clientX, g.box)),
    };
  }
  function move(e: PointerEvent) {
    const g = drag.current;
    if (!g || e.pointerId !== g.pointer) return;
    if (!g.target) return scrub(e.clientX, g.box);
    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) return;
    g.moved = true;
    const action = intent(e, g, g.target);
    const drop = action.kind === "copy" ? action.drop : undefined;
    const last = offered.current;
    if (
      last?.destination !== drop?.destination ||
      last?.index !== drop?.index ||
      last?.seconds !== drop?.seconds
    ) {
      offered.current = drop;
      across?.highlight(g.target.clip.id, drop);
    }
    show({ target: g.target, intent: action });
  }
  function apply(target: Target, action: Intent) {
    const { row, clip } = target;
    if (action.kind === "shared") return;
    if (action.kind === "copy") return across?.copy(clip.id, action.drop);
    if (action.kind === "remove") return remove?.(clip.id);
    if (action.kind === "time") {
      const result = retime(board, clip, action.seconds);
      if ("board" in result) change(result.board);
      else notice(result.report);
    } else if (action.index !== clip.index && action.index !== clip.index + 1) {
      reorder([clip.id], { kind: row.kind, index: action.index });
    }
  }
  function end(e: PointerEvent) {
    const g = drag.current;
    if (!g || e.pointerId !== g.pointer) return;
    cancel();
    if (!g.target) return scrub(e.clientX, g.box);
    if (g.moved) return apply(g.target, intent(e, g, g.target));
    const { clip } = g.target;
    if (!e.shiftKey && !g.target.row.waiting) seek(clip.start, true);
    select(clip.id, e.shiftKey);
  }
  function shortcut(e: KeyboardEvent, target: Target) {
    // Space belongs to the whole sheet so holding it can still pan.
    if (!e.altKey) return;
    if (e.key === "Backspace" && remove) {
      e.preventDefault();
      e.stopPropagation();
      remove(target.clip.id);
      return;
    }
    const delta = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (!delta) return;
    e.preventDefault();
    e.stopPropagation();
    if (timed(target))
      return apply(target, {
        kind: "time",
        seconds: target.clip.start + delta * 0.1,
      });
    const adjacent =
      target.row.strips[target.row.strips.indexOf(target.clip) + delta];
    if (adjacent)
      apply(target, {
        kind: "order",
        index: adjacent.index + (delta === 1 ? 1 : 0),
      });
  }

  function tile(row: Row, clip: Strip, key: string) {
    const incoming = insertion?.ids.includes(clip.id);
    const selected = !incoming && picked.includes(clip.id);
    const current =
      (playing || seconds > 0) && seconds >= clip.start && seconds < clip.end;
    const { left, width } = stripRange(axis, row, clip);
    const span = preciseTime(clip.start) + " – " + preciseTime(clip.end);
    const title = [
      clip.name,
      !row.waiting && span,
      clip.issue,
      timed({ row, clip }) ? "Drag to retime" : "Drag to reorder",
      across && "Drop on another composition to copy",
      remove &&
        (canvasSource(board, clip.id)
          ? "Drag out to remove from composition"
          : "Drag out to move to the canvas"),
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <button
        key={key}
        type="button"
        data-id={!closing && addressable && !incoming ? clip.id : undefined}
        data-strip={closing || incoming ? undefined : filmId + "/" + clip.id}
        data-clip={closing || incoming ? undefined : clip.id}
        data-incoming={incoming ? clip.id : undefined}
        aria-hidden={incoming || undefined}
        disabled={incoming}
        data-track-index={clip.index}
        data-muted={clip.silent || undefined}
        data-warning={!!clip.issue || undefined}
        data-moving={preview?.target.clip === clip || undefined}
        className="ct-clip"
        aria-label={clip.name}
        aria-description={title}
        aria-keyshortcuts={
          inspectKeys +
          " Space Alt+ArrowLeft Alt+ArrowRight" +
          (remove ? " Alt+Backspace" : "")
        }
        aria-pressed={selected}
        aria-current={current ? "time" : undefined}
        style={
          {
            left: pct(left),
            width: pct(width),
            "--midpoint": (left + width / 2) * 100 + "cqi",
          } as CSSProperties
        }
        onPointerDown={(e) => begin(e, { row, clip })}
        onKeyDown={(e) => shortcut(e, { row, clip })}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (!e.shiftKey) inspect(clip.id);
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (!e.detail) select(clip.id, e.shiftKey);
        }}
      >
        <span className="ct-face" aria-hidden>
          <StripFace board={painted} row={row} axis={axis} clip={clip} />
          {clip.issue && <TriangleAlert className="ct-warning" />}
        </span>
        {incoming && <i className="ct-insert" />}
      </button>
    );
  }
  return (
    <div
      className={closing ? "track-face" : "track-face composition-tracks"}
      inert={closing}
      role="group"
      aria-label={timeline ? "Timeline" : "Storyboard"}
      ref={(el) => {
        if (el && !closing) views.set(el, view);
      }}
      style={
        {
          "--rail": rail + "px",
          "--ct-gap": rowGap + "px",
          "--ruler": rulerHeight + "px",
        } as CSSProperties
      }
      data-mode={timeline ? "timeline" : "storyboard"}
      data-edit={insertion ? "insert" : preview?.intent.kind}
      data-active={active || undefined}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="ct-scale" ref={ruler} onPointerDown={(e) => begin(e)}>
        <Ruler axis={axis} seconds={seconds} seek={seek} />
      </div>
      <div className="ct-rows">
        {rows.map((row, i) => {
          const Icon = icons[row.role];
          const label = headings[row.role];
          const action =
            preview?.target.row === row ? preview.intent : undefined;
          const index =
            action?.kind === "order"
              ? action.index
              : drop &&
                  !insertion &&
                  !drop.problem &&
                  rows.find((r) => r.kind === drop.kind) === row
                ? drop.index
                : undefined;
          const before = row.strips.find((clip) => clip.index === index);
          const x = before ? stripRange(axis, row, before).left : 1;
          const occurrences = new Map<string, number>();
          return (
            <div
              className="ct-row"
              key={row.role + i}
              data-track-kind={closing ? undefined : row.kind}
              data-lane={row.role}
              style={{ height: row.height }}
              role="group"
              aria-label={label}
            >
              {add ? (
                <button
                  className="ct-add"
                  type="button"
                  aria-label={"Add to " + label}
                  title={"Add to " + label}
                  onClick={() => add(row.kind)}
                >
                  <Icon />
                  <Plus />
                </button>
              ) : (
                <span className="ct-label" title={label}>
                  <Icon />
                </span>
              )}
              {row.strips.length ? (
                <div className="ct-lane" onPointerDown={(e) => begin(e)}>
                  {row.strips.map((clip) => {
                    // Keep focus through repeated nudges, including when
                    // the same music or layer appears more than once.
                    const n = occurrences.get(clip.id) ?? 0;
                    occurrences.set(clip.id, n + 1);
                    return tile(row, clip, clip.id + "@" + n);
                  })}
                  {index !== undefined && (
                    <i className="ct-insert" style={{ left: pct(x) }} />
                  )}
                  {action?.kind === "time" && (
                    <i
                      className="ct-insert"
                      style={{ left: pct(fractionAt(axis, action.seconds)) }}
                    >
                      <span>{preciseTime(action.seconds)}</span>
                    </i>
                  )}
                  {action?.kind === "remove" && (
                    <span className="ct-away">
                      {removalLabel(board, preview!.target.clip.id)}
                    </span>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  className="ct-empty"
                  onClick={() => add?.("shots")}
                  disabled={!add}
                >
                  {drop ? "Drop here" : "Drop clips here or add a shot"}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {preview?.intent.kind === "copy" && <span className="ct-away">Copy</span>}
      {preview?.intent.kind === "shared" && (
        <span className="ct-away">Same timeline</span>
      )}
      {drop?.problem && <span className="ct-away">{drop.problem}</span>}
      {drop &&
        !insertion &&
        !drop.problem &&
        !rows.some((r) => r.kind === drop.kind) &&
        !!rows[0].strips.length && (
          <span className="ct-away">Add to {headings[drop.kind]}</span>
        )}
      {!!axis.duration && (
        <span className="ct-playbar" aria-hidden>
          <i style={{ left: pct(fractionAt(axis, seconds)) }} />
        </span>
      )}
    </div>
  );
}
