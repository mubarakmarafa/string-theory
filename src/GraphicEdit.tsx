import { poster } from "./photos";
import { useMemo, useState, type RefObject } from "react";
import {
  AlignCenter,
  Circle,
  Layers,
  Minus,
  Play,
  Stop,
  Type,
  Tag,
  Reset,
  Spinner,
} from "./icons";
import { type Board, type Graphic, preciseTime } from "./model";
import { program } from "./timing.mjs";
import {
  fullBleed,
  graphicLabels,
  graphicName,
  hasWords,
  includeGraphic,
  mediaDuration,
  spansFor,
} from "./graphics.mjs";
import type { Resolve } from "./composition";
import { CompositionPicture } from "./CompositionPicture";
import type { usePlayer } from "./audio";
import { Dial } from "./Dial";
import { Artwork, vectorAssets } from "./Artwork";
import "./layer-controls.css";

type Props = {
  board: Board;
  graphic: Graphic;
  player: ReturnType<typeof usePlayer>;
  resolve?: Resolve;
  preview: RefObject<HTMLDivElement | null>;
  edit: (g: Graphic) => void;
  include: () => void;
  reorder?: (where: "front" | "back") => void;
};
const options = [
  ["title", Type],
  ["badge", Tag],
  ["bar", Minus],
  ["dot", Circle],
  ["wordmark", null],
  ["vignette", null],
] as const;
const rounded = (n: number) => Math.round(n * 100) / 100;
const startTime = (s: { start: number; end: number }) => (s.start + s.end) / 2;
export function GraphicEdit({
  board,
  graphic: g,
  player,
  resolve,
  preview,
  edit,
  include,
  reorder,
}: Props) {
  const { duration, cues } = program(board, resolve);
  const shots = cues.filter((c) => !c.id.startsWith("line"));
  const stack = board.sections?.find((s) => s.kind === "graphics")?.items ?? [];
  const index = stack.indexOf(g.id);
  const placed = index !== -1;
  const previewBoard = useMemo(
    () => includeGraphic(board, g.id),
    [board, g.id],
  );
  const spans = spansFor(g, shots);
  const [scrub, setScrub] = useState<number>();
  const playing = player.playing === "board";
  const time =
    playing && !player.preparing
      ? player.elapsed
      : (scrub ?? (spans.length ? startTime(spans[0]) : 0));
  const visible = spans.some((s) => time >= s.start && time < s.end);
  const over = g.over;
  const media = g.style === "media";
  const sourceLength = mediaDuration(g);
  // A short clip can start anywhere in a longer shot, even when counting
  // back from its end. Only the length is limited by the source.
  const available = spansFor({ ...g, offset: 0, duration: 0 }, shots, true);
  const longest = rounded(
    Math.max(0, ...available.map((s) => s.end - s.start)),
  );
  const limit = rounded(
    Math.min(sourceLength, Math.max(0, longest - g.offset)),
  );
  const length = media ? Math.min(g.duration || limit, limit) : g.duration;
  const set = (patch: Partial<Graphic>) => {
    const next = { ...g, ...patch };
    if (
      !visible ||
      patch.over ||
      patch.edge ||
      patch.offset != null ||
      patch.duration != null
    )
      setScrub(undefined);
    edit({ ...next, name: graphicName(next) });
  };
  const words = hasWords(g.style);
  const fixed = fullBleed(g);
  const destinations = [...board.shots, ...board.cuts, ...(board.assets ?? [])];
  const anchor = (id: string) => destinations.find((c) => c.id === id)!;
  const move = fixed ? undefined : (p: { x: number; y: number }) => set(p);
  const point = !playing && visible;
  function hint() {
    if (!shots.length) return "Add pictures to see this in context.";
    if (!spans.length) return "Choose a shot or reduce the offset.";
    if (!visible) {
      const next = spans.find((s) => s.start > time);
      return next
        ? "This layer starts at " + preciseTime(next.start) + "."
        : "This layer ends at " + preciseTime(spans.at(-1)!.end) + ".";
    }
    if (!placed)
      return "Preview only. Add to Graphics to include it in the edit.";
    const muted = Number.isFinite(sourceLength);
    if (playing)
      return muted ? "The overlay plays without sound." : "Playing the mix.";
    if (media) {
      const tip = fixed
        ? "Lower opacity to reveal the shot underneath."
        : "Drag the inset to position it.";
      return muted ? tip + " The overlay is muted." : tip;
    }
    return fixed
      ? "The vignette fills the frame. Lower opacity for lighter edges."
      : "Drag the graphic to place it. Pick the shots it follows below the picture.";
  }
  return (
    <div className="inspect-body graphic-body">
      <div className="visual">
        <div
          className="art-stage"
          data-proof={!shots.length ? g.style : undefined}
          ref={preview}
        >
          {shots.length ? (
            <CompositionPicture
              board={previewBoard}
              resolve={resolve}
              seconds={time}
              clips={player.clips}
              paused={!playing || player.preparing}
              editing={point ? g : undefined}
              move={move}
            />
          ) : (
            <span className="artwork-stack">
              <Artwork graphic={g} move={move} />
            </span>
          )}
        </div>
        {!!shots.length && (
          <>
            <div className="art-playback">
              <button
                type="button"
                className="icon"
                data-preview-toggle
                aria-label={playing ? "Stop" : "Play from graphic"}
                title={playing ? "Stop" : "Play from graphic"}
                onClick={() =>
                  playing
                    ? player.stop()
                    : player.play(
                        "board",
                        scrub ?? Math.max(0, (spans[0]?.start ?? 0) - 0.4),
                      )
                }
              >
                {player.preparing ? (
                  <Spinner className="spin" />
                ) : playing ? (
                  <Stop />
                ) : (
                  <Play />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={Math.max(0, duration - 0.01)}
                step={0.01}
                value={time}
                aria-label="Graphic preview position"
                onChange={(e) => {
                  player.stop();
                  setScrub(+e.target.value);
                }}
              />
              <span>
                {preciseTime(Math.floor(time * 10) / 10)} /{" "}
                {preciseTime(duration)}
              </span>
              <button
                type="button"
                className="icon"
                aria-label="Show graphic"
                title="Show graphic"
                onClick={() => {
                  player.stop();
                  setScrub(undefined);
                }}
              >
                <Reset />
              </button>
            </div>
            <div className="art-targets">
              <button
                type="button"
                aria-pressed={!over.length}
                onClick={() => set({ over: [] })}
              >
                All shots
              </button>
              {shots.map((cue, i) => {
                const item = anchor(cue.id);
                const image =
                  "image" in item
                    ? item.image
                    : "first" in item
                      ? board.shots.find((s) => s.id === item.first)?.image
                      : item.cover;
                const selected = over.includes(cue.id);
                return (
                  <button
                    key={cue.id}
                    type="button"
                    title={item.name}
                    aria-label={"Over " + item.name}
                    aria-pressed={selected}
                    onClick={() =>
                      set({
                        over: selected
                          ? over.filter((id) => id !== cue.id)
                          : [...over, cue.id],
                      })
                    }
                  >
                    {image != null && image >= 0 && (
                      <img draggable={false} src={poster(image)} alt="" />
                    )}
                    <span>{i + 1}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}
        <p className="quote">{hint()}</p>
        {!placed && !board.workspace && (
          <button
            className="art-include"
            type="button"
            disabled={!!shots.length && !spans.length}
            onClick={include}
          >
            <Layers />
            Add to Graphics
          </button>
        )}
      </div>
      <div className="parameters">
        {media ? (
          <div
            className="art-styles art-fit"
            role="group"
            aria-label="Overlay fit"
          >
            {(["inset", "fill"] as const).map((fit) => (
              <button
                key={fit}
                type="button"
                aria-pressed={(g.fit ?? "inset") === fit}
                onClick={() => set({ fit })}
              >
                {g.media?.[0] && (
                  <img
                    className="art-sample"
                    data-sample={fit}
                    src={poster(g.media[0].image)}
                    draggable={false}
                    alt=""
                  />
                )}
                {fit === "inset" ? "Inset" : "Fill frame"}
              </button>
            ))}
          </div>
        ) : (
          <div className="art-styles">
            {options.map(([type, Icon]) => (
              <button
                key={type}
                type="button"
                aria-label={graphicLabels[type]}
                title={graphicLabels[type]}
                aria-pressed={g.style === type}
                onClick={() => set({ style: type })}
              >
                {Icon ? (
                  <Icon />
                ) : (
                  <img
                    className="art-sample"
                    data-sample={type}
                    src={vectorAssets[type]}
                    alt=""
                    draggable={false}
                  />
                )}
                <span>{graphicLabels[type]}</span>
              </button>
            ))}
          </div>
        )}
        {words && (
          <input
            type="text"
            className="art-words"
            aria-label="On-screen text"
            maxLength={64}
            value={g.text}
            onFocus={(e) => {
              if (g.text === "Title") e.target.select();
            }}
            onChange={(e) => set({ text: e.target.value })}
          />
        )}
        {!media && !fixed && g.style !== "wordmark" && (
          <div className="art-color">
            <span>Color</span>
            {["#ffffff", "#171719", "#ffdc56", "#fa6b36", "#8c72ff"].map(
              (c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={"Color " + c}
                  aria-pressed={g.color.toLowerCase() === c}
                  onClick={() => set({ color: c })}
                  style={{ background: c }}
                />
              ),
            )}
            <input
              type="color"
              aria-label="Custom color"
              value={g.color}
              onChange={(e) => set({ color: e.target.value })}
            />
          </div>
        )}
        {!fixed && (
          <Dial
            label="Size"
            value={g.size}
            min={40}
            max={200}
            change={(size) => set({ size })}
            display={g.size + "%"}
            reset={100}
          />
        )}
        <Dial
          label="Opacity"
          value={g.opacity}
          min={0}
          max={100}
          change={(opacity) => set({ opacity })}
          display={g.opacity + "%"}
          reset={100}
        />
        {placed && stack.length > 1 && reorder && (
          <div className="art-order" role="group" aria-label="Layer order">
            <button
              type="button"
              onClick={() => reorder("back")}
              disabled={index === 0}
            >
              Send to back
            </button>
            <button
              type="button"
              onClick={() => reorder("front")}
              disabled={index === stack.length - 1}
            >
              Bring to front
            </button>
          </div>
        )}
        {!fixed && (
          <details className="art-position">
            <summary>Position</summary>
            <Dial
              label="Horizontal"
              min={0}
              max={100}
              step={0.1}
              value={g.x}
              change={(x) => set({ x })}
              display={g.x + "%"}
            />
            <Dial
              label="Vertical"
              min={0}
              max={100}
              step={0.1}
              value={g.y}
              change={(y) => set({ y })}
              display={g.y + "%"}
              reset={100}
            />
            <button
              className="text-button"
              onClick={() => set({ x: 50, y: 50 })}
            >
              <AlignCenter />
              Center
            </button>
          </details>
        )}
        {!!shots.length && (
          <>
            <div className="art-timing">
              <strong>Timing</strong>
              <select
                aria-label="Time from"
                value={g.edge}
                onChange={(e) =>
                  set({ edge: e.target.value as Graphic["edge"] })
                }
              >
                <option value="start">From start</option>
                <option value="end">From end</option>
              </select>
            </div>
            <Dial
              label="Offset"
              min={0}
              max={Math.max(g.offset, rounded(longest - 0.1))}
              step={0.05}
              value={g.offset}
              change={(offset) => set({ offset })}
              display={g.offset + " s"}
            />
            <Dial
              label="Length"
              min={media ? Math.min(0.05, limit) : 0}
              max={media ? limit : Math.max(g.duration, limit)}
              step={media ? 0.01 : 0.05}
              value={length}
              reset={media ? limit : 0}
              change={(duration) =>
                set({ duration: media && duration === limit ? 0 : duration })
              }
              display={length || media ? rounded(length) + " s" : "Full"}
            />
            <Dial
              label="Fade"
              min={0}
              max={3}
              step={0.05}
              value={g.fade}
              change={(fade) => set({ fade })}
              display={g.fade + " s"}
            />
          </>
        )}
      </div>
    </div>
  );
}
