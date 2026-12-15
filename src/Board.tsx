import { inspectKeys } from "./shortcuts";
import { AudioLines, Film, Image as PhotoIcon, Mic, Play, Stop } from "./icons";
import {
  type ReactNode,
  type RefObject,
  type CSSProperties,
  useLayoutEffect,
  useRef,
} from "react";
import type { BoardCanvas, Layout } from "./useCanvas";
import { useTimelinePickup } from "./useTimelinePickup";
import type { Board as Scene, SectionKind } from "./model";
import { CompositionPicture } from "./CompositionPicture";
import { program } from "./timing.mjs";
import { CompositionSection, type TrackControls } from "./CompositionSection";
import type { Rect } from "./align";
import { MusicFace, WrittenFace, GraphicFace } from "./AssetFace";
import { sectionOf, sizeOf, track } from "./sections";
import { useCardPreview } from "./CutPlayer";
import { PreviewButton, PreviewScope } from "./MediaPreview";
import { linePeaks } from "./performanceAudio";
import { activePerformance, isStill } from "./sources.mjs";
import { type usePlayer } from "./audio";

// The planning layer intercepts pointer events. Follow its existing hit test
// so overlapping cards still have a single lit edge, even at a different zoom.
function useEdgeLight(focus: string) {
  const board = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const focused =
      focus && board.current?.querySelector<HTMLElement>(".focus > [data-id]");
    // The same read can appear under two different shots. Only name the
    // occurrence at the pointer while the string covers the timeline.
    const strips = focus
      ? Array.from(
          board.current!.querySelectorAll(
            `.ct-clip:is([data-id="${CSS.escape(focus)}"],[data-strip="${CSS.escape(focus)}"])`,
          ),
        )
      : [];
    function nameStrip() {
      const p = pointer.current;
      const target =
        strips.length < 2 || !p
          ? strips[0]
          : strips.find((el) => {
              const r = el.getBoundingClientRect();
              return (
                p.x >= r.left &&
                p.x <= r.right &&
                p.y >= r.top &&
                p.y <= r.bottom
              );
            });
      for (const strip of strips)
        strip.toggleAttribute("data-hover", strip === target);
    }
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
      pointer.current = { x: e.clientX, y: e.clientY };
      if (strips.length > 1) nameStrip();
      if (e.buttons || reduced.matches || e.pointerType === "touch") return;
      const target = e.target as Element;
      const card = target.matches(".paper.plan")
        ? focused
        : target.closest<HTMLElement>("[data-id]");
      if (card) frame = requestAnimationFrame(() => light(card));
    }
    nameStrip();
    if (focused) light(focused);
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      for (const strip of strips) strip.removeAttribute("data-hover");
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
  const { picture, progress, control, at } = useCardPreview(
    board,
    asset,
    player,
  );
  return (
    <>
      <button
        className="shot"
        data-id={id}
        aria-keyshortcuts={
          inspectKeys +
          " Enter Shift+Enter" +
          ("image" in asset && isStill(asset.image) ? "" : " Space")
        }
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
        {progress}
      </button>
      {control}
      <PreviewButton media={asset} position={at} />
    </>
  );
}

function useSideChanges(
  board: RefObject<HTMLDivElement | null>,
  { layout, lift }: BoardCanvas,
) {
  // A continuous push tracks the hand exactly. Ease only the jump when
  // a neighbour changes sides. Starting a fresh transition on every
  // pointer event lets the next card pass right through its neighbour.
  const prior = useRef({ layout, lift });
  useLayoutEffect(() => {
    const { layout: before, lift: last } = prior.current;
    prior.current = { layout, lift };
    if (
      !lift ||
      !last ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const step = Math.hypot(
      lift.grip.x - last.grip.x,
      lift.grip.y - last.grip.y,
    );
    for (const [id, p] of Object.entries(layout)) {
      if (!before[id] || lift.ids.includes(id)) continue;
      const dx = before[id].x - p.x;
      const dy = before[id].y - p.y;
      if (Math.hypot(dx, dy) < Math.max(26, step * 1.45)) continue;
      board.current
        ?.querySelector(`.tile[data-card="${CSS.escape(id)}"]`)
        ?.animate(
          [{ translate: `${dx}px ${dy}px` }, { translate: "0px 0px" }],
          {
            id: "change-side",
            duration: 155,
            easing: "cubic-bezier(0.24, 0.65, 0.3, 1)",
            composite: "add",
          },
        );
    }
  }, [layout, lift, board]);
}

export function Board({
  children,
  detail,
  compositionDetail,
  folding,
  board,
  expanded,
  opened,
  focusFilm,
  rects,
  tracks,
  details,
  retake,
  change,
  inspect,
  select,
  player,
  focus,
  canvas,
  changed,
  resolve,
  companion,
}: {
  board: Scene;
  children?: ReactNode;
  detail?: string;
  compositionDetail: number;
  folding?: boolean;
  expanded?: string;
  opened: readonly string[];
  focusFilm: (id: string) => void;
  rects: Record<string, Rect>;
  tracks: TrackControls;
  details: (id: string) => void;
  retake?: (id: string) => void;
  inspect: (id: string) => void;
  change: (board: Scene) => void;

  select: (id: string) => void;
  player: ReturnType<typeof usePlayer>;
  focus: string;
  canvas: BoardCanvas;
  changed: string[];
  resolve: (ref: string) => Scene | undefined;
  companion?: string;
}) {
  const light = useEdgeLight(focus);
  const shown = board;
  const { cues } = program(shown);
  const active =
    player.playing === "board" && !player.preparing
      ? cues.find((c) => player.elapsed >= c.start && player.elapsed < c.end)
      : undefined;
  const { view, layout, picked, dragging } = canvas;
  useSideChanges(light, canvas);
  useTimelinePickup(light, canvas, tracks.drop?.insertion);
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
    const p = layout[id];
    const section = sectionOf(board, id);
    const { width, height } = rects[id] ?? sizeOf(id, !!section, board);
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
      "data-opening": detail ? (folding ? "closing" : "open") : undefined,
      "data-member": section?.kind,
      style: {
        width,
        height,
        // Folding changes size as well as position. Animate those four
        // dimensions together so the compositor can't move a stale frame.
        ...(kind === "reel-tile"
          ? { left: p?.x, top: p?.y }
          : {
              transform: p
                ? "translate3d(" + p.x + "px," + p.y + "px,0)"
                : undefined,
            }),
        zIndex: (p?.z ?? 0) + 1,
      } as CSSProperties,
    };
  }
  const play = (id: string) => (
    <button
      className="mini-play"
      aria-label={(player.playing === id ? "Stop " : "Play ") + id}
      onClick={(e) => {
        e.stopPropagation();
        if (player.playing === id) player.stop();
        else player.toggleAudio(id);
      }}
    >
      {player.playing === id ? <Stop size={12} /> : <Play size={12} />}
    </button>
  );
  const loose = ({ id }: { id: string }) =>
    id !== detail && !sectionOf(board, id);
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
          ) : "image" in asset && isStill(asset.image) ? (
            <PhotoIcon />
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
                title={"Hear " + linked.name}
                aria-label={"Hear " + linked.name}
              >
                {player.playing === id ? <Stop /> : <AudioLines />}
                <span>{linked.name}</span>
              </button>
            )}
        </div>
      </div>
    );
  };
  const cards = (
    <div
      className="board workspace-board"
      ref={light}
      data-inserting={!!tracks.drop?.insertion?.cards || undefined}
      data-compact={view.zoom < 0.9 || undefined}
      data-overview={compositionDetail < 0.2 || undefined}
      style={
        {
          "--board-zoom": view.zoom,
          "--composition-detail": compositionDetail,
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
      {board.assets?.filter(loose).map((asset) => {
        const content = resolve(asset.ref);
        if (!content) return null;
        return (
          <div {...tile(asset.id, "reel-tile")} key={asset.id}>
            <CompositionSection
              {...tracks}
              board={board}
              asset={asset}
              content={content}
              resolve={resolve}
              player={player}
              open={opened.includes(asset.id)}
              current={expanded === asset.id}
              activate={() => focusFilm(asset.id)}
              picked={picked}
              inspect={inspect}
              change={change}
              details={details}
              drop={
                (tracks.drop?.destination ?? expanded) === asset.id
                  ? tracks.drop
                  : undefined
              }
            />
          </div>
        );
      })}
      <div className="shots">
        {board.shots
          .filter((s) => !s.hidden)
          .filter(loose)
          .map(picture)}
      </div>
      {board.cuts.filter(loose).map(picture)}
      {board.notes?.filter(loose).map((note) => (
        <div {...tile(note.id)} key={note.id}>
          <WrittenFace note={note} {...props(note.id)} />
        </div>
      ))}
      {board.graphics?.filter(loose).map((graphic) => (
        <div {...tile(graphic.id)} key={graphic.id}>
          <GraphicFace graphic={graphic} board={board} {...props(graphic.id)} />
          <PreviewButton media={graphic} />
        </div>
      ))}
      {board.music?.filter(loose).map((music) => (
        <div {...tile(music.id)} key={music.id}>
          <MusicFace music={music} play={play(music.id)} {...props(music.id)} />
          <PreviewButton media={music} />
        </div>
      ))}
      <div className="lines">
        {board.lines.filter(loose).map((line) => (
          <div {...tile(line.id)} key={line.id}>
            <div
              className="script-card"
              data-id={line.id}
              aria-pressed={picked.includes(line.id)}
              tabIndex={0}
              role="button"
              aria-keyshortcuts={inspectKeys + " Enter Shift+Enter Space"}
              onClick={(e) => click(line.id, e.detail)}
              onDoubleClick={(e) => {
                if (!e.shiftKey && !(e.target as Element).closest("button"))
                  inspect(line.id);
              }}
            >
              <div className="meta">
                {play(line.id)}
                <span className="line-name" title={line.name}>
                  {line.name}
                </span>
              </div>
              <p>{line.text}</p>
              <span
                className={
                  "wave " + (player.playing === line.id ? "playing" : "")
                }
              >
                {linePeaks(line)?.map((height, j) => (
                  <i
                    key={j}
                    style={{ height, animationDelay: -j * 0.034 + "s" }}
                  />
                )) ?? (
                  <small>
                    {activePerformance(line)
                      ? "Take unavailable"
                      : "Edited · Play to hear"}
                  </small>
                )}
              </span>
            </div>
            <PreviewButton media={line} />
            {retake && (
              <button
                className="record-open"
                title="Record a retake in this voice"
                aria-label={"Retake " + line.name}
                onClick={() => retake(line.id)}
              >
                <Mic />
              </button>
            )}
          </div>
        ))}
      </div>
      {children}
    </div>
  );
  return (
    <PreviewScope board={board} player={player} resolve={resolve}>
      {cards}
    </PreviewScope>
  );
}
