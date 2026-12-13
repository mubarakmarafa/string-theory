import { useRef } from "react";
import { graphicAlpha, hasWords } from "./graphics.mjs";
import type { Graphic, Point } from "./model";
import type { Layer } from "./composition";
import "./artwork.css";

export type PositionGraphic = (position: Point) => void;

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
  move,
}: {
  graphic: Graphic;
  opacity?: number;
  move?: PositionGraphic;
}) {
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
  const badge = g.style === "badge",
    text = hasWords(g.style),
    wordmark = g.style === "wordmark";
  const size = g.size / 100;
  const placement = {
    "--art-x": g.x + "%",
    "--art-y": g.y + "%",
    "--art-size": size,
  };
  // Reserve room for long copy without taking the size dial away.
  const scale = size * Math.min(1, 3.6 / Math.sqrt(Math.max(g.text.length, 1)));
  return (
    <span className="design-safe">
      <span
        data-graphic={g.id}
        data-style={g.style}
        data-low={(g.y >= 70 && g.x <= 66) || undefined}
        className={"artwork" + (move ? " placeable" : "")}
        style={{
          ...placement,
          textAlign: g.x < 34 ? "left" : g.x > 66 ? "right" : "center",
          color: badge ? inkFor(g.color) : g.color,
          backgroundColor:
            g.style === "title" || wordmark ? undefined : g.color,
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
        {wordmark ? (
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
  editKey,
  editing,
  move,
}: {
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
