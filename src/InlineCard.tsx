import {
  type ReactNode,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { clearSpace } from "./sections";
import type { Rect } from "./align";
import type { NoteCard } from "./model";
import { X } from "lucide-react";
import "./inline-card.css";

type Point = { x: number; y: number };
const clamp = (x: number, low: number, high: number) =>
  Math.max(low, Math.min(x, high));
function geometry(id: string, small: boolean) {
  const pane = document.querySelector(".surface")!.getBoundingClientRect();
  const target = document.querySelector<HTMLElement>(
    `.surface [data-id="${CSS.escape(id)}"]`,
  );
  const box = target?.getBoundingClientRect() ?? pane;
  const bottom = Math.min(
    pane.bottom - 18,
    (document.querySelector(".dock")?.getBoundingClientRect().top ??
      pane.bottom) - 16,
  );
  const width = Math.min(small ? 410 : 720, pane.width - 36);
  const height = Math.min(small ? 310 : 464, bottom - pane.top - 18);
  const x = clamp(
    box.left + (box.width - width) / 2,
    pane.left + 18,
    pane.right - width - 18,
  );
  const y = clamp(
    box.top + (box.height - height) / 2,
    pane.top + 18,
    bottom - height,
  );
  return { x, y, width, height };
}

// Expansion only changes the presentation. Closing a card restores every
// neighbour to its original coordinate, including deliberate overlaps.
export function InlineCard({
  id,
  small = false,
  children,
}: {
  id?: string;
  small?: boolean;
  children: ReactNode;
}) {
  const [box, set] = useState(() => (id ? geometry(id, small) : undefined));
  useLayoutEffect(() => {
    if (!id || !box) return;
    const face = document.querySelector<HTMLElement>(
      `.surface [data-id="${CSS.escape(id)}"]`,
    );
    const self = face?.closest(".tile");
    const changed = new Set<HTMLElement>();
    const zoom =
      Number(
        document
          .querySelector<HTMLElement>(".workspace-board")
          ?.style.getPropertyValue("--board-zoom"),
      ) || 1;
    const obstacles: Rect[] = [box];
    const moving = new Map<HTMLElement, DOMRect>();
    const offsets = new Map<HTMLElement, Point>();
    for (const tile of document.querySelectorAll<HTMLElement>(
      ".workspace-board .tile",
    )) {
      if (tile === self) continue;
      const b = tile.getBoundingClientRect();
      if (
        b.right > box.x - 10 &&
        b.x < box.x + box.width + 10 &&
        b.bottom > box.y - 10 &&
        b.y < box.y + box.height + 10
      )
        moving.set(tile, b);
      else obstacles.push(b);
    }
    // Reserve the short moves first so a free edge can take a whole column.
    for (const [el, b] of moving) {
      const p = clearSpace(b, obstacles, 14);
      offsets.set(el, { x: (p.x - b.x) / zoom, y: (p.y - b.y) / zoom });
      obstacles.push({ ...p, width: b.width, height: b.height });
    }
    for (const [el, p] of offsets) {
      el.style.translate = p.x + "px " + p.y + "px";
      changed.add(el);
    }
    const resize = () => set(geometry(id, small));
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      for (const el of changed) el.style.removeProperty("translate");
    };
  }, [id, box, small]);
  return !id || !box ? (
    <>{children}</>
  ) : (
    <div
      className="inline-card"
      style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
    >
      {children}
    </div>
  );
}

export function NoteDetails({
  note,
  save,
  cancel,
}: {
  note: NoteCard;
  save: (updated: NoteCard) => void;
  cancel: () => void;
}) {
  const [draft, edit] = useState(note);
  const panel = useRef<HTMLDialogElement>(null);
  function apply() {
    if (draft.text.trim())
      save({ ...draft, name: draft.name.trim() || note.name });
    else cancel();
  }
  const commit = useEffectEvent(apply);
  useLayoutEffect(() => {
    const el = panel.current!;
    el.show();
    el.focus({ preventScroll: true });
    const away = (e: PointerEvent) => {
      if (!el.contains(e.target as Node)) commit();
    };
    window.addEventListener("pointerdown", away, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      el.close();
    };
  }, []);
  return (
    <dialog
      ref={panel}
      className="note-detail"
      aria-label={"Edit " + note.name}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape") {
          e.preventDefault();
          cancel();
        }
        if (
          (e.key === " " &&
            !(e.target as Element).closest("textarea,input,button")) ||
          ((e.ctrlKey || e.metaKey) && e.key === "Enter")
        ) {
          e.preventDefault();
          apply();
        }
      }}
    >
      <div>
        <input
          aria-label="Name"
          value={draft.name}
          maxLength={60}
          onChange={(e) => edit({ ...draft, name: e.target.value })}
        />
        <button aria-label="Cancel" onClick={cancel}>
          <X />
        </button>
      </div>
      <textarea
        aria-label="Text"
        value={draft.text}
        maxLength={8000}
        onChange={(e) => edit({ ...draft, text: e.target.value })}
      />
      <button className="dark" disabled={!draft.text.trim()} onClick={apply}>
        Done
      </button>
    </dialog>
  );
}
