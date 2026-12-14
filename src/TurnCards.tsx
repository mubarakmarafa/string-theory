import { createContext, useContext, type ReactNode } from "react";
import { Messages, Check } from "./icons";
import { TurnSignal, type SignalStage } from "./TurnFeedback";
import {
  shortRequest,
  stageFor,
  updateLine,
  type Direction,
} from "./turnProgress";
import type { Work } from "./workPlan";
import "./turn-cards.css";

import type { HistoryPick } from "./historyLog";

export const ShelfReference = createContext<HistoryPick | undefined>(undefined);

// One reading order in both places. The shelf stays short. The log has
// room for the original words, evidence, individual steps and undo.
export function TurnCards({
  vertical,
  direction,
  action,
  decision,
  stage,
  leaving,
}: {
  vertical?: boolean;
  direction: ReactNode;
  action: ReactNode;
  decision: ReactNode;
  stage: SignalStage;
  leaving?: boolean;
}) {
  return (
    <div
      className={"turn-cards " + (vertical ? "turn-stack" : "turn-summary")}
      data-stage={stage}
      data-leaving={leaving || undefined}
    >
      <div className="turn-card direction-card">{direction}</div>
      <div className="turn-card action-card">{action}</div>
      {decision && <div className="turn-card decision-card">{decision}</div>}
    </div>
  );
}

export function Checklist({
  work,
  compact = false,
}: {
  work: Work;
  compact?: boolean;
}) {
  const tasks = work.tasks;
  const current = tasks.findIndex((t) => !t.summary);
  const start = compact
    ? Math.max(0, Math.min(tasks.length - 3, current - 1))
    : 0;
  return (
    <ol className="turn-checklist" aria-label="Edit plan" start={start + 1}>
      {tasks.slice(start, compact ? start + 3 : undefined).map((task, i) => (
        <li
          key={start + i}
          aria-current={start + i === current ? "step" : undefined}
          data-finished={!!task.summary || undefined}
          title={task.summary ?? task.label}
        >
          {task.summary ? <Check /> : <i />}
          <span>{task.label}</span>
        </li>
      ))}
    </ol>
  );
}

function Reference({
  entry,
  part,
  action,
  text,
}: {
  entry?: string;
  part: "request" | "reply";
  action?: number;
  text: string;
}) {
  const pick = useContext(ShelfReference);
  if (!entry) return null;
  const hint =
    part === "request" ? "Refer to this direction" : "Refer to this result";
  return (
    <button
      className="turn-pick"
      type="button"
      data-history-entry={entry}
      data-history-part={part}
      data-history-action={action}
      aria-pressed={
        pick?.entry === entry && pick.part === part && pick.action === action
      }
      aria-label={hint}
      aria-description={text}
      title={hint + " · " + text}
    />
  );
}

// Until the plan arrives we only know what was said and pointed to.
// Prefer a complete opening sentence over a cut-off transcript. The full
// request stays on the card's title and in the Convo log.
function requestLine({ work, outcome, request, targets }: Direction) {
  if (work?.interpretation) return work.interpretation;
  const words = shortRequest(request);
  if (outcome || words.length <= 80) return words;
  const opening = words.match(/^.{1,70}?[.!?](?=\s|$)/)?.[0];
  if (opening)
    return opening
      .replace(/,\s*(?:uh|um),\s+/gi, " ")
      .replace(/,\s*please[.!?]$/i, "");
  const count = new Set(targets).size;
  if (count)
    return count === 1 ? "1 item referenced" : count + " items referenced";
  return "Full request in Convo log";
}

export function DirectionCards({
  item,
  title,
  locate,
  recalled,
  edit,
  controls,
  onLog,
  queued = 0,
  leaving,
  repair,
}: {
  item: Direction;
  title?: string;
  locate?: () => void;
  recalled?: boolean;
  edit?: ReactNode;
  controls?: ReactNode;
  onLog?: () => void;
  queued?: number;
  leaving?: boolean;
  repair?: string;
}) {
  const { request, outcome, work } = item;
  const stage = outcome ? stageFor(outcome) : "working";
  const heading =
    title ??
    (stage === "working"
      ? "Working"
      : stage === "applied"
        ? "Edited"
        : "Reply");
  const todo = work && !outcome;
  const position = work?.tasks.findIndex((t) => !t.summary) ?? -1;
  const rows = outcome?.actions.filter((a) => a !== outcome.reply) ?? [];
  const first = rows[0];
  const simple = !!first && !work && stage === "applied";
  const summary = simple
    ? first
    : outcome
      ? outcome.reply || updateLine(item)
      : "Reading the board";
  const entry = outcome?.entry;
  return (
    <TurnCards
      stage={stage}
      leaving={leaving}
      direction={
        <>
          <div className="card-top">
            <span className="turn-dot" aria-hidden />
            <strong>{work ? "The plan" : "You"}</strong>
            {queued > 0 && <span className="turn-count">{queued} queued</span>}
            {edit}
          </div>
          <p className="request-line turn-request" title={request} dir="auto">
            {requestLine(item)}
          </p>
          <Reference entry={entry} part="request" text={request} />
        </>
      }
      action={
        <>
          <div className="card-top receipt-top">
            <TurnSignal stage={stage} animate={!recalled} />
            <strong>{heading}</strong>
            {work && work.tasks.length > 1 && (
              <span className="turn-count">
                {todo && position >= 0
                  ? position + 1 + " of " + work.tasks.length
                  : work.tasks.length + " steps"}
              </span>
            )}
            {locate && (
              <button
                type="button"
                className="turn-icon turn-show"
                onClick={locate}
                title="Show result on canvas"
                aria-label="Show result on canvas"
              >
                Show
              </button>
            )}
            {onLog && (
              <button
                className="turn-icon"
                onClick={onLog}
                title="Open Convo log"
                aria-label="Open Convo log"
              >
                <Messages />
              </button>
            )}
          </div>
          {todo ? (
            <Checklist work={work} compact />
          ) : simple ? (
            <ul className="turn-report">
              <li className="turn-update" dir="auto">
                {summary}
                {rows.length > 1 && <span> · +{rows.length - 1}</span>}
              </li>
            </ul>
          ) : (
            <p className="turn-update agent-line" dir="auto">
              {summary}
            </p>
          )}
          {repair && <span className="repair">{repair}</span>}
          <Reference
            entry={entry}
            part="reply"
            action={simple ? outcome?.actions.indexOf(first) : undefined}
            text={summary}
          />
        </>
      }
      decision={controls}
    />
  );
}
