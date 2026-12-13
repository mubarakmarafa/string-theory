import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { composition, handle, type Resolve } from "./composition";
import { lookStyle } from "./Photo";
import type { Board } from "./model";

// The parent card and the editor use the same clock. In particular, opening
// on a trimmed cut must skip the unused part of the source. On a continuous
// preview card, prime just the next decoder shortly before the picture cut.
export function CompositionPicture({
  board,
  seconds,
  resolve,
  clips,
  prime = false,
}: {
  board: Board;
  seconds: number;
  resolve?: Resolve;
  clips?: ReadonlyMap<string, string>;
  prime?: boolean;
}) {
  const pictures = useMemo(
    () => composition(board, resolve).pictures,
    [board, resolve],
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
    if (prime && el?.paused) void el.play().catch(() => {});
  }, [prime, visible?.start]);
  useEffect(() => {
    const el = video.current;
    if (
      el?.readyState &&
      !el.seeking &&
      Math.abs(el.currentTime - sourceTime) > 0.09
    )
      el.currentTime = sourceTime;
  }, [sourceTime]);
  if (!visible) return null;
  const { shot } = visible;
  const warmth = shot.look?.warmth ?? 0;
  const frames = [visible];
  if (prime && next && next.start - seconds <= 1.25) frames.push(next);
  return (
    <span
      className="composition-picture shot-video"
      style={lookStyle(shot.look)}
      aria-hidden="true"
    >
      {frames.map((p, i) => {
        const path = `/clip-${p.shot.image}.webm`;
        return (
          <video
            key={p.start}
            ref={i === 0 ? video : undefined}
            data-clip={path}
            src={`${clips?.get(path) ?? path}#t=${handle + p.trim}`}
            poster={`/clip-${p.shot.image}.webp`}
            muted
            playsInline
            preload="auto"
            style={{ visibility: i ? "hidden" : "visible" }}
            autoPlay={i === 0}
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
  );
}
