import {
  type ReactNode,
  type Ref,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { openedBox, type Opening } from "./cardRoom";
import type { Rect } from "./align";
import type { NoteCard, Point } from "./model";
import { X, Type, FileText, StickyNote } from "./icons";
import { inspectKeys, togglesInspector } from "./shortcuts";
import "./inline-card.css";

export type CardEditor = {
  finish: (save: boolean) => boolean;
  play?: () => void;
};

// The outer box travels with the board. Animate inside it so a pan or a
// pinch can interrupt the opening without changing either end of the move.
export function InlineCard({
  open,
  at,
  face,
  from: origin,
  closing,
  onFold,
  children,
}: {
  open: Opening;
  at: Point;
  face: Rect;
  from: Rect;
  closing: boolean;
  onFold: () => void;
  children: ReactNode;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const motion = useRef<Animation[]>([]);
  const fold = useEffectEvent(onFold);
  const box = openedBox(open, at);
  useLayoutEffect(() => {
    const card = frame.current!;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { width, height, offset, scale } = open;
    const from = (dx: number, dy: number, sx: number, sy: number) =>
      `translate(${dx}px,${dy}px) scale(${sx},${sy})`;
    const travel = (el: HTMLElement, transform: string) =>
      el.animate([{ transform }, { transform: from(0, 0, 1, 1) }], {
        duration: 400,
        easing: "cubic-bezier(.26,.06,.2,1)",
        fill: "both",
      });
    // The same picture fills the small face, then yields the right edge to
    // the dials. No intervening veil or dissolve, even on a quick reversal.
    const picture = card.querySelector<HTMLElement>(".visual .asset");
    const effects = motion.current;
    effects.push(
      travel(
        card,
        from(
          (origin.x - face.x - offset.x) / scale,
          (origin.y - face.y - offset.y) / scale,
          origin.width / scale / width,
          origin.height / scale / height,
        ),
      ),
    );
    if (picture) {
      const r = picture.getBoundingClientRect();
      const pane = card.getBoundingClientRect();
      if (r.width && r.height)
        effects.push(
          travel(
            picture,
            from(
              ((pane.x - r.x) * width) / pane.width,
              ((pane.y - r.y) * height) / pane.height,
              pane.width / r.width,
              pane.height / r.height,
            ),
          ),
        );
    }
    // Switching directly from a neighbour can start at a displaced face.
    // Fold back to its resting place, even if we have panned or dragged.
    const shell = effects[0].effect as KeyframeEffect;
    const h = open.side
      ? face.height
      : (face.width * origin.height) / origin.width;
    const rest = from(
      -offset.x / scale,
      -offset.y / scale,
      face.width / scale / width,
      h / scale / height,
    );
    void effects[0].finished.then(
      () => {
        if (effects[0]?.playbackRate > 0)
          shell.setKeyframes([
            { transform: rest },
            { transform: from(0, 0, 1, 1) },
          ]);
      },
      () => {},
    );
    return () => {
      for (const a of effects.splice(0)) a.cancel();
    };
  }, []);
  useLayoutEffect(() => {
    const effects = motion.current;
    if (
      !effects.length ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      if (closing) fold();
      return;
    }
    let live = true;
    const card = frame.current!;
    card.dataset.travelling = "";
    // A third tap during the return reuses the motion with a fresh draft.
    if (!closing && effects[1]) {
      const picture = card.querySelector<HTMLElement>(".visual .asset");
      (effects[1].effect as KeyframeEffect).target = picture;
    }
    for (const animation of effects) {
      if (closing && animation.playState === "finished")
        animation.effect?.updateTiming({
          // Give the controls two frames to fade before the picture
          // crosses them. The shell still tracks the neighbouring cards.
          easing:
            animation === effects[1]
              ? "cubic-bezier(.8,0,.54,1)"
              : "cubic-bezier(.8,0,.74,.94)",
        });
      animation.updatePlaybackRate(closing ? -1.45 : 1);
      animation.play();
    }
    void Promise.allSettled(effects.map((a) => a.finished)).then(() => {
      if (!live) return;
      if (closing) fold();
      else delete card.dataset.travelling;
    });
    return () => {
      live = false;
    };
  }, [closing]);
  return (
    <div
      className="inline-card"
      data-id={open.side ? undefined : open.id}
      data-card={open.side ? undefined : open.id}
      data-track-detail={open.side ? open.id : undefined}
      data-folding={closing || undefined}
      inert={closing}
      style={{
        left: box.x,
        top: box.y,
        width: open.width,
        height: open.height,
        transform: `scale(${open.scale})`,
      }}
    >
      <div className="inline-content" ref={frame}>
        {children}
      </div>
    </div>
  );
}

export function NoteDetails({
  ref,
  note,
  save,
  cancel,
}: {
  ref: Ref<CardEditor>;
  note: NoteCard;
  save: (updated: NoteCard) => void;
  cancel: () => void;
}) {
  const [draft, edit] = useState(note);
  const panel = useRef<HTMLDialogElement>(null);
  const Icon = { note: StickyNote, text: Type, document: FileText }[note.kind];
  function apply() {
    const name = draft.name.trim() || note.name;
    if (draft.text.trim() && (draft.text !== note.text || name !== note.name))
      save({ ...draft, name });
    else cancel();
  }
  useImperativeHandle(ref, () => ({
    finish(keep) {
      if (keep) apply();
      else cancel();
      return true;
    },
  }));
  useLayoutEffect(() => {
    panel.current!.focus({ preventScroll: true });
  }, []);
  return (
    <dialog
      ref={panel}
      open
      tabIndex={-1}
      className="note-detail"
      data-kind={note.kind}
      aria-label={"Edit " + note.name}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (
          e.key === "Escape" &&
          e.currentTarget.closest(".surface[data-gesture]")
        )
          return;
        if (
          (e.key === " " || e.key.toLowerCase() === "f") &&
          e.target === e.currentTarget
        )
          return;
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          cancel();
        }
        if (
          togglesInspector(e) ||
          ((e.ctrlKey || e.metaKey) && e.key === "Enter")
        ) {
          e.preventDefault();
          if (!e.repeat) apply();
        }
      }}
    >
      <div>
        <Icon />
        <input
          aria-label="Name"
          value={draft.name}
          maxLength={60}
          onChange={(e) => edit({ ...draft, name: e.target.value })}
        />
        <span className="spacer" />
        <button aria-label="Cancel" title="Cancel (Esc)" onClick={cancel}>
          <X />
        </button>
      </div>
      <textarea
        aria-label="Text"
        value={draft.text}
        maxLength={8000}
        onChange={(e) => edit({ ...draft, text: e.target.value })}
      />
      <button
        className="dark"
        aria-keyshortcuts={inspectKeys + " Meta+Enter Control+Enter"}
        disabled={!draft.text.trim()}
        onClick={apply}
      >
        Done
      </button>
    </dialog>
  );
}
