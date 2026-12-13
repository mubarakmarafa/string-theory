import {
  useLayoutEffect,
  useEffectEvent,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type Ref,
  type RefObject,
} from "react";
import { X } from "lucide-react";
import type { Point } from "./model";
import type { Rect } from "./align";
import type { Camera, Layout } from "./useCanvas";
import {
  baseline,
  caret,
  inkPath,
  leading,
  nearest,
  script,
  xy,
  type Script,
} from "./penScript";
import {
  column,
  overlap,
  place,
  pin,
  project,
  moveExchange,
} from "./handwritingPlace";
import { motions, strokes, trace } from "./handwritingMotion";
import "./handwriting.css";

export type HandwritingHandle = {
  begin(at: Point, first?: string): void;
  readonly value: string;
  cancel(): void;
  commit(): number | undefined;
  dismiss(id: number): void;
  clearPage(): void;
  reply(text: string): void;
};

type Nib = RefObject<Point | null>;
type Props = {
  ref: Ref<HandwritingHandle>;
  active: boolean;
  page: string;
  camera: Camera;
  layout: Layout;
  areas: RefObject<Map<string, DOMRect>>;
  targets: readonly string[];
  pen: Nib;
  strandTip?: Nib;
  onChange(text: string): void;
  onSubmit(): void;
};

type Note = {
  id: number;
  page: string;
  text: string;
  reply: boolean;
  at: Camera;
  width: number;
  height: number;
  line?: Script;
};
type Book = { notes: Note[]; draft?: Note; playing?: number };
type Selection = { start: number; end: number; backwards: boolean };
type Screen = ReturnType<typeof project>;

function Ink({
  line,
  text,
  reply,
  animate,
  origin,
  pen,
  strandTip,
  selection,
}: {
  line: Script;
  text: string;
  reply: boolean;
  animate: boolean;
  origin: Screen;
  pen: Nib;
  strandTip?: Nib;
  selection?: Selection;
}) {
  const paths = useMemo(() => strokes(line), [line]);
  const shapes = useMemo(
    () =>
      paths.map(({ cell, ink }, i) =>
        cell.fallback ? (
          <text key={i} x={cell.x} y={cell.y}>
            {cell.fallback}
          </text>
        ) : (
          <path key={i} d={ink} />
        ),
      ),
    [paths],
  );
  const previous = useRef("");
  const complete = useRef<SVGGElement>(null);
  const partial = useRef<SVGPathElement>(null);
  const tail = useRef<SVGPathElement>(null);
  const dot = useRef<SVGCircleElement>(null);
  const screen = useRef(origin);
  screen.current = origin;

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = text;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    if (!animate || reduced.matches || before === text) return;
    const { x, y, scale } = screen.current;
    const tip = strandTip?.current;
    const start = tip
      ? { x: (tip.x - x) / scale, y: (tip.y - y) / scale }
      : undefined;
    const { moves, duration, length } = motions(
      paths,
      before,
      text,
      reply,
      start,
      selection?.end,
    );
    if (!moves.length) return;

    // The static drawing never needs to be re-painted per frame. Only
    // the active stroke, nib and short length of trailing string move.
    const nodes = complete.current!.children;
    const wet = partial.current!,
      thread = tail.current!,
      nib = dot.current!;
    const show = (i: number, yes: boolean) => {
      if (i >= 0 && nodes[i])
        (nodes[i] as SVGElement).style.visibility = yes ? "" : "hidden";
    };
    for (const m of moves) show(m.index, false);
    const now = performance.now();
    let frame = 0,
      index = 0,
      position: Point | undefined;
    function follow(p: Point, radius: number) {
      nib.setAttribute("cx", String(p.x));
      nib.setAttribute("cy", String(p.y));
      nib.setAttribute("r", String(radius));
      const here = screen.current;
      position = { x: here.x + p.x * here.scale, y: here.y + p.y * here.scale };
      pen.current = position;
    }
    function finish() {
      cancelAnimationFrame(frame);
      for (; index < moves.length; index++) show(moves[index].index, true);
      wet.removeAttribute("d");
      thread.removeAttribute("d");
      nib.setAttribute("r", "0");
      if (pen.current === position) pen.current = null;
      reduced.removeEventListener("change", finish);
      window.removeEventListener("pointerdown", finish, { capture: true });
    }
    function draw(time: number) {
      const elapsed = Math.max(0, time - now);
      const at = Math.min(1, elapsed / duration) * length;
      while (index < moves.length && moves[index].end <= at)
        show(moves[index++].index, true);
      const current = moves[index];
      if (!current) {
        wet.removeAttribute("d");
        thread.removeAttribute("d");
        const release = (elapsed - duration) / (reply ? 115 : 175);
        if (release >= 1) return finish();
        follow(moves.at(-1)!.path.at(-1)!, 1.9 * (1 - release));
      } else {
        const points = trace(current, at);
        const p = points.at(-1)!;
        const down = current.index >= 0 && paths[current.index].ink;
        wet.setAttribute("d", down ? inkPath(points) : "");
        const trail = points.slice(down ? -14 : -4);
        thread.setAttribute("d", "M" + trail.map(xy).join(" "));
        follow(p, down ? 2.1 : 1.7);
      }
      frame = requestAnimationFrame(draw);
    }
    reduced.addEventListener("change", finish);
    window.addEventListener("pointerdown", finish, true);
    draw(now);
    return finish;
  }, [paths, text, animate, reply, pen, strandTip]);

  const cursor = selection && caret(line, selection.end);
  return (
    <svg
      aria-hidden
      width={line.width}
      height={line.height}
      className="handwriting-ink"
    >
      {selection &&
        line.cells.map(
          (c) =>
            c.from < selection.end &&
            c.to > selection.start && (
              <rect
                key={c.from}
                x={c.x}
                y={c.y - baseline}
                width={c.width || 3}
                height={leading}
                opacity=".15"
              />
            ),
        )}
      <g ref={complete}>{shapes}</g>
      <path ref={partial} />
      <path
        ref={tail}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle ref={dot} r={0} />
      {cursor && selection?.start === selection?.end && (
        <path
          className="handwriting-caret"
          d={`M${cursor.x + 2} ${cursor.y - 15}l-1.8 18`}
        />
      )}
    </svg>
  );
}

const empty: Rect = { x: 0, y: 0, width: 0, height: 0 };
const noteKey = (n: Note) => n.id + (n.reply ? "-answer" : "-request");

function bounds(note: Note, pane: Rect, camera: Camera) {
  const p = project(note.at, pane, camera);
  return {
    ...p,
    width: (note.line?.width ?? note.width) * p.scale,
    height: note.height * p.scale,
  };
}

function content(
  text: string,
  width: number,
  maxHeight: number,
  reply: boolean,
) {
  maxHeight = Math.max(1, Math.min(maxHeight, 8 * leading));
  const shaped = script(text, width, reply);
  const line = shaped && shaped.height <= maxHeight ? shaped : undefined;
  const rows =
    text.length > 480
      ? 10
      : text
          .split("\n")
          .reduce(
            (n, p) => n + Math.max(1, Math.ceil((p.length * 12) / width)),
            0,
          );
  const height =
    line?.height ?? Math.min(maxHeight, 26 * Math.max(2, rows) + 6);
  return { text, width, line, height };
}

// The input stays mounted across edits so the browser owns composition,
// selection, the clipboard and undo. Saved ink is in board coordinates.
export function Handwriting({
  ref,
  active,
  page,
  camera,
  layout,
  areas,
  targets,
  pen,
  strandTip,
  onChange,
  onSubmit,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const dismiss = useRef(new Map<number, HTMLButtonElement>());
  const next = useRef(1);
  const submitted = useRef<number | undefined>(undefined);
  const [pane, setPane] = useState(empty);
  const [book, setBook] = useState<Book>({ notes: [] });
  const current = useRef(book);
  const [focused, setFocused] = useState(false);
  const [selection, setSelection] = useState<Selection>({
    start: 0,
    end: 0,
    backwards: false,
  });
  const [composing, setComposing] = useState(false);
  const drag = useRef<number | null>(null);
  const lineBreak = useRef(false);
  const draft = book.draft?.page === page ? book.draft : undefined;
  const notes = book.notes.filter((n) => n.page === page);
  if (draft) notes.push(draft);

  // commit() and reply() can both arrive before React flushes a render.
  function publish(update: Partial<Book>) {
    current.current = { ...current.current, ...update };
    setBook(current.current);
  }

  useLayoutEffect(() => {
    const main = root.current!.closest("main")!;
    const surface = main.querySelector<HTMLElement>(".surface")!;
    const tone = () => {
      const [r, g, b] =
        getComputedStyle(surface)
          .backgroundColor.match(/[\d.]+/g)
          ?.map(Number) ?? [];
      root.current!.toggleAttribute(
        "data-dark",
        0.213 * r + 0.715 * g + 0.072 * b < 126,
      );
    };
    const resize = () => {
      const rect = surface.getBoundingClientRect();
      const viewport = window.visualViewport;
      const edge = viewport
        ? viewport.height + viewport.offsetTop
        : innerHeight;
      const height = Math.max(1, Math.min(rect.height, edge - rect.top));
      setPane((old) =>
        old.x === rect.x &&
        old.y === rect.y &&
        old.width === rect.width &&
        old.height === height
          ? old
          : { x: rect.x, y: rect.y, width: rect.width, height },
      );
    };
    const paper = new MutationObserver((changes) => {
      if (changes.some((c) => c.attributeName === "class")) resize();
      tone();
    });
    paper.observe(main, {
      attributes: true,
      attributeFilter: ["style", "class"],
    });
    const observer = new ResizeObserver(resize);
    observer.observe(surface);
    tone();
    resize();
    window.visualViewport?.addEventListener("resize", resize);
    return () => {
      paper.disconnect();
      observer.disconnect();
      window.visualViewport?.removeEventListener("resize", resize);
    };
  }, []);

  // Some software keyboards send a line-break input with no Enter key.
  useLayoutEffect(() => {
    if (!active || composing) return;
    const field = input.current!;
    const enter = (event: InputEvent) => {
      if (
        !current.current.draft ||
        event.isComposing ||
        !event.cancelable ||
        !["insertLineBreak", "insertParagraph"].includes(event.inputType)
      )
        return;
      if (lineBreak.current) {
        lineBreak.current = false;
        return;
      }
      event.preventDefault();
      onSubmit();
    };
    field.addEventListener("beforeinput", enter);
    return () => field.removeEventListener("beforeinput", enter);
  }, [active, composing, onSubmit]);

  // Saved writing is transparent to picking and panning. Reveal just the
  // small dismissal target when the pointer comes close to either line.
  useLayoutEffect(() => {
    if (active || !book.notes.length) return;
    const boxes = book.notes
      .filter((n) => n.page === page)
      .map((n) => ({ ...bounds(n, pane, camera), id: n.id }));
    let button: HTMLButtonElement | undefined;
    const hover = (e: globalThis.PointerEvent) => {
      const near = boxes.findLast(
        (r) =>
          e.clientX >= r.x - 6 &&
          e.clientY >= r.y - 12 &&
          e.clientX <= r.x + r.width + 23 &&
          e.clientY <= r.y + r.height + 6,
      );
      const target = near ? dismiss.current.get(near.id) : undefined;
      if (button === target) return;
      button?.removeAttribute("data-near");
      target?.toggleAttribute("data-near", true);
      button = target;
    };
    window.addEventListener("pointermove", hover, {
      capture: true,
      passive: true,
    });
    return () => {
      button?.removeAttribute("data-near");
      window.removeEventListener("pointermove", hover, { capture: true });
    };
  }, [active, page, book.notes, pane, camera.x, camera.y, camera.zoom]);

  function position(desired: Rect, options?: Parameters<typeof place>[4]) {
    const visible = current.current.notes.filter((n) => n.page === page);
    const main = root.current!.closest("main")!;
    const rects = (selector: string) =>
      Array.from(main.querySelectorAll(selector), (el) =>
        el.getBoundingClientRect(),
      ).filter((r) => r.height);
    const faces = [...areas.current];
    const tuning = document
      .querySelector(".dialkit-root .dialkit-panel-wrapper")
      ?.getBoundingClientRect();
    return place(
      pane,
      desired,
      [
        ...faces.filter(([id]) => !targets.includes(id)).map(([, r]) => r),
        ...rects(".surface :is(.row-label, .caption, .board-brief)"),
      ],
      [
        ...faces.filter(([id]) => targets.includes(id)).map(([, r]) => r),
        ...visible.map((n) => bounds(n, pane, camera)),
        ...rects(".dock, .zoom, .recall, .help, .history-reference"),
        ...(tuning?.width && tuning.height ? [tuning] : []),
      ],
      options,
    );
  }

  // The answer is drafted against the old board. Once the new cards and
  // camera are in place, keep a new reply with its question and move
  // older writing only where a new card would cover it.
  // Panning, zooming and pointer movement never run this pass.
  const settle = useEffectEvent(() => {
    const visible = current.current.notes.filter((n) => n.page === page);
    if (!visible.length) return;
    const main = root.current!.closest("main")!;
    const boxes = (selector: string) =>
      Array.from(main.querySelectorAll(selector), (el) =>
        el.getBoundingClientRect(),
      ).filter((r) => r.height);
    const fixed = boxes(
      ".surface [data-card], .surface .row-label, .surface .board-brief, .zoom, .dock, .help, .recall, .history-reference",
    );
    const sections = boxes(".surface [data-section]");
    const next = new Map<Note, Note>();
    const placed = new Map(visible.map((n) => [n, bounds(n, pane, camera)]));
    for (const question of visible) {
      if (question.reply) continue;
      const pair = visible.filter((n) => n.id === question.id);
      const here = pair.map((n) => placed.get(n)!);
      const [request, answer] = here;
      // A tall card can force a fresh reply above its question, with
      // the card between the two. Prefer reading down or to the right.
      const fresh = question.id === current.current.playing;
      const detached =
        fresh && answer && answer.y + answer.height < request.y - 12;
      if (
        !detached &&
        !here.some(
          (b) => overlap(b, pane) && fixed.some((r) => overlap(r, b, 2)),
        )
      )
        continue;
      const blocked = [
        ...fixed,
        ...visible
          .filter((n) => n.id !== question.id)
          .map((n) => placed.get(n)!),
      ];
      // If fitting a much longer cut shrank the new reply, keep it at
      // writing size when there's room beside the cards.
      const wanted = here.map((b) => {
        const scale = fresh && b.scale < 1 ? 1 : b.scale;
        return {
          ...b,
          width: (b.width * scale) / b.scale,
          height: (b.height * scale) / b.scale,
          scale,
        };
      });
      const moved = moveExchange(pane, wanted, blocked, sections);
      pair.forEach((note, i) => {
        const b = moved[i],
          { scale } = wanted[i];
        const at = pin(b, pane, camera);
        next.set(note, { ...note, at: { ...at, zoom: camera.zoom / scale } });
        placed.set(note, { ...b, scale });
      });
    }
    if (next.size)
      publish({ notes: current.current.notes.map((n) => next.get(n) ?? n) });
  });
  useLayoutEffect(() => {
    if (!book.notes.length) return;
    const frame = requestAnimationFrame(() => settle());
    return () => cancelAnimationFrame(frame);
  }, [layout, book.playing]);

  function syncSelection() {
    const field = input.current!;
    const start = field.selectionStart,
      end = field.selectionEnd;
    const backwards = field.selectionDirection === "backward";
    setSelection((prev) =>
      prev.start === start && prev.end === end && prev.backwards === backwards
        ? prev
        : { start, end, backwards },
    );
  }

  function edit(text: string, resize = false) {
    const old = current.current.draft;
    if (!old || old.page !== page) return;
    syncSelection();
    if (text === old.text && !resize) return;
    const p = project(old.at, pane, camera);
    const width = resize ? column(pane, { x: p.x - 13, y: p.y }) : old.width;
    const body = content(text, width, pane.height - 28, false);
    let at = old.at;
    if (resize || old.height !== body.height) {
      at = pin(
        position({ x: p.x, y: p.y, width, height: body.height }),
        pane,
        camera,
      );
    }
    publish({ draft: { ...old, ...body, at } });
    if (text !== old.text) onChange(text);
  }

  function dismissPair(id: number) {
    const { notes, playing } = current.current;
    publish({
      notes: notes.filter((note) => note.id !== id),
      playing: playing === id ? undefined : playing,
    });
  }

  function clear(commit = false) {
    const { draft, notes } = current.current;
    if (!draft) return;
    const keep = commit && !!draft.text.trim();
    if (keep) submitted.current = draft.id;
    publish({ notes: keep ? [...notes, draft] : notes, draft: undefined });
    const field = input.current!;
    field.blur();
    field.value = "";
    setComposing(false);
    onChange("");
    return keep ? draft.id : undefined;
  }

  useLayoutEffect(() => {
    if (current.current.draft?.page !== page) clear();
    if (current.current.playing) publish({ playing: undefined });
  }, [page]);
  useLayoutEffect(() => {
    if (!active) input.current?.blur();
    else if (current.current.draft) edit(input.current!.value, true);
  }, [active, pane, camera.x, camera.y, camera.zoom]);

  useImperativeHandle(ref, () => ({
    get value() {
      return current.current.draft?.text ?? "";
    },
    begin(point, first) {
      const field = input.current!;
      if (!current.current.draft) {
        const width = column(pane, point);
        const body = content("", width, pane.height - 28, false);
        const rect = position(
          {
            x: point.x + 13,
            y: point.y - baseline,
            width,
            height: body.height,
          },
          { reserve: true },
        );
        const draft = {
          id: next.current++,
          page,
          reply: false,
          ...body,
          at: pin(rect, pane, camera),
        };
        publish({ draft, playing: undefined });
      }
      field.focus({ preventScroll: true });
      if (first) {
        // Preserve the first insertion in native undo history where supported.
        const before = field.value;
        const inserted =
          document.activeElement === field &&
          document.execCommand?.("insertText", false, first);
        if (!inserted && field.value === before)
          field.setRangeText(
            first,
            field.selectionStart,
            field.selectionEnd,
            "end",
          );
        edit(field.value);
      }
      syncSelection();
    },
    cancel: () => clear(),
    commit: () => clear(true),
    dismiss: dismissPair,
    clearPage() {
      clear();
      publish({
        notes: current.current.notes.filter((note) => note.page !== page),
        playing: undefined,
      });
    },
    reply(text) {
      const notes = current.current.notes;
      const mine = notes.find(
        (n) => n.id === submitted.current && n.page === page && !n.reply,
      );
      if (!mine || !text.trim()) return;
      const box = bounds(mine, pane, camera);
      const width = column(pane, { x: box.x - 13, y: box.y });
      const room = Math.max(
        box.y - pane.y,
        pane.y + pane.height - box.y - box.height,
      );
      const body = content(
        text,
        width,
        Math.min(pane.height - 28, Math.max(leading * 3, room - 23)),
        true,
      );
      const rect = position(
        {
          x: box.x,
          y: box.y + box.height + 9,
          width: body.line?.width ?? width,
          height: body.height,
        },
        { after: box },
      );
      const answer = {
        id: mine.id,
        page,
        reply: true,
        ...body,
        at: pin(rect, pane, camera),
      };
      publish({
        notes: [...notes.filter((n) => n.id !== mine.id || !n.reply), answer],
        playing: mine.id,
      });
    },
  }));

  function select(anchor: number, focus: number) {
    input.current!.setSelectionRange(
      Math.min(anchor, focus),
      Math.max(anchor, focus),
      focus < anchor ? "backward" : "forward",
    );
    syncSelection();
  }

  function key(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (composing || event.nativeEvent.isComposing || event.keyCode === 229) {
      event.stopPropagation();
      return;
    }
    if (event.key === "Escape") return;
    event.stopPropagation();
    lineBreak.current = event.key === "Enter" && event.shiftKey;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey)
        onSubmit();
    }
    if (!draft?.line || event.ctrlKey || event.metaKey || event.altKey) return;
    const offset = selection.backwards ? selection.start : selection.end;
    const p = caret(draft.line, offset);
    const goal: Record<string, Point> = {
      ArrowUp: { x: p.x, y: p.y - leading },
      ArrowDown: { x: p.x, y: p.y + leading },
      Home: { x: 0, y: p.y },
      End: { x: draft.width, y: p.y },
    };
    if (!Object.hasOwn(goal, event.key)) return;
    event.preventDefault();
    const to =
      event.key === "ArrowUp" && p.y === baseline
        ? 0
        : event.key === "ArrowDown" && p.y === draft.line.end.y
          ? draft.text.length
          : nearest(draft.line, goal[event.key]);
    const anchor = selection.backwards ? selection.end : selection.start;
    select(event.shiftKey ? anchor : to, to);
  }

  function point(event: PointerEvent<HTMLDivElement>) {
    if (
      !draft?.line ||
      !active ||
      (event.type === "pointerdown" && event.button !== 0)
    )
      return;
    const p = bounds(draft, pane, camera);
    const to = nearest(draft.line, {
      x: (event.clientX - p.x) / p.scale,
      y: (event.clientY - p.y) / p.scale + baseline - leading / 2,
    });
    event.preventDefault();
    event.stopPropagation();
    if (event.type === "pointerdown") {
      input.current!.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = event.shiftKey
        ? selection.backwards
          ? selection.end
          : selection.start
        : to;
    }
    if (drag.current != null) select(drag.current, to);
  }

  function selectWord() {
    if (!draft) return;
    const location = input.current!.selectionStart;
    const word = new Intl.Segmenter(undefined, { granularity: "word" })
      .segment(draft.text)
      .containing(Math.min(draft.text.length - 1, location));
    if (word) select(word.index, word.index + word.segment.length);
  }

  const here = draft && bounds(draft, pane, camera);
  const cursor =
    draft?.line &&
    caret(draft.line, selection.backwards ? selection.start : selection.end);
  const native = !!draft && !draft.line;
  return (
    <div
      className="handwriting"
      ref={root}
      data-active={active || undefined}
      style={{
        left: pane.x,
        top: pane.y,
        width: pane.width,
        height: pane.height,
      }}
    >
      {notes.map((note) => {
        const pos = bounds(note, pane, camera);
        const editing = note === draft;
        const drawing = note.line && editing && active;
        const isAnswer = note.reply && note.id === book.playing;
        return (
          <div
            key={noteKey(note)}
            className={"handwriting-note" + (drawing ? " editing" : "")}
            data-writer={note.reply ? "agent" : "user"}
            style={{
              left: pos.x - pane.x,
              top: pos.y - pane.y,
              width: note.line?.width ?? note.width,
              height: note.height,
              transform: `scale(${pos.scale})`,
            }}
            onPointerDown={drawing ? point : undefined}
            onPointerMove={
              drawing
                ? (e) => {
                    if (drag.current != null) point(e);
                  }
                : undefined
            }
            onDoubleClick={drawing ? selectWord : undefined}
            onPointerUp={() => {
              drag.current = null;
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
          >
            {note.line && (
              <Ink
                line={note.line}
                text={note.text}
                reply={note.reply}
                origin={pos}
                pen={pen}
                strandTip={strandTip}
                animate={editing ? active && focused && !composing : isAnswer}
                selection={editing && focused ? selection : undefined}
              />
            )}
            {!editing && (
              <div
                className={
                  note.line ? "handwriting-accessible" : "handwriting-plain"
                }
                role="group"
                aria-label={note.reply ? "Agent" : "You"}
                dir="auto"
              >
                {note.text}
              </div>
            )}
          </div>
        );
      })}
      <textarea
        ref={input}
        tabIndex={-1}
        aria-label="Write on the board"
        aria-description="Enter to send. Shift and Enter for a new line."
        className={native ? "handwriting-plain" : "handwriting-input"}
        readOnly={!active}
        hidden={!active && !draft}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="send"
        dir="auto"
        wrap={native ? "soft" : "off"}
        style={
          here
            ? {
                left: here.x - pane.x + (cursor?.x ?? 0),
                top: here.y - pane.y + (cursor ? cursor.y - baseline : 0),
                width: native ? here.width : undefined,
                height: native ? here.height : undefined,
              }
            : undefined
        }
        onFocus={() => {
          setFocused(true);
          syncSelection();
        }}
        onBlur={() => {
          lineBreak.current = false;
          setFocused(false);
        }}
        onKeyDown={key}
        onKeyUp={() => {
          lineBreak.current = false;
        }}
        onInput={(e) => edit(e.currentTarget.value)}
        onSelect={syncSelection}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={(e) => {
          setComposing(false);
          edit(e.currentTarget.value);
        }}
      />
      {!active &&
        notes
          .filter((n) => !n.reply && n !== draft)
          .map((n) => {
            const box = bounds(n, pane, camera);
            if (!overlap(pane, box)) return null;
            return (
              <button
                key={n.id}
                className="handwriting-dismiss"
                aria-label="Dismiss writing"
                ref={(el) => {
                  if (el) dismiss.current.set(n.id, el);
                  else dismiss.current.delete(n.id);
                }}
                title="Dismiss writing"
                style={{
                  left: Math.min(
                    pane.width - 25,
                    box.x + box.width - pane.x - 1,
                  ),
                  top: Math.max(4, box.y - pane.y - 6),
                }}
                onClick={() => dismissPair(n.id)}
              >
                <X />
              </button>
            );
          })}
    </div>
  );
}
