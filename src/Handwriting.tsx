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
import type { Point } from "./model";
import type { Rect } from "./align";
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
import { column, place } from "./handwritingPlace";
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
  visible: boolean;
  filed: boolean;
  pen: Nib;
  strandTip?: Nib;
  onChange(text: string): void;
  onSubmit(): void;
};

type Pad = {
  id: number;
  at: Point;
  film?: Rect;
  text: string;
  committed?: boolean;
  reply?: string;
  closing?: boolean;
};
type Selection = { start: number; end: number; backwards: boolean };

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
  origin: Point;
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
    const { x, y } = screen.current;
    const tip = strandTip?.current;
    const start = tip ? { x: tip.x - x, y: tip.y - y } : undefined;
    const { moves, duration, length } = motions(
      paths,
      before,
      text,
      reply,
      start,
      selection?.end,
    );
    const end =
      moves.at(-1)?.path.at(-1) ??
      (selection && text ? caret(line, selection.end) : undefined);
    if (!end) return;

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
    // A pause between words shouldn't send the strand back across the
    // board. Let it rest at the last letter until the hand moves on.
    const rest = reply ? 0 : 350;
    let travel = 0;
    function lift(e: globalThis.PointerEvent) {
      travel += Math.hypot(e.movementX, e.movementY);
      if (travel > 7) finish();
    }
    let frame = 0,
      index = 0,
      position: Point | undefined;
    function follow(p: Point, radius: number) {
      nib.setAttribute("cx", String(p.x));
      nib.setAttribute("cy", String(p.y));
      nib.setAttribute("r", String(radius));
      const here = screen.current;
      position = { x: here.x + p.x, y: here.y + p.y };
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
      window.removeEventListener("pointermove", lift, true);
      window.removeEventListener("pointerdown", finish, { capture: true });
    }
    const draw = (time: number) => {
      const elapsed = Math.max(0, time - now);
      const at = Math.min(1, elapsed / duration) * length;
      while (index < moves.length && moves[index].end <= at)
        show(moves[index++].index, true);
      const current = moves[index];
      if (!current) {
        wet.removeAttribute("d");
        thread.removeAttribute("d");
        const release =
          Math.max(0, elapsed - duration - rest) / (reply ? 115 : 160);
        if (release >= 1) return finish();
        follow(end, 1.9 * (1 - release));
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
    };
    reduced.addEventListener("change", finish);
    if (!reply) window.addEventListener("pointermove", lift, true);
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

const empty: Rect = { x: 0, y: 0, width: 1, height: 1 };

function content(text: string, width: number, reply = false) {
  const line = script(text, width, reply);
  if (line) return { text, line, height: line.height };
  // The native field can scroll a long paste. Estimate just enough height
  // for a short, shaped line without measuring the document on each key.
  const rows =
    text.length > 480
      ? 8
      : text
          .split("\n")
          .reduce(
            (n, p) => n + Math.max(1, Math.ceil((p.length * 12) / width)),
            0,
          );
  return { text, line, height: 26 * Math.min(8, rows) + 6 };
}

// The pad is anchored to the first keystroke, in screen space. Moving the
// camera or making room for new clips shouldn't send a reply across the board.
export function Handwriting({
  ref,
  active,
  visible,
  filed,
  pen,
  strandTip,
  onChange,
  onSubmit,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [surface, measure] = useState<{ pane: Rect; controls: Rect[] }>({
    pane: empty,
    controls: [],
  });
  const [pad, setPad] = useState<Pad>();
  // commit() and reply() can both arrive before React flushes a render.
  const current = useRef<Pad | undefined>(undefined);
  const next = useRef(1);
  const [focused, setFocused] = useState(false);
  const [selection, setSelection] = useState<Selection>({
    start: 0,
    end: 0,
    backwards: false,
  });
  const [composing, setComposing] = useState(false);
  const drag = useRef<number | null>(null);
  const lineBreak = useRef(false);
  const closing = !!pad?.closing;
  const editable = active && visible && !closing && !pad?.committed;
  const { pane, controls } = surface;
  const at = pad?.at ?? empty;
  const area = column(pane, at, controls, pad?.film);
  const user = useMemo(
    () => content(pad?.text ?? "", area.inner),
    [pad?.text, area.inner],
  );
  const agent = useMemo(
    () => (pad?.reply ? content(pad.reply, area.inner, true) : undefined),
    [pad?.reply, area.inner],
  );
  const frame = place(area, at, user.height, agent?.height);
  const line =
    !composing && user.line && user.line.height <= frame.user.height
      ? user.line
      : undefined;
  const cursor =
    line && caret(line, selection.backwards ? selection.start : selection.end);
  const native = editable && !!pad && !line;

  function publish(value?: Pad) {
    current.current = value;
    setPad(value);
  }

  useLayoutEffect(() => {
    if (!visible) return;
    const main = root.current!.closest("main")!;
    const sheet = main.querySelector<HTMLElement>(".surface")!;
    const tools = Array.from(
      main.querySelectorAll(
        ".dock:not(.done), .dock.done .shelf-body, .zoom, .recall, .help, .history-reference",
      ),
    );
    const resize = () => {
      const rect = sheet.getBoundingClientRect();
      const viewport = window.visualViewport;
      const edge = viewport
        ? viewport.height + viewport.offsetTop
        : innerHeight;
      const height = Math.max(1, Math.min(rect.height, edge - rect.top));
      measure({
        pane: { x: rect.x, y: rect.y, width: rect.width, height },
        controls: tools.map((el) => el.getBoundingClientRect()),
      });
    };
    const observer = new ResizeObserver(resize);
    observer.observe(sheet);
    for (const tool of tools) observer.observe(tool);
    resize();
    window.visualViewport?.addEventListener("resize", resize);
    return () => {
      observer.disconnect();
      window.visualViewport?.removeEventListener("resize", resize);
    };
  }, [visible, active, pad?.id, pad?.committed]);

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

  function edit(text: string) {
    const draft = current.current;
    if (!draft || draft.committed || draft.closing) return;
    syncSelection();
    if (text === draft.text) return;
    publish({ ...draft, text });
    onChange(text);
  }

  function finish(commit = false) {
    const draft = current.current;
    if (!draft || draft.closing || (commit && draft.committed)) return;
    const keep = commit && !!draft.text.trim();
    publish(keep ? { ...draft, committed: true } : { ...draft, closing: true });
    drag.current = null;
    const field = input.current!;
    field.blur();
    field.value = "";
    setComposing(false);
    if (!draft.committed) onChange("");
    return keep ? draft.id : undefined;
  }

  const inactive = useEffectEvent(() => {
    if (!active) input.current?.blur();
    if (!visible) finish();
  });
  useLayoutEffect(() => {
    inactive();
  }, [visible, active]);
  useLayoutEffect(() => {
    if (!closing) return;
    // The log already has the exchange. Keep a visual copy for the fade
    // only, and never clear a new draft started during that transition.
    const timer = window.setTimeout(
      () => {
        if (current.current?.closing) publish();
      },
      matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 160,
    );
    return () => window.clearTimeout(timer);
  }, [closing]);

  // Some software keyboards send a line-break input with no Enter key.
  const submit = useEffectEvent(() => onSubmit());
  useLayoutEffect(() => {
    if (!editable || composing) return;
    const field = input.current!;
    const enter = (event: InputEvent) => {
      if (
        !current.current ||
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
      submit();
    };
    field.addEventListener("beforeinput", enter);
    return () => field.removeEventListener("beforeinput", enter);
  }, [editable, composing]);

  useImperativeHandle(ref, () => ({
    get value() {
      const draft = current.current;
      return draft && !draft.committed && !draft.closing ? draft.text : "";
    },
    begin(point, first) {
      const field = input.current!;
      const draft = current.current;
      if (!draft || draft.closing || draft.committed) {
        const films = root.current
          ?.closest("main")
          ?.querySelectorAll(".surface .reel[data-expanded]");
        const film = Array.from(films ?? [], (el) =>
          el.getBoundingClientRect(),
        ).find(
          (b) =>
            b.left <= point.x &&
            point.x <= b.right &&
            b.top <= point.y &&
            point.y <= b.bottom,
        );
        publish({ id: next.current++, at: { ...point }, film, text: "" });
        field.readOnly = false;
        field.hidden = false;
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
    cancel: () => finish(),
    commit: () => finish(true),
    dismiss(id) {
      if (current.current?.id === id) finish();
    },
    clearPage() {
      finish();
      publish();
    },
    reply(text) {
      const question = current.current;
      if (!question?.committed || question.closing || !text.trim()) return;
      publish({ ...question, reply: text });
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
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if ((event.key === "Enter" || event.key === "/") && !event.shiftKey) {
      event.preventDefault();
      if (!event.repeat) onSubmit();
      return;
    }
    if (!line || !pad) return;
    const offset = selection.backwards ? selection.start : selection.end;
    const p = caret(line, offset);
    const goal: Record<string, Point> = {
      ArrowUp: { x: p.x, y: p.y - leading },
      ArrowDown: { x: p.x, y: p.y + leading },
      Home: { x: 0, y: p.y },
      End: { x: area.inner, y: p.y },
    };
    if (!Object.hasOwn(goal, event.key)) return;
    event.preventDefault();
    const to =
      event.key === "ArrowUp" && p.y === baseline
        ? 0
        : event.key === "ArrowDown" && p.y === line.end.y
          ? pad.text.length
          : nearest(line, goal[event.key]);
    const anchor = selection.backwards ? selection.end : selection.start;
    select(event.shiftKey ? anchor : to, to);
  }

  function point(event: PointerEvent<HTMLDivElement>) {
    if (!editable || (event.type === "pointerdown" && event.button !== 0))
      return;
    event.preventDefault();
    event.stopPropagation();
    if (event.type === "pointerdown")
      input.current!.focus({ preventScroll: true });
    if (!line) return;
    const to = nearest(line, {
      x: event.clientX - frame.user.x,
      y: event.clientY - frame.user.y + baseline - leading / 2,
    });
    if (event.type === "pointerdown") {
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
    if (!pad?.text || !line || typeof Intl.Segmenter !== "function") return;
    const location = input.current!.selectionStart;
    const word = new Intl.Segmenter(undefined, { granularity: "word" })
      .segment(pad.text)
      .containing(Math.min(pad.text.length - 1, location));
    if (word) select(word.index, word.index + word.segment.length);
  }

  function note(body: ReturnType<typeof content>, rect: Rect, reply: boolean) {
    const writing = reply
      ? body.line && body.line.height <= rect.height
        ? body.line
        : undefined
      : line;
    const editing = editable && !reply;
    return (
      <div
        className="handwriting-note"
        data-writer={reply ? "agent" : "user"}
        style={{
          left: rect.x - frame.sheet.x,
          top: rect.y - frame.sheet.y,
          width: rect.width,
          height: rect.height,
        }}
      >
        {writing && (
          <Ink
            line={writing}
            text={body.text}
            reply={reply}
            origin={rect}
            pen={pen}
            strandTip={strandTip}
            animate={!closing && (reply || (editing && focused))}
            selection={editing && focused ? selection : undefined}
          />
        )}
        {!editing && (
          <div
            className={writing ? "handwriting-accessible" : "handwriting-plain"}
            role="group"
            aria-label={reply ? "Agent" : "You"}
            dir="auto"
          >
            {body.text}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="handwriting"
      ref={root}
      data-active={editable || undefined}
      style={{
        left: pane.x,
        top: pane.y,
        width: pane.width,
        height: pane.height,
      }}
    >
      {pad && (
        <div
          key={pad.id}
          className="handwriting-pad"
          data-closing={closing || filed || undefined}
          aria-hidden={closing || filed || undefined}
          style={{
            left: frame.sheet.x - pane.x,
            top: frame.sheet.y - pane.y,
            width: frame.sheet.width,
            height: frame.sheet.height,
          }}
          onPointerDown={editable ? point : undefined}
          onPointerMove={
            editable
              ? (e) => {
                  if (drag.current != null) point(e);
                }
              : undefined
          }
          onDoubleClick={editable ? selectWord : undefined}
          onPointerUp={() => {
            drag.current = null;
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        >
          {note(user, frame.user, false)}
          {agent && frame.agent && note(agent, frame.agent, true)}
        </div>
      )}
      <textarea
        ref={input}
        tabIndex={-1}
        aria-label="Write on the board"
        aria-description="Enter or slash to send. Shift and Enter for a new line."
        className={native ? "handwriting-plain" : "handwriting-input"}
        readOnly={!editable}
        hidden={!editable}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="send"
        dir="auto"
        wrap={native ? "soft" : "off"}
        style={
          pad
            ? {
                left: frame.user.x - pane.x + (native ? 0 : (cursor?.x ?? 0)),
                top:
                  frame.user.y -
                  pane.y +
                  (cursor && !native ? cursor.y - baseline : 0),
                width: native ? frame.user.width : undefined,
                height: native ? frame.user.height : undefined,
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
    </div>
  );
}
