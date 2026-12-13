import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { composition, handle, type Resolve } from "./composition";
import { isStill } from "./sources.mjs";
import { poster } from "./photos";
import { lookStyle } from "./Photo";
import { cropStyle } from "./frames.mjs";
import type { Board, Graphic, Framing } from "./model";
import { ArtworkStack, type PositionGraphic } from "./Artwork";

// The parent card and the editor use the same clock. In particular, opening
// on a trimmed cut must skip the unused part of the source. On a continuous
// preview card, prime just the next decoder shortly before the picture cut.
export function CompositionPicture({
  board,
  seconds,
  resolve,
  clips,
  prime = false,
  paused = false,
  frame,
  editKey,
  editing,
  move,
}: {
  board: Board;
  seconds: number;
  resolve?: Resolve;
  clips?: ReadonlyMap<string, string>;
  prime?: boolean;
  paused?: boolean;
  frame?: Framing;
  editKey?: string;
  editing?: Graphic;
  move?: PositionGraphic;
}) {
  const { pictures, layers } = useMemo(
    () => composition(board, resolve, frame),
    [board, resolve, frame],
  );
  const index = pictures.findIndex(
    (p) => seconds >= p.start && seconds < p.end,
  );
  const visible = pictures[index];
  const next = pictures[index + 1];
  const video = useRef<HTMLVideoElement>(null);
  const sourceTime = visible
    ? handle + visible.trim + seconds - visible.start
    : 0;
  useLayoutEffect(() => {
    // A preloaded element can already be ready when autoplay is enabled.
    // Browsers do not all start it when that attribute changes.
    const el = video.current;
    if (paused) el?.pause();
    else if (el?.paused) void el.play().catch(() => {});
  }, [prime, paused, visible?.start]);
  useEffect(() => {
    const el = video.current;
    if (
      el?.readyState &&
      (paused || !el.seeking) &&
      Math.abs(el.currentTime - sourceTime) > (paused ? 0.012 : 0.09)
    )
      el.currentTime = sourceTime;
  }, [sourceTime, paused]);
  if (!visible) return null;
  const { shot } = visible;
  const warmth = shot.look?.warmth ?? 0;
  const frames = [visible];
  if (prime && next && next.start - seconds <= 1.25) frames.push(next);
  return (
    <>
      <span
        className="composition-picture shot-video"
        style={lookStyle(shot.look)}
        aria-hidden="true"
      >
        {frames.map((p, i) => {
          const style = {
            ...cropStyle(p.crop),
            visibility: i ? ("hidden" as const) : ("visible" as const),
          };
          if (isStill(p.shot.image))
            return (
              <img
                key={p.start}
                alt=""
                src={poster(p.shot.image)}
                style={style}
              />
            );
          const path = `/clip-${p.shot.image}.webm`;
          return (
            <video
              key={p.start}
              ref={i === 0 ? video : undefined}
              data-clip={path}
              src={`${clips?.get(path) ?? path}#t=${handle + p.trim}`}
              poster={poster(p.shot.image)}
              muted
              playsInline
              preload="auto"
              style={style}
              autoPlay={!paused && i === 0}
              onLoadedMetadata={
                i === 0
                  ? (e) => {
                      e.currentTarget.currentTime = sourceTime;
                    }
                  : undefined
              }
            />
          );
        })}
        {!!warmth && (
          <span
            style={{
              backgroundColor: `rgb(${warmth > 0 ? "255 154 51" : "64 141 255"} / ${Math.abs(warmth)}%)`,
            }}
          />
        )}
      </span>
      <ArtworkStack
        layers={layers}
        seconds={seconds}
        editing={editing}
        editKey={editKey}
        move={move}
      />
    </>
  );
}
