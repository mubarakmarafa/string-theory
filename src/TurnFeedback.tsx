import { useEffect, useRef, useState } from "react";
import type { Work } from "./workPlan";
import { Check, Undo, X } from "./icons";
import {
  confirmationTime,
  shortRequest,
  stageFor,
  updateLine,
  type Direction,
  type Outcome,
} from "./turnProgress";
import "./turn-feedback.css";

// A small presentation queue runs independently of the serial edit queue.
// New words, recording and the next edit never wait on a transition.
export function useTurnFeedback() {
  const counter = useRef(0);
  const [turns, set] = useState<Direction[]>([]);
  const [leaving, fade] = useState<number>();
  const head = turns[0];
  const next = turns.length > 1;
  const visible = useRef<{ id: number; at: number } | null>(null);
  useEffect(() => {
    if (!head?.outcome) return;
    const hold = confirmationTime(stageFor(head.outcome), next);
    if (hold === undefined) return;
    const now = performance.now();
    if (visible.current?.id !== head.id)
      visible.current = { id: head.id, at: now };
    const elapsed = now - visible.current.at;
    let end: number;
    const timer = window.setTimeout(
      () => {
        fade(head.id);
        end = window.setTimeout(() => {
          set((list) => (list[0] === head ? list.slice(1) : list));
        }, 190);
      },
      Math.max(0, hold - elapsed),
    );
    return () => {
      clearTimeout(timer);
      clearTimeout(end);
    };
  }, [head, next]);

  function begin(request: string, targets?: string[]) {
    const id = ++counter.current;
    set((list) => [...list, { id, request, targets }]);
    return id;
  }
  function advance(id: number, work: Work) {
    set((list) =>
      list.map((item) => (item.id === id ? { ...item, work } : item)),
    );
  }
  function finish(id: number, outcome: Outcome, targets?: string[]) {
    set((list) =>
      list.map((item) =>
        item.id === id
          ? { ...item, outcome, targets: targets ?? item.targets }
          : item,
      ),
    );
  }
  return {
    begin,
    advance,
    finish,
    clear: () => set([]),
    dismiss: () => set((list) => (list[0]?.outcome ? list.slice(1) : list)),
    pending: turns.find((turn) => !turn.outcome),
    head,
    leaving: !!head && leaving === head.id,
  };
}

export type SignalStage = ReturnType<typeof stageFor> | "working" | "user";

export function TurnSignal({
  stage,
  vertical = false,
  animate = true,
}: {
  stage: SignalStage;
  vertical?: boolean;
  animate?: boolean;
}) {
  return (
    <span
      className="turn-signal"
      data-step={stage}
      data-rail={vertical || undefined}
      data-animate={animate || undefined}
      aria-hidden
    >
      {!vertical && (
        <>
          <span className="turn-origin" />
          {animate && (stage === "working" || stage === "applied") && (
            <canvas
              className="turn-glow"
              key={stage}
              data-step={stage}
              width={216}
              height={80}
            />
          )}
          <svg
            key={"wisps-" + stage}
            className="turn-threads"
            viewBox="0 0 34 16"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
          >
            <path d="M1 8 C11 8 21 8 33 8" />
            <path d="M1 8 C12 -4 21 19 33 8" />
            <path d="M1 8 C12 19 22 -2 33 8" />
          </svg>
        </>
      )}
      <span key={stage} className="turn-node">
        {stage === "applied" ? (
          <Check />
        ) : stage === "undone" ? (
          <Undo />
        ) : stage === "failed" ? (
          <X />
        ) : stage === "clarifying" ? (
          "?"
        ) : null}
      </span>
    </span>
  );
}

export function TurnSummary({
  item,
  leaving,
  queued = 0,
}: {
  item: Direction;
  leaving?: boolean;
  queued?: number;
}) {
  const stage = item.outcome ? stageFor(item.outcome) : "working";
  return (
    <span
      className="turn-summary"
      data-stage={stage}
      data-leaving={leaving || undefined}
      title={
        item.request + (item.outcome?.reply ? "\n" + item.outcome.reply : "")
      }
    >
      <TurnSignal stage={stage} />
      <span className="turn-copy">
        <span className="turn-request" dir="auto">
          {shortRequest(item.request)}
        </span>
        <span className="turn-update" key={stage} dir="auto">
          {updateLine(item)}
        </span>
      </span>
      {queued > 0 && <span className="turn-count">{queued} queued</span>}
    </span>
  );
}
