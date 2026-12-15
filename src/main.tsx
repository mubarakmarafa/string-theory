import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { TurnSummary, useTurnFeedback } from "./TurnFeedback";
import { useArrangement } from "./useArrangement";
import { DirectionCards } from "./TurnCards";
import {
  addedWork,
  stageFor,
  type Outcome,
  type Direction as Feedback,
} from "./turnProgress";
import {
  ArrowUp,
  Crop,
  CirclePlus,
  CircleMinus,
  CircleHelp,
  LockKeyhole,
  Layers,
  Spinner,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Minus,
  Plus,
  Redo,
  Sliders,
  Undo,
  X,
} from "./icons";
import "@fontsource-variable/inter";
import type { Rect } from "./align";
import { useCanvas, type Camera, type Layout } from "./useCanvas";
import { workingDay } from "./campaign";
import { onBoard, places } from "./pointing";
import { inspectKey, inspectKeys, togglesInspector } from "./shortcuts";
import { surfaceLayout, worldBounds } from "./surfaceLayout";
import { trackDrop } from "./CompositionTracks";
import {
  offerDrop,
  prepareDrop,
  type Landing,
  type Pickup,
  type Offer,
} from "./timelineDrop";
import {
  endStringDemo,
  TuningRoot,
  tuningStyle,
  useTuning,
  type WorkspaceAction,
} from "./Tuning";
import { KeyboardGuide } from "./KeyboardGuide";
import { Inspector } from "./Inspector";
import { InlineCard, NoteDetails, type CardEditor } from "./InlineCard";
import { openInPlace, spreadCards, type Opening } from "./cardRoom";
import { referenceButton } from "./drawerRim";
import { Board } from "./Board";
import { Field } from "./Field";
import { Strand } from "./Strand";
import { usePlayer, useSpeech, request } from "./audio";
import { RetakeShelf } from "./RetakeShelf";
import { loadPerformances } from "./performanceAudio";
import type { VoiceLine } from "./retake";
import { microphoneUnavailable } from "./microphone";
import {
  type Board as Scene,
  type Mark,
  resolvedLink,
  type Speech,
  type Point,
  type Phase,
  type SectionKind,
  keys,
  classify,
  cardBounds,
  hit,
  distance,
  describe,
  time,
  sample,
  wordsAt,
  reviseSpeech,
} from "./model";
import { slots } from "./budget.mjs";
import { dialogue, rememberScene, exchange } from "./direction.mjs";
import { frameAt, readBoard } from "./grounding.mjs";
import "./style.css";
import { CreateCard, Library, libraryPick, useDrawers } from "./Library";
import {
  History,
  HistoryButton,
  HistoryReference,
  useHistory,
  historyPick,
  historyActions,
  type HistoryPick,
  type HistoryCapture,
} from "./History";
import { AddMenu, Location, type Creator } from "./WorkspaceBar";
import { runTurn, type Work } from "./workPlan";
import { mergeTurn } from "./editLedger";
import { useStringKey } from "./useStringKey";
import {
  resolveDirection,
  withSpeech,
  type DirectionInput,
  type FirstLetter,
} from "./spokenDirection";
import { Handwriting, type HandwritingHandle } from "./Handwriting";
import {
  annotation,
  projectMarks,
  projectPoint,
  sameView,
  trace,
  writtenSelection,
  type Tool,
} from "./annotation";
import { CallOrb } from "./CallOrb";
import {
  ToolShelf,
  DrawingTools,
  CallSettings,
  Receipt,
  VoiceProgress,
} from "./ToolShelf";
import { importPhotos, loadPhotos, photoTypes } from "./photos";
import { useWorkspace } from "./useWorkspace";
import {
  starter,
  savedWorkspace,
  storageKey,
  type Workspace,
  addGraphic,
  addPhotos,
  versions,
  versionChoices,
  author,
  catalog,
  applyEdit,
  removeCards,
  voiceHint,
  type Change,
  type Direction,
} from "./workspace";
import {
  place,
  onDropLayout,
  floatCard,
  findDrop,
  moveSection,
  track,
  accepts,
  copyPage,
  emptyPage,
  addTrack,
  sectionOf,
  enroll,
  reconcile,
  names as trackNames,
  type Page,
  type Drop,
} from "./sections";
import { program } from "./timing.mjs";
import { canvasSource, removalLabel } from "./sectionLayout.mjs";
import { focusFilm as editingFilm } from "./surface";
import {
  stripIndex,
  otherStrips,
  pointedFilm,
  projectDirection,
} from "./trackFocus";
import { historyPayload } from "./historyLog";
import "./workspace.css";
import "./surface.css";
import "./aperture.css";

const point = (e: { clientX: number; clientY: number }) => ({
  x: e.clientX,
  y: e.clientY,
});

type Playhead = { id: string; seconds: number; speaking?: boolean };
type DirectionDraft = DirectionInput & {
  view: Camera;
  caption?: string;
  strips: ReturnType<typeof stripIndex>;
  projected?: ReturnType<typeof resolveDirection>;
};
// A grade changes what a paused frame looks like. Replacing a recording or
// trimming a cut changes which source frame that position would refer to.
function sameFootage(before: Scene, after: Scene, id: string) {
  const a = before.cuts.find((cut) => cut.id === id);
  const b = after.cuts.find((cut) => cut.id === id);
  if (
    a?.first !== b?.first ||
    a?.second !== b?.second ||
    a?.before !== b?.before ||
    a?.after !== b?.after
  )
    return false;
  return (a ? [a.first, a.second] : [id]).every(
    (shot) =>
      before.shots.find((s) => s.id === shot)?.image ===
      after.shots.find((s) => s.id === shot)?.image,
  );
}
function boxes(at?: Point | null, qualify = false) {
  const stack = (el: HTMLElement) =>
    Number(el.closest<HTMLElement>(".tile")?.style.zIndex || 0);
  const bounds = cardBounds(
    Array.from(
      document.querySelectorAll<HTMLElement>(
        ".surface :is([data-id], [data-strip])",
      ),
    )
      .reverse()
      .sort((a, b) => stack(b) - stack(a))
      .map((el) => [
        qualify && el.dataset.strip
          ? el.dataset.strip
          : (el.dataset.id ?? el.dataset.strip!),
        el.getBoundingClientRect(),
      ]),
  );
  if (bounds.instances && at) hit(at, bounds, 0, true);
  return bounds;
}
// A Shift selection is one ordered instruction. Only deliberate clicks
// contribute members, even when the visible outline passes another card.
function group(
  ids: string[],
  boxes: Map<string, DOMRect>,
  at = Date.now(),
): Mark {
  const points = ids.map((id) => {
    const box = boxes.get(id)!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  return { kind: "group", points, through: ids, at, end: Date.now() };
}
function CaptionText({
  children,
  className,
  highlight,
  edit,
}: {
  children: string;
  className?: string;
  highlight?: string;
  edit?: { focus(): void; commit(text: string): string; send(): void };
}) {
  const index = highlight ? children.indexOf(highlight) : -1;
  const caption = useRef<HTMLSpanElement>(null);
  function updateEdges() {
    const el = caption.current!;
    el.toggleAttribute("data-above", el.scrollTop > 1);
    el.toggleAttribute(
      "data-below",
      el.scrollHeight - el.clientHeight - el.scrollTop > 1,
    );
  }
  function followWords() {
    const el = caption.current!;
    // A visit can point back to words that scrolled away while recording.
    // Move this caption alone, leaving the board and its camera in place.
    const phrase = el.querySelector("mark")?.getBoundingClientRect();
    if (phrase) {
      const box = el.getBoundingClientRect();
      if (phrase.top < box.top || phrase.bottom > box.bottom)
        el.scrollTop += phrase.top - box.top - 4;
    } else if (!el.hasAttribute("data-below")) {
      // Follow the speaker unless the reader scrolled back.
      el.scrollTop = el.scrollHeight;
    }
    updateEdges();
  }
  useLayoutEffect(followWords, [children, highlight]);
  useLayoutEffect(() => {
    // A reply or a narrower canvas can rewrap the same words without a
    // new transcript arriving. Keep the most recent line in view.
    const observer = new ResizeObserver(followWords);
    observer.observe(caption.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <span
      ref={caption}
      className={className}
      onScroll={updateEdges}
      role={edit && "textbox"}
      aria-label={edit && "Edit transcript"}
      title={edit && "Edit transcript"}
      contentEditable={edit && "plaintext-only"}
      suppressContentEditableWarning
      onFocus={edit?.focus}
      onInput={edit && updateEdges}
      onBlur={(e) => {
        if (!edit) return;
        const field = e.currentTarget;
        field.textContent = edit.commit(field.innerText);
      }}
      onKeyDown={(e) => {
        if (!edit) return;
        e.stopPropagation();
        if (
          e.nativeEvent.isComposing ||
          (e.key !== "Enter" && e.key !== "Escape")
        )
          return;
        e.preventDefault();
        const field = e.currentTarget;
        const submit = e.key === "Enter" && !!field.innerText.trim();
        if (!submit) field.textContent = children;
        field.blur();
        if (submit) edit.send();
      }}
    >
      {index >= 0 && highlight && children !== highlight ? (
        <>
          {children.slice(0, index)}
          <mark>{highlight}</mark>
          {children.slice(index + highlight.length)}
        </>
      ) : (
        children
      )}
    </span>
  );
}
type Session = { pages: Workspace; key: string; warning?: string };
const recent = "studio.workspace.recent";

function Studio({
  session,
  switchTo,
}: {
  session: Session;
  switchTo: (action: WorkspaceAction) => Promise<string | undefined>;
}) {
  const tune = useTuning(async (action) => {
    const warning = await switchTo(action);
    if (warning) notice(warning);
  });
  const workspace = useWorkspace(notice, session.pages, session.key);
  useEffect(() => {
    if (session.warning) notice(session.warning);
  }, [session]);
  const { page, pages, current, entries, resolve, canUndo, canRedo } =
    workspace;
  const { board } = page;
  const source = workspace.active;
  const strips = useMemo(() => stripIndex(pages), [pages]);
  const [reveal, revealLayers] = useState<{
    destination: string;
    layers: string[];
  }>();
  const siblings = source
    ? board.assets?.filter((a) => a.ref === source.ref)
    : undefined;
  const { layout, rects, insets, dragging } = useMemo(
    () => surfaceLayout(page, tune.surface.timeline, resolve),
    [page, tune.surface.timeline, resolve],
  );
  const sequence = useMemo(() => program(board), [board]);
  const {
    library,
    history: historyOpen,
    showLibrary,
    showHistory,
  } = useDrawers();
  const log = useHistory(source?.ref ?? current, board);
  workspace.reversed.current = ({ key, undone }) => log.setUndone(key, undone);
  const [creator, setCreator] = useState<Creator>();
  const [external, setExternal] = useState<Landing & { pickup?: Pickup }>();
  const [tool, setTool] = useState<Tool>("pen");
  const [libraryKey, setLibraryKey] = useState<string>();
  const ingredient = entries.find((item) => item.key === libraryKey);
  const liveIngredient = useMemo(
    () =>
      libraryKey
        ? catalog(entries, [], libraryKey).find((c) => c.id === libraryKey)
        : undefined,
    [entries, libraryKey],
  );
  const [call, setCall] = useState(false);
  const [voice, setVoice] = useState(0);
  const [pace, setPace] = useState(1);
  const policy = { conversation: call, voice, pace };
  const wantsMic = useRef(false);
  const [directions, queue] = useState<DirectionDraft[]>([]);
  const [continuing, continueVoice] = useState(false);
  const [drain, finishQueue] = useState<"discard" | "show">();
  const currentDirection = directions[0];
  const progress = useTurnFeedback();
  const [finishing, setFinishing] = useState(false);
  const [receipt, setReceipt] = useState<Feedback>();
  const [retake, setRetake] = useState<{
    line: VoiceLine;
    immediate: boolean;
    request: string;
    entry?: string;
  }>();
  const [takeLevel, setTakeLevel] = useState<{ readonly current: number }>();
  const [audition, setAudition] = useState<Scene>();
  // If a new instruction starts directly from a result, those two cards
  // stay addressable until the next send, even with both drawers shut.
  const [echo, setEcho] = useState<Feedback>();
  const [released, setReleased] = useState(false);
  const voiceSelection = useRef<number | undefined>(undefined);
  const playhead = useRef<Playhead | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>("idle"),
    [marks, setMarks] = useState<Mark[]>([]),
    [said, setSaid] = useState<Speech[]>([]);
  const editor = useRef<CardEditor>(null);
  const [inspection, inspectId] = useState<
    | string
    | (Opening & {
        from: Rect;
        revision?: number;
        closing?: boolean;
        placed?: string[];
      })
  >("");
  const inspecting =
    typeof inspection === "string" ? inspection : inspection.id;
  const opening = typeof inspection === "string" ? undefined : inspection;
  const inline =
    opening &&
    (phase === "idle" || phase === "working" || phase === "done") &&
    rects[inspecting] &&
    Boolean(opening.side) === !!sectionOf(board, inspecting)
      ? opening
      : undefined;
  const shown = useMemo(() => {
    if (!inline || inline.closing) return layout;
    return spreadCards(
      layout,
      rects,
      Object.keys(page.layout),
      inline,
      source?.id,
      inline.placed,
    );
  }, [inline, layout, rects, page.layout, source?.id]);
  // A deleted card or a closed composition takes its controls with it.
  useLayoutEffect(() => {
    if (opening && !inline) inspectId("");
  }, [opening, inline]);
  const [editingWords, setEditingWords] = useState(false);
  const [typed, setTyped] = useState("");
  const [writtenReply, setWrittenReply] = useState(false);
  const writing = useRef<HandwritingHandle>(null);
  const pen = useRef<Point | null>(null);
  const writingStart = useRef<FirstLetter | null>(null);
  const [newCard, setNewCard] = useState<Change>();
  const [selected, select] = useState(""),
    [focus, setFocus] = useState("");
  const [label, setLabel] = useState(""),
    [changed, setChanged] = useState<string[]>([]),
    [error, setError] = useState("");
  const [access, setAccess] = useState(""),
    [code, setCode] = useState("");
  const live = useRef<Mark | null>(null),
    pointer = useRef<Point | null>(null),
    strandTip = useRef<(Point & { energy: number }) | null>(null),
    areas = useRef(new Map<string, DOMRect>()),
    speech = useRef<Speech[]>([]);
  // A key can arrive before React has painted the hover state.
  const cursor = useRef<Point | null>(null);
  // The preview follows the hand even over the dials. Keep that position
  // independent of the pointer used to record a real instruction.
  const hand = useRef<Point | null>(null);
  const boundary = useRef<Element | true | null>(null);
  const drawer = useRef<HTMLButtonElement | null>(null);
  const shift = useRef(false);
  useEffect(() => {
    let last: Point | null = null,
      frame = 0;
    const locate = (el: Element | null) => {
      boundary.current = el?.closest(".turn-pick")
        ? null
        : (el?.closest(
            ".dock,.dialkit-panel,.handwriting-pad,.zoom,.popover",
          ) ??
          (el?.closest(".surface,.paper,.library,.history") ? null : true));
      cursor.current =
        el?.closest(".surface,.paper") && !el.closest(".popover") ? last : null;
    };
    const trace = (event: PointerEvent) => {
      hand.current = last = point(event);
      locate(event.target as Element);
      // Scrolling and layout changes fire pointerover under a still hand.
      // Only an actual gesture should change which reference we follow.
      if (event.type !== "pointerover")
        drawer.current = referenceButton(event.target as Element);
      if (event.type === "pointermove") shift.current = event.shiftKey;
    };
    const modifier = (e: KeyboardEvent) => {
      shift.current = e.shiftKey;
      // Recheck the target when the modifier changes without pointer travel.
      if (e.key !== "Shift" || e.repeat) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (last) locate(document.elementFromPoint(last.x, last.y));
      });
    };
    const leave = () => {
      last = null;
      boundary.current = true;
      cursor.current = null;
      drawer.current = null;
      shift.current = false;
      setFocus("");
    };
    window.addEventListener("pointermove", trace, true);
    window.addEventListener("pointerdown", trace, true);
    window.addEventListener("pointerover", trace, true);
    window.addEventListener("keydown", modifier, true);
    window.addEventListener("keyup", modifier, true);
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("blur", leave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", trace, true);
      window.removeEventListener("pointerdown", trace, true);
      window.removeEventListener("pointerover", trace, true);
      window.removeEventListener("keydown", modifier, true);
      window.removeEventListener("keyup", modifier, true);
      document.documentElement.removeEventListener("pointerleave", leave);
      window.removeEventListener("blur", leave);
    };
  }, []);
  const [tentative, setTentative] = useState<{
    board: Scene;
    shown: Layout;
    offsets?: Layout;
  }>();
  const active = useRef(0),
    noticeTimer = useRef(0);
  const lastTurn = useRef<ReturnType<typeof exchange>>(undefined);
  const saved = useRef<{
    marks: Mark[];
    said: Speech[];
    label: string;
    created?: string;
    playhead?: Playhead;
    before: Scene;
    changed: string[];
    positioned?: boolean;
    review: boolean;
    reference?: HistoryPick;
    library?: string;
    entry?: string;
    transaction?: string;
    written?: { at: Point; text: string; note?: number; spot?: Point };
  } | null>(null);
  const planning = phase === "plan",
    working = phase === "working",
    review = phase === "review",
    done = phase === "done",
    idle = phase === "idle";
  const interactive = idle || working || done;
  const handBusy = useRef(false);
  const steered = useRef(false);
  const [parked, park] = useState<string>();
  // Run the same renderer without giving it the board's input layer.
  const demo = idle && tune.stringDemo;
  const tracking = planning || demo || !!retake;
  // A previous take can change the editable timeline mid-sentence.
  // Keep both film IDs on the pointer until the next take is submitted.
  const qualify = planning && continuing && workspace.opened.length > 1;
  useLayoutEffect(() => {
    // A keyboard-only pickup may precede the first pointer sample.
    if (demo && !hand.current)
      hand.current = { x: innerWidth / 2, y: innerHeight - 180 };
  }, [demo]);
  // Only one board layer can receive focus. Hand the keyboard back to
  // the board when the plan ends, without re-selecting a dismissed card.
  const wasInteractive = useRef(interactive);
  useLayoutEffect(() => {
    if (wasInteractive.current === interactive) return;
    wasInteractive.current = interactive;
    if (
      interactive &&
      document.activeElement !== document.body &&
      !document.activeElement?.closest(".paper")
    )
      return;
    document
      .querySelector<HTMLElement>(interactive ? ".surface" : ".paper")
      ?.focus({ preventScroll: true });
  }, [interactive]);
  function notice(message: string) {
    setError(message);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setError(""), 4700);
    if (message.includes("demo code")) select("access");
  }
  const player = usePlayer(board, notice, resolve, policy);
  useLayoutEffect(() => {
    if (!library && player.preview.startsWith("library:")) player.finishClip();
  }, [library, player.preview]);
  const edit = saved.current;
  const followup = planning ? (progress.head ?? echo) : undefined;
  const recalled = followup?.outcome?.entry
    ? log.entries.find((e) => e.id === followup.outcome?.entry)
    : undefined;
  const retained =
    recalled?.status === "applied" && recalled.transaction
      ? followup?.targets
      : undefined;
  const catchingUp =
    done && progress.head && receipt && progress.head.id < receipt.id;
  const settling = useArrangement(
    done && !catchingUp ? receipt : undefined,
    () => measureTargets(pointer.current),
  );
  // Commit the edit immediately. Show its check, camera move and ripple
  // together when its turn reaches the front of the toolbar.
  const presented = progress.head
    ? progress.head.outcome?.entry
    : done || review
      ? receipt?.outcome?.entry
      : undefined;
  const marking = () => !!live.current || !!retarget.current;
  useLayoutEffect(() => {
    if (!presented) return;
    if (!marking()) return log.announce(presented);
    // The next instruction can be mid-stroke. Save the entire ripple
    // for the moment the pen lifts and the camera can move with it.
    const release = new AbortController();
    const reveal = () => {
      release.abort();
      log.announce(presented);
    };
    const options = { signal: release.signal, capture: true };
    window.addEventListener("pointerup", reveal, options);
    window.addEventListener("pointercancel", reveal, options);
    return () => release.abort();
  }, [log.announce, presented]);
  // New work gets the camera even when Enter kept the mic open. A grade
  // on an existing shot can wait until the current direction is finished.
  const addition = log.arrival?.added.length ? log.arrival : undefined;
  const subject = addition
    ? { key: addition.transaction, ids: addition.added }
    : done && !catchingUp && edit?.transaction
      ? {
          key: edit.transaction,
          ids: edit.created && !receipt?.work ? [edit.created] : changed,
        }
      : undefined;
  const result =
    subject && subject.key !== parked
      ? {
          key: subject.key,
          positioned: edit?.transaction === subject.key && edit.positioned,
          targets: subject.ids.flatMap((id) => {
            const member =
              sectionOf(board, id) ||
              (!addition && edit && sectionOf(edit.before, id));
            const target = source && member ? source.id : id;
            return rects[target] ? [rects[target]] : [];
          }),
        }
      : undefined;
  const canvas = useCanvas({
    layout: shown,
    result,
    cursor,
    marking,
    page: current,
    sidebar: library || historyOpen,
    commit: ({ layout: next, ids, at }, release) => {
      const destination = dropTarget(ids, at);
      // A quick exit from a preview mustn't leave a copy in that film.
      if (
        destination &&
        dropTarget(ids, release)?.destination === destination.destination
      )
        return commitDrop(destination, { cards: ids });
      const positions = onDropLayout(page, layout, next, ids, insets);
      if (!workspace.moveLoose(ids, positions)) return;
      saved.current = null;
      lastTurn.current = undefined;
      setChanged([]);
      requestAnimationFrame(canvas.keepInView);
      if (inline && !inline.closing)
        inspectId({
          ...inline,
          placed: ids.includes(inline.id)
            ? undefined
            : [...new Set([...(inline.placed ?? []), ...ids])],
        });
    },
    enabled: interactive,
    select,
    onSpaceTap: playSelection,
  });
  handBusy.current = canvas.busy;
  const { zoom } = canvas.camera;
  const hasSelection = canvas.picked.length > 0;
  const one = canvas.picked.length === 1 ? canvas.picked[0] : undefined;
  const chosen = board.assets?.find((a) => a.id === one);
  const member = one && sectionOf(board, one);
  // Preview the same membership change that the dock will commit. A shared
  // read, or one moved separately, stays where the editor put it.
  const membership = useMemo(() => {
    if (
      !one ||
      board.workspace ||
      !accepts(one) ||
      workspace.opened.includes(one)
    )
      return;
    const next = enroll(page, [one], !member);
    const read = board.lines.find(
      (l) =>
        l.id !== one &&
        !!sectionOf(board, l.id) !== !!sectionOf(next.board, l.id),
    );
    const original = canvasSource(board, one);
    const destination = source?.name || "composition";
    const action = member
      ? removalLabel(board, one)
      : "Add to " +
        (workspace.opened.length > 1
          ? destination
          : (track(board, accepts(one)!)?.name ?? trackNames[accepts(one)!]));
    const detail = original
      ? "Remove from " + destination + ". The original stays on the canvas."
      : member
        ? "Move from " + destination + " to the canvas."
        : "Add to " + destination + ". The original stays on the canvas.";
    const companion =
      read &&
      (member && canvasSource(board, read.id)
        ? "Also removes " + read.name + " from Voiceover."
        : "Also moves " +
          read.name +
          (member ? " to the canvas." : " back into Voiceover."));
    return {
      next,
      read,
      action,
      original,
      detail: companion ? detail + " " + companion : detail,
    };
  }, [page, one, member]);
  function commonKind(ids: string[]) {
    const kind = accepts(ids[0]);
    return ids.every((id) => accepts(id) === kind) ? kind : undefined;
  }
  function reel(id: string) {
    return canvas.surfaceProps.ref.current?.querySelector<HTMLElement>(
      `[data-card="${id}"] .reel[data-expanded]`,
    );
  }
  function dropAt(kind?: SectionKind, at?: Point): Landing | undefined {
    if (!source || !kind || !at) return;
    const p = canvas.toClient(at);
    const inside = (part: Element | null) => {
      const box = part?.getBoundingClientRect();
      return (
        box &&
        p.x >= box.left &&
        p.x < box.right &&
        p.y >= box.top &&
        p.y < box.bottom
      );
    };
    for (const id of workspace.opened) {
      const el = reel(id);
      if (!el || !inside(el)) continue;
      // Only the picture and tracks receive media. Skimming the title
      // or padding while arranging a nearby card must leave it loose.
      const line = el.querySelector(".composition-tracks");
      const screen = el.querySelector(".reel-screen");
      // Keep the card on the track while crossing the narrow gap below
      // the picture. The title and outer margins still belong to the board.
      const trackBox = line?.getBoundingClientRect();
      const inTracks =
        trackBox &&
        screen &&
        p.x >= trackBox.left &&
        p.x < trackBox.right &&
        p.y >= screen.getBoundingClientRect().bottom &&
        p.y < trackBox.bottom;
      if (line && inTracks) {
        const slot = trackDrop(line, p.x, kind);
        if (slot) return { ...slot, destination: id };
      } else if (!inside(screen)) continue;
      const asset = board.assets!.find((a) => a.id === id)!;
      const content = id === source.id ? board : resolve(asset.ref);
      if (content)
        return {
          kind,
          index: track(content, kind)?.items.length ?? 0,
          destination: id,
        };
    }
  }
  function dropBase(drop?: Drop) {
    // Direct manipulation chooses its own destination. Changing the
    // active rows and inserting the clip belong to the same undo step.
    return drop?.destination ? editingFilm(pages, drop.destination) : pages;
  }
  function otherTimeline(kind: SectionKind, x: number, y: number) {
    const drop = dropAt(kind, canvas.toWorld({ x, y }));
    if (!drop || drop.destination === source?.id) return;
    const other = board.assets?.find((a) => a.id === drop.destination);
    // Versions share a timeline. Inserting into a different crop of
    // this film would duplicate the clip on both sides of the gesture.
    if (other?.ref === source?.ref) return "shared" as const;
    return drop;
  }
  function commitDrop(drop: Landing, pickup: Pickup) {
    try {
      const { base, change } = prepareDrop(pages, entries, drop, pickup);
      if (change.hint) return notice(change.hint);
      if (change.created) return stage(change, base);
      if (save(change.page, undefined, base))
        requestAnimationFrame(canvas.frameSelection);
    } catch (e) {
      notice((e as Error).message);
    }
  }
  function dropTarget(ids: string[], at?: Point) {
    // Moving a set of open controls by its title is a positioning gesture.
    if (
      workspace.opened.some((id) => ids.includes(id)) ||
      (inline && ids.includes(inline.id))
    )
      return;
    return dropAt(commonKind(ids), at);
  }
  function moveCards(ids: string[], destination?: Drop) {
    try {
      const base = dropBase(destination);
      const result = place(base.home, ids, destination);
      const hint = destination && voiceHint(result.board, ids);
      if (hint) return notice(hint);
      if (!save(result, undefined, base)) return;
      if (!destination && ids.some((id) => canvasSource(board, id))) {
        canvas.restoreSelection([]);
      } else if (
        ids.some(
          (id) => !!sectionOf(board, id) !== !!sectionOf(result.board, id),
        )
      )
        requestAnimationFrame(canvas.frameSelection);
    } catch (e) {
      notice((e as Error).message);
    }
  }
  const moving = canvas.moving;
  const landing = moving ? dropTarget(moving.ids, moving.at) : external;
  // Rebuild the proposed cut only when the pointer changes slots. A
  // timed sound also follows the position on the original ruler.
  const target = useMemo<Offer | undefined>(() => {
    const pickup = moving ? { cards: moving.ids } : external?.pickup;
    return landing && pickup
      ? offerDrop(pages, entries, landing, pickup)
      : landing;
  }, [
    pages,
    entries,
    moving?.ids,
    external,
    landing?.destination,
    landing?.kind,
    landing?.index,
    landing?.seconds,
  ]);
  const displayed = useMemo(() => {
    if (moving && target?.insertion) return shown;
    return moving && !target && !inline
      ? dragging(moving.layout, moving.ids, !!commonKind(moving.ids))
      : canvas.boardProps.canvas.layout;
  }, [
    moving,
    target,
    inline,
    dragging,
    shown,
    canvas.boardProps.canvas.layout,
  ]);
  const inModal = !!(
    (inspecting && !opening) ||
    creator ||
    selected === "help"
  );
  const editingNote = board.notes?.find((c) => c.id === inspecting);
  function foldCard() {
    inspectId(inline ? { ...inline, closing: true } : "");
  }
  function finishEditing() {
    return !inline || inline.closing || editor.current?.finish(true);
  }
  function focusFilm(id: string) {
    if (source?.id === id || !interactive || !workspace.opened.includes(id))
      return;
    if (!finishEditing()) return;
    activateFilm(id);
  }
  function activateFilm(id: string) {
    if (player.playing === "board") player.stop();
    if (workspace.focus(id)) {
      // Row IDs are local to a film. Keep loose selections across the
      // change, but never silently select the same number on another row.
      if (canvas.picked.some((key) => sectionOf(board, key)))
        canvas.restoreSelection(
          canvas.picked.filter((key) => page.layout[key]),
        );
      setChanged([]);
      lastTurn.current = undefined;
      saved.current = null;
      return true;
    }
    return false;
  }
  function expand(id: string) {
    if (player.playing === "board") player.stop();
    setError("");
    setChanged([]);
    saved.current = null;
    lastTurn.current = undefined;
    select("");
    if (workspace.expand(id)) {
      canvas.boardProps.canvas.pick(id);
      requestAnimationFrame(() => canvas.frameFilm(id));
    }
  }
  const [showOriginal, setShowOriginal] = useState<string>();
  useLayoutEffect(() => {
    if (!showOriginal) return;
    setShowOriginal(undefined);
    const original = board.assets?.find(
      (a) => a.ref === showOriginal && !a.frame && !sectionOf(board, a.id),
    );
    if (!original) {
      showLibrary(true);
      return;
    }
    if (!workspace.opened.includes(original.id)) expand(original.id);
    else {
      focusFilm(original.id);
      canvas.restoreSelection([original.id]);
      requestAnimationFrame(canvas.frameSelection);
    }
  }, [showOriginal]);
  function create(form: Creator) {
    if (!finishEditing()) return;
    player.stop();
    select("");
    setCreator(form);
  }
  function openLibrary() {
    select("");
    showLibrary(true);
  }
  function createVersion() {
    if (!chosen || !finishEditing()) return;
    player.stop();
    select("");
    try {
      const format = versionChoices(board, chosen)[0];
      if (!format) return notice("All formats are on this board.");
      const next = versions(workspace.latest(), current, chosen.id, [format]);
      setNewCard(next);
      inspectId(next.created!);
    } catch (error) {
      notice((error as Error).message);
    }
  }
  function createGraphic() {
    if (!finishEditing()) return;
    player.stop();
    select("");
    try {
      const next = addGraphic(workspace.latest().home, canvas.picked);
      setNewCard(next);
      inspectId(next.created!);
    } catch (error) {
      notice((error as Error).message);
    }
  }
  function addTo(kind: SectionKind) {
    if (kind === "graphics") return createGraphic();
    if (kind === "voice") create({ kind: "line", include: true });
    else openLibrary();
  }
  function addSection(kind: SectionKind) {
    const next = copyPage(page);
    addTrack(next.board, kind);
    select("");
    save(reconcile(next, board));
    requestAnimationFrame(canvas.fit);
    if (kind === "music") openLibrary();
  }
  function removeSection(kind: SectionKind) {
    const s = track(board, kind);
    if (s?.items.length) return;
    replace({
      ...board,
      sections: board.sections?.filter((s) => s.kind !== kind),
    });
  }
  // Frame new material before the next key event. Return can open a new
  // asset immediately, and entering saves the view we will return to.
  const staged = useRef<{
    board: string;
    focus?: string;
    follow?: boolean;
  } | null>(null);
  useLayoutEffect(() => {
    const pending = staged.current;
    if (pending?.board !== current) return;
    staged.current = null;
    if (!pending.follow) canvas.frameAdded();
    if (pending.focus)
      document
        .querySelector<HTMLElement>(`[data-id="${pending.focus}"]`)
        ?.focus({ preventScroll: true });
  }, [page]);
  function stage(change: Change, base = pages, follow = false) {
    if (!save(change.page, change.child, base)) return false;
    if (change.hint) notice(change.hint);
    if (change.created) canvas.boardProps.canvas.pick(change.created);
    staged.current = {
      board: current,
      follow,
      focus: creator?.kind === "asset" ? change.created : undefined,
    };
    return true;
  }
  const imagePicker = useRef<HTMLInputElement>(null);
  const importing = useRef(false);
  const activeImport = useRef<{ page: Page; idle: boolean } | null>(null);
  useLayoutEffect(() => {
    activeImport.current = { page, idle: interactive };
    return () => {
      activeImport.current = null;
    };
  }, [page, interactive]);
  async function addImages(files: File[], at?: Point) {
    if (!interactive || !files.length || importing.current) return;
    if (files.length + board.shots.length > 32) {
      notice("This board can hold up to 32 pictures. Try adding fewer images.");
      return;
    }
    importing.current = true;
    try {
      const photos = await importPhotos(files);
      const current = activeImport.current;
      if (!current) return;
      if (current.page !== page || !current.idle) {
        notice("The board changed while the images loaded. Add them again.");
        return;
      }
      const drop = dropAt("shots", at);
      const base = dropBase(drop);
      stage(addPhotos(base.home, photos, at, drop), base);
    } catch (error) {
      notice(
        error instanceof Error ? error.message : "Couldn’t add the image.",
      );
    } finally {
      importing.current = false;
    }
  }
  async function createItem(
    name: string,
    text: string,
    draft: boolean,
    signal: AbortSignal,
  ) {
    if (!creator) return;
    if (creator.id && creator.kind === "asset") {
      workspace.rename(name.trim() || workspace.title);
    } else {
      let action: Direction;
      let brief: (HistoryCapture & { text: string; reply: string }) | undefined;
      if (creator.kind === "asset") {
        if (draft) {
          const now = Date.now();
          const response = await request(
            "direct",
            {
              brief: true,
              board,
              marks: [],
              catalog: catalog(entries),
              speech: [
                {
                  text: (name ? "Name the asset “" + name + "”. " : "") + text,
                  start: now,
                  end: now,
                  focus: [],
                },
              ],
            },
            signal,
          );
          const result = await response.json();
          signal.throwIfAborted();
          brief = {
            text: [name, text].filter(Boolean).join(" · "),
            source: "create",
            typed: true,
            reply: result.report,
          };
          if (result.authoring?.type !== "compose") {
            log.record({ ...brief, status: "clarifying" });
            throw Error(result.report || "Try a shorter description.");
          }
          action = {
            ...result.authoring,
            type: "compose",
            name: name || result.authoring.name,
            description: text,
          };
        } else
          action = {
            type: "compose",
            name,
            description: text,
            shots: [],
            music: null,
          };
      } else {
        action = {
          type: "write",
          kind: creator.kind,
          id: creator.id ?? null,
          name,
          text,
          voice: 0,
          include: !!creator.include,
        };
      }
      const result = author(pages, current, action, entries);
      if (!stage(result, pages, !!brief)) return;
      if (brief) {
        const capture: HistoryCapture = {
          ...brief,
          board,
          scope: board.title,
          transaction: workspace.lastTransaction.current,
          after: workspace.latest().home.board,
          changed: result.changed,
          created: result.created,
          status: "applied",
        };
        const entry = log.record(capture, { defer: true });
        progress.clear();
        const direction = progress.begin(brief.text);
        progress.finish(direction, {
          entry,
          status: "applied",
          transaction: capture.transaction,
          reply: brief.reply,
          actions: historyActions(capture),
        });
      }
    }
    setCreator(undefined);
  }
  function addItem(key: string, at?: Point) {
    if (!interactive) return;
    const item = entries.find((e) => e.key === key);
    if (!item) return;
    const kind = accepts(item.kind);
    const drop = dropAt(kind, at);
    if (drop) return commitDrop(drop, { entry: key });
    try {
      stage(
        author(
          pages,
          current,
          {
            type: "reuse",
            ids: [key],
            include: !at && !board.workspace && !!kind,
          },
          entries,
          at,
        ),
      );
    } catch (e) {
      notice((e as Error).message);
    }
  }
  const draggedItem = (types: readonly string[]) => {
    const key = types
      .find((t) => t.startsWith("application/x-studio-key-"))
      ?.slice("application/x-studio-key-".length);
    return entries.find((e) => e.key === key);
  };
  const formInitial = creator?.id
    ? creator.kind === "asset"
      ? { name: workspace.title, text: "" }
      : board.notes?.find((n) => n.id === creator.id)
    : undefined;
  useLayoutEffect(() => {
    if (canvas.picked.some((id) => !describe(board, id)))
      canvas.clearSelection();
  }, [board]);
  function cardTarget() {
    if (canvas.picked.length > 1) return;
    // A face reached by Tab can be inspected directly. Pointer focus can
    // outlive a selection, so it must never resurrect a dismissed card.
    return (
      document.querySelector<HTMLElement>(
        ".surface [data-id]:focus-visible:not([data-pointer-focus])",
      )?.dataset.id ?? one
    );
  }
  function playSelection() {
    if (
      !interactive ||
      selected ||
      retake ||
      inModal ||
      canvas.picked.length > 1
    )
      return;
    const pane = canvas.surfaceProps.ref.current;
    if (pane?.querySelector(".composition-tracks[data-edit]")) return;
    const id = cardTarget();
    if (inline && !inline.closing && (!id || inline.id === id)) {
      return editor.current?.play?.();
    }
    if (!id) return;
    const kind = accepts(id);
    if (kind === "voice" || kind === "music") return player.toggleAudio(id);
    if (sectionOf(board, id)) return player.playStrip.current?.(id);
    // A folded film, an open film and a loose video already own their
    // local playhead. Use the same transport as the button on that card.
    pane
      ?.querySelector<HTMLButtonElement>(
        `[data-card="${CSS.escape(id)}"] [data-preview-toggle]`,
      )
      ?.click();
  }
  function activate(id: string) {
    if (interactive && !canvas.busy && id) openCard(id);
  }
  function openCard(id: string) {
    if (!finishEditing()) return;
    if (inline?.id === id) {
      if (inline.closing)
        inspectId({
          ...inline,
          closing: false,
          revision: (inline.revision ?? 0) + 1,
        });
      return;
    }
    select("");
    canvas.boardProps.canvas.pick(id);
    const asset = board.assets?.find((a) => a.id === id);
    if (asset) {
      const original = sectionOf(board, id)
        ? board.assets?.find(
            (a) =>
              a.ref === asset.ref &&
              !sectionOf(board, a.id) &&
              a.frame?.format === asset.frame?.format,
          )
        : asset;
      if (original) {
        if (original !== asset && workspace.opened.includes(original.id)) {
          focusFilm(original.id);
          canvas.boardProps.canvas.pick(original.id);
          requestAnimationFrame(canvas.frameSelection);
          return;
        }
        return expand(original.id);
      }
    }

    player.stop();
    const face = rects[id];
    if (!face) return;
    const pane = canvas.viewport();
    const corner = canvas.toWorld({ x: pane.left + 18, y: pane.top + 18 });
    const view = {
      ...corner,
      width: Math.max(160, pane.width - 36) / zoom,
      height: Math.max(120, pane.height - 112) / zoom,
    };
    const host = source && sectionOf(board, id) ? rects[source.id] : undefined;
    // A selected picture excludes its caption. Capture its actual edge,
    // including any movement while switching straight to another card.
    const el = canvas.surfaceProps.ref.current?.querySelector<HTMLElement>(
      `[data-id="${CSS.escape(id)}"]`,
    );
    const r = (
      el?.querySelector(".inline-content") ?? el
    )?.getBoundingClientRect();
    const from = r
      ? { ...canvas.toWorld(r), width: r.width / zoom, height: r.height / zoom }
      : face;
    inspectId({ ...openInPlace(id, face, view, zoom, host), from });
  }
  const extending = useRef(false);
  const markList = useRef(marks);
  markList.current = marks;
  const measured = useRef<Camera | null>(null);
  // Live suggestions and Enter share one frame. A later hover must not
  // resurrect the frame of a mark the user removed or replaced.
  useLayoutEffect(() => {
    const position = playhead.current;
    if (!planning || !position) return;
    const id =
      position.id === "board" ? frameAt(board, position)?.cue : position.id;
    if (marks.some((m) => m.kind !== "hover" && m.through.includes(id))) return;
    playhead.current = undefined;
    player.stop();
  }, [planning, marks]);
  async function unlock(code: string) {
    sessionStorage.setItem("demo", code.trim());
    try {
      const data = await (await request("status", {})).json();
      if (data.access !== "open") throw Error("Check the demo code.");
      setAccess("open");
    } catch (e) {
      sessionStorage.removeItem("demo");
      throw e;
    }
  }
  function measureTargets(p?: Point | null) {
    measured.current = canvas.projection();
    areas.current = boxes(p, qualify);
    return measured.current;
  }
  function remeasure() {
    if (
      !saved.current &&
      !markList.current.length &&
      !live.current &&
      !working &&
      !tracking
    )
      return;
    const before = areas.current;
    const from = measured.current;
    const to = measureTargets(pointer.current);
    const after = areas.current;
    if (from && !sameView(from, to)) {
      if (markList.current.length)
        setMarks((old) => projectMarks(old, from, to));
      const last = saved.current;
      if (last) last.marks = projectMarks(last.marks, from, to);
      const first = writingStart.current;
      if (first?.pointed)
        writingStart.current = {
          ...first,
          at: projectPoint(first.at, from, to),
        };
      // A trackpad can bring a different card under a stationary pointer.
      const p = cursor.current;
      if (
        planning &&
        p &&
        !boundary.current &&
        !live.current &&
        !canvas.following.current
      ) {
        pointer.current = p;
        setFocus(hit(p, after) ?? "");
      }
      return;
    }
    const first = [...before.keys()].find((id) => after.has(id));
    const anchor = first && before.get(first),
      base = first && after.get(first);
    if (!anchor || !base) return;
    const adjust = (marks: Mark[]) =>
      marks.map((m) => {
        const points = m.points.map((p, i) => {
          const id =
            hit(p, before, 20) ??
            (i === 0 ? m.from : i === m.points.length - 1 ? m.to : undefined);
          const old = (id && before.get(id)) || anchor;
          const box = (id && after.get(id)) || base;
          return {
            x: box.left + ((p.x - old.left) * box.width) / old.width,
            y: box.top + ((p.y - old.top) * box.height) / old.height,
          };
        });
        return { ...m, points };
      });
    if (markList.current.length) setMarks(adjust);
    if (saved.current) saved.current.marks = adjust(saved.current.marks);
  }
  useLayoutEffect(remeasure, [
    qualify,
    library,
    historyOpen,
    canvas.camera.x,
    canvas.camera.y,
    zoom,
    tracking,
    working,
    displayed,
  ]);
  useLayoutEffect(() => {
    // Enter starts the next take even if the pointer hasn't moved.
    if (qualify && pointer.current && !boundary.current)
      setFocus(hit(pointer.current, areas.current) ?? "");
  }, [qualify]);
  // The landing face expands inside its final tile. Follow that short
  // motion so the string and the next hit test use the visible edge.
  useLayoutEffect(() => {
    if (moving || !hasSelection) return;
    const settling = Array.from(
      document.querySelectorAll(".picked > [data-id]"),
    ).flatMap((face) =>
      face
        .getAnimations()
        .filter(
          (a) =>
            a instanceof CSSTransition &&
            (a.transitionProperty === "scale" ||
              a.transitionProperty === "translate"),
        ),
    );
    if (!settling.length) return;
    let frame = requestAnimationFrame(follow);
    function follow() {
      remeasure();
      if (settling.some((a) => a.playState === "running"))
        frame = requestAnimationFrame(follow);
    }
    return () => cancelAnimationFrame(frame);
  }, [!!moving, hasSelection, tracking]);
  useEffect(() => {
    window.addEventListener("resize", remeasure);
    return () => window.removeEventListener("resize", remeasure);
  }, [tracking, working, hasSelection]);
  // The live conversation uses board coordinates. Moving the camera does
  // not change which cards are neighbours or require a fresh scene.
  const proposal = useRef<ReturnType<typeof readBoard> | undefined>(undefined);
  useLayoutEffect(() => {
    proposal.current = planning
      ? readBoard(board, {}, worldBounds(rects), [], source?.id)
      : undefined;
  }, [planning, board, layout, source?.id]);
  const discuss = useMemo(
    () =>
      rememberScene(
        (
          view: typeof proposal.current,
          marks: Mark[],
          prior: Speech[],
          at?: Playhead,
          history?: typeof log.payload,
          library?: ReturnType<typeof catalog>[number],
        ) =>
          dialogue(
            {
              ...view,
              expanded: source?.id,
              otherStrips: otherStrips(strips, marks),
              previous: history ? undefined : lastTurn.current,
              history,
              library,
              frame: frameAt(board, at),
              gestures: marks.map(
                ({ kind, from, to, through, shape, playback }) => ({
                  kind: playback ? "frame" : kind,
                  shape,
                  from,
                  to,
                  through,
                }),
              ),
              priorSpeech: prior.slice(-3).map((s) => s.text),
            },
            undefined,
          ),
      ),
    [board, source?.id, strips],
  );
  const mic = useSpeech(
    (s) => {
      speech.current = [...speech.current, s];
      setSaid(speech.current);
      // Enter can finish a live take and send within the same event.
      markList.current = withSpeech(
        markList.current,
        s,
        voiceSelection.current,
      );
      setMarks(markList.current);
    },
    (start) =>
      setMarks((old) =>
        old.filter((m) => m.kind !== "hover" || m.voice !== start),
      ),
    notice,
    () =>
      discuss(
        proposal.current,
        markList.current,
        speech.current,
        playhead.current,
        log.payload,
        liveIngredient,
      ),
    { policy, muted: tune.stringDemo || !!retake },
  );
  const stringKey = useStringKey(
    () => {
      if (planning && !inModal && !selected) void send();
    },
    () => {
      if (planning) {
        wantsMic.current = false;
        mic.cancel();
      }
      setCall(false);
      player.stopReply();
    },
  );
  // Keep permission prompts tied to an explicit pickup. Unlocking a plan
  // after the author has switched to typing must leave the mic off.
  useLayoutEffect(() => {
    if (tune.stringDemo) {
      wantsMic.current = false;
      stringKey.cancel();
      if (retake) reset();
      if (planning) {
        setCall(false);
        player.stopReply();
      }
    } else if (planning && wantsMic.current && access === "open") {
      wantsMic.current = false;
      void mic.start();
    }
  }, [planning, access, tune.stringDemo, retake]);
  const recordFocus = mic.focus;
  function emptyPaper(p: Point) {
    if (
      hit(p, areas.current) ||
      !document.elementFromPoint(p.x, p.y)?.closest(".paper.plan")
    )
      return;
    return onBoard(p, canvas.projection());
  }
  const samplePaper = useEffectEvent(() => {
    const p = cursor.current;
    const free =
      p && !boundary.current && !live.current && !canvas.following.current;
    mic.paper.current?.(free ? emptyPaper(p) : undefined, zoom, Date.now());
  });
  useEffect(() => {
    if (!planning || !mic.started || finishing) return;
    samplePaper();
    const interval = window.setInterval(samplePaper, 65);
    return () => clearInterval(interval);
  }, [planning, mic.started, finishing]);
  const drafting = planning && !!typed.trim();
  const firstTarget =
    drafting && !marks.length && !log.reference && !ingredient
      ? writingStart.current?.pointed
      : undefined;
  const held =
    drafting && !released
      ? (writtenSelection(marks) ??
        (firstTarget && areas.current.has(firstTarget)
          ? group([firstTarget], areas.current, writingStart.current?.time)
          : undefined))
      : undefined;
  const anchored =
    !released &&
    (!!held || ["group", "point", "circle"].includes(marks.at(-1)?.kind ?? ""));
  useEffect(() => {
    if (!mic.recording || !focus || !planning || finishing) return;
    const at = Date.now();
    // Ignore cards crossed on the way to the one being discussed.
    const timer = window.setTimeout(() => {
      const p = pointer.current;
      if (!p || live.current || hit(p, areas.current) !== focus) return;
      const old = markList.current;
      const last = old.at(-1);
      if (old.length >= slots - 1) return;
      const voice = recordFocus(focus, at);
      if (
        voice === undefined ||
        (last?.kind === "link" && (last.to === focus || last.from === focus))
      )
        return;
      const visit: Mark = {
        kind: "hover",
        through: [focus],
        points: [p],
        from: focus,
        to: focus,
        at,
        end: at,
        voice,
      };
      // Keep one hover per card. The recording retains the full visit order.
      const others = old.filter((m) => !(m.to === focus && m.kind === "hover"));
      if (
        old.some(
          (m) =>
            (m.kind === "point" && m.to === focus) ||
            (m.kind === "group" && m.through.includes(focus)),
        )
      )
        return;
      setMarks([...others, visit]);
    }, 300);
    return () => clearTimeout(timer);
  }, [mic.started, focus, planning, finishing]);
  function showBoard(next: Scene) {
    if (player.preview && sameFootage(board, next, player.preview))
      player.stopReply();
    else player.stop();
  }
  function save(next: Page, child?: Change["child"], base = pages) {
    if (!workspace.change(next, child, base)) return false;
    const after = workspace.latest().home.board;
    showBoard(after);
    const placed = track(after, "graphics")?.items.filter(
      (id) => !sectionOf(base.home.board, id),
    );
    const destination = base.home.surface?.open;
    revealLayers(
      destination && placed?.length
        ? { destination, layers: placed }
        : undefined,
    );
    saved.current = null;
    lastTurn.current = undefined;
    setChanged([]);
    return true;
  }
  function replace(next: Scene, offsets?: Layout) {
    return save(applyEdit(page, next, offsets, layout, insets));
  }
  function undo() {
    restore(workspace.undo());
  }
  function redo() {
    restore(workspace.redo());
  }
  function restore(next?: Page) {
    if (!next) return;
    // Undoing a colour or a word should leave the camera exactly where
    // the editor put it, even if a previous drag filled the whole view.
    const moved = Object.entries(next.layout).some(([id, p]) => {
      const q = page.layout[id];
      return !q || p.x !== q.x || p.y !== q.y;
    });
    if (moved) requestAnimationFrame(canvas.keepInView);
    revealLayers(undefined);
    select("");
    showBoard(next.board);
    setChanged([]);
    saved.current = null;
    lastTurn.current = undefined;
  }
  function reset() {
    // Escape owns the open draft. Enter already committed the earlier
    // directions. Let them finish in order with recording switched off.
    const committed = directions.some((d) => d.take);
    queue((old) => old.filter((d) => d.take));
    finishQueue(committed ? "discard" : undefined);
    clearPlan(committed);
  }
  function clearPlan(committed = false) {
    stringKey.cancel();
    setRetake(undefined);
    setTakeLevel(undefined);
    setAudition(undefined);
    continueVoice(false);
    setFinishing(false);
    setReceipt(undefined);
    setEcho(undefined);
    if (!committed) progress.clear();
    wantsMic.current = false;
    player.stopReply();
    setCall(false);
    setLibraryKey(undefined);
    writing.current?.cancel();
    writingStart.current = null;
    setWrittenReply(false);
    log.attach(undefined);
    active.current++;
    mic.cancel();
    voiceSelection.current = undefined;
    playhead.current = undefined;
    setReleased(false);
    setTool("pen");
    setMarks([]);
    setSaid([]);
    setEditingWords(false);
    markList.current = [];
    speech.current = [];
    setFocus("");
    setLabel(committed ? "Finishing sent edits…" : "");
    setPhase(committed ? "working" : "idle");
    setChanged([]);
    live.current = null;
    pointer.current = null;
    setTentative(undefined);
    select("");
  }
  function openRetake(
    line: VoiceLine,
    immediate: boolean,
    turn?: HistoryCapture,
  ) {
    clearPlan();
    player.stop();
    setError("");
    saved.current = null;
    setPhase("retake");
    measureTargets();
    const entry =
      turn &&
      log.record({
        ...turn,
        status: "draft",
        selected: [line.id],
        reply: "Ready for your take of " + line.name + ".",
      });
    setRetake({
      line,
      immediate,
      entry,
      request:
        turn?.speech?.map((s) => s.text).join(" ") || "Retake " + line.name,
    });
  }
  function recordLine(id: string) {
    if (!idle || tune.stringDemo || !finishEditing()) return;
    if (access !== "open") return select("access");
    const line = workspace.latest().home.board.lines.find((l) => l.id === id);
    if (line) openRetake(line, true);
  }
  // A decision can arrive after another Enter, typing or Escape. Only a
  // still-live request may hand the microphone from directions to acting.
  const offerRetake = useEffectEvent(
    (line: VoiceLine, turn: HistoryCapture, more: boolean) => {
      if (
        directions.length !== 1 ||
        drain ||
        finishing ||
        selected ||
        inModal ||
        tune.stringDemo ||
        document.hidden ||
        canvas.busy ||
        (more &&
          (!planning ||
            live.current ||
            typed ||
            mic.partial.trim() ||
            speech.current.length ||
            markList.current.some((m) => m.kind !== "hover"))) ||
        (!more && !working)
      )
        return false;
      const target = board.lines.find((l) => l.id === line.id);
      if (!target || JSON.stringify(target) !== JSON.stringify(line))
        return false;
      openRetake(target, more && mic.recording, turn);
      return true;
    },
  );
  function keepRetake(next: Scene) {
    if (!retake) return false;
    const { line, entry, request } = retake;
    const after = next.lines.find((l) => l.id === line.id);
    if (!after?.performance || !replace(next)) return false;
    const reply = "Kept your performance of " + line.name + ".";
    const ids = [line.id];
    const transaction = workspace.lastTransaction.current;
    const capture: HistoryCapture = {
      board,
      after: next,
      changed: ids,
      selected: ids,
      status: "applied",
      scope: board.title,
      transaction,
      reply,
    };
    let key = entry;
    if (entry && log.entries.some((item) => item.id === entry))
      log.promote(entry, capture);
    else key = log.record({ ...capture, text: request });
    reset();
    const feedback = progress.begin(request, ids);
    progress.finish(
      feedback,
      {
        status: "applied",
        entry: key,
        transaction,
        reply,
        actions: historyActions(capture),
      },
      ids,
    );
    lastTurn.current = exchange(request, reply, ids, "applied");
    canvas.restoreSelection(ids);
    return true;
  }
  function start(p?: Point, carry = true, usePlayback = true, talking = false) {
    if (!finishEditing()) return;
    canvas.settleTargets();
    reset();
    if (carry && (done || review)) setEcho(receipt);
    setError("");
    saved.current = null;
    setCall(talking);
    wantsMic.current = !tune.stringDemo;
    let ids = carry ? canvas.picked : [];
    let fromPlayback = false;
    // Freeze what was actually visible when voice started. An unrelated
    // preview must never take precedence over an explicit selection.
    const clip = player.preview;
    const seconds = document.querySelector<HTMLElement>(
      ".surface .cut-frames[data-seconds]",
    )?.dataset.seconds;
    if (
      clip &&
      seconds !== undefined &&
      (ids.includes(clip) || (usePlayback && !ids.length))
    ) {
      player.stopReply();
      player.transport.current?.pause();
      playhead.current = { id: clip, seconds: Number(seconds) };
      if (!ids.length) {
        ids = [clip];
        fromPlayback = true;
      }
    } else {
      const monitor = player.monitor.current;
      if (usePlayback && !player.preview && monitor) {
        const seconds = monitor.seconds;
        const position: Playhead = {
          id: monitor.id,
          seconds,
          speaking:
            player.playing === "board" ||
            (source && player.playing === source.id)
              ? player.reads.some(
                  (r) =>
                    !r.scope && r.line && r.start <= seconds && seconds < r.end,
                )
              : undefined,
        };
        const frame = frameAt(board, position);
        const id = frame?.cue ?? frame?.picture;
        if (
          id &&
          (!ids.length ||
            ids.includes(id) ||
            (monitor.id === "board" &&
              source &&
              ids.length === 1 &&
              ids[0] === source.id))
        ) {
          playhead.current = position;
          if (!ids.includes(id)) {
            ids = [id];
            fromPlayback = true;
          }
          monitor.pause();
        }
      }
      player.stop();
    }
    setPhase("plan");
    measureTargets(p);
    const selection = ids.length ? group(ids, areas.current) : undefined;
    if (selection && playhead.current) selection.playback = fromPlayback;
    voiceSelection.current = selection?.at;
    markList.current = selection ? [selection] : [];
    setMarks(markList.current);
    const viewport = canvas.viewport();
    pointer.current = p ??
      selection?.points.at(-1) ?? {
        x: viewport.left + viewport.width / 2,
        y: viewport.bottom - 175,
      };
    return selection;
  }
  function accept() {
    if (tentative) {
      const next = applyEdit(
        page,
        tentative.board,
        tentative.offsets,
        tentative.shown,
        insets,
      );
      if (!workspace.change(next)) return;
      showBoard(next.board);
      log.promote(saved.current?.entry, {
        board,
        after: next.board,
        changed,
        scope: board.title,
        beforeOffsets: tentative.shown,
        afterOffsets: tentative.offsets,
        transaction: workspace.lastTransaction.current,
      });
      if (lastTurn.current)
        lastTurn.current = { ...lastTurn.current, status: "applied" };
    }
    if (saved.current?.created)
      canvas.restoreSelection([saved.current.created]);
    reset();
  }
  function pullBack(keep = true) {
    const last = saved.current;
    if (!last) return;
    if (last.transaction) {
      const before = workspace.revert(last.transaction);
      if (!before)
        return notice(
          "That edit has changed. Choose the latest version in the Convo log.",
        );
      restore(before);
    }
    // Reopen the original words in place. History keeps the earlier try.
    if (last.written?.note !== undefined)
      writing.current?.dismiss(last.written.note);
    start(undefined, false, keep && last.playhead?.id === player.preview);
    if (keep && last.written) wantsMic.current = false;
    if (keep) {
      log.attach(last.reference);
      setLibraryKey(last.library);
      setMarks(last.marks);
      markList.current = last.marks;
      playhead.current = last.playhead;
      setSaid(last.said);
      speech.current = last.said;
      if (last.written) {
        const { at, text, spot } = last.written;
        const version = active.current;
        requestAnimationFrame(() => {
          if (active.current === version) writeAt(text, at, spot);
        });
      }
    }
    saved.current = null;
  }
  function pickHistory(pick: HistoryPick) {
    if (!idle && !planning && !done && !review) return;
    if (!planning) start(cursor.current ?? undefined, true, true, call);
    log.attach(pick);
  }
  function takeReference(p: Point) {
    if (!planning) return false;
    const el = document.elementFromPoint(p.x, p.y);
    const excerpt = historyPick(el);
    const key = library ? libraryPick(el) : undefined;
    if (!excerpt && !key) return false;
    drawer.current = referenceButton(el);
    live.current = null;
    setFocus("");
    if (excerpt) pickHistory(excerpt);
    if (key) setLibraryKey(key);
    return true;
  }

  function begin(p: Point, shift = false) {
    if (finishing) return;
    canvas.stopGlide();
    extending.current = shift;
    measureTargets(p);
    pointer.current = p;
    const at = Date.now();
    live.current = {
      from: hit(p, areas.current),
      at,
      end: at,
      points: [p],
      through: [],
      kind: "stroke",
      shape: tool,
    };
  }
  function move(p: Point) {
    if (!planning) return;
    pointer.current = p;
    if (live.current) trace(live.current, p);
    setFocus(hit(p, areas.current, 0, !!live.current) ?? "");
  }
  function finish(p: Point, shift = false) {
    if (!live.current) return;
    if (takeReference(p)) return;
    const gesture = live.current;
    move(p);
    live.current = null;
    const m = annotation(gesture, areas.current);
    if (m.shape === "arrow" && m.kind !== "point" && !m.to)
      m.landing = emptyPaper(p);
    const previous = markList.current;
    const last = drafting
      ? writtenSelection(previous)
      : previous.findLast((x) => x.kind !== "hover");
    const selectedMark =
      !released && last && ["point", "group"].includes(last.kind)
        ? last
        : undefined;
    let next: Mark[];
    if (m.kind === "point") {
      const id = hit(p, areas.current);
      if (!id && (extending.current || shift)) return;
      // A click can easily beat the first caption. Keep the sequence
      // as one growing selection throughout the take, even in a pause.
      const speaking = mic.recording && !drafting;
      if (speaking && !id)
        mic.paper.current?.(emptyPaper(p), zoom, gesture.at, true);
      const extend =
        extending.current || shift || drafting || (speaking && !!id);
      const first = firstTarget;
      const members =
        extend && selectedMark
          ? selectedMark.through
          : drafting && first && first !== id && areas.current.has(first)
            ? [first]
            : [];
      const chosen = id
        ? members.includes(id)
          ? members.filter((key) => key !== id)
          : [...members, id]
        : [];
      if (speaking && id && chosen.includes(id)) recordFocus(id, gesture.at);
      if (drafting && writingStart.current)
        writingStart.current.pointed = undefined;
      const keepSpoken =
        !extend &&
        selectedMark &&
        (speaking || selectedMark.voice !== undefined || !!mic.partial.trim());
      next = previous.filter(
        (x) =>
          (x !== selectedMark || keepSpoken) &&
          !(x.kind === "hover" && (x.to === id || !x.voice)),
      );
      if (chosen.length) {
        const pick = group(
          chosen,
          areas.current,
          extend && selectedMark ? selectedMark.at : gesture.at,
        );
        if (chosen.length === 1) {
          pick.kind = "point";
          pick.from = pick.to = chosen[0];
        }
        // Changes to an initial selection are explicit, even before speech.
        if (pick.at === voiceSelection.current)
          voiceSelection.current = undefined;
        next.push(pick);
      }
      setReleased(!chosen.length);
    } else {
      if (m.kind === "link")
        m.through = Array.from(new Set([m.from!, ...m.through, m.to!]));
      next = [
        ...(firstTarget && held ? [held] : []),
        ...previous.filter(
          (x) => !(x.kind === "hover" && (x.to === m.from || x.to === m.to)),
        ),
        m,
      ];
      setReleased(false);
    }
    if (next.length >= slots)
      return notice("Send this plan or undo a mark first.");
    markList.current = next;
    setMarks(next);
  }

  function toggleVoice() {
    if (!planning || finishing || live.current) return;
    if (access !== "open") return select("access");
    wantsMic.current = false;
    if (!mic.recording) player.stop();
    void mic.toggle();
  }
  function toggleCall() {
    if (call) {
      // Hang up both sides. Finalise captions for review, even when a
      // permission prompt is still pending, without sending the plan.
      wantsMic.current = false;
      stringKey.cancel();
      if (planning) void mic.finish();
      setCall(false);
      player.stopReply();
      select("");
      return;
    }
    if (idle) start(cursor.current ?? undefined, true, true, true);
    else if (planning) {
      setCall(true);
      if (!mic.recording && !mic.busy) {
        if (access === "open") void mic.start();
        else wantsMic.current = true;
      }
    }
    if (access === "locked") select("access");
  }
  function writeAt(first?: string, anchor?: Point, prior?: Point) {
    setError((message) => (message === microphoneUnavailable ? "" : message));
    wantsMic.current = false;
    stringKey.cancel();
    mic.silence();
    setCall(false);
    const box = canvas.viewport();
    const at = anchor ??
      cursor.current ?? {
        x: box.left + box.width / 2 - 100,
        y: box.top + box.height / 2,
      };
    if (!writing.current?.value) {
      // Turning the mic off discards a silent hover on the next render.
      // Keep the card under the first letter available if no marks survive.
      const pointed =
        cursor.current &&
        !anchor &&
        markList.current.every(
          (mark) => mark.kind === "hover" || mark.playback,
        ) &&
        !log.reference &&
        !ingredient
          ? hit(at, areas.current, 0, true)
          : undefined;
      const spot = anchor ? prior : cursor.current ? emptyPaper(at) : undefined;
      writingStart.current = { at, time: Date.now(), pointed, spot };
      if (pointed) setFocus(pointed);
    }
    player.stopReply();
    writing.current?.begin(at, first);
  }

  function snapshot(): DirectionDraft {
    return {
      strips,
      view: canvas.projection(),
      marks: markList.current,
      said: speech.current,
      selection: voiceSelection.current,
      playhead: playhead.current,
      library: ingredient?.key,
      history: log.payload,
      reference: log.reference,
      text: writing.current?.value.trim() ?? "",
      first: writingStart.current,
      end: Date.now(),
    };
  }
  async function send(more = false) {
    if (!planning || live.current || finishing) return;
    stringKey.cancel();
    wantsMic.current = false;
    if (
      more &&
      access === "open" &&
      mic.recording &&
      !writing.current?.value.trim()
    ) {
      const draft = snapshot();
      const take = mic.seal(true);
      if (take) {
        setEcho(undefined);
        queue((old) => [...old, { ...draft, take, caption: mic.partial }]);
        continueVoice(true);
        // Keep the live pointer and its tool. A still hand will get a new
        // dwell timer on the new take. No selection leaks across Enter.
        voiceSelection.current = undefined;
        playhead.current = undefined;
        markList.current = [];
        speech.current = [];
        setMarks([]);
        setSaid([]);
        setReleased(false);
        setEditingWords(false);
        setLibraryKey(undefined);
        log.attach(undefined);
        setError("");
        return;
      }
    }
    const token = ++active.current;
    setFinishing(true);
    const voiceResult = await mic.finish();
    if (active.current !== token) return;
    setFinishing(false);
    const draft = snapshot();
    if (voiceResult === "error" && !draft.text) return;
    if (resolveDirection(draft).empty) {
      if (!continuing) return reset();
      finishQueue("show");
      setPhase("working");
      setLabel("Finishing sent edits…");
      return;
    }
    if (access !== "open") return select("access");
    if ((draft.history || draft.library) && !draft.text && !draft.said.length)
      return notice("Type or say what you’d like to do with this reference.");
    setEcho(undefined);
    queue((old) => [...old, draft]);
    setPhase("working");
    setFocus("");
    setLabel(
      directions.length ? "Finishing sent edits…" : "Reading your marks…",
    );
  }

  // Start a request only after React has presented the previous commit.
  // Words and IDs are snapshots. Models, timing and undo use that new board.
  useEffect(() => {
    if (!currentDirection) return;
    const controller = new AbortController();
    void deliver(currentDirection, controller.signal).finally(() => {
      if (!controller.signal.aborted)
        queue((old) => (old[0] === currentDirection ? old.slice(1) : old));
    });
    return () => controller.abort();
  }, [currentDirection]);
  useLayoutEffect(() => {
    if (currentDirection || !drain) return;
    finishQueue(undefined);
    continueVoice(false);
    const last = saved.current;
    if (drain === "discard" || !last) return reset();
    setLabel(last.label);
    setChanged(last.changed);
    setMarks(last.marks);
    setSaid(last.said);
    setFocus("");
    setPhase(last.review ? "review" : "done");
  }, [currentDirection, drain]);

  async function deliver(draft: DirectionDraft, signal: AbortSignal) {
    const {
      text,
      first,
      reference,
      library: libraryId,
      playhead: position,
    } = draft;
    const written = !!text,
      more = !!draft.take;
    const take = draft.take ? await draft.take : undefined;
    if (signal.aborted) return;
    if (take?.result === "error") {
      saved.current = null;
      return notice("Couldn’t hear that direction. Try saying it again.");
    }
    const resolved = draft.projected ?? resolveDirection(draft, take);
    if (resolved.empty) return;
    const owner = pointedFilm(draft.strips, resolved.marks);
    if (!draft.projected && owner && owner !== source?.id) {
      // Keep hovering side-effect free. Only a submitted direction lends
      // the board a different film's rows. Let React bind its inspector,
      // history, player and hit areas before the same turn continues.
      const before = workspace.latest();
      if (!activateFilm(owner)) {
        if (!more) setPhase("plan");
        return notice("That timeline changed. Point to the clip again.");
      }
      const projected = projectDirection(
        resolved,
        draft.strips,
        before,
        workspace.latest(),
      );
      if (!more) {
        setMarks(projected.marks);
        setSaid(projected.spoken);
        playhead.current = undefined;
      }
      queue((old) =>
        old[0] === draft
          ? [{ ...draft, projected, playhead: undefined }, ...old.slice(1)]
          : old,
      );
      return;
    }
    const history =
      draft.projected && reference
        ? historyPayload(log.entries, reference, log.page)
        : draft.history;
    const {
      marks: original,
      speech: segments,
      spoken,
    } = draft.projected ?? projectDirection(resolved, draft.strips, pages);
    // The user may already be framing the next instruction. Send points
    // and card bounds in the same reference frame, even for a queued take.
    const sentView = canvas.projection();
    const submitted = projectMarks(original, draft.view, sentView);
    // Only the latest submitted direction can offer a proposal to Keep
    // when the mic closes. Silence leaves the previous receipt intact.
    setTentative(undefined);
    if (more) saved.current = null;
    if ((history || libraryId) && !segments.length)
      return notice("Say what you’d like to do with this reference.");
    if (!more && submitted !== draft.marks) setMarks(submitted);
    const turn: HistoryCapture = {
      board,
      marks: submitted,
      speech: segments,
      playhead: position,
      source: written ? "typed" : "board",
    };
    const spots = places(
      submitted,
      segments,
      written ? first?.spot : undefined,
    );
    const plan = submitted.map(({ landing: _, ...m }) => ({
      ...m,
      points: sample(m.points, 32).map((p) => [
        Math.round(p.x),
        Math.round(p.y),
      ]),
      speech: segments
        .filter((s) => m.at <= s.end && m.end >= s.start)
        .map((s) => wordsAt(m, s)),
    }));
    const requestText = segments.map((s) => s.text).join(" ");
    const requestLabel =
      requestText ||
      submitted
        .map(
          (m) =>
            (m.kind === "link" && m.from && m.to ? [m.from, m.to] : m.through)
              .map((id) => strips.get(id)?.name ?? describe(board, id))
              .join(m.kind === "link" ? " → " : ", ") ||
            m.shape ||
            "Mark",
        )
        .join(" · ");
    steered.current = false;
    const direction = progress.begin(
      requestLabel,
      submitted.flatMap((m) => m.through),
    );
    const task = (work: Work) => {
      turn.work = work;
      progress.advance(direction, work);
    };
    try {
      const result = await runTurn({
        start: pages,
        timeline: tune.surface.timeline,
        view: sentView,
        signal,
        brief: {
          previous: segments.length && !history ? lastTurn.current : undefined,
          history,
          library: libraryId,
          written: written || undefined,
          playhead: position,
          marks: plan,
          otherStrips: otherStrips(strips, submitted, segments),
          speech: segments.map(({ stops: _, ...segment }) => segment),
          spots,
          canUndo,
        },
        screen: Object.fromEntries(
          [...boxes(pointer.current)]
            .filter(([id]) => !id.includes("/"))
            .map(([id, r]) => [
              id,
              [r.x, r.y, r.width, r.height].map(Math.round),
            ]),
        ),
        ask: async (context) =>
          (await request("direct", context, signal)).json(),
        progress: task,
      });
      if (signal.aborted) return;
      if (result.work) task(result.work);
      // Don't move a card out from under a pointer. Wait only for the
      // current drag to end, then reconcile with the position just saved.
      while (handBusy.current && !signal.aborted)
        await new Promise(requestAnimationFrame);
      if (signal.aborted) return;
      const livePages = workspace.latest();
      if (result.performance) {
        const line = board.lines.find(
          (l) => l.id === result.performance?.target,
        );
        if (line && offerRetake(line, turn, more)) return;
        result.report = line
          ? "Select “" + line.name + "” and choose Retake when you’re ready."
          : "Point to the voice line you want to perform.";
      }
      if (result.undo && livePages !== pages)
        throw Error(
          "A newer edit arrived. Choose the edit to undo in the Convo log.",
        );
      const ready = result.pages && mergeTurn(pages, result.pages, livePages);
      if (
        (result.pages && !ready) ||
        (result.review &&
          result.changed.length &&
          !ready &&
          livePages !== pages)
      ) {
        result.changed = [];
        result.created = undefined;
        result.review = true;
        result.report =
          "We both changed the same card. I kept your edit. Try again on this version.";
      }
      let reply = result.report as string;
      const priorTransaction = workspace.lastTransaction.current;
      let entry: string | undefined;
      let transaction: string | undefined;
      const focus = submitted.flatMap((m) =>
        m.kind === "link" ? [m.from, m.to] : m.through,
      );
      let note: number | undefined;
      function report(
        status: Outcome["status"],
        after?: Scene,
        changed?: string[],
        created?: string,
      ) {
        transaction =
          workspace.lastTransaction.current !== priorTransaction
            ? workspace.lastTransaction.current
            : undefined;
        const outcome = {
          status:
            transaction && status === "clarifying"
              ? ("applied" as const)
              : status,
          transaction,
        };
        const captured: HistoryCapture = {
          ...turn,
          reply,
          status: stageFor(outcome),
          after: transaction ? after : undefined,
          changed,
          created,
          transaction,
          scope: board.title,
          beforeOffsets: layout,
          afterOffsets: result.offsets,
        };
        entry = log.record(captured, { defer: true });
        const actions = historyActions(captured);
        const completed = { ...outcome, entry, reply, actions };
        progress.finish(direction, completed, changed);
        setReceipt({
          id: direction,
          request: requestLabel,
          targets: changed,
          work: result.work,
          outcome: completed,
        });
        if (!more) setLibraryKey(undefined);
        if (written) {
          note = writing.current?.commit();
          if (!result.work && text.length <= 135) writing.current?.reply(reply);
          writingStart.current = null;
          setWrittenReply(true);
        }
        if (!more) log.attach(undefined);
      }
      if (result.answer || result.undo) {
        if (result.undo) undo();
        else if (
          !more &&
          submitted.length === 1 &&
          ["point", "group"].includes(submitted[0].kind)
        )
          canvas.restoreSelection(
            submitted[0].through.filter((id) => !id.includes("/")),
          );
        result.changed = [];
        result.board = board;
      } else if (ready) {
        if (!workspace.publish(ready))
          throw Error("I couldn’t save that edit. Try again.");
        result.board = ready.home.board;
        if (steered.current) park(workspace.lastTransaction.current);
        if (
          !steered.current ||
          !sameFootage(board, result.board, player.preview)
        )
          showBoard(result.board);
        if (result.assembly) {
          turn.assembly = result.assembly;
          const { destination, layers } = result.assembly;
          if (layers) revealLayers({ destination, layers });
        }
      } else if (result.review && result.changed.length) {
        setTentative({
          board: result.board,
          offsets: result.offsets,
          shown: layout,
        });
      }
      if (
        workspace.lastTransaction.current &&
        workspace.lastTransaction.current !== priorTransaction
      ) {
        result.board = workspace.latest().home.board;
        const layers = result.changed.filter((id: string) =>
          track(result.board, "graphics")?.items.includes(id),
        );
        if (source && layers.length)
          revealLayers({ destination: source.id, layers });
      }
      const currentMarks = projectMarks(
        submitted,
        sentView,
        canvas.projection(),
      );
      const accepted =
        !result.review &&
        currentMarks.length === 1 &&
        currentMarks[0].kind === "link"
          ? [resolvedLink(currentMarks[0], board, result.board, areas.current)]
          : currentMarks;
      if (!more) {
        if (accepted !== submitted) setMarks(accepted);
        setChanged(result.changed);
        setLabel(reply);
      }
      lastTurn.current = exchange(
        requestText,
        reply,
        result.changed.length ? result.changed : focus,
        result.answer ? "answered" : result.review ? "clarifying" : "applied",
        turn.assembly,
      );
      report(
        result.answer
          ? "answered"
          : result.undo
            ? "undone"
            : result.review
              ? "clarifying"
              : "applied",
        result.board,
        result.changed,
        result.created,
      );
      saved.current = {
        entry,
        transaction,
        library: libraryId,
        reference: reference,
        marks: accepted,
        said: spoken,
        changed: result.changed,
        positioned: result.landing !== undefined,
        review: !!result.review,
        written:
          written && first
            ? { text, at: first.at, spot: first.spot, note }
            : undefined,
        label: reply,
        created: result.created,
        playhead: position,
        before: board,
      };
      if (more) return;
      continueVoice(false);
      setPhase(result.review ? "review" : "done");
      if (call && !written)
        player.playText(reply.slice(0, 160)).catch((e) => {
          if (e.name !== "AbortError") notice(e.message);
        });
    } catch (e) {
      if (!signal.aborted) {
        log.record({ ...turn, status: "failed" });
        progress.finish(direction, {
          status: "failed",
          reply: "",
          actions: [],
        });
        if (!more) {
          setPhase("plan");
          setLabel("");
        }
        notice((e as Error).message);
      }
    }
  }
  function revertResult() {
    const key = saved.current?.transaction;
    if (!key) return;
    const before = workspace.revert(key);
    if (!before)
      return notice("This edit has since changed. See the Convo log.");
    restore(before);
    reset();
    notice("Edit undone. Redo is available in the toolbar.");
  }
  useEffect(() => {
    request("status", {})
      .then((r) => r.json())
      .then((r) => setAccess(r.access))
      .catch(() => notice("Studio connection unavailable."));
  }, []);
  // Install the new key owner in the same commit as a phase change.
  // A new slash can arrive on the first frame of a result.
  useLayoutEffect(() => {
    const editable =
      "input,textarea,select,[contenteditable],.dialkit-root,.popover";
    const canWrite = () =>
      planning && !selected && !live.current && !finishing && !inModal;
    function paste(e: ClipboardEvent) {
      if (
        e.defaultPrevented ||
        !canWrite() ||
        (e.target as HTMLElement)?.closest?.(editable)
      )
        return;
      const text = e.clipboardData?.getData("text/plain");
      if (!text) return;
      e.preventDefault();
      stringKey.cancel();
      writeAt(text);
    }
    function key(e: KeyboardEvent) {
      if (inModal || retake || e.defaultPrevented || e.repeat) return;
      const target = e.target as HTMLElement;
      if (
        e.key === "Dead" ||
        e.key === "Process" ||
        e.isComposing ||
        e.keyCode === 229
      ) {
        if (canWrite() && !target.closest(editable)) writeAt();
        return;
      }
      if (e.key === "Escape") {
        stringKey.cancel();
        if (selected) {
          // Dismiss just the open menu. Keep both its button and the
          // current selection in reach for the next keyboard action.
          e.preventDefault();
          const trigger =
            document.activeElement?.closest(".popover")?.previousElementSibling;
          if (
            trigger instanceof HTMLButtonElement &&
            trigger.getAttribute("aria-expanded") === "true"
          )
            trigger.focus({ preventScroll: true });
          select("");
        } else if (demo) {
          e.preventDefault();
          endStringDemo();
        } else if (!idle) {
          e.preventDefault();
          reset();
        } else if (canvas.busy) return;
        else if (inline && !inline.closing) {
          e.preventDefault();
          editor.current?.finish(false);
        } else if (player.playing || player.preview) {
          e.preventDefault();
          player.stop();
        } else if (!hasSelection && !canvas.busy) {
          if (historyOpen) showHistory(false);
          else if (library) showLibrary(false);
        }
        return;
      }
      if (target.closest(editable) || canvas.busy) return;
      const k = e.key.toLowerCase();
      if (interactive && togglesInspector(e)) {
        e.preventDefault();
        const id = cardTarget();
        if (id) openCard(id);
        else if (!hasSelection && inline && !inline.closing) finishEditing();
        return;
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey &&
        k === "a" &&
        interactive &&
        !selected &&
        !target.closest(".library,.history")
      ) {
        e.preventDefault();
        canvas.restoreSelection(
          Array.from(
            document.querySelectorAll<HTMLElement>(".surface [data-id]"),
            (el) => el.dataset.id!,
          ),
        );
        return;
      }
      if ((e.metaKey || e.ctrlKey) && k === "z") {
        e.preventDefault();
        if (planning) undoMark();
        else if ((done || review) && !e.shiftKey) revertResult();
        else if (idle) e.shiftKey ? redo() : undo();
        return;
      }
      if (e.metaKey || e.ctrlKey) return;
      if (
        k === keys.pull &&
        !live.current &&
        !e.altKey &&
        !working &&
        !selected
      ) {
        e.preventDefault();
        if (demo) return;
        if (planning) void send();
        else {
          const target = start(cursor.current ?? undefined, true, true, call);
          if (cursor.current && !target)
            setFocus(hit(cursor.current, areas.current) ?? "");
          stringKey.down(e.timeStamp);
        }
        return;
      }
      if (canWrite() && [...e.key].length === 1) {
        if (!typed && e.key === " " && target.closest("button,a")) return;
        e.preventDefault();
        writeAt(e.key === " " && !typed ? undefined : e.key);
        return;
      }
      if (e.altKey) return;
      if (
        k === "enter" &&
        target.closest("button:not([data-id]),a,[role=button]:not([data-id])")
      )
        return;
      if (k === "enter" && interactive && !selected) {
        const id = e.shiftKey ? target.dataset.id : cardTarget();
        if (!id && !target.dataset.id) return;
        e.preventDefault();
        if (id && e.shiftKey) canvas.togglePick(id);
        else if (id) activate(id);
        return;
      }
      if (k === "enter" && planning) {
        e.preventDefault();
        void send(!stringKey.held());
      } else if (k === "backspace" && planning) undoMark();
      else if (
        interactive &&
        hasSelection &&
        (k === "backspace" || k === "delete")
      ) {
        e.preventDefault();
        save(removeCards(page, canvas.picked));
        canvas.clearSelection();
      } else if (k === "?" && idle) select("help");
    }
    document.addEventListener("keydown", key);
    document.addEventListener("paste", paste);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("paste", paste);
    };
  });
  const drag = useRef<Point | null>(null);
  useEffect(() => {
    // A pull passes over other cards on its way out. Only the landing
    // counts. Once released, every subsequent stroke records the full path.
    function follow(e: PointerEvent) {
      const target = e.target as Element;
      if (!planning || target.closest(".paper")) return;
      if (target.closest(".history,.library")) {
        pointer.current = point(e);
        setFocus("");
        return;
      }
      // The opening and the library can sit over cards. Visiting a control
      // must not attach spoken words to the card underneath it.
      if (!drag.current) {
        setFocus("");
        if (target.closest(".dock")) pointer.current = point(e);
        return;
      }
      const box = canvas.viewport();
      const p = point(e);
      if (
        p.x < box.left ||
        p.x > box.right ||
        p.y < box.top ||
        p.y > box.bottom
      ) {
        setFocus("");
        return;
      }
      move(p);
    }
    function drop(e: PointerEvent) {
      if (!drag.current) return;
      drag.current = null;
      const p = point(e);
      if (e.type === "pointerup" && takeReference(p)) return;
      if (
        planning &&
        e.type === "pointerup" &&
        document.elementFromPoint(p.x, p.y)?.closest(".paper") &&
        hit(p, areas.current)
      ) {
        begin(p);
        finish(p);
      }
    }
    window.addEventListener("pointermove", follow);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", drop);
    return () => {
      window.removeEventListener("pointermove", follow);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", drop);
    };
  });
  const latest = marks.at(-1);
  const pick =
    released && planning && latest?.kind !== "hover" ? undefined : latest;
  const targets =
    pick?.kind === "link" ? [pick.from!, pick.to!] : (pick?.through ?? []);
  const activeIds = [
    ...new Set(
      marks.flatMap((m) => (m.kind === "link" ? [m.from!, m.to!] : m.through)),
    ),
  ];
  function dotLinks() {
    // During a plan only show proposed links. Back at rest, the changed
    // assignments are part of the scene and can follow subsequent moves.
    const pairs = idle
      ? board.shots.flatMap((s, i) =>
          !s.line || s.hidden || s.line === board.lines[i]?.id
            ? []
            : [{ from: s.id, to: s.line }],
        )
      : marks.flatMap((m) =>
          m.kind === "link" ? [{ from: m.from!, to: m.to! }] : [],
        );
    const source = live.current?.from;
    if (
      planning &&
      (tool === "pen" || tool === "arrow") &&
      source &&
      focus &&
      focus !== source
    )
      pairs.push({ from: source, to: focus });
    // Repeated instructions can refer to the same gap. Only the most recent
    // direction drives its pulse. The agent still gets every gesture in order.
    return Array.from(
      new Map(
        pairs.map((pair) => [[pair.from, pair.to].sort().join(":"), pair]),
      ).values(),
    );
  }
  const hovered = editingWords
    ? undefined
    : marks.findLast((m) => m.kind === "hover" && m.to === focus);
  const segment =
    hovered &&
    said.findLast((s) => s.end >= hovered.at && s.start <= hovered.end);
  const transcript = hovered && segment && wordsAt(hovered, segment);
  const match =
    marks.findLast((m) => m.kind === "link" && m.uncertain) ??
    marks.findLast((m) => m.kind === "link");
  const recording = mic.recording;
  const showVoice = planning && (recording || mic.busy || !!said.length);
  function dockState() {
    if (idle) return hasSelection ? "selected" : "rest";
    if (!planning) return phase;
    if (showVoice) return recording || mic.busy ? "listening" : "ready";
    if (typed) return "writing";
    if (tool !== "pen") return "drawing";
    return marks.length ? "marked" : "pickup";
  }
  const take = said.at(-1);
  const words = recording || mic.busy ? mic.partial : (segment ?? take)?.text;
  const editWords =
    take && !recording && !mic.busy && !segment
      ? {
          focus: () => setEditingWords(true),
          commit(text: string) {
            setEditingWords(false);
            // Enter can submit in this same event, before the next React render.
            const revised = reviseSpeech(take, text);
            if (revised !== take) {
              speech.current = speech.current.map((s) =>
                s === take ? revised : s,
              );
              setSaid(speech.current);
            }
            return revised.text;
          },
          send,
        }
      : undefined;
  const boardPlaying = player.playing === "board";
  const close = (
    <button
      type="button"
      className="icon"
      aria-label="Close"
      onClick={() => select("")}
    >
      <X />
    </button>
  );
  const retarget = useRef<{
    index: number;
    origin: Point;
    dragged: boolean;
  } | null>(null);
  function correct(point: Point) {
    const edit = retarget.current;
    if (!edit) return;
    if (!edit.dragged && distance(point, edit.origin) < 5) return;
    if (!edit.dragged && (done || review)) pullBack();
    edit.dragged = true;
    const old = marks[edit.index];
    pointer.current = point;
    const beginning = old.points[0];
    const path = Array.from({ length: 32 }, (_, i) => {
      const k = i / 31;
      return {
        x: beginning.x + (point.x - beginning.x) * k,
        y:
          beginning.y +
          (point.y - beginning.y) * k +
          20 * Math.sin(Math.PI * k),
      };
    });
    const updated = classify({ ...old, points: path }, areas.current);
    setFocus(updated.to ?? "");
    setMarks((list) => list.map((m, j) => (j === edit.index ? updated : m)));
  }
  function removeMark(mark?: Mark) {
    if (!mark) return;
    if (mark.kind === "group" && mark.through.length > 1) {
      setMarks([
        ...marks.slice(0, -1),
        group(mark.through.slice(0, -1), areas.current, mark.at),
      ]);
      return;
    }
    if (mark.kind === "hover" && mark.to) {
      mic.forget(mark.to);
      speech.current = speech.current.map((s) => ({
        ...s,
        focus: s.focus.filter((f) => f.id !== mark.to),
      }));
      setSaid(speech.current);
    }
    setMarks(marks.filter((m) => m !== mark));
  }
  const undoMark = () => removeMark(marks.at(-1));
  const controls =
    inspecting &&
    (!opening || inline) &&
    (editingNote ? (
      <NoteDetails
        key={inline?.revision}
        ref={editor}
        note={editingNote}
        save={(n) => {
          foldCard();
          replace({
            ...board,
            notes: board.notes?.map((c) => (c.id === n.id ? n : c)),
          });
        }}
        cancel={foldCard}
      />
    ) : (
      <Inspector
        key={inline?.revision}
        ref={editor}
        inline={!!inline}
        muted={tune.stringDemo}
        expanded={source?.id}
        resolve={resolve}
        id={inspecting}
        record={log.record}
        openShared={setShowOriginal}
        creating={!!newCard}
        board={newCard?.page.board ?? board}
        locked={access !== "open"}
        unlock={unlock}
        close={(next, details, entryKey) => {
          foldCard();
          setNewCard(undefined);
          if (details) {
            if (workspace.updateDetails(details)) restore(page);
          } else if (next && newCard) {
            const added = { ...newCard.page, board: next };
            if (newCard.created?.startsWith("asset"))
              floatCard(added, newCard.created);
            stage({ ...newCard, page: added });
          } else if (next) replace(next);
          if (next && entryKey)
            log.promote(entryKey, {
              board,
              after: next,
              changed: [inspecting],
              transaction: workspace.lastTransaction.current?.toString(),
              scope: board.title,
            });
        }}
      />
    ));
  return (
    <main
      className={[library && "library-open", historyOpen && "history-open"]
        .filter(Boolean)
        .join(" ")}
      style={tuningStyle(tune)}
      onDragEnd={() => setExternal(undefined)}
      onFocusCapture={(event) => {
        if (event.target.matches(":focus-visible:not(.paper)"))
          drawer.current = referenceButton(event.target);
      }}
      onPlayCapture={player.preview ? player.stopReply : undefined}
      onPointerDown={(e) => {
        if (
          inline &&
          !inline.closing &&
          (e.target as HTMLElement).closest(".inline-card") &&
          !canvas.busy
        )
          canvas.boardProps.canvas.pick(inline.id);
        if (!(e.target as HTMLElement).closest("button,.popover,.script-card"))
          select("");
      }}
    >
      <header>
        <Location
          workspace={workspace}
          idle={idle}
          open={library}
          toggle={() => {
            select("");
            showLibrary(!library);
          }}
          edit={() => create({ kind: "asset", id: current })}
        />
        <HistoryButton
          open={historyOpen}
          toggle={() => {
            select("");
            showHistory(!historyOpen);
          }}
        />
        <input
          hidden
          type="file"
          ref={imagePicker}
          multiple
          accept={photoTypes.join(",")}
          aria-label="Choose images"
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = "";
            void addImages(files);
          }}
        />
      </header>
      <div className="workspace">
        {library && (
          <Library
            entries={entries}
            player={player}
            resolve={resolve}
            idle={interactive}
            current={board.title!}
            currentId={current}
            planning={planning}
            reference={libraryKey}
            onPick={setLibraryKey}
            close={() => showLibrary(false)}
            add={addItem}
          />
        )}
        <section
          className="surface"
          tabIndex={-1}
          aria-label={board.title || "Workspace"}
          inert={!interactive}
          {...canvas.surfaceProps}
          onPointerDownCapture={(event) => {
            if (working || progress.pending) steered.current = true;
            if (done) reset();
            canvas.surfaceProps.onPointerDownCapture(event);
          }}
          onWheelCapture={() => {
            if (working || progress.pending) steered.current = true;
            if (done) reset();
          }}
          onDragOver={(e) => {
            if (
              !interactive ||
              (!e.dataTransfer.types.includes("Files") &&
                !e.dataTransfer.types.includes("application/x-studio-item"))
            )
              return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            const item = draggedItem(e.dataTransfer.types);
            const dest = dropAt(
              item
                ? accepts(item.kind)
                : e.dataTransfer.types.includes("Files")
                  ? "shots"
                  : undefined,
              canvas.toWorld(point(e)),
            );
            setExternal((last) =>
              last?.index === dest?.index &&
              last?.kind === dest?.kind &&
              last?.seconds === dest?.seconds &&
              last?.destination === dest?.destination &&
              (last?.pickup && "entry" in last.pickup
                ? last.pickup.entry
                : undefined) === item?.key
                ? last
                : dest && item
                  ? { ...dest, pickup: { entry: item.key } }
                  : dest,
            );
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null))
              setExternal(undefined);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setExternal(undefined);
            if (e.dataTransfer.files.length) {
              void addImages(
                Array.from(e.dataTransfer.files),
                canvas.toWorld(point(e)),
              );
              return;
            }
            addItem(
              e.dataTransfer.getData("application/x-studio-item"),
              canvas.toWorld(point(e)),
            );
          }}
        >
          <Field
            selection={moving ? "" : canvas.picked.join(" ")}
            layout={shown}
            theme={tune.surface.radius + tune.surface.paper}
            camera={canvas.camera}
            working={working ? activeIds : []}
            arrival={log.arrival}
            strand={strandTip}
            links={tune.surface.dotLinks ? dotLinks() : undefined}
          />
          <div className="board-scene">
            {board.workspace &&
              !entries.some((e) => e.groupId === current) &&
              !board.assets?.length && (
                <button
                  className="empty-start"
                  onClick={() => create({ kind: "asset" })}
                >
                  <Plus />
                  New composition
                </button>
              )}
            <Board
              key={current}
              board={audition ?? board}
              retake={idle && !demo ? recordLine : undefined}
              compositionDetail={tune.compositionDetail(zoom)}
              expanded={source?.id}
              opened={workspace.opened}
              focusFilm={focusFilm}
              detail={inline?.id}
              folding={inline?.closing}
              rects={rects}
              tracks={{
                reveal,
                timeline: tune.surface.timeline,
                select: (id, shift) =>
                  shift
                    ? canvas.togglePick(id)
                    : canvas.boardProps.canvas.pick(id),
                reorder: (ids, drop) => moveCards(ids, drop),
                across:
                  workspace.opened.length > 1
                    ? {
                        hit: otherTimeline,
                        highlight: (strip, landing) =>
                          setExternal(
                            landing && { ...landing, pickup: { strip } },
                          ),
                        copy: (strip, landing) =>
                          commitDrop(landing, { strip }),
                      }
                    : undefined,
                remove: (id) => moveCards([id]),
                add: addTo,
                notice,
                drop: target,
              }}
              details={(id) => {
                if (!finishEditing()) return;
                player.stop();
                inspectId(id);
              }}
              resolve={resolve}
              companion={membership?.read?.id}
              inspect={activate}
              change={replace}
              select={select}
              player={player}
              focus={focus}
              canvas={{ ...canvas.boardProps.canvas, layout: displayed }}
              changed={changed}
            >
              {inline && (
                <InlineCard
                  key={inline.id}
                  open={inline}
                  from={inline.from}
                  face={rects[inline.id]}
                  at={canvas.boardProps.canvas.layout[inline.id]}
                  closing={!!inline.closing}
                  onFold={() => inspectId("")}
                >
                  {controls}
                </InlineCard>
              )}
            </Board>
          </div>
          {!target?.insertion && canvas.overlay}
          {boardPlaying && (
            <div
              className="progress"
              style={{
                width: (100 * player.elapsed) / sequence.duration + "%",
              }}
            />
          )}
        </section>
        {historyOpen && (
          <History
            log={log}
            pending={progress.pending}
            cancel={working && !drain ? reset : undefined}
            checking={done ? receipt?.outcome?.entry : undefined}
            settling={settling?.work}
            keep={accept}
            close={() => showHistory(false)}
            planning={planning}
            recording={recording}
            disabled={!idle && !planning && !done}
            canUndo={workspace.canRevert}
            onUndo={(key) => {
              const previous = workspace.revert(key);
              if (previous && done) reset();
              restore(previous);
            }}
            onPick={pickHistory}
          />
        )}
      </div>
      {creator && (
        <CreateCard
          renameWorkspace={!!creator.id && creator.kind === "asset"}
          kind={creator.kind}
          initial={formInitial}
          locked={access !== "open"}
          close={() => setCreator(undefined)}
          save={createItem}
        />
      )}
      <Handwriting
        ref={writing}
        visible={
          planning ||
          working ||
          ((done || review) &&
            !receipt?.work &&
            (receipt?.request.length ?? 0) <= 135)
        }
        filed={
          working &&
          (!!progress.pending?.work ||
            (currentDirection?.text?.length ?? 0) > 135)
        }
        pen={pen}
        strandTip={strandTip}
        active={planning && !selected}
        onSubmit={() => void send()}
        onChange={setTyped}
      />
      <Strand
        arrival={log.arrival}
        executing={!!progress.pending || !!settling}
        retained={retained}
        taskTargets={
          retake
            ? [retake.line.id]
            : done && saved.current?.transaction
              ? (settling?.targets ?? changed)
              : working
                ? progress.pending?.targets
                : undefined
        }
        boundary={boundary}
        pen={pen}
        drawer={drawer}
        writtenPick={held}
        pointing={demo || (planning && !anchored)}
        pointerPaused={canvas.busy || inModal || review}
        sidebar={library || historyOpen}
        history={historyOpen}
        phase={demo ? "plan" : settling ? "working" : phase}
        tune={tune}
        cursor={cursor}
        shift={shift}
        arranging={canvas.busy}
        marks={marks}
        live={live}
        pointer={demo ? hand : pointer}
        strandTip={strandTip}
        areas={areas}
        level={takeLevel ?? mic.level}
        reply={recording ? mic.replyLevel : player.replyLevel}
        speaking={recording ? mic.speaking : player.speaking}
      />
      {!idle && (
        <div
          role="region"
          ref={canvas.paper}
          aria-label="String plan"
          tabIndex={-1}
          className={"paper " + phase + (planning ? " annotating" : "")}
          data-tool={planning ? tool : undefined}
          onPointerDown={(e) => {
            if (done) {
              reset();
              return;
            }
            if (
              review &&
              match &&
              hit(point(e), areas.current, 12) === match.to
            ) {
              retarget.current = {
                index: marks.indexOf(match),
                origin: point(e),
                dragged: false,
              };
              e.currentTarget.setPointerCapture(e.pointerId);
              return;
            }
            if (review) {
              pullBack(false);
              begin(point(e));
              e.currentTarget.setPointerCapture(e.pointerId);
              return;
            }
            if (!planning || e.button !== 0) return;
            if (drafting) e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            begin(point(e), e.shiftKey);
          }}
          onPointerMove={(e) =>
            retarget.current ? correct(point(e)) : move(point(e))
          }
          onPointerUp={(e) => {
            if (retarget.current) {
              correct(point(e));
              retarget.current = null;
            } else finish(point(e), e.shiftKey);
          }}
          onPointerCancel={() => {
            retarget.current = null;
            live.current = null;
            setFocus("");
          }}
        />
      )}
      {!inline && controls}
      <div
        className="zoom floating"
        onPointerDown={(event) => {
          // A click on the camera controls should leave typing and Enter
          // with the current instruction. Tab still reaches the buttons.
          if (!idle) event.preventDefault();
        }}
      >
        <button
          aria-label="Zoom out"
          disabled={zoom <= 0.15}
          onClick={() => canvas.zoomBy(1 / 1.15)}
        >
          <Minus />
        </button>
        <button
          title={idle ? "Fit board (F)" : "Fit board"}
          onClick={canvas.fit}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          aria-label="Zoom in"
          disabled={zoom >= 4}
          onClick={() => canvas.zoomBy(1.15)}
        >
          <Plus />
        </button>
      </div>
      <button
        className="help icon floating"
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts (?)"
        aria-haspopup="dialog"
        aria-keyshortcuts="?"
        onClick={() => select(selected === "help" ? "" : "help")}
      >
        <CircleHelp />
      </button>
      <ToolShelf
        onPick={pickHistory}
        reference={log.reference}
        avoid={
          retake?.line.id ??
          (review && match?.kind === "link" ? match.to : undefined)
        }
        phase={phase}
        state={dockState()}
        written={writtenReply}
      >
        {retake ? (
          <RetakeShelf
            line={retake.line}
            immediate={retake.immediate}
            board={board}
            player={player}
            meter={setTakeLevel}
            preview={setAudition}
            close={reset}
            keep={keepRetake}
          />
        ) : idle ? (
          <div className="tool-row home-tools">
            {progress.head?.outcome?.transaction &&
              progress.head.outcome.transaction ===
                workspace.lastTransaction.current &&
              !selected &&
              !inline &&
              !inModal && (
                <div className="brief-reply" role="status">
                  <TurnSummary
                    item={progress.head}
                    leaving={progress.leaving}
                  />
                </div>
              )}
            <button
              title="Undo"
              aria-label="Undo"
              onClick={undo}
              disabled={!canUndo}
            >
              <Undo />
            </button>
            <button
              title="Redo"
              aria-label="Redo"
              onClick={redo}
              disabled={!canRedo}
            >
              <Redo />
            </button>
            {demo ? (
              <button
                className="end-demo"
                title="End string demo (Esc)"
                aria-label="End string demo"
                onClick={endStringDemo}
              >
                <MicOff /> String demo <X />
              </button>
            ) : (
              <>
                <button
                  className="pull"
                  aria-label="Pull string"
                  aria-keyshortcuts={keys.pull}
                  title="Listen and draw (/) · Hold / to talk and send on release"
                  onPointerDown={(e) => {
                    if (e.button === 0) {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      drag.current = point(e);
                    }
                  }}
                  onPointerMove={(e) => {
                    if (!drag.current) return;
                    const p = point(e);
                    if (idle && distance(drag.current, p) > 6) start(p, true);
                  }}
                  onPointerUp={() => {
                    if (!drag.current) return;
                    drag.current = null;
                    if (idle) start();
                  }}
                  onClick={(e) => {
                    if (!e.detail) start();
                  }}
                >
                  <span className="ball" aria-hidden />
                  <kbd>/</kbd>
                </button>
                <button
                  title="Start a call with spoken replies"
                  onClick={toggleCall}
                  aria-label="Start call"
                >
                  <Phone />
                </button>
              </>
            )}
            <AddMenu
              workspace={workspace}
              idle={idle}
              show={selected === "add"}
              toggle={() => select(selected === "add" ? "" : "add")}
              create={create}
              section={addSection}
              graphic={createGraphic}
              photo={() => {
                select("");
                imagePicker.current?.click();
              }}
            />
            {idle && canvas.picked.length === 1 && (
              <>
                <i className="divider" />
                <button
                  className="inspect"
                  aria-label={
                    chosen
                      ? workspace.opened.includes(chosen.id)
                        ? "Collapse"
                        : "Expand"
                      : inline?.id === one
                        ? "Collapse"
                        : "Inspect"
                  }
                  title={
                    chosen
                      ? "Toggle composition (" + inspectKey + ")"
                      : inline?.id === one
                        ? "Apply and collapse (" + inspectKey + ")"
                        : "Inspect (" + inspectKey + ")"
                  }
                  onClick={() => openCard(canvas.picked[0])}
                  aria-keyshortcuts={inspectKeys}
                >
                  <Sliders />
                  <span>
                    {chosen
                      ? workspace.opened.includes(chosen.id)
                        ? "Collapse"
                        : "Expand"
                      : inline?.id === one
                        ? "Collapse"
                        : "Inspect"}
                  </span>
                  <kbd>{inspectKey}</kbd>
                </button>
              </>
            )}
            {!demo && one && one.startsWith("line") && (
              <button
                className="retake-action"
                title="Perform this line in its current voice"
                onClick={() => recordLine(one)}
              >
                <Mic /> <span>Retake</span>
              </button>
            )}
            {idle &&
              chosen &&
              chosen.count > 0 &&
              chosen.cover >= 0 &&
              versionChoices(board, chosen).length > 0 && (
                <button
                  className="make-version"
                  onClick={createVersion}
                  title="Make a linked version"
                >
                  <Crop />
                  <span>Version</span>
                </button>
              )}
            {idle && one && membership && (
              <button
                className="membership"
                aria-label={membership.action}
                aria-description={membership.detail}
                title={membership.detail}
                onClick={() => {
                  const { next } = membership;
                  const hint = !member && voiceHint(next.board, [one]);
                  if (hint) return notice(hint);
                  if (!save(next)) return;
                  if (membership.original) canvas.restoreSelection([]);
                  else if (member) requestAnimationFrame(canvas.fit);
                }}
              >
                {member ? <CircleMinus /> : <CirclePlus />}
                <span>{membership.action}</span>
              </button>
            )}
            {idle &&
              one &&
              !member &&
              !!source?.count &&
              /^(shot|cut)\d+$/.test(one) && (
                <button
                  className="overlay-action"
                  aria-label="Overlay"
                  title={
                    "Overlay on " + source.name + ". Keep the timing and sound."
                  }
                  onClick={() => {
                    try {
                      const change = author(
                        pages,
                        current,
                        {
                          type: "overlay",
                          destination: source.id,
                          layers: [{ source: one }],
                        },
                        entries,
                      );
                      if (
                        save(change.page, change.child) &&
                        change.assembly?.layers
                      )
                        canvas.restoreSelection(change.assembly.layers);
                    } catch (e) {
                      notice(
                        e instanceof Error
                          ? e.message
                          : "Couldn’t add this layer.",
                      );
                    }
                  }}
                >
                  <Layers />
                  <span>Overlay</span>
                </button>
              )}
          </div>
        ) : planning ? (
          <div
            className="plan-tools"
            onMouseDown={(e) => {
              if (
                (e.target as Element).closest("button") &&
                !(e.target as Element).closest(".popover")
              ) {
                // Pointer use should leave Enter with the plan. Tab still
                // lets a keyboard user activate each individual tool.
                if (!editingWords) e.preventDefault();
              }
            }}
          >
            <div
              className="hint conversation"
              aria-live="polite"
              data-marks={marks.length}
              data-targets={targets.join(" ")}
            >
              {call && (
                <CallOrb level={mic.replyLevel} speaking={mic.speaking} />
              )}
              <div className="utterance">
                {access === "locked" && (
                  <button className="unlock" onClick={() => select("access")}>
                    <LockKeyhole />
                    Unlock live tools
                  </button>
                )}
                {access !== "locked" && (
                  <CaptionText
                    className={"user-words" + (words ? "" : " waiting")}
                    highlight={transcript || undefined}
                    edit={editWords}
                  >
                    {words ||
                      (finishing
                        ? "Finishing your instruction…"
                        : mic.busy
                          ? "Connecting microphone…"
                          : recording
                            ? mic.delayed
                              ? "Listening · Captions are catching up"
                              : call
                                ? "In a call · Replies are spoken"
                                : "Listening · Point, draw or type"
                            : drafting &&
                                focus &&
                                !activeIds.includes(focus) &&
                                !held?.through.includes(focus)
                              ? "Click to add “" +
                                (strips.get(focus)?.name ??
                                  describe(board, focus)) +
                                "”"
                              : typed
                                ? "Enter to send · Shift Enter for a new line"
                                : log.reference || ingredient
                                  ? "Type or speak about this reference"
                                  : targets.length
                                    ? "Type or speak about your selection"
                                    : "Point, draw or type · Mic off")}
                  </CaptionText>
                )}
                {mic.answer && call && (
                  <div className="live-reply">
                    <CaptionText>{mic.answer}</CaptionText>
                  </div>
                )}
                {recording && mic.offline && (
                  <div className="voice-fallback">
                    Spoken replies unavailable · Still listening
                  </div>
                )}
              </div>
              <button
                className="cancel"
                title="Cancel (Esc)"
                aria-label="Cancel"
                onClick={reset}
              >
                <X />
              </button>
            </div>
            {ingredient && (
              <div className="ingredient-chip">
                <span>{ingredient.name}</span>
                <button
                  onClick={() => setLibraryKey(undefined)}
                  aria-label="Remove asset reference"
                >
                  <X />
                </button>
              </div>
            )}
            {!historyOpen && <HistoryReference log={log} />}
            {((recording && !drafting && !finishing) ||
              progress.head ||
              echo) && (
              <VoiceProgress
                pending={directions.length}
                caption={currentDirection?.caption}
                item={followup}
                recalled={!!echo && !progress.head}
                added={addedWork(recalled)}
                dismiss={() => {
                  setEcho(undefined);
                  progress.dismiss();
                }}
                leaving={progress.leaving}
                listening={recording && !drafting && !finishing}
                finish={() => void send()}
                openLog={() => showHistory(true)}
              />
            )}
            <div className="tool-row">
              <DrawingTools
                tool={tool}
                choose={(key) => {
                  setTool(key);
                  select("");
                  if (drafting && writingStart.current)
                    writing.current?.begin(writingStart.current.at);
                }}
              />
              <button
                onClick={undoMark}
                disabled={!marks.length}
                title="Undo mark"
                aria-label="Undo mark"
              >
                <Undo />
              </button>
              <i className="divider" />
              <button
                className={recording ? "voice recording" : "voice"}
                aria-pressed={recording}
                disabled={finishing || tune.stringDemo}
                aria-label={
                  recording ? "Mute microphone" : "Turn on microphone"
                }
                title={recording ? "Mute microphone" : "Turn on microphone"}
                onClick={toggleVoice}
              >
                {mic.busy ? (
                  <Spinner className="spinner" />
                ) : recording ? (
                  <Mic />
                ) : (
                  <MicOff />
                )}
              </button>
              <button
                className="call-button"
                disabled={tune.stringDemo}
                aria-pressed={call}
                aria-label={call ? "End call" : "Start call"}
                title={
                  call
                    ? "End call and stop microphone"
                    : "Start a call with spoken replies"
                }
                onClick={toggleCall}
              >
                {call ? <PhoneOff /> : <Phone />}
              </button>
              {call && (
                <div className="setting-trigger">
                  <button
                    aria-expanded={selected === "call"}
                    title="Reply voice and pace"
                    aria-label="Voice settings"
                    onClick={() => select(selected === "call" ? "" : "call")}
                  >
                    <Sliders />
                  </button>
                  {selected === "call" && (
                    <CallSettings
                      voice={voice}
                      select={setVoice}
                      pace={pace}
                      setPace={setPace}
                    />
                  )}
                </div>
              )}
              <button
                className="send"
                aria-label="Send"
                title={
                  recording
                    ? "Send and keep listening (Enter)"
                    : "Send (Enter or /)"
                }
                aria-keyshortcuts={recording ? "Enter" : "Enter /"}
                disabled={finishing}
                onClick={() => void send(true)}
              >
                <ArrowUp />
              </button>
            </div>
          </div>
        ) : working || catchingUp ? (
          <div className="working-tools" role="status">
            {progress.head ? (
              <DirectionCards
                key={progress.head.id}
                item={progress.head}
                leaving={progress.leaving}
                queued={directions.length - 1}
                onLog={() => showHistory(true)}
                controls={
                  catchingUp ? (
                    <button className="latest-reply" onClick={progress.clear}>
                      Latest reply
                    </button>
                  ) : !drain ? (
                    <button
                      onClick={reset}
                      title="Cancel (Esc)"
                      aria-label="Cancel"
                    >
                      <X />
                      Cancel
                    </button>
                  ) : (
                    <span className="working-hint">Finishing…</span>
                  )
                }
              />
            ) : (
              <>
                <Spinner className="spinner" />
                <span>{label}</span>
                {!drain && (
                  <button
                    onClick={reset}
                    title="Cancel (Esc)"
                    aria-label="Cancel"
                  >
                    <X />
                  </button>
                )}
              </>
            )}
          </div>
        ) : (
          <Receipt
            phase={review ? "review" : "done"}
            summary={receipt}
            locate={
              subject && parked === subject.key && subject.ids.length
                ? () => park(undefined)
                : undefined
            }
            settling={settling?.work}
            added={addedWork(
              log.entries.findLast((e) => e.id === receipt?.outcome?.entry),
            )}
            reply={label}
            typed={writtenReply}
            canRevert={!!saved.current?.transaction}
            hasProposal={!!tentative}
            repair={
              review && match?.to
                ? "Drag from " + describe(board, match.to) + " to correct."
                : undefined
            }
            back={reset}
            keep={accept}
            correct={() => pullBack()}
            revert={revertResult}
            redraw={() => pullBack(false)}
            again={() => start(undefined, true, true, call)}
            openLog={() => showHistory(true)}
          >
            {call && (
              <button
                className="end-call"
                aria-label="End call"
                title="End call"
                onClick={toggleCall}
              >
                <CallOrb level={player.replyLevel} speaking={player.speaking} />
                <PhoneOff />
              </button>
            )}
          </Receipt>
        )}
      </ToolShelf>
      {error && (
        <div className="toast" role="status">
          {error}
        </div>
      )}
      {selected === "help" && <KeyboardGuide close={() => select("")} />}
      {selected === "access" && (
        <form
          className="popover access"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await unlock(code);
            } catch (e) {
              return notice((e as Error).message);
            }
            setCode("");
            select("");
          }}
        >
          <div className="pop-head">Live agent & voice{close}</div>
          <input
            type="password"
            autoFocus
            placeholder="Private demo code"
            aria-label="Private demo code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button className="dark">Unlock</button>
        </form>
      )}
    </main>
  );
}
// A refresh opens the demo again. Keep a way back to the last edited
// workspace, without overwriting the original project's separate save.
const root = createRoot(document.getElementById("root")!);
let revision = 0;
async function switchTo(action: WorkspaceAction): Promise<string | undefined> {
  const stamp = ++revision;
  const citrus = action === "citrus";
  const key = citrus ? storageKey : recent;
  const saved = action === "resume" || citrus ? savedWorkspace(key) : undefined;
  if (!saved && action === "resume")
    return "There’s no saved edit in this browser yet.";
  const pages =
    saved ??
    (citrus
      ? starter()
      : action === "blank"
        ? { home: emptyPage("Workspace", "", true) }
        : workingDay());
  const [photosOK, takesOK] = saved
    ? await Promise.all([
        loadPhotos(pages).catch(() => false),
        loadPerformances(pages).catch(() => false),
      ])
    : [true, true];
  if (stamp !== revision) return;
  const url = new URL(location.href);
  if (citrus) url.searchParams.set("workspace", "sola");
  else url.searchParams.delete("workspace");
  if (url.href !== location.href) history.replaceState(history.state, "", url);
  const warning = !takesOK
    ? "Some retakes are missing from this browser. Open the line to switch back to its original read."
    : !photosOK
      ? "Some imported photos are missing from this browser."
      : action === "blank"
        ? "Blank workspace. Refresh to return to Alder."
        : undefined;
  root.render(
    <>
      <Studio
        key={stamp}
        session={{ pages, key, warning }}
        switchTo={switchTo}
      />
      <TuningRoot key={"tune" + stamp} />
    </>,
  );
}
void switchTo(
  new URL(location.href).searchParams.get("workspace") === "sola"
    ? "citrus"
    : "example",
);
