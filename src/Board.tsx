import {
  AudioLines,
  Check,
  ChevronDown,
  Clapperboard,
  Clock3,
  Ellipsis,
  Pause,
  Film,
  LoaderCircle,
  Play,
  SlidersHorizontal,
} from "lucide-react";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { BoardCanvas } from "./useCanvas";
import { type Board as Scene, timings, voices, lines, time } from "./model";
import { Motion } from "./Photo";
import { useClip } from "./CutPlayer";
import peaks from "./peaks.json";
import { type usePlayer } from "./audio";

const envelopes: Record<string, number[]> = peaks;
function assignment(board: Scene, id: string, index: number) {
  const shots = board.shots.flatMap((s, i) => (s.line === id ? [i] : []));
  if (shots.length === 1 && shots[0] === index) return time(timings[index]);
  return shots.length ? "Shot " + shots.map((i) => i + 1).join(", ") : "Unused";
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

function VoiceMenu({
  view,
  children,
}: {
  view: BoardCanvas["view"];
  children: ReactNode;
}) {
  return (
    <div
      className="popover cast"
      style={{
        transform: "scale(" + 1 / view.zoom + ")",
        transformOrigin: "top right",
      }}
    >
      {children}
    </div>
  );
}

function ClipFace({
  board,
  asset,
  player,
  active = false,
  picked,
  click,
  inspect,
}: {
  board: Scene;
  asset: Scene["shots"][number] | Scene["cuts"][number];
  player: ReturnType<typeof usePlayer>;
  active?: boolean;
  picked: boolean;
  click: (id: string, detail: number) => void;
  inspect: (id: string) => void;
}) {
  const { id, name } = asset;
  const {
    picture,
    enabled,
    playing,
    state,
    at,
    end,
    player: transport,
  } = useClip(board, asset, player);
  const action = playing ? "Pause" : enabled ? "Resume" : "Play";
  return (
    <>
      <button
        className="shot"
        data-id={id}
        aria-pressed={picked}
        aria-label={
          "image" in asset
            ? "Shot " + (board.shots.indexOf(asset) + 1) + " · " + name
            : name
        }
        onClick={(e) => click(id, e.detail)}
        onDoubleClick={(e) => {
          if (!e.shiftKey) inspect(id);
        }}
      >
        {picture}
        {active && "image" in asset && (
          <Motion image={asset.image} look={asset.look} />
        )}
        {enabled && (
          <span className="clip-progress">
            <span style={{ transform: "scaleX(" + at / end + ")" }} />
          </span>
        )}
      </button>
      <button
        className="stamp clip-toggle"
        aria-label={action + " " + name}
        onClick={() => {
          if (!enabled) player.previewClip(id);
          else if (playing) transport.current?.pause();
          else void transport.current?.play();
        }}
      >
        {state === "loading" ? (
          <LoaderCircle className="cut-loading" />
        ) : playing ? (
          <Pause fill="currentColor" />
        ) : (
          <Play fill="currentColor" />
        )}
        {Math.ceil(end - at)}s
      </button>
    </>
  );
}

export function Board({
  board,
  change,
  inspect,
  selected,
  select,
  player,
  focus,
  canvas,
  changed,
}: {
  board: Scene;
  inspect: (id: string) => void;
  change: (b: Scene) => void;
  selected: string;
  select: (id: string) => void;
  player: ReturnType<typeof usePlayer>;
  focus: string;
  canvas: BoardCanvas;
  changed: string[];
}) {
  const light = useEdgeLight(focus);
  const active =
    player.playing === "board" && !player.preparing
      ? timings.findLastIndex((t) => t <= player.elapsed)
      : -1;
  function click(id: string, detail: number) {
    if (detail === 0) canvas.pick(id);
    select("");
  }
  const { view, layout, picked, dragging } = canvas;
  function tile(id: string, i: number) {
    const p = layout[id];
    const className = [
      "tile",
      picked.includes(id) ? (dragging ? "picked dragged" : "picked") : "",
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
        zIndex: p?.z ?? 0,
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
  return (
    <div
      ref={light}
      className="board"
      style={{
        transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.zoom})`,
      }}
    >
      {board.cuts.map((cut) => {
        const props = tile(cut.id, -1);
        return (
          <div key={cut.id} {...props} className={props.className + " joined"}>
            <ClipFace
              board={board}
              asset={cut}
              player={player}
              picked={picked.includes(cut.id)}
              click={click}
              inspect={inspect}
            />
            <div className="caption">
              <Film />
              {cut.name}
              <span className="spacer" />
              <button
                className="icon tiny"
                title="Inspect (⌘I)"
                aria-label={"Inspect " + cut.name}
                onClick={() => inspect(cut.id)}
              >
                <SlidersHorizontal />
              </button>
            </div>
          </div>
        );
      })}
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
            <ClipFace
              board={board}
              asset={shot}
              player={player}
              active={active === i}
              picked={picked.includes(shot.id)}
              click={click}
              inspect={inspect}
            />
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
                onClick={() => inspect(shot.id)}
                title="Inspect (⌘I)"
                aria-label={"Inspect " + shot.name}
              >
                {shot.look ? <SlidersHorizontal /> : <Ellipsis />}
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="row-label script">
        <AudioLines />
        Voiceover<span className="count">4</span>
        <span className="spacer" />
        <button
          className="voice-picker"
          onClick={() => select(selected === "cast" ? "" : "cast")}
        >
          <i className="swatch" />
          {board.lines.every((l) => l.voice === board.lines[0].voice)
            ? voices[board.lines[0].voice]
            : "Mixed voices"}
          <ChevronDown />
        </button>
        {selected === "cast" && (
          <VoiceMenu view={view}>
            {voices.map((voice, i) => (
              <button
                key={voice}
                onClick={() => {
                  select("");
                  change({
                    ...board,
                    lines: board.lines.map((l) => ({ ...l, voice: i })),
                  });
                }}
              >
                <i className={"swatch v" + i} />
                {voice}
                <small>{i ? "Deep" : "Warm"}</small>
                {board.lines.every((l) => l.voice === i) && <Check />}
              </button>
            ))}
          </VoiceMenu>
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
                  click(line.id, 0);
              }}
              onClick={(e) => click(line.id, e.detail)}
              onDoubleClick={(e) => {
                if (!e.shiftKey && !(e.target as Element).closest("button"))
                  inspect(line.id);
              }}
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
          </div>
        ))}
      </div>
    </div>
  );
}
