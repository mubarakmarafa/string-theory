import { useEffect, useMemo, useState, type RefObject } from "react";
import {
  ArrowUpRight,
  AudioLines,
  Clapperboard,
  Link,
  Spinner,
  MusicNote,
  Pause,
  Play,
  Reset,
} from "./icons";
import { type AssetCard, type Board, preciseTime } from "./model";
import { composition, type Resolve } from "./composition";
import { CompositionPicture } from "./CompositionPicture";
import { ArtworkStack } from "./Artwork";
import type { usePlayer } from "./audio";
import "./framing.css";
import "./asset-edit.css";

type Props = {
  asset: AssetCard;
  content: Board;
  versions?: string[];
  player: ReturnType<typeof usePlayer>;
  preview: RefObject<HTMLDivElement | null>;
  resolve?: Resolve;
  open: () => void;
  edit: (details: { name: string; description: string }) => void;
};

function count(n: number, label: string) {
  return n ? n + " " + label + (n === 1 ? "" : "s") : "";
}

export function AssetEdit({
  asset,
  content,
  versions = [],
  player,
  preview,
  resolve,
  open,
  edit,
}: Props) {
  const { name, description } = asset;
  const plan = useMemo(() => composition(content, resolve), [content, resolve]);
  const { pictures, voices, beds, layers, duration } = plan;
  const facts = [
    count(pictures.length, "shot"),
    count(voices.length, "read"),
    beds.some((b) => b.music) && "Music",
    count(new Set(layers.map((l) => l.key)).size, "graphic"),
  ]
    .filter(Boolean)
    .join(" · ");
  const [at, setAt] = useState(0);
  const playing = player.playing === asset.id;
  const running = playing && !player.preparing;
  const seconds = running ? player.elapsed : at;
  const active = (cue: { start: number; end: number }) =>
    seconds >= cue.start && seconds < cue.end;
  const read = voices.find(active);
  const song = beds.find((b) => b.music && active(b))?.music;
  const action = running
    ? "Pause composition"
    : playing
      ? "Cancel preview"
      : "Play composition";
  const elapsed = preciseTime(
    running ? Math.floor(seconds * 10) / 10 : seconds,
  );
  // Once the clock takes over, replay starts at zero unless explicitly paused.
  useEffect(() => {
    if (running) setAt(0);
  }, [running]);
  function seek(position: number) {
    player.stop();
    setAt(position);
  }

  return (
    <div className="inspect-body frame-body asset-body">
      <div className="visual">
        <div className="art-stage" data-seconds={seconds} ref={preview}>
          {pictures.some(active) ? (
            <CompositionPicture
              board={content}
              resolve={resolve}
              seconds={seconds}
              clips={player.clips}
              paused={!running}
              prime={running}
            />
          ) : layers.some(active) ? (
            <ArtworkStack layers={layers} seconds={seconds} />
          ) : (
            <div className="blank-cover">
              {read ? <AudioLines /> : song ? <MusicNote /> : <Clapperboard />}
              <p>
                {read?.line.text ??
                  song?.name ??
                  "Add a shot, voice line or music to preview this composition."}
              </p>
            </div>
          )}
        </div>
        {!!duration && (
          <>
            <div className="art-playback">
              <button
                type="button"
                className="icon"
                data-preview-toggle
                aria-label={action}
                aria-keyshortcuts="Space"
                title={action + " (Space)"}
                onClick={() =>
                  playing ? seek(seconds) : player.play(asset.id, seconds)
                }
              >
                {running ? (
                  <Pause />
                ) : playing ? (
                  <Spinner className="spin" />
                ) : (
                  <Play />
                )}
              </button>
              <input
                type="range"
                aria-label="Composition position"
                aria-valuetext={elapsed + " of " + preciseTime(duration)}
                min={0}
                max={Math.max(0.01, duration - 0.01)}
                step={0.01}
                value={seconds}
                onChange={(e) => seek(+e.target.value)}
              />
              <span>
                {elapsed} / {preciseTime(duration)}
              </span>
              <button
                type="button"
                className="icon"
                aria-label="Return to start"
                title="Return to start"
                onClick={() => seek(0)}
              >
                <Reset />
              </button>
            </div>
            <p className="quote">{facts}</p>
          </>
        )}
      </div>
      <div className="parameters">
        <label>
          Name
          <input
            maxLength={42}
            placeholder={content.title || "Untitled composition"}
            value={name}
            onChange={(e) => edit({ name: e.target.value, description })}
          />
        </label>
        <label className="asset-brief">
          <span>
            Brief
            <small aria-hidden="true">
              {description.length > 320
                ? description.length + " / 400"
                : "Optional"}
            </small>
          </span>
          <textarea
            rows={4}
            maxLength={400}
            placeholder="Describe what you want to make"
            value={description}
            onChange={(e) => edit({ name, description: e.target.value })}
          />
        </label>
        {versions.length > 0 && (
          <p className="quote">
            <Link /> Shared timeline with {[...new Set(versions)].join(", ")}
          </p>
        )}
        <button
          className="shared-open"
          type="button"
          title="Save changes and expand composition"
          onClick={open}
        >
          Expand composition <ArrowUpRight />
        </button>
      </div>
    </div>
  );
}
