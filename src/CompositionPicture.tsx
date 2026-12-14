import { useMemo } from "react";
import { composition, type Resolve } from "./composition";
import { SourceFrame } from "./SourceFrame";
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
        {frames.map((p, i) => (
          <SourceFrame
            key={p.start}
            image={p.shot.image}
            trim={p.trim}
            time={p.trim + Math.max(0, seconds - p.start)}
            clips={clips}
            paused={paused || i !== 0}
            style={{
              ...cropStyle(p.crop),
              visibility: i ? "hidden" : "visible",
            }}
          />
        ))}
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
        paused={paused}
        clips={clips}
        editing={editing}
        editKey={editKey}
        move={move}
      />
    </>
  );
}
