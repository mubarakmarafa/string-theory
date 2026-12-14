import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  ArrowDown,
  AudioLines,
  Check,
  Clapperboard,
  FileText,
  History as HistoryIcon,
  Unavailable,
  Link,
  MusicNote,
  PanelRight,
  StickyNote,
  Type,
  Undo,
  X,
} from "./icons";
import { preciseTime, type Board } from "./model";
import { useDrawerDwell } from "./useDrawerDwell";
import { TurnSignal } from "./TurnFeedback";
import {
  addedWork,
  arrivalDuration,
  editArrival,
  stageFor,
  type Arrival,
  type Direction,
} from "./turnProgress";
import { TurnCards, Checklist } from "./TurnCards";
import { Photo } from "./Photo";
import { poster } from "./photos";
import { Waveform } from "./Waveform";
import peaks from "./peaks.json";
import musicPeaks from "./music-peaks.json";
import { vectorAssets } from "./Artwork";
import {
  createHistoryLog,
  historyPayload,
  type HistoryCapture,
  type HistoryEntry,
  type HistoryPick,
  type HistoryTarget,
} from "./historyLog";
import "./history.css";

export {
  historyActions,
  type HistoryCapture,
  type HistoryEntry,
  type HistoryPick,
  type HistoryPayload,
} from "./historyLog";

export function useHistory(page: string, board: Board) {
  const [store] = useState(() => createHistoryLog({ singleSurface: true }));
  const [entries, show] = useState(store.entries);
  const [pick, attach] = useState<HistoryPick>();
  const [arrival, signal] = useState<Arrival>();
  const announced = useRef<string>(undefined);
  // The compact check can grow into a full reply when the mic closes.
  // Keep the original cue, even if the user has since moved the camera.
  const announce = useCallback(
    (id?: string) => {
      if (!id || id === announced.current) return;
      const event = editArrival(
        store.entries.findLast((e) => e.id === id),
        performance.now(),
      );
      if (event) {
        announced.current = id;
        signal(event);
      }
    },
    [store],
  );
  useEffect(() => {
    if (!arrival) return;
    const timer = setTimeout(() => signal(undefined), arrivalDuration);
    return () => clearTimeout(timer);
  }, [arrival]);
  useLayoutEffect(() => {
    store.observe(page, board);
    show(store.entries);
  }, [page, board, store]);
  const payload = useMemo(
    () => historyPayload(entries, pick, page),
    [entries, pick, page],
  );
  const record = useCallback(
    (input: HistoryCapture, options?: { defer?: boolean }) => {
      const key = store.record(page, board, input);
      if (!options?.defer) announce(key);
      show(store.entries);
      return key;
    },
    [page, board, store, announce],
  );
  function promote(id: string | undefined, input: HistoryCapture) {
    store.promote(id, input);
    announce(id);
    show(store.entries);
  }
  function setUndone(transaction: string, undone: boolean) {
    store.setUndone(transaction, undone);
    if (undone)
      signal((current) =>
        current?.transaction === transaction ? undefined : current,
      );
    show(store.entries);
  }
  function clear() {
    store.clear();
    signal(undefined);
    show(store.entries);
    attach(undefined);
  }
  return {
    page,
    entries,
    arrival,
    announce,
    record,
    promote,
    setUndone,
    clear,
    attach,
    payload,
    reference: payload ? pick : undefined,
  };
}

type Log = ReturnType<typeof useHistory>;

// A captured string can land on the contents of a button. These addresses
// are local to the transcript and never become board hit boxes.
export function historyPick(element: Element | null): HistoryPick | undefined {
  const button = element?.closest<HTMLButtonElement>(
    "button[data-history-entry]",
  );
  if (!button || button.disabled) return;
  const {
    historyEntry: entry,
    historyPart: part,
    historyTarget,
    historyLine,
    historyAction,
  } = button.dataset;
  if (!entry) return;
  if (part === "reply" && historyAction !== undefined)
    return { entry, part, action: Number(historyAction) };
  if (part === "target") return { entry, part, target: Number(historyTarget) };
  if ((part === "request" || part === "reply") && historyLine === undefined)
    return { entry, part };
  if (part === "request" || part === "live" || part === "reply")
    return { entry, part, line: Number(historyLine) };
}

export function HistoryButton({
  open,
  toggle,
  disabled,
}: {
  open: boolean;
  toggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      id="history-toggle"
      className="history-toggle"
      aria-label="Convo log"
      title="Convo log"
      aria-expanded={open}
      aria-controls="board-history"
      disabled={disabled}
      onClick={toggle}
    >
      <PanelRight />
      Convo log
    </button>
  );
}

const recordings: Record<string, number[]> = peaks;
const icons = {
  line: AudioLines,
  music: MusicNote,
  asset: Clapperboard,
  note: StickyNote,
  document: FileText,
  text: Type,
  shot: Unavailable,
  cut: Unavailable,
  graphic: Unavailable,
  unknown: Unavailable,
};

function Thumbnail({ target }: { target: HistoryTarget }) {
  const { kind, pictures, take, track, art } = target;
  const samples = take
    ? recordings[take]
    : track !== undefined
      ? musicPeaks[track]
      : undefined;
  const Icon = icons[kind];
  return (
    <span className="history-thumb" aria-hidden="true" data-style={art?.style}>
      {pictures?.length ? (
        pictures.map(({ image, look }, i) => (
          <span key={i}>
            {poster(image) ? (
              <Photo image={image} look={look} />
            ) : (
              <Unavailable />
            )}
          </span>
        ))
      ) : samples ? (
        <Waveform samples={samples} music={kind === "music"} bars={20} />
      ) : art ? (
        art.style === "wordmark" || art.style === "vignette" ? (
          <img src={vectorAssets[art.style]} alt="" draggable={false} />
        ) : (
          <b style={{ color: art.color }}>
            <span>{art.text}</span>
          </b>
        )
      ) : (
        <Icon />
      )}
    </span>
  );
}

const roleLabel = {
  selected: "Selected",
  pointed: "Pointed to",
  from: "Link start",
  to: "Link end",
  frame: "Paused",
  changed: "Changed",
  created: "Created",
};

function Targets({
  entry,
  indices,
  pick,
  disabled,
}: {
  entry: HistoryEntry;
  indices: number[];
  pick?: HistoryPick;
  disabled: boolean;
}) {
  const [all, setAll] = useState(
    () => pick?.target !== undefined && indices.indexOf(pick.target) >= 3,
  );
  return (
    <div className="history-targets">
      {(all ? indices : indices.slice(0, 3)).map((i) => {
        const target = entry.targets[i];
        const { roles, missing, name, detail } = target;
        const visits = entry.visits?.filter((v) => v.target === i) ?? [];
        const frame = entry.frame?.target === i ? entry.frame : undefined;
        const changed = roles.includes("changed") || roles.includes("created");
        const role =
          changed && roles.length === 1 && entry.status !== "applied"
            ? statuses[entry.status] || "Referenced"
            : roleLabel[roles[0]];
        const context = [
          frame ? "At " + preciseTime(frame.seconds) : role,
          frame && frame.name !== name ? frame.name : detail,
        ]
          .filter(Boolean)
          .join(" · ");
        const meta = [
          context,
          frame &&
            frame.seconds !== frame.sourceSeconds &&
            "Source · " + preciseTime(frame.sourceSeconds),
          frame?.sound &&
            frame.sound !== frame.voice &&
            "Sound · " + frame.sound,
          frame?.voice && "Voice · " + frame.voice,
          ...visits
            .filter((v) => v.words || v.at)
            .map(
              (v) =>
                "+" +
                preciseTime(v.at / 1000) +
                (v.words ? "  “" + v.words + "”" : ""),
            ),
          missing &&
            (entry.addressPage && entry.page !== entry.addressPage
              ? "Outside the current edit"
              : "No longer on this board"),
        ].filter(Boolean);
        return (
          <button
            key={i}
            type="button"
            className="history-target"
            data-history-entry={entry.id}
            data-history-part="target"
            data-history-target={i}
            data-kind={target.kind}
            data-missing={missing}
            aria-label={"Refer to " + name}
            aria-description={[
              ...meta,
              changed && entry.status === "applied" && "Changed",
            ]
              .filter(Boolean)
              .join(". ")}
            aria-pressed={pick?.target === i}
            disabled={disabled}
            title={[name, ...meta].join("\n")}
          >
            <Thumbnail target={target} />
            <span className="history-meta">
              <strong>{name}</strong>
              {meta.map((line, j) => (
                <small key={j}>{line}</small>
              ))}
            </span>
            {changed &&
              stageFor(entry) === "applied" &&
              !entry.actions.length &&
              !entry.reply && <Check />}
          </button>
        );
      })}
      {indices.length > 3 && (
        <button
          type="button"
          className="history-more"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? "Show less" : "Show " + (indices.length - 3) + " more"}
        </button>
      )}
    </div>
  );
}

const time = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
});
const statuses = {
  answered: "",
  applied: "Edited",
  draft: "Draft",
  clarifying: "To confirm",
  failed: "Not applied",
  undone: "Undone",
};

type TurnProps = {
  entry: HistoryEntry;
  fresh?: boolean;
  settling?: Direction["work"];
  pick?: HistoryPick;
  disabled: boolean;
  scope?: string;
  onUndo?: (transaction: string) => void;
  canUndo: boolean;
  keep?: () => void;
  planning?: boolean;
};

function Actions({
  entry: { id, status, actions },
  pick,
  disabled,
}: TurnProps) {
  const [expanded, show] = useState(() => (pick?.action ?? 0) >= 3);
  if (!actions.length) return null;
  return (
    <div className="history-actions" role="group" aria-label="Agent actions">
      {(expanded ? actions : actions.slice(0, 3)).map((action, i) => (
        <button
          type="button"
          className="history-action"
          key={i}
          data-history-entry={id}
          data-history-part="reply"
          data-history-action={i}
          disabled={disabled}
          aria-label={"Refer to edit · " + action}
          aria-pressed={pick?.action === i}
        >
          {status === "undone" && <Undo />}
          <span>{action}</span>
        </button>
      ))}
      {actions.length > 3 && (
        <button
          type="button"
          className="history-more"
          aria-expanded={expanded}
          onClick={() => show(!expanded)}
        >
          {expanded
            ? "Show fewer edits"
            : "Show all " + actions.length + " edits"}
        </button>
      )}
    </div>
  );
}

function Decision({
  entry,
  settling,
  keep,
  onUndo,
  planning,
  canUndo,
  disabled,
}: TurnProps) {
  const { status, actions, transaction } = entry;
  if (status === "undone")
    return (
      <div className="history-controls">
        <small>Reverted</small>
      </div>
    );
  if (status !== "applied" || !transaction || !onUndo) return null;
  return (
    <div className="history-controls">
      {settling ? (
        <small>In progress</small>
      ) : keep ? (
        <button
          className="history-keep"
          aria-label="Keep this edit"
          onClick={keep}
        >
          <Check />
          Keep
        </button>
      ) : (
        <small>On the board</small>
      )}
      {canUndo ? (
        <button
          type="button"
          className="history-undo"
          aria-label="Undo this edit"
          aria-description={actions.join(". ")}
          title={
            planning
              ? "Finish your instruction before undoing"
              : "Undo this edit"
          }
          disabled={disabled || planning}
          onClick={() => onUndo(transaction)}
        >
          <Undo /> Undo
        </button>
      ) : (
        <small title="This edit can’t be undone on its own">
          Undo unavailable
        </small>
      )}
    </div>
  );
}

const Turn = memo(function Turn(turn: TurnProps) {
  const { entry, pick, disabled, scope } = turn;
  const { id, lines, targets, source, status, at } = entry;
  const stage = turn.settling ? "working" : stageFor(entry);
  const statusLabel =
    stage === "working"
      ? "Arranging"
      : stage === "applied" && addedWork(entry)
        ? "Added"
        : statuses[stage];
  const before: number[] = [],
    after: number[] = [];
  targets.forEach(({ roles }, i) => {
    (roles.some((r) => r !== "created" && r !== "changed")
      ? before
      : after
    ).push(i);
  });
  const first = lines.findIndex((line) => line.part === "request");
  const props = { entry, pick, disabled };
  const date = new Date(at);
  const [full, showWords] = useState(false);
  const outlined =
    !!entry.work && first !== -1 && lines[first].text.length > 135;
  const detailed = entry.work && entry.actions.length && stage === "applied";
  const stamp = (
    <time dateTime={date.toISOString()} title={date.toLocaleString()}>
      {time.format(date)}
    </time>
  );
  const silent = first === -1 && (before.length > 0 || !lines.length);
  const linesByCard = (replies: boolean) =>
    lines.map(({ part, text }, i) => {
      if ((part === "reply") !== replies) return null;
      const user = part === "request";
      const condensed = i === first && outlined && !full;
      const line = condensed ? undefined : i;
      const who = condensed ? "The plan" : user ? "You" : "Agent";
      const label = user
        ? !entry.reply && statusLabel
          ? statusLabel
          : source === "inspector"
            ? "Inspector"
            : source === "create"
              ? "Brief"
              : ""
        : part === "live"
          ? "Live"
          : statusLabel;
      return (
        <div key={i}>
          <button
            type="button"
            className="history-line"
            data-history-entry={id}
            data-history-part={part}
            data-history-line={line}
            aria-label={
              "Refer to " +
              (user ? "your words" : "the reply") +
              " · " +
              (condensed ? entry.work?.interpretation : text)
            }
            aria-description={[label, time.format(date)]
              .filter(Boolean)
              .join(" · ")}
            aria-pressed={
              pick?.part === part &&
              pick.line === line &&
              pick.action === undefined
            }
            disabled={disabled}
            title="Refer to this in a new plan"
          >
            <span className="history-by">
              <TurnSignal
                vertical
                stage={user ? "user" : part === "live" ? "answered" : stage}
                animate={!user && !!turn.fresh}
              />
              {who}
              {label && <small>{label}</small>}
              <Link />
              {!i && !silent && stamp}
            </span>
            <span className="history-words" dir="auto">
              {condensed
                ? entry.work?.interpretation
                : part === "reply" && detailed
                  ? entry.actions.length + " steps completed"
                  : text}
            </span>
          </button>
          {i === first && outlined && (
            <button
              className="history-more"
              aria-expanded={full}
              onClick={() => showWords(!full)}
            >
              {full ? "Show plan" : "Original words"}
            </button>
          )}
          {i === first && !!before.length && (
            <Targets {...props} indices={before} />
          )}
        </div>
      );
    });
  const decision =
    (status === "applied" && entry.transaction && turn.onUndo) ||
    status === "undone";
  return (
    <li className="history-entry" data-status={stage}>
      {scope && (
        <div className="history-scope" title={scope}>
          {scope}
        </div>
      )}
      <TurnCards
        vertical
        stage={stage}
        direction={
          <>
            {silent && (
              <>
                <button
                  type="button"
                  className="history-line"
                  data-history-entry={id}
                  data-history-part="request"
                  aria-label="Refer to this selection"
                  aria-pressed={pick?.part === "request"}
                  disabled={disabled}
                >
                  <span className="history-by">
                    <TurnSignal vertical stage="user" animate={false} />
                    You
                    <Link />
                    {stamp}
                  </span>
                </button>
                {!!before.length && <Targets {...props} indices={before} />}
              </>
            )}
            {linesByCard(false)}
          </>
        }
        action={
          <>
            {turn.settling ? (
              <div className="history-line">
                <span className="history-by">
                  <TurnSignal vertical stage="working" />
                  Agent <small>{statusLabel}</small>
                </span>
                <Checklist work={turn.settling} />
              </div>
            ) : (
              <>
                {linesByCard(true)}
                {!entry.reply && (
                  <div className="history-by without-words">
                    <TurnSignal vertical stage={stage} />
                    Agent <small>{statusLabel || "Reply"}</small>
                  </div>
                )}
                {!!after.length && <Targets {...props} indices={after} />}
                <Actions {...turn} />
              </>
            )}
          </>
        }
        decision={decision && <Decision {...turn} />}
      />
    </li>
  );
});

type Props = {
  log: Log;
  pending?: Direction;
  checking?: string;
  settling?: Direction["work"];
  keep?: () => void;
  cancel?: () => void;
  close: () => void;
  onPick: (pick: HistoryPick) => void;
  disabled?: boolean;
  planning?: boolean;
  recording?: boolean;
  canUndo?: (transaction: string) => boolean;
  onUndo?: (transaction: string) => void;
};

export function History({
  log,
  pending,
  checking,
  settling,
  keep,
  cancel,
  close,
  onPick,
  disabled = false,
  planning,
  canUndo,
  onUndo,
}: Props) {
  const list = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const [below, setBelow] = useState(false);
  const [confirm, ask] = useState(false);
  const { page, entries, reference } = log;
  const last = entries.at(-1)?.id;
  const initial = useRef(last);
  const scopes = entries.some(
    (entry) => entry.page !== page || entry.scope !== entries[0].scope,
  );
  const dwell = useDrawerDwell(
    !!planning && !disabled,
    "button[data-history-entry]",
    (button) => {
      const pick = historyPick(button);
      if (
        pick &&
        (pick.entry !== reference?.entry ||
          pick.part !== reference.part ||
          pick.line !== reference.line ||
          pick.target !== reference.target ||
          pick.action !== reference.action)
      )
        onPick(pick);
    },
  );

  function dismiss() {
    close();
    document.getElementById("history-toggle")?.focus({ preventScroll: true });
  }
  function latest() {
    const panel = list.current!;
    panel.scrollTop = panel.scrollHeight;
    follow.current = true;
    setBelow(false);
  }
  function focusEnd() {
    const end = list.current!.querySelectorAll<HTMLButtonElement>(
      "li:last-child button[data-history-entry]:enabled",
    );
    const target =
      end[end.length - 1] ??
      document.querySelector<HTMLButtonElement>(".history-heading button");
    target?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    ask(false);
    const keyboard = document.querySelector("#history-toggle:focus-visible");
    // Reopening the drawer with a reference attached should return to that
    // moment. Changing the pick in an open drawer must not move the list.
    const panel = list.current!;
    const chosen = panel.querySelector<HTMLButtonElement>(
      '[data-history-entry][aria-pressed="true"]',
    );
    if (chosen) {
      const line = chosen.getBoundingClientRect();
      panel.scrollTop +=
        line.top -
        panel.getBoundingClientRect().top -
        Math.max(0, (panel.clientHeight - line.height) / 2);
      follow.current =
        panel.scrollHeight - panel.scrollTop - panel.clientHeight <= 16;
      if (keyboard) chosen.focus({ preventScroll: true });
    } else {
      latest();
      if (keyboard) focusEnd();
    }
  }, []);
  useLayoutEffect(() => {
    const panel = list.current!;
    function followEnd() {
      if (
        follow.current &&
        !panel.contains(document.activeElement) &&
        !panel.querySelector("[data-history-entry]:hover")
      )
        return latest();
      follow.current =
        panel.scrollHeight - panel.scrollTop - panel.clientHeight <= 16;
      setBelow(!follow.current);
    }
    followEnd();
    const observer = new ResizeObserver(followEnd);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [last, pending?.id, !!settling]);

  function navigate(e: KeyboardEvent<HTMLElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      if (confirm) ask(false);
      else dismiss();
    }
    if (
      ["Enter", " ", "Backspace", "Delete"].includes(e.key) ||
      ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a")
    )
      e.stopPropagation();
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const buttons = [
      ...list.current!.querySelectorAll<HTMLButtonElement>("button:enabled"),
    ];
    if (!buttons.length) return;
    e.preventDefault();
    const at = buttons.indexOf(e.target as HTMLButtonElement);
    const index =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? buttons.length - 1
          : at + (e.key === "ArrowDown" ? 1 : -1);
    buttons[Math.max(0, Math.min(index, buttons.length - 1))].focus();
  }

  return (
    <aside
      className="history"
      id="board-history"
      aria-label="Convo log"
      data-planning={planning || undefined}
      onKeyDown={navigate}
    >
      <div className="history-heading">
        Convo log
        <button
          type="button"
          className="icon"
          aria-label="Close Convo log"
          title="Close Convo log"
          onClick={dismiss}
        >
          <X />
        </button>
      </div>
      <div
        className="history-list"
        ref={list}
        {...dwell}
        onScroll={(e) => {
          dwell.onScroll();
          const { scrollHeight, clientHeight, scrollTop } = e.currentTarget;
          follow.current = scrollHeight - scrollTop - clientHeight <= 16;
          setBelow(!follow.current);
        }}
        onClick={(e) => {
          const pick = historyPick(e.target as Element);
          if (!pick || disabled) return;
          onPick(pick);
          // Enter now belongs to the new plan, not the row just picked.
          document
            .querySelector<HTMLElement>(".paper.plan")
            ?.focus({ preventScroll: true });
        }}
      >
        {entries.length || pending ? (
          <ol role="list" aria-label="Directions, replies and edits">
            {entries.map((entry, i) => (
              <Turn
                key={entry.id}
                entry={entry}
                settling={checking === entry.id ? settling : undefined}
                keep={checking === entry.id ? keep : undefined}
                fresh={entry.id === last && entry.id !== initial.current}
                pick={reference?.entry === entry.id ? reference : undefined}
                disabled={disabled}
                planning={planning}
                scope={
                  scopes && entries[i - 1]?.scope !== entry.scope
                    ? entry.scope
                    : undefined
                }
                canUndo={!!(entry.transaction && canUndo?.(entry.transaction))}
                onUndo={onUndo}
              />
            ))}
            {pending && (
              <li
                key={"working-" + pending.id}
                className="history-entry history-pending"
                data-status="working"
              >
                <TurnCards
                  vertical
                  stage="working"
                  direction={
                    <div className="history-line" data-history-part="request">
                      <span className="history-by">
                        <TurnSignal vertical stage="user" />{" "}
                        {pending.work ? "The plan" : "You"}
                      </span>
                      <span className="history-words" dir="auto">
                        {pending.work?.interpretation ?? pending.request}
                      </span>
                    </div>
                  }
                  action={
                    <div className="history-line">
                      <span className="history-by">
                        <TurnSignal vertical stage="working" /> Agent{" "}
                        <small>
                          {pending.work ? "Working" : "Reading the board"}
                        </small>
                      </span>
                      {pending.work && <Checklist work={pending.work} />}
                    </div>
                  }
                  decision={
                    cancel && (
                      <div className="history-controls">
                        <small>In progress</small>
                        <button
                          className="history-undo"
                          aria-label="Cancel this edit"
                          onClick={cancel}
                        >
                          <X />
                          Cancel
                        </button>
                      </div>
                    )
                  }
                />
              </li>
            )}
          </ol>
        ) : (
          <div className="history-empty" role="status">
            Your words, the cards you point to and the agent’s replies and edits
            will appear here.
          </div>
        )}
      </div>
      {below && !!last && (
        <button
          type="button"
          className="history-latest"
          onClick={(e) => {
            latest();
            if (!e.detail) focusEnd();
          }}
        >
          <ArrowDown /> Latest
        </button>
      )}
      <footer className="history-tip">
        {planning && reference ? (
          <HistoryReference log={log} />
        ) : !entries.length || disabled ? (
          "This session only · Clears on reload"
        ) : planning ? (
          "Pause over a line, card or edit to refer to it."
        ) : (
          <>
            <span>
              {confirm
                ? "Clear the Convo log?"
                : "Click a line, card or edit to refer back."}
            </span>
            <button
              type="button"
              aria-label={
                confirm ? "Confirm clear Convo log" : "Clear Convo log"
              }
              title="Clear the Convo log for this session"
              // Safari drops button focus before the second click. Keep the
              // confirmation until the user actually moves somewhere else.
              onMouseDown={(event) => event.preventDefault()}
              onBlur={() => ask(false)}
              onClick={(e) => {
                if (!confirm) {
                  e.currentTarget.focus({ preventScroll: true });
                  return ask(true);
                }
                ask(false);
                log.clear();
                document
                  .querySelector<HTMLButtonElement>(".history-heading button")
                  ?.focus({ preventScroll: true });
              }}
            >
              {confirm ? "Confirm" : "Clear"}
            </button>
          </>
        )}
      </footer>
    </aside>
  );
}

export function HistoryReference({
  log,
  remove,
}: {
  log: Log;
  remove?: () => void;
}) {
  const { reference, payload, entries } = log;
  if (!reference || !payload) return null;
  const { target, entry } = reference;
  const cards = entries.find((e) => e.id === entry)?.targets ?? [];
  const card = cards[target ?? 0];
  const group = target === undefined && cards.length > 1;
  const names = cards.map((t) => t.name).join(", ");
  const frame = payload.frame;
  const moment =
    frame && target === frame.target ? preciseTime(frame.seconds) + " · " : "";
  const label =
    target !== undefined && card
      ? moment + card.name
      : payload.quote ||
        (payload.part === "reply" && payload.reply) ||
        payload.request ||
        names ||
        payload.reply;
  const missing = target !== undefined && payload.targets[target]?.missing;
  return (
    <div
      className="history-reference"
      title={group && names !== label ? label + "\n" + names : label}
      data-missing={missing || undefined}
    >
      {card ? <Thumbnail target={card} /> : <HistoryIcon />}
      {group && <Thumbnail target={cards[1]} />}
      <span role="status" aria-description={group ? names : undefined}>
        <small>{missing ? "Past card" : "Referring to"}</small> {label}
      </span>
      <button
        type="button"
        aria-label="Remove reference"
        title="Remove reference"
        onClick={() => {
          if (remove) remove();
          else log.attach(undefined);
          document
            .querySelector<HTMLElement>(".paper.plan")
            ?.focus({ preventScroll: true });
        }}
      >
        <X />
      </button>
    </div>
  );
}
