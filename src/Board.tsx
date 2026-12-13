import {
  AudioLines,
  Ellipsis,
  Pause,
  Film,
  LoaderCircle,
  Play,
  SlidersHorizontal,
  Square,
} from "lucide-react";
import { type CSSProperties, useLayoutEffect, useRef } from "react";
import type { BoardCanvas, Layout } from "./useCanvas";
import {
  type Board as Scene,
  type SectionKind,
  lines,
  preciseTime,
} from "./model";
import { CompositionPicture } from "./CompositionPicture";
import { program } from "./timing.mjs";
import { SectionFrame } from "./SectionFrame";
import { AssetFace, MusicFace, WrittenFace, GraphicFace } from "./AssetFace";
import { type Drop, sectionBox, sectionOf, sizeOf, track } from "./sections";
import { useClip } from "./CutPlayer";
import peaks from "./peaks.json";
import { type usePlayer } from "./audio";

const envelopes: Record<string, number[]> = peaks;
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

function ClipFace({
  board,
  asset,
  player,
  active = false,
  resolve,
  picked,
  click,
  inspect,
}: {
  board: Scene;
  asset: Scene["shots"][number] | Scene["cuts"][number];
  player: ReturnType<typeof usePlayer>;
  active?: boolean;
  resolve: (ref: string) => Scene | undefined;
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
            ? (sectionOf(board, id)
                ? "Shot " +
                  (sectionOf(board, id)!.items.indexOf(id) + 1) +
                  " · "
                : "") + name
            : name
        }
        onClick={(e) => click(id, e.detail)}
        onDoubleClick={(e) => {
          if (!e.shiftKey) inspect(id);
        }}
      >
        {picture}
        {active && (
          <CompositionPicture
            board={board}
            seconds={player.elapsed}
            resolve={resolve}
            clips={player.clips}
          />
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
        {enabled ? Math.ceil(end - at) : +end.toFixed(2)}s
      </button>
    </>
  );
}

export function Board({
  board,
  brief,
  change,
  inspect,
  selected,
  select,
  player,
  focus,
  canvas,
  changed,
  resolve,
  drop,
  proposed,
  companion,
  add,
  remove,
}: {
  board: Scene;
  brief?: string;
  inspect: (id: string) => void;
  change: (board: Scene) => void;
  selected: string;
  select: (id: string) => void;
  player: ReturnType<typeof usePlayer>;
  focus: string;
  canvas: BoardCanvas;
  changed: string[];
  resolve: (ref: string) => Scene | undefined;
  drop?: Drop & { reserved?: number };
  proposed?: { board: Scene; layout: Layout };
  companion?: string;
  add: (kind: SectionKind) => void;
  remove: (kind: SectionKind) => void;
}) {
  const light = useEdgeLight(focus);
  const shown = proposed?.board ?? board;
  const { cues, duration } = program(shown);
  const active =
    player.playing === "board" && !player.preparing
      ? (proposed ? program(board).cues : cues).find(
          (c) => player.elapsed >= c.start && player.elapsed < c.end,
        )
      : undefined;
  const { view, layout, picked, dragging } = canvas;
  const first = brief && board.sections?.toSorted((a, b) => a.y - b.y)[0];
  const sequence = track(shown, "shots")?.items ?? [];
  const voice = track(shown, "voice")?.items ?? [];
  function click(id: string, detail: number) {
    if (detail === 0) canvas.pick(id);
    select("");
  }
  function props(id: string) {
    return { inspect, click, picked: picked.includes(id) };
  }
  function tile(id: string, kind = "") {
    const moving = dragging && picked.includes(id);
    const p = proposed?.layout[id] ?? layout[id];
    const section = sectionOf(board, id);
    const size = sizeOf(id, !!section, board);
    // Put the tile in the provisional slot but keep its face under the
    // cursor. Releasing it animates that offset back to zero.
    const lift = moving && proposed && canvas.lift;
    const scale = (0.68 * sizeOf(id, true).width) / size.width;
    const offset = lift &&
      p &&
      layout[id] && {
        x: lift.at.x + (layout[id].x - lift.grip.x) * scale - p.x,
        y: lift.at.y + (layout[id].y - lift.grip.y) * scale - p.y,
      };
    const className = [
      "tile",
      kind,
      section ? "placed" : "loose",
      picked.includes(id) ? (dragging ? "picked dragged" : "picked") : "",
      focus === id ? "focus" : "",
      companion === id ? "companion" : "",
      changed.includes(id) ? "changed" : "",
      active?.id === id ||
      (active &&
        player.reads.some(
          (r) =>
            !r.scope &&
            r.line === id &&
            r.start <= player.elapsed &&
            player.elapsed < r.end,
        ))
        ? "current"
        : "",
    ]
      .filter(Boolean)
      .join(" ");
    return {
      className,
      "data-card": id,
      "data-member": section?.kind,
      style: {
        ...size,
        "--pickup": offset && `${offset.x}px ${offset.y}px`,
        "--pickup-scale": offset && scale,
        transform: p ? "translate3d(" + p.x + "px," + p.y + "px,0)" : undefined,
        zIndex: (p?.z ?? 0) + 1,
      } as CSSProperties,
    };
  }
  function assignment(id: string) {
    const matches = cues.flatMap((c, i) => (c.line === id ? [i] : []));
    if (!voice.includes(id)) return "";
    if (!matches.length) return "Unused";
    if (matches.length === 1 && matches[0] === voice.indexOf(id))
      return preciseTime(cues[matches[0]].start);
    return "Shot " + matches.map((i) => i + 1).join(", ");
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
        <Square size={12} fill="currentColor" />
      ) : (
        <Play size={12} fill="currentColor" />
      )}
    </button>
  );
  const picture = (asset: Scene["shots"][number] | Scene["cuts"][number]) => {
    const { id, name } = asset,
      index = sequence.indexOf(id);
    const linked = asset.line && board.lines.find((l) => l.id === asset.line);
    return (
      <div key={id} {...tile(id, "image" in asset ? "" : "joined")}>
        <ClipFace
          board={board}
          asset={asset}
          player={player}
          active={active?.id === id}
          resolve={resolve}
          {...props(id)}
        />
        <div className="caption">
          {index >= 0 ? (
            <span>{String(index + 1).padStart(2, "0")}</span>
          ) : (
            <Film />
          )}
          <span className="clip-name" title={name}>
            {name}
          </span>
          {linked &&
            asset.line !== voice[index] &&
            voice.includes(linked.id) && (
              <button
                className="assigned"
                onClick={() => player.play(id)}
                title="Hear the assigned line"
              >
                {player.playing === id ? (
                  <Square fill="currentColor" />
                ) : (
                  <AudioLines />
                )}
                {linked.name}
              </button>
            )}
          <span className="spacer" />
          <button
            className="icon tiny"
            onClick={() => inspect(id)}
            title="Inspect (⌘I)"
            aria-label={"Inspect " + name}
          >
            {"first" in asset || asset.look ? (
              <SlidersHorizontal />
            ) : (
              <Ellipsis />
            )}
          </button>
        </div>
      </div>
    );
  };
  return (
    <div
      className="board workspace-board"
      ref={light}
      data-compact={view.zoom < 0.9 || undefined}
      style={
        {
          "--board-zoom": view.zoom,
          transform:
            "translate3d(" +
            view.x +
            "px," +
            view.y +
            "px,0) scale(" +
            view.zoom +
            ")",
        } as CSSProperties
      }
    >
      {brief && (
        <div
          className="board-brief"
          style={{
            left: first ? first.x + sectionBox(first).width / 2 : 0,
            top: first ? first.y - 24 : 0,
          }}
        >
          {brief}
        </div>
      )}
      {shown.sections?.map((s) => (
        <SectionFrame
          key={s.id}
          board={board}
          section={s}
          duration={duration}
          change={change}
          selected={selected}
          select={select}
          zoom={view.zoom}
          drop={drop}
          add={add}
          remove={remove}
        />
      ))}
      {board.assets?.map((asset) => {
        const content = resolve(asset.ref);
        return content ? (
          <div {...tile(asset.id, "asset-tile")} key={asset.id}>
            <AssetFace
              asset={asset}
              content={content}
              player={player}
              compact={sequence.includes(asset.id)}
              active={active?.id === asset.id}
              board={board}
              resolve={resolve}
              {...props(asset.id)}
            />
          </div>
        ) : null;
      })}
      <div className="shots">
        {board.shots.filter((s) => !s.hidden).map(picture)}
      </div>
      {board.cuts.map(picture)}
      {board.notes?.map((note) => (
        <div {...tile(note.id)} key={note.id}>
          <WrittenFace note={note} {...props(note.id)} />
        </div>
      ))}
      {board.graphics?.map((graphic) => (
        <div {...tile(graphic.id)} key={graphic.id}>
          <GraphicFace graphic={graphic} board={board} {...props(graphic.id)} />
        </div>
      ))}
      {board.music?.map((music) => (
        <div {...tile(music.id)} key={music.id}>
          <MusicFace music={music} play={play(music.id)} {...props(music.id)} />
        </div>
      ))}
      <div className="lines">
        {board.lines.map((line) => (
          <div {...tile(line.id)} key={line.id}>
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
                <span className="line-name">{line.name}</span>
                <span className="spacer" />
                <span className="assignment">{assignment(line.id)}</span>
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
