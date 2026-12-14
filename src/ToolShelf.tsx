import { useLayoutEffect, useRef, type ReactNode } from "react";
import {
  ArrowUpRight,
  Circle,
  Pencil,
  Square,
  Spinner,
  Undo,
  X,
  Check,
  Reset,
} from "./icons";
import { voices, type Phase } from "./model";
import type { Tool } from "./annotation";
import { TurnSignal } from "./TurnFeedback";
import { DirectionCards, ShelfReference } from "./TurnCards";
import { useDrawerDwell } from "./useDrawerDwell";
import { historyPick, type HistoryPick } from "./History";
import { shortRequest, updateLine, type Direction } from "./turnProgress";

// Animate the shell alone. Keeping the tools at their final coordinates
// means a growing transcript can't steer a click onto a different control.
export function ToolShelf({
  phase,
  state,
  written,
  avoid,
  reference,
  onPick,
  children,
}: {
  phase: Phase;
  state: string;
  written: boolean;
  avoid?: string;
  onPick: (pick: HistoryPick) => void;
  reference?: HistoryPick;
  children: ReactNode;
}) {
  const choose = (button: Element) => {
    const pick = historyPick(button);
    if (pick) onPick(pick);
  };
  const dwell = useDrawerDwell(phase === "plan", ".turn-pick", choose);
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const content = body.current!;
    const dock = content.parentElement!;
    const surface = document.querySelector<HTMLElement>(".surface");
    const measure = () => {
      dock.style.width = content.offsetWidth + "px";
      dock.style.height = content.offsetHeight + "px";
      // Leave the whole row reachable while the user is correcting a match.
      // Measure the final content, independent of the shell's animation.
      dock.style.removeProperty("--shelf-shift");
      dock.style.removeProperty("--shelf-lift");
      // Leave both bottom corners usable on smaller sheets. A full row
      // needs space for Zoom on the left and Tune and Help on the right.
      const raised =
        surface && content.offsetWidth > surface.clientWidth - 244 ? 52 : 0;
      if (raised) dock.style.setProperty("--shelf-lift", raised + "px");
      if (!avoid) return;
      const target = document.querySelector(
        `.surface [data-id="${CSS.escape(avoid)}"]`,
      );
      const row = (
        target?.closest(".ct-row") ?? target
      )?.getBoundingClientRect();
      const bounds = target?.closest(".surface")?.getBoundingClientRect();
      if (!row || !bounds) return;
      const gap = 16,
        width = content.offsetWidth,
        height = content.offsetHeight;
      const bottom = dock.getBoundingClientRect().bottom;
      const center = (bounds.left + bounds.right) / 2;
      if (
        row.bottom + gap < bottom - height ||
        row.right + gap < center - width / 2 ||
        row.left - gap > center + width / 2
      )
        return;
      const rightSpace = bounds.right - row.right,
        leftSpace = row.left - bounds.left;
      if (Math.max(leftSpace, rightSpace) >= width + gap * 2) {
        const x =
          rightSpace > leftSpace
            ? row.right + gap + width / 2
            : row.left - gap - width / 2;
        dock.style.setProperty("--shelf-shift", x - center + "px");
        dock.style.setProperty("--shelf-lift", "52px");
      } else if (row.top - bounds.top > height + gap * 2) {
        dock.style.setProperty(
          "--shelf-lift",
          raised + bottom - row.top + gap + "px",
        );
      } else {
        const side = (row.left + row.right) / 2 < center ? 1 : -1;
        dock.style.setProperty(
          "--shelf-shift",
          side * Math.max(0, (bounds.width - width) / 2 - gap) + "px",
        );
      }
    };
    // Measure a new tool state before its first paint. The observer then
    // handles changes within that state, such as another line of speech.
    measure();
    // Updating the observed wrapper in its child's delivery callback can
    // cause a second measurement in the same layout on narrower windows.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    observer.observe(content);
    if (surface) observer.observe(surface);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [avoid, state]);
  return (
    <div
      className={"dock " + phase}
      role="group"
      aria-label={phase === "idle" ? "Board tools" : "String tools"}
      data-state={state}
      data-written={written || undefined}
      {...dwell}
      onClick={(e) => {
        if (!(e.target as Element).closest(".turn-pick")) return;
        choose(e.target as Element);
        document
          .querySelector<HTMLElement>(".paper.plan")
          ?.focus({ preventScroll: true });
      }}
    >
      <div className="shelf-body" ref={body}>
        <span className="dock-center" aria-hidden />
        <ShelfReference.Provider value={reference}>
          {children}
        </ShelfReference.Provider>
      </div>
    </div>
  );
}

export function VoiceProgress({
  pending,
  caption,
  item,
  recalled,
  added,
  leaving,
  listening,
  finish,
  dismiss,
  openLog,
}: {
  pending: number;
  caption?: string;
  item?: Direction;
  recalled: boolean;
  added: boolean;
  leaving: boolean;
  listening: boolean;
  finish: () => void;
  dismiss: () => void;
  openLog: () => void;
}) {
  const stop = listening && (
    <button
      className="voice-finish"
      aria-label="Send and finish"
      aria-keyshortcuts="/"
      title="Send and stop listening (/)"
      onClick={finish}
    >
      <kbd>/</kbd> Finish
    </button>
  );
  return (
    <div className="voice-progress">
      <span role="status" className="turn-announcement" aria-atomic="true">
        {item ? shortRequest(item.request) + " " + updateLine(item) : ""}
      </span>
      {item ? (
        <DirectionCards
          key={item.id}
          item={item}
          title={added && item.outcome?.transaction ? "Added" : undefined}
          recalled={recalled}
          leaving={leaving}
          queued={pending - 1}
          onLog={openLog}
          controls={
            <>
              {item.outcome && (
                <button className="send" onClick={dismiss}>
                  <Check />
                  {item.outcome.transaction ? "Keep" : "Dismiss"}
                </button>
              )}
              {stop ||
                (!item.outcome && (
                  <span className="working-hint">Keep pointing</span>
                ))}
            </>
          }
        />
      ) : pending && caption ? (
        <span className="turn-summary" data-stage="user">
          <TurnSignal stage="user" />
          <span className="turn-copy">
            <span className="turn-request" dir="auto">
              {shortRequest(caption)}
            </span>
            <span className="turn-update">Finishing your words…</span>
          </span>
          {pending > 1 && (
            <span className="turn-count">{pending - 1} queued</span>
          )}
        </span>
      ) : pending ? (
        <span>
          <Spinner className="spinner" />
          {pending > 1
            ? "Listening · " + (pending - 1) + " queued"
            : "Finishing your words…"}
        </span>
      ) : (
        <span>
          <kbd>Enter</kbd> Send and keep listening
        </span>
      )}
      {!item && stop}
    </div>
  );
}

const tools = [
  ["pen", "Freehand", Pencil],
  ["circle", "Circle", Circle],
  ["rectangle", "Rectangle", Square],
  ["arrow", "Arrow", ArrowUpRight],
] as const;
export function DrawingTools({
  tool,
  choose,
}: {
  tool: Tool;
  choose: (key: Tool) => void;
}) {
  return (
    <div className="drawing-tools" role="group" aria-label="Annotation tools">
      {tools.map(([key, name, Icon]) => (
        <button
          key={key}
          aria-label={name}
          title={name}
          aria-pressed={tool === key}
          onClick={() => choose(key)}
        >
          <Icon />
        </button>
      ))}
    </div>
  );
}

export function CallSettings({
  voice,
  select,
  pace,
  setPace,
}: {
  voice: number;
  select: (id: number) => void;
  pace: number;
  setPace: (n: number) => void;
}) {
  return (
    <div
      className="popover call-settings"
      role="group"
      aria-label="Call settings"
    >
      <div className="setting-label">Reply voice</div>
      <div className="cast-list">
        {voices.map((v, i) => (
          <button key={i} aria-pressed={i === voice} onClick={() => select(i)}>
            {v}
          </button>
        ))}
      </div>
      <label>
        Speaking pace <output>{Number(pace.toFixed(2))}×</output>
        <input
          type="range"
          aria-label="Speaking pace"
          min={0.75}
          max={1.25}
          step={0.05}
          value={pace}
          onChange={(e) => setPace(Number(e.target.value))}
        />
      </label>
    </div>
  );
}

export function Receipt({
  phase,
  summary,
  locate,
  settling,
  added,
  reply,
  typed,
  canRevert,
  hasProposal,
  repair,
  back,
  keep,
  correct,
  revert,
  redraw,
  again,
  openLog,
  children,
}: {
  phase: "review" | "done";
  summary?: Direction;
  locate?: () => void;
  settling?: Direction["work"];
  added: boolean;
  reply: string;
  typed: boolean;
  canRevert: boolean;
  hasProposal: boolean;
  repair?: string;
  back: () => void;
  keep: () => void;
  correct: () => void;
  revert: () => void;
  redraw: () => void;
  again: () => void;
  openLog: () => void;
  children?: ReactNode;
}) {
  const review = phase === "review";
  const item =
    summary ??
    ({
      id: -1,
      request: typed ? "Written direction" : "Your selection",
      outcome: { status: "answered", reply, actions: [] },
    } satisfies Direction);
  const title =
    canRevert && added
      ? "Added"
      : review
        ? hasProposal
          ? "Check the edit"
          : "One question"
        : summary?.outcome?.status === "undone"
          ? "Undone"
          : canRevert
            ? "Edited"
            : "Reply";
  return (
    <section
      className="receipt"
      data-typed={typed || undefined}
      aria-label="Agent response"
      aria-live="polite"
    >
      <DirectionCards
        item={settling ? { ...item, outcome: undefined, work: settling } : item}
        title={settling ? "Arranging" : title}
        locate={settling ? undefined : locate}
        onLog={openLog}
        repair={repair}
        edit={
          <button
            className="turn-icon"
            onClick={correct}
            title={
              typed ? "Edit your instruction" : "Return to the original marks"
            }
            aria-label={typed ? "Edit words" : "Correct"}
          >
            <Pencil />
          </button>
        }
        controls={
          <>
            {settling ? (
              <span className="working-hint">In progress</span>
            ) : hasProposal || canRevert ? (
              <button className="send" onClick={keep}>
                <Check />
                Keep
              </button>
            ) : (
              <button className="send" onClick={again}>
                Continue<kbd aria-hidden>/</kbd>
              </button>
            )}
            <div className="step-tools">
              {children}
              {canRevert && (
                <button
                  onClick={revert}
                  title="Undo this edit"
                  aria-label="Undo edit"
                >
                  <Undo />
                </button>
              )}
              {review && (
                <button onClick={redraw} title="Redraw" aria-label="Redraw">
                  <Reset />
                </button>
              )}
              <button
                aria-label="Back to tools"
                title="Back to tools (Esc)"
                onClick={back}
              >
                <X />
              </button>
            </div>
          </>
        }
      />
    </section>
  );
}
