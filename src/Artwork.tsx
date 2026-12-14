import { useRef, useState } from "react";
import { fullBleed, graphicAlpha, hasWords, mediaAt } from "./graphics.mjs";
import { mediaScale } from "./mediaBox";
import { lookStyle } from "./Photo";
import { poster } from "./photos";
import { isStill } from "./sources.mjs";
import { SourceFrame } from "./SourceFrame";
import type { Graphic, Point } from "./model";
import type { Layer } from "./composition";
import "./artwork.css";

export type PositionGraphic = (position: Point) => void;

type Playback = {
  paused?: boolean;
  clips?: ReadonlyMap<string, string>;
};

export const vectorAssets = {
  wordmark: "/alder/wordmark.svg",
  vignette: "/alder/lens.svg",
} as const;

const clamped = (n: number) =>
  Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;

function inkFor(fill: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(fill.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#111111" : "#ffffff";
}

export function Artwork({
  graphic: g,
  opacity = g.opacity / 100,
  move: position,
  elapsed = 0,
  paused,
  clips,
}: Playback & {
  graphic: Graphic;
  opacity?: number;
  move?: PositionGraphic;
  elapsed?: number;
}) {
  const [ratio, setRatio] = useState(16 / 9);
  const grip = useRef<{
    left: number;
    top: number;
    w: number;
    h: number;
  } | null>(null);
  // A lens follows the frame itself, including in a linked crop. It must
  // never intercept a drag intended for the picture or another layer.
  if (g.style === "vignette")
    return (
      <img
        className="artwork"
        data-graphic={g.id}
        data-style={g.style}
        src={vectorAssets.vignette}
        alt=""
        draggable={false}
        style={{ opacity }}
      />
    );
  const media = g.style === "media" ? mediaAt(g, elapsed) : undefined;
  if (g.style === "media" && !media) return null;
  const fill = fullBleed(g);
  const move = fill ? undefined : position;
  const warmth = media?.piece.look?.warmth ?? 0;
  const badge = g.style === "badge",
    text = hasWords(g.style),
    wordmark = g.style === "wordmark";
  const size = g.size / 100;
  const span = media ? 100 * mediaScale(g) : 0;
  const placement = {
    "--art-x": g.x + "%",
    "--art-y": g.y + "%",
    "--art-size": size,
    ...(media &&
      !fill && {
        width: `min(${span}cqw, ${span * ratio}cqh)`,
        aspectRatio: ratio,
      }),
  };
  // Reserve room for long copy without taking the size dial away.
  const scale = size * Math.min(1, 3.6 / Math.sqrt(Math.max(g.text.length, 1)));
  return (
    <span className={fill ? undefined : "design-safe"}>
      <span
        data-graphic={g.id}
        data-style={g.style}
        data-fit={g.fit}
        data-low={(!fill && g.y >= 70 && g.x <= 66) || undefined}
        className={"artwork" + (move ? " placeable" : "")}
        style={{
          ...placement,
          ...lookStyle(media?.piece.look),
          textAlign: g.x < 34 ? "left" : g.x > 66 ? "right" : "center",
          color: badge ? inkFor(g.color) : g.color,
          backgroundColor:
            g.style === "title" || wordmark || media ? undefined : g.color,
          fontSize: text ? (badge ? 7 : 10) * scale + "cqmin" : undefined,
          opacity,
        }}
        onPointerDown={(e) => {
          if (!move || e.button !== 0) return;
          e.preventDefault();
          const el = e.currentTarget,
            r = el.getBoundingClientRect(),
            box = el.parentElement!.getBoundingClientRect();
          grip.current = {
            left: e.clientX - r.x + box.x,
            top: e.clientY - r.y + box.y,
            w: box.width - r.width,
            h: box.height - r.height,
          };
          el.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const p = grip.current;
          if (!move || !p || !e.currentTarget.hasPointerCapture(e.pointerId))
            return;
          move({
            x: p.w > 1 ? clamped((100 * (e.clientX - p.left)) / p.w) : g.x,
            y: p.h > 1 ? clamped((100 * (e.clientY - p.top)) / p.h) : g.y,
          });
        }}
        onLostPointerCapture={() => (grip.current = null)}
      >
        {media ? (
          <>
            <SourceFrame
              key={media.index}
              image={media.piece.image}
              trim={media.piece.trim}
              time={media.time}
              paused={paused}
              clips={clips}
              measure={setRatio}
            />
            {!!warmth && (
              <span
                className="art-tint"
                style={{
                  background: `rgb(${warmth > 0 ? "255 154 51" : "64 141 255"} / ${Math.abs(warmth)}%)`,
                  maskImage: isStill(media.piece.image)
                    ? `url("${poster(media.piece.image)}")`
                    : undefined,
                }}
              />
            )}
          </>
        ) : wordmark ? (
          <img
            src={vectorAssets.wordmark}
            alt="Alder"
            draggable={false}
            width={464}
            height={122}
          />
        ) : text ? (
          g.text
        ) : null}
      </span>
    </span>
  );
}

export function ArtworkStack({
  layers,
  seconds,
  paused,
  clips,
  editKey,
  editing,
  move,
}: Playback & {
  layers: Layer[];
  seconds: number;
  editing?: Graphic;
  editKey?: string;
  move?: PositionGraphic;
}) {
  const visible = layers.filter((l) => seconds >= l.start && seconds < l.end);
  if (!editing && !visible.length) return null;
  return (
    <span className="artwork-stack">
      {visible.map((layer) => {
        const active = layer.key === (editKey ?? editing?.id);
        return (
          <Artwork
            key={layer.key}
            graphic={active && editing ? editing : layer.graphic}
            opacity={graphicAlpha(layer, seconds)}
            move={active ? move : undefined}
            elapsed={seconds - layer.start}
            paused={paused}
            clips={clips}
          />
        );
      })}
      {editing &&
        !visible.some((l) => !l.scope && l.graphic.id === editing.id) && (
          <Artwork graphic={editing} move={move} />
        )}
    </span>
  );
}
