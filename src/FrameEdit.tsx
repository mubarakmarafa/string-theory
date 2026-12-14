import { poster } from "./photos";
import { useMemo, useState, useRef, type RefObject } from "react";
import { Play, Stop, ExternalLink, Spinner, Reset, Link } from "./icons";
import {
  type AssetCard,
  type Board,
  type Crop,
  type Framing,
  type Point,
  preciseTime,
} from "./model";
import { formats, formatSizes, moveCrop, centre } from "./frames.mjs";
import { fullBleed } from "./graphics.mjs";
import { composition, type Resolve } from "./composition";
import { CompositionPicture } from "./CompositionPicture";
import { Dial } from "./Dial";
import type { usePlayer } from "./audio";
import "./framing.css";

type Props = {
  board: Board;
  asset: AssetCard;
  creating: boolean;
  content: Board;
  player: ReturnType<typeof usePlayer>;
  preview: RefObject<HTMLDivElement | null>;
  resolve?: Resolve;
  edit: (frame: Framing) => void;
  open: () => void;
};
const middle = (p: { start: number; end: number }) => (p.start + p.end) / 2;
export function FrameEdit({
  board,
  asset,
  creating,
  content,
  resolve,
  player,
  preview,
  edit,
  open,
}: Props) {
  const frame = asset.frame!;
  const { pictures, layers, duration } = useMemo(
    () => composition(content, resolve, frame),
    [content, resolve, frame],
  );
  const [at, setAt] = useState(0);
  const [target, select] = useState("");
  const grip = useRef<{ p: Point; crop: Crop } | null>(null);
  const playing = player.playing === asset.id;
  const time = playing && !player.preparing ? player.elapsed : at;
  const picture = pictures.find((p) => time >= p.start && time < p.end);
  const adjustable = layers.filter((l) => !fullBleed(l.graphic));
  const layer = adjustable.find(
    (l) => target === l.key && time >= l.start && time < l.end,
  );
  const graphic = layer?.graphic;
  const key = layer?.key ?? picture?.key;
  const overridden = key && !!(layer ? frame.placements : frame.crops)[key];
  const crop = picture?.crop ?? centre;
  const size = formatSizes[frame.format];
  const go = (time: number, id = "") => {
    player.stop();
    setAt(time);
    select(id);
  };
  const place = (patch: Partial<Point & { size: number }>) => {
    if (!layer) return;
    edit({
      ...frame,
      placements: {
        ...frame.placements,
        [layer.key]: { ...frame.placements[layer.key], ...patch },
      },
    });
  };
  const pan = (value: Partial<Crop>) => {
    if (!picture) return;
    edit({
      ...frame,
      crops: { ...frame.crops, [picture.key]: { ...crop, ...value } },
    });
  };
  const reset = () => {
    if (!key) return;
    const next = {
      ...frame,
      crops: { ...frame.crops },
      placements: { ...frame.placements },
    };
    if (layer) delete next.placements[key];
    else delete next.crops[key];
    edit(next);
  };
  const items = Array.from(new Map(adjustable.map((l) => [l.key, l])).values());
  return (
    <div className="inspect-body frame-body">
      <div className="visual">
        <div className="frame-mat" ref={preview}>
          <div
            className="frame-box"
            data-ratio={frame.format}
            data-adjusting={key}
            data-seconds={time}
            data-pannable={!playing && !layer && !!picture}
            style={{
              width: "min(100cqw," + (size.width / size.height) * 100 + "cqh)",
              aspectRatio: String(size.width / size.height),
            }}
            onPointerDown={(e) => {
              if (!picture || playing || layer || e.button !== 0) return;
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              grip.current = { p: { x: e.clientX, y: e.clientY }, crop };
            }}
            onPointerMove={(e) => {
              if (
                !grip.current ||
                !e.currentTarget.hasPointerCapture(e.pointerId)
              )
                return;
              const { p, crop } = grip.current,
                box = e.currentTarget.getBoundingClientRect();
              // A moving overlay may be the only video over a still.
              const base = e.currentTarget.querySelector<
                HTMLVideoElement | HTMLImageElement
              >(".composition-picture > :is(video, img)");
              const aspect =
                base instanceof HTMLVideoElement
                  ? base.videoWidth / base.videoHeight
                  : base && base.naturalWidth / base.naturalHeight;
              pan(
                moveCrop(
                  crop,
                  { x: e.clientX - p.x, y: e.clientY - p.y },
                  box,
                  aspect || 1.5,
                ),
              );
            }}
            onLostPointerCapture={() => (grip.current = null)}
          >
            {picture ? (
              <CompositionPicture
                board={content}
                resolve={resolve}
                seconds={time}
                frame={frame}
                clips={player.clips}
                paused={!playing || player.preparing}
                editKey={playing ? undefined : layer?.key}
                move={place}
              />
            ) : (
              <span className="no-picture">No picture here</span>
            )}
          </div>
        </div>
        <div className="art-playback">
          <button
            type="button"
            className="icon"
            disabled={!duration}
            data-preview-toggle
            aria-label={playing ? "Pause version" : "Play version"}
            onClick={() =>
              playing ? go(time, target) : player.play(asset.id, time)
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
            aria-label="Version position"
            type="range"
            max={Math.max(0.01, duration - 0.01)}
            min={0}
            step={0.01}
            value={time}
            onChange={(e) => go(+e.target.value)}
          />
          <span>
            {preciseTime(Math.floor(time * 10) / 10)} / {preciseTime(duration)}
          </span>
          <button
            type="button"
            className="icon"
            aria-label="Return to start"
            onClick={() => go(0)}
          >
            <Reset />
          </button>
        </div>
      </div>
      <div className="parameters">
        {creating ? (
          <div className="format-choices">
            {formats.map((f) => {
              const { width, height } = formatSizes[f];
              return (
                <button
                  key={f}
                  type="button"
                  aria-label={f}
                  aria-pressed={frame.format === f}
                  disabled={board.assets?.some(
                    (a) =>
                      a !== asset &&
                      asset.ref === a.ref &&
                      a.frame?.format === f,
                  )}
                  onClick={() => edit({ ...frame, format: f })}
                >
                  <span
                    style={{
                      aspectRatio: String(width / height),
                      height: f === "16:9" ? 13 : 19,
                    }}
                  />
                  {f}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="shared-edit">
            <Link />
            <span>{content.title}</span>
            <b>{frame.format}</b>
          </div>
        )}
        <p className="quote">
          Cuts, words and sound follow the original. Framing stays with this
          version.
        </p>
        <label className="frame-pick">
          Adjust
          <select
            aria-label="Adjust layer"
            value={layer?.key ?? ""}
            onChange={(e) => {
              const item = adjustable.find((l) => l.key === e.target.value);
              if (item)
                go(
                  adjustable.some(
                    (l) =>
                      l.key === item.key && time >= l.start && time < l.end,
                  )
                    ? time
                    : middle(item),
                  item.key,
                );
              else go(time);
            }}
          >
            <option value="">Picture</option>
            {items.map((l) => (
              <option key={l.key} value={l.key}>
                {l.graphic.name}
              </option>
            ))}
          </select>
        </label>
        {graphic ? (
          <Dial
            label="Size"
            value={graphic.size}
            min={40}
            max={200}
            reset={100}
            display={graphic.size + "%"}
            change={(size) => place({ size })}
          />
        ) : (
          <Dial
            label="Zoom"
            min={100}
            max={250}
            value={crop.zoom}
            display={crop.zoom + "%"}
            change={(zoom) => pan({ zoom })}
          />
        )}
        {(["x", "y"] as const).map((k) => (
          <Dial
            key={k}
            label={k === "x" ? "Horizontal" : "Vertical"}
            min={0}
            max={100}
            value={(graphic ?? crop)[k]}
            display={(graphic ?? crop)[k] + "%"}
            reset={50}
            change={(v) => (graphic ? place({ [k]: v }) : pan({ [k]: v }))}
          />
        ))}
        <div className="frame-reset">
          <span>
            {graphic
              ? "Drag the layer"
              : picture
                ? "Drag to reframe"
                : "No picture"}
          </span>
          <button
            type="button"
            disabled={!overridden}
            onClick={reset}
            className="text-button"
          >
            <Reset />
            Reset
          </button>
        </div>
        <div className="art-targets frame-strip">
          {pictures.map((p, i) => (
            <button
              key={p.key}
              type="button"
              title={p.shot.name}
              aria-label={"Frame " + p.shot.name}
              aria-pressed={!layer && p.key === picture?.key}
              onClick={() => go(middle(p))}
            >
              <img alt="" draggable={false} src={poster(p.shot.image)} />
              <span>{i + 1}</span>
            </button>
          ))}
        </div>
        {!creating && (
          <button
            className="text-button shared-open"
            type="button"
            onClick={open}
          >
            Open original <ExternalLink />
          </button>
        )}
      </div>
    </div>
  );
}
