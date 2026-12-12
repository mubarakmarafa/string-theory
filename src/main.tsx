import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  Check,
  ChevronDown,
  CircleHelp,
  CornerDownLeft,
  LockKeyhole,
  Mic,
  Minus,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Undo2,
  X,
} from "lucide-react";
import "@fontsource-variable/inter";
import { useCanvas, type Layout } from "./useCanvas";
import { Board } from "./Board";
import { Field } from "./Field";
import { connection } from "./fieldLinks";
import { Strand } from "./Strand";
import { usePlayer, useSpeech, request } from "./audio";
import {
  type Board as Scene,
  type Mark,
  type Speech,
  type Point,
  type Phase,
  initial,
  keys,
  classify,
  hit,
  distance,
  describe,
  time,
  sample,
  wordsAt,
} from "./model";
import { slots } from "./budget.mjs";
import "./style.css";

const point = (e: { clientX: number; clientY: number }) => ({
  x: e.clientX,
  y: e.clientY,
});
type Snapshot = { board: Scene; layout: Layout };
function boxes() {
  const stack = (el: HTMLElement) =>
    Number(el.closest<HTMLElement>(".tile")?.style.zIndex || 0);
  return new Map(
    Array.from(document.querySelectorAll<HTMLElement>("[data-id]"))
      .reverse()
      .sort((a, b) => stack(b) - stack(a))
      .map((el) => [el.dataset.id!, el.getBoundingClientRect()]),
  );
}
// Keep the handle clear of the moving dots, even for a short gap.
function linkHandle(
  a: DOMRect,
  b: DOMRect,
  faces: Map<string, DOMRect>,
  zoom: number,
  handles: Point[],
) {
  const line = connection(a, b);
  if (!line || Math.abs(line.end.y - line.start.y) < 58)
    return { x: b.x + b.width / 2, y: b.top - 20 };
  const x = (line.start.x + line.end.x) / 2;
  const y = (line.start.y + line.end.y) / 2;
  const side =
    x > innerWidth - 290 ? -1 : x < 290 ? 1 : Math.sign(b.x - a.x) || 1;
  // Try the middle of the gap first. Allow for the caption below a shot.
  for (const shift of [0, 30, -30, 60, -60]) {
    for (const dir of [side, -side]) {
      const p = { x: x + dir * 142, y: y + shift };
      if (
        p.x < 126 ||
        p.x > innerWidth - 126 ||
        p.y < 84 ||
        p.y > innerHeight - 100
      )
        continue;
      if (
        handles.some(
          (q) => Math.abs(p.x - q.x) < 240 && Math.abs(p.y - q.y) < 31,
        )
      )
        continue;
      if (
        [...faces].some(
          ([id, r]) =>
            p.x > r.left - 120 &&
            p.x < r.right + 120 &&
            p.y > r.top - 22 &&
            p.y < r.bottom + 22 + (id.startsWith("shot") ? 34 * zoom : 0),
        )
      )
        continue;
      return p;
    }
  }
  return { x: x + side * 142, y };
}
function Studio() {
  const [board, setBoard] = useState(initial),
    [past, history] = useState<Snapshot[]>([]),
    [future, redoStack] = useState<Snapshot[]>([]);
  const [phase, setPhase] = useState<Phase>("idle"),
    [marks, setMarks] = useState<Mark[]>([]),
    [said, setSaid] = useState<Speech[]>([]);
  const [selected, select] = useState(""),
    [layout, setLayout] = useState<Layout>({}),
    [focus, setFocus] = useState("");
  const [label, setLabel] = useState(""),
    [changed, setChanged] = useState<string[]>([]),
    [error, setError] = useState("");
  const [access, setAccess] = useState(""),
    [code, setCode] = useState(""),
    [name, setName] = useState("Sola — Summer spot");
  const live = useRef<Mark | null>(null),
    pointer = useRef<Point | null>(null),
    strandTip = useRef<(Point & { energy: number }) | null>(null),
    areas = useRef(new Map<string, DOMRect>()),
    speech = useRef<Speech[]>([]);
  // A key can arrive before React has painted the hover state.
  const cursor = useRef<Point | null>(null);
  useEffect(() => {
    const trace = (event: PointerEvent) => {
      cursor.current = point(event);
    };
    window.addEventListener("pointermove", trace, true);
    return () => window.removeEventListener("pointermove", trace, true);
  }, []);
  const previous = useRef<Scene | null>(null),
    active = useRef(0),
    noticeTimer = useRef(0);
  const saved = useRef<{
    marks: Mark[];
    said: Speech[];
    label: string;
    before: Scene;
  } | null>(null);
  const planning = phase === "plan",
    working = phase === "working",
    review = phase === "review",
    done = phase === "done",
    idle = phase === "idle";
  function notice(message: string) {
    setError(message);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setError(""), 4700);
    if (message.includes("demo code")) select("access");
  }
  const player = usePlayer(board, notice);
  const canvas = useCanvas({
    layout,
    commit: (next) => replace(board, next),
    enabled: idle,
    select,
    onSpaceTap: () => player.play("board"),
  });
  const { zoom } = canvas.camera;
  const markList = useRef(marks);
  markList.current = marks;
  function remeasure() {
    if (
      !saved.current &&
      !markList.current.length &&
      !live.current &&
      !planning
    )
      return;
    const before = areas.current;
    const after = boxes();
    areas.current = after;
    const anchor = before.get("shot1"),
      base = after.get("shot1");
    if (!anchor || !base) return;
    const adjust = (marks: Mark[]) =>
      marks.map((m) => {
        const points = m.points.map((p, i) => {
          const id =
            hit(p, before, 20) ??
            (i === 0 ? m.from : i === m.points.length - 1 ? m.to : undefined);
          const old = id ? before.get(id)! : anchor;
          const box = id ? after.get(id)! : base;
          return {
            x: box.left + ((p.x - old.left) * box.width) / old.width,
            y: box.top + ((p.y - old.top) * box.height) / old.height,
          };
        });
        return { ...m, points };
      });
    if (markList.current.length) setMarks(adjust);
    if (saved.current) saved.current.marks = adjust(saved.current.marks);
  }
  useLayoutEffect(remeasure, [
    canvas.camera.x,
    canvas.camera.y,
    zoom,
    planning,
  ]);
  useEffect(() => {
    window.addEventListener("resize", remeasure);
    return () => window.removeEventListener("resize", remeasure);
  }, [planning]);
  const mic = useSpeech(
    (s) => {
      speech.current = [...speech.current, s];
      setSaid(speech.current);
      setMarks((old) =>
        old.map((m) =>
          m.at <= s.end && m.end >= s.start ? { ...m, voice: s.start } : m,
        ),
      );
    },
    (start) =>
      setMarks((old) =>
        old.filter((m) => m.kind !== "hover" || m.voice !== start),
      ),
    notice,
  );
  const recordFocus = mic.focus;
  useEffect(() => {
    if (!mic.recording || !focus || !planning) return;
    const at = Date.now();
    // Ignore cards crossed on the way to the one being discussed.
    const timer = window.setTimeout(() => {
      const p = pointer.current;
      if (!p || live.current || hit(p, areas.current) !== focus) return;
      const old = markList.current;
      const last = old.at(-1);
      if (old.length >= slots - 1) return;
      const voice = recordFocus(focus, at);
      if (
        voice === undefined ||
        (last?.kind === "link" && (last.to === focus || last.from === focus))
      )
        return;
      const visit: Mark = {
        kind: "hover",
        through: [focus],
        points: [p],
        from: focus,
        to: focus,
        at,
        end: at,
        voice,
      };
      // A revisit updates the same small pin. The speech keeps every visit in order.
      const others = old.filter((m) => !(m.to === focus && m.kind === "hover"));
      if (old.some((m) => m.kind === "point" && m.to === focus)) return;
      setMarks([...others, visit]);
    }, 300);
    return () => clearTimeout(timer);
  }, [mic.recording, focus, planning]);
  function replace(next: Scene, nextLayout = layout) {
    setLayout(nextLayout);
    player.stop();
    history([...past, { board, layout }]);
    redoStack([]);
    setBoard(next);
    saved.current = null;
    setChanged([]);
  }
  function undo() {
    if (!past.length) return;
    select("");
    player.stop();
    setBoard(past.at(-1)!.board);
    setLayout(past.at(-1)!.layout);
    history(past.slice(0, -1));
    redoStack([{ board, layout }, ...future]);
    setChanged([]);
    saved.current = null;
  }
  function redo() {
    if (!future.length) return;
    select("");
    player.stop();
    history([...past, { board, layout }]);
    setBoard(future[0].board);
    setLayout(future[0].layout);
    redoStack(future.slice(1));
    saved.current = null;
  }
  function reset() {
    active.current++;
    mic.cancel();
    setMarks([]);
    setSaid([]);
    speech.current = [];
    setFocus("");
    setLabel("");
    setPhase("idle");
    setChanged([]);
    live.current = null;
    pointer.current = null;
    previous.current = null;
    select("");
  }
  function start(p?: Point) {
    reset();
    player.stop();
    setPhase("plan");
    areas.current = boxes();
    pointer.current = p ?? { x: innerWidth / 2, y: innerHeight - 175 };
  }
  function pullBack(keep = true) {
    const last = saved.current;
    if (!last) return;
    if (last.before !== board) undo();
    start();
    if (keep) {
      setMarks(last.marks);
      setSaid(last.said);
      speech.current = last.said;
    }
    saved.current = null;
  }
  function begin(p: Point) {
    if (marks.length >= slots - 1)
      return notice("Send this plan or undo a mark first.");
    areas.current = boxes();
    pointer.current = p;
    const at = Date.now();
    live.current = {
      from: hit(p, areas.current),
      at,
      end: at,
      points: [p],
      through: [],
      kind: "stroke",
      voice: mic.recording ? at : undefined,
    };
  }
  function move(p: Point) {
    if (!planning) return;
    pointer.current = p;
    const id = hit(p, areas.current);
    setFocus(id ?? "");
    const path = live.current?.points;
    if (path && distance(path.at(-1)!, p) > 1.5) path.push(p);
  }
  function finish(p: Point) {
    if (!live.current) return;
    move(p);
    const m = classify(live.current, areas.current);
    if (m.kind === "link") {
      // Keep the gesture's direction, even when only a few pointer events arrive.
      m.through = Array.from(new Set([m.from!, ...m.through, m.to!]));
    }
    live.current = null;
    setMarks((old) => [
      ...old.filter(
        (x) => !(x.kind === "hover" && (x.to === m.from || x.to === m.to)),
      ),
      m,
    ]);
  }
  function toggleVoice() {
    if (planning && access === "locked") return select("access");
    if (!planning || mic.busy) return;
    player.stop();
    void mic.toggle();
  }
  async function send() {
    if (!planning || live.current || (mic.busy && !mic.pending.current)) return;
    if (access === "locked") return select("access");
    const token = ++active.current;
    const count = speech.current.length;
    if (mic.recording) await mic.toggle();
    else if (mic.busy) await mic.pending.current;
    if (
      active.current !== token ||
      ((mic.recording || mic.busy) && speech.current.length === count)
    )
      return;
    if (!markList.current.length && !speech.current.length)
      return notice("Mark a shot or speak before pressing Enter.");
    const segments = speech.current;
    if (
      !markList.current.length &&
      !segments.some((s) => s.focus.length) &&
      segments.some((s) => /\b(this|that|here|these|it)\b/i.test(s.text)) &&
      !segments.some((s) =>
        /\b(shot|line) (one|two|three|four|[1-4])\b/i.test(s.text),
      )
    ) {
      notice("Which object? Tap it, then press Enter again.");
      return;
    }
    const submitted = markList.current;
    const plan = submitted.map((m) => ({
      ...m,
      points: sample(m.points, 32).map((p) => [
        Math.round(p.x),
        Math.round(p.y),
      ]),
      speech: segments
        .filter((s) => m.at <= s.end && m.end >= s.start)
        .map((s) => wordsAt(m, s)),
    }));
    previous.current = board;
    setPhase("working");
    setFocus("");
    setLabel("Reading your marks…");
    try {
      const res = await request("direct", {
        board,
        layout: Object.fromEntries(
          [...boxes()].map(([id, r]) => [
            id,
            [r.x, r.y, r.width, r.height].map(Math.round),
          ]),
        ),
        marks: plan,
        speech: segments,
        canUndo: !!past.length,
      });
      const result = await res.json();
      if (token !== active.current) return;
      const reply = result.report as string;
      if (result.undo) {
        undo();
        reset();
        notice(reply);
        return;
      }
      if (result.changed.length) replace(result.board);
      setChanged(result.changed);
      setLabel(reply);
      saved.current = {
        marks: submitted,
        said: segments,
        label: reply,
        before: board,
      };
      setPhase(result.review ? "review" : "done");
      player.playText(reply.slice(0, 160)).catch((e) => {
        if (e.name !== "AbortError") notice(e.message);
      });
    } catch (e) {
      if (token === active.current) {
        setPhase("plan");
        setLabel("");
        notice((e as Error).message);
      }
    }
  }
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => {
      setPhase("idle");
      setMarks([]);
      setChanged([]);
      setSaid([]);
      speech.current = [];
      setLabel("");
    }, 2000);
    return () => clearTimeout(t);
  }, [done]);
  useEffect(() => {
    request("status", {})
      .then((r) => r.json())
      .then((r) => setAccess(r.access))
      .catch(() => notice("Studio connection unavailable."));
  }, []);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (selected) select("");
        else if (review || done) pullBack();
        else if (!idle) reset();
        else player.stop();
        return;
      }
      if (
        (e.target as HTMLElement).matches("input,textarea,select") ||
        canvas.busy ||
        e.repeat
      )
        return;
      const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && k === "z") {
        e.preventDefault();
        if (planning) undoMark();
        else if (idle) e.shiftKey ? redo() : undo();
        return;
      }
      if (e.metaKey || e.altKey || e.ctrlKey) return;
      if (k === keys.pull && idle) {
        start(cursor.current ?? undefined);
        if (cursor.current) setFocus(hit(cursor.current, areas.current) ?? "");
      } else if (k === keys.voice && review) {
        pullBack();
        void mic.toggle();
      } else if (k === keys.voice) toggleVoice();
      else if (k === "enter" && planning) {
        e.preventDefault();
        void send();
      } else if (k === "backspace" && planning) undoMark();
      else if (k === "?" && idle) select("help");
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });
  const drag = useRef<Point | null>(null);
  useEffect(() => {
    // A pull passes over other cards on its way out. Only the landing
    // counts. Once released, every subsequent stroke records the full path.
    function follow(e: PointerEvent) {
      if (planning && !(e.target as HTMLElement).closest(".paper"))
        move(point(e));
    }
    function drop(e: PointerEvent) {
      if (!drag.current) return;
      drag.current = null;
      const p = point(e);
      if (planning && e.type === "pointerup" && hit(p, areas.current)) {
        begin(p);
        finish(p);
      }
    }
    window.addEventListener("pointermove", follow);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", drop);
    return () => {
      window.removeEventListener("pointermove", follow);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", drop);
    };
  });
  const pick = marks.at(-1);
  const targets =
    pick?.kind === "link" ? [pick.from!, pick.to!] : (pick?.through ?? []);
  const activeIds = [
    ...new Set(
      marks.flatMap((m) => (m.kind === "link" ? [m.from!, m.to!] : m.through)),
    ),
  ];
  // During a plan only show proposed links. Back at rest, the changed
  // assignments are part of the scene and can follow subsequent moves.
  const pairs = idle
    ? board.shots.flatMap((s, i) =>
        s.line === board.lines[i].id ? [] : [{ from: s.id, to: s.line }],
      )
    : marks.flatMap((m) =>
        m.kind === "link" ? [{ from: m.from!, to: m.to! }] : [],
      );
  const source = live.current?.from;
  if (planning && source && focus && focus !== source)
    pairs.push({ from: source, to: focus });
  // Repeated instructions can refer to the same gap. Only the most recent
  // direction drives its pulse. The agent still gets every gesture in order.
  const links = Array.from(
    new Map(
      pairs.map((pair) => [[pair.from, pair.to].sort().join(":"), pair]),
    ).values(),
  );
  const handles: Point[] = [];
  const recording = mic.recording;
  const boardPlaying = player.playing === "board";
  const close = (
    <button
      type="button"
      className="icon"
      aria-label="Close"
      onClick={() => select("")}
    >
      <X />
    </button>
  );
  const retarget = useRef<{
    index: number;
    origin: Point;
    dragged: boolean;
  } | null>(null);
  function correct(point: Point) {
    const edit = retarget.current;
    if (!edit) return;
    if (!edit.dragged && distance(point, edit.origin) < 5) return;
    if (!edit.dragged && (done || review)) pullBack();
    edit.dragged = true;
    const old = marks[edit.index];
    const beginning = old.points[0];
    const path = Array.from({ length: 32 }, (_, i) => {
      const k = i / 31;
      return {
        x: beginning.x + (point.x - beginning.x) * k,
        y:
          beginning.y +
          (point.y - beginning.y) * k +
          20 * Math.sin(Math.PI * k),
      };
    });
    const updated = classify({ ...old, points: path }, areas.current);
    setFocus(updated.to ?? "");
    setMarks((list) => list.map((m, j) => (j === edit.index ? updated : m)));
  }
  function removeMark(mark?: Mark) {
    if (!mark) return;
    if (mark.kind === "hover" && mark.to) {
      mic.forget(mark.to);
      speech.current = speech.current.map((s) => ({
        ...s,
        focus: s.focus.filter((f) => f.id !== mark.to),
      }));
      setSaid(speech.current);
    }
    setMarks(marks.filter((m) => m !== mark));
  }
  const undoMark = () => removeMark(marks.at(-1));
  return (
    <main
      onPointerDown={(e) => {
        if (!(e.target as HTMLElement).closest("button,.popover,.script-card"))
          select("");
      }}
    >
      <header>
        <img className="brand" src="/loop.svg" alt="String Theory" />
        <i className="divider" />
        <button
          className="title"
          disabled={!idle}
          onClick={() => select(selected === "project" ? "" : "project")}
        >
          {name}
          <ChevronDown />
        </button>
        {selected === "project" && (
          <div className="popover project">
            <label>
              Project name
              <input
                aria-label="Project name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") select("");
                }}
                maxLength={42}
              />
            </label>
            <button
              onClick={() => {
                reset();
                canvas.clearSelection();
                replace(initial, {});
                requestAnimationFrame(canvas.fit);
              }}
            >
              <RotateCcw />
              Reset board
            </button>
          </div>
        )}
        <span className="spacer" />
        <button
          className="icon"
          aria-label="Undo"
          title="Undo"
          disabled={planning ? !marks.length : !idle || !past.length}
          onClick={planning ? undoMark : undo}
        >
          <Undo2 />
        </button>
        <button
          className="icon"
          aria-label="Redo"
          title="Redo"
          disabled={!idle || !future.length}
          onClick={redo}
        >
          <Redo2 />
        </button>
        <i className="divider" />
        {access === "locked" && (
          <button className="unlock" onClick={() => select("access")}>
            <LockKeyhole />
            Unlock live tools
          </button>
        )}
        <button
          className="dark preview"
          disabled={!idle}
          onClick={() => player.play("board")}
        >
          {boardPlaying ? (
            <>
              <Pause fill="currentColor" />
              Stop {time(player.elapsed)}
            </>
          ) : (
            <>
              <Play fill="currentColor" />
              Play ad
            </>
          )}
        </button>
      </header>
      <section className="surface" inert={!idle} {...canvas.surfaceProps}>
        <Field
          camera={canvas.camera}
          working={working ? activeIds : []}
          changed={changed}
          strand={strandTip}
          links={links}
        />
        <Board
          board={board}
          change={replace}
          selected={selected}
          select={select}
          player={player}
          focus={focus}
          {...canvas.boardProps}
          changed={changed}
        />
        {canvas.overlay}
        {boardPlaying && (
          <div
            className="progress"
            style={{ width: (100 * player.elapsed) / 30 + "%" }}
          />
        )}
      </section>
      <Strand
        phase={phase}
        marks={marks}
        live={live}
        pointer={pointer}
        strandTip={strandTip}
        areas={areas}
        level={mic.level}
        reply={player.replyLevel}
        speaking={player.speaking}
      />
      {!idle && (
        <div
          className={"paper " + phase}
          onPointerDown={(e) => {
            if (done) {
              reset();
              return;
            }
            if (review) {
              pullBack(false);
              begin(point(e));
              e.currentTarget.setPointerCapture(e.pointerId);
              return;
            }
            if (!planning || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            begin(point(e));
          }}
          onPointerMove={(e) => move(point(e))}
          onPointerUp={(e) => finish(point(e))}
          onPointerCancel={() => {
            live.current = null;
            setFocus("");
          }}
        />
      )}
      {marks.map((m, i) => {
        const box = m.to && areas.current.get(m.to);
        const mid =
          m.kind === "link"
            ? linkHandle(
                areas.current.get(m.from!)!,
                areas.current.get(m.to!)!,
                areas.current,
                zoom,
                handles,
              )
            : box && (m.kind === "point" || m.kind === "hover")
              ? { x: box.right - 56, y: box.y - 6 }
              : m.kind === "circle"
                ? {
                    ...m.points.reduce((top, p) => (p.y < top.y ? p : top)),
                    y: Math.min(...m.points.map((p) => p.y)) - 10,
                  }
                : sample(m.points, 3)[1];
        handles.push(mid);
        const ids = m.kind === "link" ? [m.from!, m.to!] : m.through;
        const segment = said.findLast((s) => s.end >= m.at && s.start <= m.end);
        const transcript = segment && wordsAt(m, segment);
        const explanation = label || transcript;
        const assignment =
          m.kind === "link" && m.from?.slice(0, 4) !== m.to?.slice(0, 4);
        return (
          <div key={i}>
            <button
              className={`tag ${phase} ${m.kind}`}
              aria-label={
                m.kind === "hover"
                  ? "Voice focus on " + describe(board, m.to!)
                  : undefined
              }
              onPointerDown={(e) => {
                if (working || m.kind !== "link") return;
                e.currentTarget.setPointerCapture(e.pointerId);
                retarget.current = {
                  index: i,
                  origin: point(e),
                  dragged: false,
                };
              }}
              onPointerMove={(e) => {
                if (retarget.current?.index === i) {
                  pointer.current = point(e);
                  correct(point(e));
                }
              }}
              onPointerCancel={() => {
                retarget.current = null;
              }}
              onPointerUp={(e) => {
                if (retarget.current?.dragged) {
                  correct(point(e));
                  setFocus("");
                }
              }}
              style={{
                left: Math.min(innerWidth - 135, Math.max(135, mid.x)),
                top: Math.max(74, Math.min(innerHeight - 40, mid.y - 13)),
              }}
              onClick={() => {
                const wasDragged = retarget.current?.dragged;
                retarget.current = null;
                if (wasDragged) return;
                if (review || done) pullBack();
                else if (planning) removeMark(m);
              }}
              title={explanation ? undefined : "Remove mark"}
            >
              {assignment && <em>{planning ? "Link" : "Voiceover"}</em>}
              {ids.map((id, j) => (
                <span key={id}>
                  {j > 0 && <ArrowRight />}
                  {describe(previous.current ?? board, id)}
                </span>
              ))}
              {!ids.length && m.kind}
              {(transcript || m.kind === "hover") && <Mic />}
              {explanation && (
                <span className="explanation">{explanation}</span>
              )}
              {planning && <X />}
            </button>
          </div>
        );
      })}
      <div className="zoom floating">
        <button
          aria-label="Zoom out"
          disabled={!idle || zoom <= 0.15}
          onClick={() => canvas.zoomBy(1 / 1.15)}
        >
          <Minus />
        </button>
        <button disabled={!idle} title="Fit board (F)" onClick={canvas.fit}>
          {Math.round(zoom * 100)}%
        </button>
        <button
          aria-label="Zoom in"
          disabled={!idle || zoom >= 4}
          onClick={() => canvas.zoomBy(1.15)}
        >
          <Plus />
        </button>
      </div>
      <button
        className="help icon floating"
        aria-label="How to use the string"
        onClick={() => select(selected === "help" ? "" : "help")}
      >
        <CircleHelp />
      </button>
      <div className={"dock " + phase}>
        {idle ? (
          <button
            className="pull"
            onPointerDown={(e) => {
              if (e.button === 0) {
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = point(e);
              }
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              const p = point(e);
              if (idle && distance(drag.current, p) > 6) start(p);
            }}
            onPointerUp={(e) => {
              drag.current = null;
              if (idle) start(point(e));
            }}
            onClick={(e) => {
              if (!e.detail) start();
            }}
          >
            <span className="ball" aria-hidden />
            <span>
              Pull string <kbd>{keys.pull}</kbd>
            </span>
          </button>
        ) : (
          <>
            {planning && <span className="ball departing" aria-hidden />}
            <div className="hint" aria-live="polite">
              {label ||
                (mic.busy
                  ? "Transcribing…"
                  : recording
                    ? "Listening…"
                    : said.at(-1)?.text ||
                      (targets.length
                        ? "Point to another object or press Enter to send"
                        : "Point and speak, click a card or drag between two"))}
            </div>
            <div className="tools floating">
              <button
                className="reel"
                title="Put string away"
                disabled={working}
                onClick={() => (review || done ? pullBack() : reset())}
              >
                <X />
              </button>
              {planning && (
                <>
                  <button
                    className={recording ? "recording" : ""}
                    onClick={toggleVoice}
                    disabled={mic.busy}
                  >
                    <Mic />
                    {recording ? "Stop" : "Voice"}
                    <kbd>{keys.voice}</kbd>
                  </button>
                  <i className="divider" />
                  <button
                    className="icon"
                    aria-label="Remove last mark"
                    disabled={!marks.length}
                    onClick={undoMark}
                  >
                    <Undo2 />
                  </button>
                  <span className="send" title="Press Enter to send your plan">
                    <kbd>
                      Enter <CornerDownLeft />
                    </kbd>{" "}
                    to send
                  </span>
                </>
              )}
              {working && <button onClick={reset}>Cancel</button>}
              {(review || done) && (
                <>
                  <button onClick={() => pullBack()}>
                    <Undo2 />
                    Pull back
                  </button>
                  <button onClick={() => pullBack(false)}>Redraw</button>
                  <button
                    onClick={() => {
                      pullBack();
                      void mic.toggle();
                    }}
                  >
                    <Mic />
                    Correct
                  </button>
                  {!!changed.length && (
                    <button className="dark" onClick={reset}>
                      <Check />
                      Keep
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
      {idle && saved.current && (
        <button className="recall floating" onClick={() => pullBack()}>
          <Undo2 />
          Pull back last string
        </button>
      )}
      {error && (
        <div className="toast" role="status">
          {error}
        </div>
      )}
      {selected === "help" && (
        <div className="popover guide">
          <div className="pop-head">Using the string{close}</div>
          <p>
            Try connecting <b>First look</b> to <b>Line 3</b>. Press Enter, then
            play the shot to hear the change.
          </p>
          {[
            [keys.pull, "Pull the string"],
            [keys.voice, "Toggle voice"],
            ["Enter", "Send your plan"],
            ["⌘ Z", "Undo a mark or edit"],
            ["Esc", "Put string away"],
            ["F", "Fit the board"],
            ["Space + drag", "Pan the board"],
          ].map(([k, t]) => (
            <div className="key" key={k}>
              {t}
              <kbd>{k}</kbd>
            </div>
          ))}
          <p>
            Drag cards to arrange them. Shift-click to select several. With the
            string out, start in open space to draw freely. Rest on a card while
            talking to attach words to it.
          </p>
          <p>
            Got the wrong line? Drag its label to a different line or say which
            line you meant.
          </p>
        </div>
      )}
      {selected === "access" && (
        <form
          className="popover access"
          onSubmit={async (e) => {
            e.preventDefault();
            sessionStorage.setItem("demo", code);
            const data = await (await request("status", {})).json();
            if (data.access === "locked") {
              sessionStorage.removeItem("demo");
              notice("Check the demo code.");
              return;
            }
            setAccess("open");
            setCode("");
            select("");
          }}
        >
          <div className="pop-head">Live agent & voice{close}</div>
          <input
            type="password"
            placeholder="Private demo code"
            aria-label="Private demo code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button className="dark">Unlock</button>
        </form>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Studio />);
