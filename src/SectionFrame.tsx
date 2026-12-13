import {
  AudioLines,
  Check,
  ChevronDown,
  Clapperboard,
  Clock3,
  GripVertical,
  Layers,
  Music2,
  Plus,
  X,
} from "lucide-react";
import { useRef, type ReactNode } from "react";
import { isEffect } from "./tracks.mjs";
import { delivery } from "./sources.mjs";
import { type Board, type Section, type SectionKind, voices } from "./model";
import { sectionBox, slot, gap, width, type Drop } from "./sections";

const icons = {
  shots: Clapperboard,
  voice: AudioLines,
  music: Music2,
  graphics: Layers,
};

type Props = {
  board: Board;
  section: Section;
  duration: number;
  change: (b: Board) => void;
  select: (v: string) => void;
  selected: string;
  zoom: number;
  drop?: Drop & { reserved?: number };
  add: (kind: SectionKind) => void;
  remove: (kind: SectionKind) => void;
};

export function SectionFrame({
  board,
  section: s,
  duration,
  change,
  selected,
  select,
  zoom,
  drop,
  add,
  remove,
}: Props) {
  const Icon = icons[s.kind];
  const count = s.items.length,
    box = sectionBox(s);
  const accepted = drop?.kind === s.kind;
  const last = accepted && drop.index === count;
  const anchor = slot(s, last ? count - 1 : (drop?.index ?? 0));
  const voice = board.lines.filter((l) => s.items.includes(l.id));
  const single =
    voice.length && voice.every((l) => l.voice === voice[0].voice)
      ? voice[0].voice
      : -1;
  const input = useRef<HTMLInputElement>(null);
  const renaming = selected === "rename-" + s.id;
  function rename() {
    const name = input.current?.value.trim();
    if (name && name !== s.name)
      change({
        ...board,
        sections: board.sections!.map((a) => (a === s ? { ...s, name } : a)),
      });
    select("");
  }
  let meta: ReactNode;
  if (s.kind === "shots")
    meta = (
      <span className="duration">
        <Clock3 />
        {Number(duration.toFixed(2))} sec
      </span>
    );
  if (s.kind === "graphics" && count)
    meta = <span className="duration">Front layer last</span>;
  if (s.kind === "music" && count) {
    const cues =
      board.music?.filter((m) => s.items.includes(m.id) && isEffect(m.track))
        .length ?? 0;
    meta = (
      <span className="duration">
        {cues
          ? [
              count > cues ? "Music loops" : "",
              cues + " " + (cues === 1 ? "cue" : "cues"),
            ]
              .filter(Boolean)
              .join(" · ")
          : "Loops to fit"}
      </span>
    );
  }
  if (s.kind === "voice" && count)
    meta = (
      <div className="cast-picker">
        <button
          className="voice-picker"
          onClick={() => select(selected === "cast" ? "" : "cast")}
          aria-expanded={selected === "cast"}
        >
          <i className={"swatch v" + single} />
          {single < 0 ? "Mixed voices" : voices[single]}
          <ChevronDown />
        </button>
        {selected === "cast" && (
          <div
            className="popover cast"
            style={{
              transform: "scale(" + 1 / zoom + ")",
              transformOrigin: "top right",
            }}
          >
            {voices.map((v, i) => (
              <button
                key={v}
                onClick={() => {
                  select("");
                  change({
                    ...board,
                    lines: board.lines.map((l) =>
                      s.items.includes(l.id) ? { ...l, voice: i } : l,
                    ),
                  });
                }}
              >
                <i className={"swatch v" + i} />
                {v}
                <small>{delivery[i]}</small>
                {i === single && <Check />}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  return (
    <div
      className={"track" + (accepted ? " receiving" : "")}
      data-section={s.kind}
      style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
    >
      <div className="row-label" data-handle={s.kind}>
        <span className="section-grip">
          <GripVertical />
        </span>
        <Icon />
        {renaming ? (
          <input
            aria-label="Section title"
            ref={input}
            maxLength={40}
            autoFocus
            onFocus={(e) => e.target.select()}
            defaultValue={s.name}
            onBlur={rename}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                e.currentTarget.value = s.name;
                e.currentTarget.blur();
              }
            }}
          />
        ) : (
          <span
            title="Double-click to rename"
            className="section-name"
            onDoubleClick={() => select("rename-" + s.id)}
          >
            {s.name}
          </span>
        )}
        <span className="count">{count}</span>
        <span className="spacer" />
        {meta}
        {count > 0 ? (
          <button
            className="icon section-add"
            aria-label={"Add to " + s.name}
            title={"Add to " + s.name}
            onClick={() => add(s.kind)}
          >
            <Plus />
          </button>
        ) : (
          <button
            className="icon section-add"
            aria-label={"Remove " + s.name + " section"}
            title="Remove empty section"
            onClick={() => remove(s.kind)}
          >
            <X />
          </button>
        )}
      </div>
      {!count && (
        <button className="section-empty" onClick={() => add(s.kind)}>
          <Plus />
          {accepted
            ? "Drop here"
            : s.kind === "shots"
              ? "Add a shot"
              : s.kind === "voice"
                ? "Add a voice line"
                : s.kind === "graphics"
                  ? "Add a graphic"
                  : "Choose music"}
        </button>
      )}
      {accepted &&
        Array.from({ length: drop.reserved ?? 0 }, (_, i) => {
          const p = slot(s, drop.index + i);
          return (
            <div
              key={drop.index + i}
              className="insert-slot"
              aria-hidden
              style={{
                left: p.x - s.x,
                top: p.y - s.y,
                width,
                height:
                  s.kind === "shots" ? 180 : s.kind === "music" ? 118 : 184,
              }}
            >
              {s.kind === "shots" && (
                <span>{String(drop.index + i + 1).padStart(2, "0")}</span>
              )}
            </div>
          );
        })}
      {accepted && count > 0 && (
        <div
          key={"line-" + drop.index}
          className="insert-line"
          aria-hidden
          style={{
            left: anchor.x - s.x + (last ? width + gap / 2 : -gap / 2),
            top: anchor.y - s.y,
            height: s.kind === "shots" ? 204 : s.kind === "music" ? 118 : 184,
          }}
        />
      )}
    </div>
  );
}
