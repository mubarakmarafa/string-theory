import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { handle } from "./composition";
import { poster } from "./photos";
import { isStill } from "./sources.mjs";

type Props = {
  image: number;
  trim: number;
  time: number;
  paused?: boolean;
  clips?: ReadonlyMap<string, string>;
  style?: CSSProperties;
  measure?: (ratio: number) => void;
};

// Pictures and overlays follow the same clock, including when the same
// source is playing twice with different trims. Omit paused for a poster.
export function SourceFrame({
  image,
  trim,
  time,
  paused,
  clips,
  style,
  measure,
}: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const path = `/clip-${image}.webm`;
  const url =
    paused === undefined || isStill(image)
      ? undefined
      : `${clips?.get(path) ?? path}#t=${handle + trim}`;
  const seconds = handle + time;
  useLayoutEffect(() => {
    const el = video.current;
    if (!el) return;
    // Changing autoplay alone can leave a preloaded clip paused.
    if (paused) el.pause();
    else if (el.paused) void el.play().catch(() => {});
    return () => el.pause();
  }, [url, paused]);
  useLayoutEffect(() => {
    const el = video.current;
    if (
      el?.readyState &&
      (paused || !el.seeking) &&
      Math.abs(el.currentTime - seconds) > (paused ? 0.012 : 0.09)
    )
      el.currentTime = seconds;
  }, [url, seconds, paused]);
  if (!url)
    return (
      <img
        alt=""
        src={poster(image)}
        draggable={false}
        style={style}
        onLoad={
          measure &&
          ((e) => {
            const img = e.currentTarget;
            measure(img.naturalWidth / img.naturalHeight);
          })
        }
      />
    );
  return (
    <video
      ref={video}
      data-clip={path}
      src={url}
      poster={poster(image)}
      muted
      playsInline
      preload="auto"
      style={style}
      autoPlay={!paused}
      onLoadedMetadata={(e) => {
        const el = e.currentTarget;
        el.currentTime = seconds;
        measure?.(el.videoWidth / el.videoHeight);
      }}
    />
  );
}
