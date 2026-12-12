import {
  AudioLines,
  Check,
  ChevronDown,
  Clapperboard,
  Clock3,
  Ellipsis,
  Pause,
  Play,
  X,
} from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { BoardCanvas } from "./useCanvas";
import { type Board as Scene, timings, voices, lines, time } from "./model";
import peaks from "./peaks.json";
import { type usePlayer } from "./audio";

const envelopes: Record<string, number[]> = peaks;
function assignment(board: Scene, id: string, index: number) {
  const shots = board.shots.flatMap((s, i) => (s.line === id ? [i] : []));
  if (shots.length === 1 && shots[0] === index) return time(timings[index]);
  return shots.length ? "Shot " + shots.map((i) => i + 1).join(", ") : "Unused";
}

export function Photo({ image }: { image: number }) {
  return (
    <span
      className="photo"
      style={{
        backgroundPosition:
          (image % 2 ? "100%" : "0") + " " + (image > 1 ? "100%" : "0"),
      }}
    />
  );
}

// The planning layer intercepts pointer events. Follow its existing hit test
// so overlapping cards still have a single lit edge, even at a different zoom.
function useEdgeLight(focus: string) {
  const board = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const focused =
      focus && board.current?.querySelector<HTMLElement>(".focus > [data-id]");
    let frame = 0;
    function light(card: HTMLElement) {
      const p = pointer.current;
      if (!p || reduced.matches) return;
      const r = card.getBoundingClientRect();
      const x = Math.round(((p.x - r.left) * 100) / r.width);
      const y = Math.round(((p.y - r.top) * 100) / r.height);
      if (x < 0 || y < 0 || x > 100 || y > 100) return;
      card.style.setProperty("--edge", `${x}% ${y}%`);
    }
    function move(e: PointerEvent) {
      cancelAnimationFrame(frame);
      if (e.buttons || reduced.matches || e.pointerType === "touch") return;
      const target = e.target as Element;
      const card = target.matches(".paper.plan")
        ? focused
        : target.closest<HTMLElement>("[data-id]");
      pointer.current = { x: e.clientX, y: e.clientY };
      if (card) frame = requestAnimationFrame(() => light(card));
    }
    if (focused) light(focused);
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
    };
  }, [focus]);
  return board;
}

// Menus move with their object, but their controls stay at reading size.
function Menu({
  kind,
  view,
  children,
}: {
  kind: "shot" | "line" | "cast";
  view: BoardCanvas["view"];
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = ref.current!;
    const parent = menu.parentElement!;
    const anchor =
      kind === "cast" ? parent.querySelector(".voice-picker")! : parent;
    const surface = parent.closest(".surface")!;
    function position() {
      const pane = surface.getBoundingClientRect();
      const base = parent.getBoundingClientRect();
      const rect = anchor.getBoundingClientRect();
      if (kind !== "cast") menu.style.width = rect.width + "px";
      const width = menu.offsetWidth,
        height = menu.offsetHeight;
      const left = kind === "cast" ? rect.right - width : rect.left;
      const x = Math.max(
        pane.left + 10,
        Math.min(left, pane.right - width - 10),
      );
      const dock = document.querySelector(".dock")?.getBoundingClientRect();
      const bottom =
        dock && x < dock.right && x + width > dock.left
          ? dock.top
          : pane.bottom;
      const min = pane.top + 10,
        max = bottom - height - 10;
      const above = rect.top - height - 10,
        below = rect.bottom + 8;
      const flip = kind === "line" ? above >= min : below > max;
      const y = Math.max(min, Math.min(flip ? above : below, max));
      menu.style.left = (x - base.left) / view.zoom + "px";
      menu.style.top = (y - base.top) / view.zoom + "px";
    }
    position();
    const observer = new ResizeObserver(position);
    for (const el of [menu, anchor, surface]) observer.observe(el);
    return () => observer.disconnect();
  }, [view, kind]);
  return (
    <div
      ref={ref}
      className={
        "popover " +
        (kind === "cast"
          ? "cast"
          : kind === "shot"
            ? "object"
            : "object line-edit")
      }
      style={{
        transform: "scale(" + 1 / view.zoom + ")",
        transformOrigin: "0 0",
        right: "auto",
        bottom: "auto",
      }}
    >
      {children}
    </div>
  );
}

export function Board({
  board,
  change,
  selected,
  select,
  player,
  focus,
  canvas,
  changed,
}: {
  board: Scene;
  change: (b: Scene) => void;
  selected: string;
  select: (id: string) => void;
  player: ReturnType<typeof usePlayer>;
  focus: string;
  canvas: BoardCanvas;
  changed: string[];
}) {
  const [draft, setDraft] = useState("");
  const light = useEdgeLight(focus);
  const active =
    player.playing === "board"
      ? timings.findLastIndex((t) => t <= player.elapsed)
      : -1;
  function edit(id: string) {
    // Enter and the caption's menu button can open a card without a face click.
    if (id !== "cast" && selected !== id) canvas.pick(id);
    setDraft(board.lines.find((l) => l.id === id)?.text ?? "");
    select(selected === id ? "" : id);
  }
  function apply(b: Scene) {
    change(b);
    select("");
  }
  const { view, layout, picked, dragging } = canvas;
  function tile(id: string, i: number) {
    const p = layout[id];
    const className = [
      "tile",
      picked.includes(id) ? (dragging ? "picked dragged" : "picked") : "",
      selected === id ? "selected" : "",
      focus === id ? "focus" : "",
      changed.includes(id) ? "changed" : "",
      active >= 0 && active === i ? "current" : "",
    ]
      .filter(Boolean)
      .join(" ");
    return {
      className,
      "data-card": id,
      style: {
        transform: p ? `translate3d(${p.x}px, ${p.y}px, 0)` : undefined,
        zIndex: selected === id ? 1000000 : (p?.z ?? 0),
      },
    };
  }
  const play = (id: string) => (
    <button
      className="mini-play"
      aria-label={(player.playing === id ? "Stop " : "Play ") + id}
      onClick={(e) => {
        e.stopPropagation();
        player.play(id);
      }}
    >
      {player.playing === id ? (
        <Pause size={12} fill="currentColor" />
      ) : (
        <Play size={12} fill="currentColor" />
      )}
    </button>
  );
  const close = (
    <button
      className="icon tiny"
      aria-label="Close menu"
      onClick={() => select("")}
    >
      <X />
    </button>
  );
  return (
    <div
      ref={light}
      className="board"
      style={{
        transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.zoom})`,
      }}
    >
      <div className="row-label">
        <Clapperboard />
        Shots<span className="count">4</span>
        <span className="spacer" />
        <span className="duration">
          <Clock3 />
          30 sec
        </span>
      </div>
      <div className="grid shots">
        {board.shots.map((shot, i) => (
          <div {...tile(shot.id, i)} key={shot.id}>
            <button
              className="shot"
              data-id={shot.id}
              aria-pressed={picked.includes(shot.id)}
              onClick={() => edit(shot.id)}
              aria-label={"Shot " + (i + 1) + " · " + shot.name}
            >
              <Photo image={shot.image} />
              <span className="stamp">{timings[i + 1] - timings[i]}s</span>
            </button>
            <div className="caption">
              <span>0{i + 1}</span>
              {shot.name}
              {shot.line !== board.lines[i].id && (
                <button
                  className="assigned"
                  onClick={() => player.play(shot.id)}
                  title="Hear the assigned line"
                >
                  {player.playing === shot.id ? <Pause /> : <AudioLines />}
                  {board.lines.find((l) => l.id === shot.line)?.name}
                </button>
              )}
              <span className="spacer" />
              <button
                className="icon tiny"
                onClick={() => edit(shot.id)}
                aria-label={"Edit " + shot.name}
              >
                <Ellipsis />
              </button>
            </div>
            {selected === shot.id && (
              <Menu kind="shot" view={view}>
                <div className="pop-head">
                  {shot.name}
                  {close}
                </div>
                <div className="option">
                  {play(shot.id)}
                  <label>
                    Voiceover
                    <select
                      value={shot.line}
                      onChange={(e) =>
                        apply({
                          ...board,
                          shots: board.shots.map((s) =>
                            s === shot ? { ...s, line: e.target.value } : s,
                          ),
                        })
                      }
                    >
                      {board.lines.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {shot.line !== board.lines[i].id && (
                  <button
                    className="restore"
                    onClick={() =>
                      apply({
                        ...board,
                        shots: board.shots.map((s) =>
                          s === shot ? { ...s, line: board.lines[i].id } : s,
                        ),
                      })
                    }
                  >
                    Restore {board.lines[i].name}
                  </button>
                )}
                <small>Swap shot with</small>
                <div className="choices">
                  {board.shots.map((s) => (
                    <button
                      disabled={s === shot}
                      title={s.name}
                      key={s.id}
                      onClick={() =>
                        apply({
                          ...board,
                          shots: board.shots.map((obj) =>
                            obj === shot
                              ? { ...obj, name: s.name, image: s.image }
                              : obj === s
                                ? { ...s, name: shot.name, image: shot.image }
                                : obj,
                          ),
                        })
                      }
                    >
                      <Photo image={s.image} />
                    </button>
                  ))}
                </div>
              </Menu>
            )}
          </div>
        ))}
      </div>
      <div className="row-label script">
        <AudioLines />
        Voiceover<span className="count">4</span>
        <span className="spacer" />
        <button className="voice-picker" onClick={() => edit("cast")}>
          <i className="swatch" />
          {board.lines.every((l) => l.voice === board.lines[0].voice)
            ? voices[board.lines[0].voice]
            : "Mixed voices"}
          <ChevronDown />
        </button>
        {selected === "cast" && (
          <Menu kind="cast" view={view}>
            {voices.map((voice, i) => (
              <button
                key={voice}
                onClick={() =>
                  apply({
                    ...board,
                    lines: board.lines.map((l) => ({ ...l, voice: i })),
                  })
                }
              >
                <i className={"swatch v" + i} />
                {voice}
                <small>{i ? "Deep" : "Warm"}</small>
                {board.lines.every((l) => l.voice === i) && <Check />}
              </button>
            ))}
          </Menu>
        )}
      </div>
      <div className="grid lines">
        {board.lines.map((line, i) => (
          <div
            {...tile(
              line.id,
              board.shots.findIndex(
                (s, j) => j === active && s.line === line.id,
              ),
            )}
            key={line.id}
          >
            <div
              className="script-card"
              data-id={line.id}
              aria-pressed={picked.includes(line.id)}
              tabIndex={0}
              role="button"
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.target === e.currentTarget)
                  edit(line.id);
              }}
              onClick={() => edit(line.id)}
            >
              <div className="meta">
                {play(line.id)}
                {line.name}
                <span className="spacer" />
                <span className="assignment">
                  {assignment(board, line.id, i)}
                </span>
              </div>
              <p>{line.text}</p>
              <span
                className={
                  "wave " + (player.playing === line.id ? "playing" : "")
                }
              >
                {envelopes[line.voice + "-" + lines.indexOf(line.text)]?.map(
                  (height, j) => (
                    <i
                      key={j}
                      style={{ height, animationDelay: -j * 0.034 + "s" }}
                    />
                  ),
                ) ?? <small>Edited · Play to hear</small>}
              </span>
            </div>
            {selected === line.id && (
              <Menu kind="line" view={view}>
                <div className="pop-head">
                  {play(line.id)}
                  {line.name}
                  <span className="spacer" />
                  {close}
                </div>
                <textarea
                  value={draft}
                  maxLength={120}
                  onChange={(e) => setDraft(e.target.value)}
                  aria-label="Script wording"
                />
                {line.text !== lines[i] && (
                  <button
                    className="restore"
                    onClick={() => setDraft(lines[i])}
                  >
                    Restore original wording
                  </button>
                )}
                <div className="option">
                  <select
                    aria-label="Voice"
                    value={line.voice}
                    onChange={(e) =>
                      change({
                        ...board,
                        lines: board.lines.map((l) =>
                          l === line ? { ...l, voice: +e.target.value } : l,
                        ),
                      })
                    }
                  >
                    {voices.map((v, j) => (
                      <option key={v} value={j}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <button
                    className="dark"
                    disabled={!draft.trim()}
                    onClick={() =>
                      apply({
                        ...board,
                        lines: board.lines.map((l) =>
                          l === line ? { ...l, text: draft.trim() } : l,
                        ),
                      })
                    }
                  >
                    Apply
                  </button>
                </div>
              </Menu>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
