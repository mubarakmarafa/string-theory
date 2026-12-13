import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUp,
  Check,
  Crop,
  CirclePlus,
  CircleMinus,
  CircleHelp,
  Clapperboard,
  LockKeyhole,
  LoaderCircle,
  Mic,
  Minus,
  Pencil,
  Play,
  Plus,
  Redo2,
  Square,
  SlidersHorizontal,
  Undo2,
  X,
} from "lucide-react";
import "@fontsource-variable/inter";
import {
  marqueeBox,
  marqueeSelection,
  useCanvas,
  type Layout,
} from "./useCanvas";
import { campaign } from "./campaign";
import {
  TuningRoot,
  tuningStyle,
  useTuning,
  type WorkspaceAction,
} from "./Tuning";
import { KeyboardGuide } from "./KeyboardGuide";
import { Inspector } from "./Inspector";
import { Board } from "./Board";
import { Field } from "./Field";
import { Strand } from "./Strand";
import { usePlayer, useSpeech, request } from "./audio";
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
import { CreateCard, Library, useDrawers } from "./Library";
import {
  History,
  HistoryButton,
  HistoryReference,
  useHistory,
  historyPick,
  type HistoryPick,
  type HistoryCapture,
} from "./History";
import { AddMenu, Location, type Creator } from "./WorkspaceBar";
import { outputContext } from "./outputContext";
import { useStringKey } from "./useStringKey";
import { Handwriting, type HandwritingHandle } from "./Handwriting";
import { useWritingKeys } from "./useWritingKeys";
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
  positions,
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
import "./workspace.css";
import "./surface.css";
import "./aperture.css";

const point = (e: { clientX: number; clientY: number }) => ({
  x: e.clientX,
  y: e.clientY,
});

type Playhead = { id: string; seconds: number; speaking?: boolean };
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
function boxes() {
  const stack = (el: HTMLElement) =>
    Number(el.closest<HTMLElement>(".tile")?.style.zIndex || 0);
  return new Map(
    Array.from(document.querySelectorAll<HTMLElement>("[data-id]"))
      .reverse()
      .sort((a, b) => stack(b) - stack(a))
      .map((el) => [el.dataset.id!, el.getBoundingClientRect()]),
  );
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
  const parent = workspace.path.at(-2);
  const siblings = parent
    ? pages[parent].board.assets?.filter((a) => a.ref === current)
    : undefined;
  const source = siblings?.find((a) => !a.frame) ?? siblings?.[0];
  const layout = useMemo(() => positions(page), [page]);
  const sequence = useMemo(() => program(board), [board]);
  const {
    library,
    history: historyOpen,
    showLibrary,
    showHistory,
  } = useDrawers();
  const log = useHistory(current, board);
  const [creator, setCreator] = useState<Creator>();
  const [external, setExternal] = useState<Drop>();
  const [annotating, setAnnotating] = useState(false);
  const [released, setReleased] = useState(false);
  const [marquee, setMarquee] = useState<ReturnType<typeof marqueeBox>>();
  const voiceSelection = useRef<number | undefined>(undefined);
  const playhead = useRef<Playhead | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>("idle"),
    [marks, setMarks] = useState<Mark[]>([]),
    [said, setSaid] = useState<Speech[]>([]);
  const [inspecting, inspectId] = useState("");
  const [editingWords, setEditingWords] = useState(false);
  const [typed, setTyped] = useState("");
  const [writtenReply, setWrittenReply] = useState(false);
  const writing = useRef<HandwritingHandle>(null);
  const pen = useRef<Point | null>(null);
  const writingStart = useRef<{
    at: Point;
    time: number;
    pointed?: string;
  } | null>(null);
  const letters = useWritingKeys();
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
  const shift = useRef(false);
  useEffect(() => {
    let last: Point | null = null,
      frame = 0;
    const locate = (el: Element | null) => {
      cursor.current =
        el?.closest(".surface,.paper") && !el.closest(".popover") ? last : null;
    };
    const trace = (event: PointerEvent) => {
      last = point(event);
      locate(event.target as Element);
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
      cursor.current = null;
      shift.current = false;
      setFocus("");
    };
    window.addEventListener("pointermove", trace, true);
    window.addEventListener("pointerover", trace, true);
    window.addEventListener("keydown", modifier, true);
    window.addEventListener("keyup", modifier, true);
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("blur", leave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", trace, true);
      window.removeEventListener("pointerover", trace, true);
      window.removeEventListener("keydown", modifier, true);
      window.removeEventListener("keyup", modifier, true);
      document.documentElement.removeEventListener("pointerleave", leave);
      window.removeEventListener("blur", leave);
    };
  }, []);
  const [tentative, setTentative] = useState<{
    board: Scene;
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
    reference?: HistoryPick;
    written?: { at: Point; text: string; note?: number };
  } | null>(null);
  const planning = phase === "plan",
    working = phase === "working",
    review = phase === "review",
    done = phase === "done",
    idle = phase === "idle";
  const [answer, setAnswer] = useState("");
  // Only one board layer can receive focus. Hand the keyboard back to
  // the board when the plan ends, without re-selecting a dismissed card.
  const wasIdle = useRef(idle);
  useLayoutEffect(() => {
    if (wasIdle.current === idle) return;
    wasIdle.current = idle;
    if (idle && document.activeElement !== document.body) return;
    document
      .querySelector<HTMLElement>(idle ? ".surface" : ".paper")
      ?.focus({ preventScroll: true });
  }, [idle]);
  useEffect(() => {
    if (!answer) return;
    const timer = window.setTimeout(() => setAnswer(""), 7500);
    return () => clearTimeout(timer);
  }, [answer]);
  function notice(message: string) {
    setError(message);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setError(""), 4700);
    if (message.includes("demo code")) select("access");
  }
  const player = usePlayer(board, notice, resolve);
  useLayoutEffect(() => {
    if (!library && player.preview.startsWith("library:")) player.finishClip();
  }, [library, player.preview]);
  const canvas = useCanvas({
    layout,
    page: current,
    sidebar: library || historyOpen,
    commit: (next, ids, at) => {
      const destination = findDrop(board, commonKind(ids), at);
      const result = place(page, ids, destination, next);
      const hint = destination && voiceHint(result.board, ids);
      if (hint) return notice(hint);
      save(result);
      if (
        ids.some(
          (id) => !!sectionOf(board, id) !== !!sectionOf(result.board, id),
        )
      )
        requestAnimationFrame(canvas.fit);
    },
    moveSection: (kind, delta) => save(moveSection(page, kind, delta)),
    enabled: idle,
    select,
    onSpaceTap: () => {
      if (selected) return;
      const id = cardTarget();
      // The hand cursor stays up until this event has finished.
      if (id) openCard(id, "inspect");
    },
  });
  const { zoom } = canvas.camera;
  const hasSelection = canvas.picked.length > 0;
  const one = canvas.picked.length === 1 ? canvas.picked[0] : undefined;
  const chosen = board.assets?.find((a) => a.id === one);
  const member = one && sectionOf(board, one);
  // Preview the same membership change that the dock will commit. A shared
  // read, or one set aside separately, stays where the editor put it.
  const membership = useMemo(() => {
    if (!one || board.workspace || !accepts(one)) return;
    const next = enroll(page, [one], !member);
    const read = board.lines.find(
      (l) =>
        l.id !== one &&
        !!sectionOf(board, l.id) !== !!sectionOf(next.board, l.id),
    );
    return { next, read };
  }, [page, one, member]);
  function commonKind(ids: string[]) {
    const kind = accepts(ids[0]);
    return ids.every((id) => accepts(id) === kind) ? kind : undefined;
  }
  const moving = canvas.moving;
  const target = moving
    ? findDrop(board, commonKind(moving.ids), moving.at)
    : external;
  // Keep hit testing on the original sections. Recompute the proposed
  // order only at a slot boundary, never for each pixel of pointer travel.
  const proposed = useMemo(() => {
    if (!target || !moving || !track(board, target.kind)?.items.length) return;
    const next = place(page, moving.ids, target);
    const index = track(next.board, target.kind)!.items.indexOf(moving.ids[0]);
    if (index < 0) return;
    return {
      board: next.board,
      layout: positions(next),
      drop: { ...target, index, reserved: moving.ids.length },
    };
  }, [page, target?.kind, target?.index, moving?.ids.join(" ")]);
  const shifted =
    canvas.section &&
    moveSection(page, canvas.section.section, canvas.section.delta, true);
  const inModal = !!(inspecting || creator || selected === "help");
  function leave() {
    player.stop();
    reset();
    saved.current = null;
    lastTurn.current = undefined;
    setError("");
    canvas.clearSelection();
  }
  function enter(ref: string, id: string) {
    leave();
    workspace.enter(ref, id);
  }
  function back(index?: number) {
    leave();
    workspace.back(index);
  }
  function create(form: Creator) {
    player.stop();
    select("");
    setCreator(form);
  }
  function openLibrary() {
    select("");
    showLibrary(true);
  }
  function createVersion() {
    if (!chosen) return;
    player.stop();
    select("");
    try {
      const format = versionChoices(board, chosen)[0];
      if (!format) return notice("All formats are on this board.");
      const next = versions(pages, current, chosen.id, [format]);
      setNewCard(next);
      inspectId(next.created!);
    } catch (error) {
      notice((error as Error).message);
    }
  }
  function createGraphic() {
    player.stop();
    select("");
    try {
      const next = addGraphic(page, canvas.picked);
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
  const staged = useRef<{ board: string; focus?: string } | null>(null);
  useLayoutEffect(() => {
    const pending = staged.current;
    if (pending?.board !== current) return;
    staged.current = null;
    canvas.frameAdded();
    if (pending.focus)
      document
        .querySelector<HTMLElement>(`[data-id="${pending.focus}"]`)
        ?.focus({ preventScroll: true });
  }, [page]);
  function stage(change: Change) {
    if (!save(change.page, change.child)) return;
    if (change.hint) notice(change.hint);
    if (change.created) canvas.boardProps.canvas.pick(change.created);
    staged.current = {
      board: current,
      focus: creator?.kind === "asset" ? change.created : undefined,
    };
  }
  const imagePicker = useRef<HTMLInputElement>(null);
  const importing = useRef(false);
  const activeImport = useRef<{ page: Page; idle: boolean } | null>(null);
  useLayoutEffect(() => {
    activeImport.current = { page, idle };
    return () => {
      activeImport.current = null;
    };
  }, [page, idle]);
  async function addImages(files: File[], at?: Point) {
    if (!idle || !files.length || importing.current) return;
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
      stage(addPhotos(page, photos, at));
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
      save({
        ...page,
        description: text,
        board: { ...board, title: name || board.title },
      });
    } else {
      let action: Direction;
      let brief: HistoryCapture | undefined;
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
      stage(result);
      if (brief)
        log.record({
          ...brief,
          after: result.page.board,
          changed: result.changed,
          created: result.created,
          status: "applied",
        });
    }
    setCreator(undefined);
  }
  function addItem(key: string, at?: Point) {
    if (!idle) return;
    const item = entries.find((e) => e.key === key);
    if (!item) return;
    const kind = accepts(item.kind);
    const drop = findDrop(board, kind, at);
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
          drop,
        ),
      );
    } catch (e) {
      notice((e as Error).message);
    }
  }
  function resetBoard() {
    reset();
    log.clear();
    writing.current?.clearPage();
    canvas.clearSelection();
    const original =
      current === "a1"
        ? starter().a1
        : (campaign()[current] ?? emptyPage(board.title!, page.description));
    save({ ...original, board: { ...original.board, title: board.title } });
    requestAnimationFrame(canvas.fit);
  }
  const draggedKind = (types: readonly string[]) => {
    const key = types
      .find((t) => t.startsWith("application/x-studio-key-"))
      ?.slice("application/x-studio-key-".length);
    const kind = entries.find((e) => e.key === key)?.kind;
    return kind && accepts(kind);
  };
  const formInitial = creator?.id
    ? creator.kind === "asset"
      ? { name: board.title!, text: page.description }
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
  function activate(id: string) {
    if (idle && !canvas.busy && id) openCard(id, "open");
  }
  function openCard(id: string, action: "inspect" | "open") {
    player.stop();
    select("");
    canvas.boardProps.canvas.pick(id);
    const asset = board.assets?.find((a) => a.id === id);
    if (action === "open" && asset && !asset.frame) return enter(asset.ref, id);
    const note = board.notes?.find((n) => n.id === id);
    if (note) return create({ kind: note.kind, id });
    inspectId(id);
  }
  const extending = useRef(false);
  const markList = useRef(marks);
  markList.current = marks;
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
  function remeasure() {
    if (
      !saved.current &&
      !markList.current.length &&
      !live.current &&
      !planning
    )
      return;
    const before = areas.current;
    const after = boxes();
    areas.current = after;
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
    library,
    historyOpen,
    canvas.camera.x,
    canvas.camera.y,
    zoom,
    planning,
    canvas.boardProps.canvas.layout,
  ]);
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
  }, [!!moving, hasSelection]);
  useEffect(() => {
    window.addEventListener("resize", remeasure);
    return () => window.removeEventListener("resize", remeasure);
  }, [planning, hasSelection]);
  // The camera is fixed while a plan is open. Reuse one measured scene
  // across microphone packets, including when the pointer changes cards.
  const proposal = useRef<ReturnType<typeof readBoard> | undefined>(undefined);
  useLayoutEffect(() => {
    proposal.current = planning
      ? readBoard(board, {}, canvas.world())
      : undefined;
  }, [planning, board, layout]);
  const discuss = useMemo(
    () =>
      rememberScene(
        (
          view: typeof proposal.current,
          marks: Mark[],
          prior: Speech[],
          at?: Playhead,
          history?: typeof log.payload,
        ) =>
          dialogue(
            {
              ...view,
              previous: history ? undefined : lastTurn.current,
              history,
              frame: frameAt(board, at),
              gestures: marks.map(({ kind, from, to, through }) => ({
                kind,
                from,
                to,
                through,
              })),
              priorSpeech: prior.slice(-3).map((s) => s.text),
            },
            undefined,
          ),
      ),
    [board],
  );
  const mic = useSpeech(
    (s) => {
      speech.current = [...speech.current, s];
      setSaid(speech.current);
      // Enter can finish a live take and send within the same event.
      markList.current = markList.current.map((m) =>
        m.at === voiceSelection.current &&
        ["group", "point", "circle"].includes(m.kind)
          ? { ...m, voice: s.start, end: Math.max(m.end, s.end) }
          : m.at <= s.end && m.end >= s.start
            ? { ...m, voice: s.start }
            : m,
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
      ),
  );
  const stringKey = useStringKey(
    () => {
      letters.cancel();
      if (!planning || selected || inModal || mic.recording) return;
      return toggleVoice(true);
    },
    () => {
      if (!planning || inModal) return;
      if (letters.awaitingTap()) letters.queue(keys.pull, reset);
      else reset();
    },
  );
  const recordFocus = mic.focus;
  const anchored =
    !released &&
    ["group", "point", "circle"].includes(marks.at(-1)?.kind ?? "");
  useEffect(() => {
    if (!mic.recording || !focus || !planning || annotating || anchored) return;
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
  }, [mic.recording, focus, planning, annotating, anchored]);
  function showBoard(next: Scene) {
    if (player.preview && sameFootage(board, next, player.preview))
      player.stopReply();
    else player.stop();
  }
  function save(next: Page, child?: Change["child"]) {
    if (!workspace.change(next, child)) return false;
    showBoard(next.board);
    saved.current = null;
    lastTurn.current = undefined;
    setAnswer("");
    setChanged([]);
    return true;
  }
  function replace(next: Scene, offsets?: Layout) {
    save(applyEdit(page, next, offsets));
  }
  function undo() {
    restore(workspace.undo());
  }
  function redo() {
    restore(workspace.redo());
  }
  function restore(next?: Page) {
    if (!next) return;
    select("");
    showBoard(next.board);
    setChanged([]);
    saved.current = null;
    lastTurn.current = undefined;
    setAnswer("");
  }
  function reset() {
    stringKey.cancel();
    letters.cancel();
    writing.current?.cancel();
    writingStart.current = null;
    setWrittenReply(false);
    log.attach(undefined);
    active.current++;
    setAnswer("");
    mic.cancel();
    voiceSelection.current = undefined;
    playhead.current = undefined;
    setReleased(false);
    setAnnotating(false);
    setMarquee(undefined);
    setMarks([]);
    setSaid([]);
    setEditingWords(false);
    speech.current = [];
    setFocus("");
    setLabel("");
    setPhase("idle");
    setChanged([]);
    live.current = null;
    pointer.current = null;
    setTentative(undefined);
    select("");
  }
  function start(p?: Point, carry = true, usePlayback = false) {
    reset();
    let ids = carry ? canvas.picked : [];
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
      if (!ids.length) ids = [clip];
    } else {
      if (usePlayback && player.playing === "board" && !player.preparing) {
        const position = {
          id: "board",
          seconds: player.elapsed,
          speaking: player.reads.some(
            (r) =>
              !r.scope &&
              r.line &&
              r.start <= player.elapsed &&
              player.elapsed < r.end,
          ),
        };
        const frame = frameAt(board, position);
        if (
          frame &&
          (!ids.length || ids.includes(frame.cue ?? frame.picture))
        ) {
          playhead.current = position;
          if (!ids.length) ids = [frame.cue ?? frame.picture];
        }
      }
      player.stop();
    }
    setPhase("plan");
    areas.current = boxes();
    const selection = ids.length ? group(ids, areas.current) : undefined;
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
      const next = applyEdit(page, tentative.board, tentative.offsets);
      if (!workspace.change(next)) return;
      showBoard(next.board);
      if (lastTurn.current)
        lastTurn.current = { ...lastTurn.current, status: "applied" };
    }
    reset();
  }
  function pullBack(keep = true) {
    const last = saved.current;
    if (!last) return;
    if (last.before !== board) undo();
    // Reopen the original words in place. History keeps the earlier try.
    if (last.written?.note !== undefined)
      writing.current?.dismiss(last.written.note);
    start(undefined, false, keep && last.playhead?.id === player.preview);
    if (keep) {
      log.attach(last.reference);
      setMarks(last.marks);
      markList.current = last.marks;
      playhead.current = last.playhead;
      setSaid(last.said);
      speech.current = last.said;
      if (last.written) {
        const { at, text } = last.written;
        const version = active.current;
        requestAnimationFrame(() => {
          if (active.current === version) writeAt(text, at);
        });
      }
    }
    saved.current = null;
  }
  function pickHistory(pick: HistoryPick) {
    if (!idle && !planning) return;
    if (idle) start(cursor.current ?? undefined);
    log.attach(pick);
  }
  function takeReference(p: Point) {
    if (!planning || !historyOpen) return false;
    const excerpt = historyPick(document.elementFromPoint(p.x, p.y));
    if (!excerpt) return false;
    live.current = null;
    setMarquee(undefined);
    setFocus("");
    pickHistory(excerpt);
    return true;
  }
  function begin(p: Point, shift = false) {
    extending.current = shift;
    areas.current = boxes();
    const from = hit(p, areas.current);
    // A full plan can still release, replace or extend its last selection.
    if (
      marks.length >= slots - 1 &&
      (annotating ||
        !anchored ||
        (from && (!shift || marks.at(-1)?.kind === "circle")))
    )
      return notice("Send this plan or undo a mark first.");
    pointer.current = p;
    const at = Date.now();
    live.current = {
      from,
      at,
      end: at,
      points: [p],
      through: [],
      kind: !annotating && !from ? "marquee" : "stroke",
      voice: mic.recording ? at : undefined,
    };
  }
  function move(p: Point) {
    if (!planning) return;
    pointer.current = p;
    if (live.current?.kind === "marquee") {
      const first = live.current.points[0];
      if (distance(first, p) >= 4) setMarquee(marqueeBox(first, p));
      else setMarquee(undefined);
      setFocus("");
      return;
    }
    const id = hit(p, areas.current);
    setFocus(id ?? "");
    const path = live.current?.points;
    if (path && distance(path.at(-1)!, p) > 1.5) path.push(p);
  }
  function finish(p: Point, shift = false) {
    if (!live.current) return;
    if (takeReference(p)) return;
    const gesture = live.current;
    if (gesture.kind === "marquee") {
      live.current = null;
      setMarquee(undefined);
      const first = gesture.points[0];
      if (distance(first, p) < 4) {
        if (!anchored || extending.current || shift) return;
        // Release the current selection. Keep drawings, links and references
        // already attached to speech when moving on to the next instruction.
        const rest = marks.slice();
        while (rest.length) {
          const mark = rest.at(-1)!;
          if (
            !["point", "group"].includes(mark.kind) ||
            mark.voice !== undefined ||
            ((mic.recording || mic.busy) && mark.at === voiceSelection.current)
          )
            break;
          rest.pop();
        }
        pointer.current = p;
        setFocus("");
        setReleased(true);
        markList.current = rest;
        setMarks(rest);
        return;
      }
      const last = marks.at(-1);
      const replaceSelection =
        !released &&
        last &&
        last.voice === undefined &&
        ["group", "point"].includes(last.kind);
      const add = replaceSelection && (extending.current || shift);
      const ids = marqueeSelection(
        marqueeBox(first, p),
        areas.current,
        add ? last.through : [],
      );
      if (!ids.length) return;
      const rest = replaceSelection ? marks.slice(0, -1) : marks;
      if (rest.length >= slots - 1)
        return notice("Send this plan or undo a mark first.");
      setReleased(false);
      setMarks([
        ...rest,
        group(ids, areas.current, add ? last.at : gesture.at),
      ]);
      return;
    }
    move(p);
    const m = classify(gesture, areas.current, annotating);
    live.current = null;
    // Ink requires an explicit tool. A missed link must not leave a scribble.
    if (!annotating && m.kind !== "point" && m.kind !== "link") return;
    if (m.kind === "point" && !m.from) return;
    if (m.kind === "link") {
      // Keep the gesture's direction, even when only a few pointer events arrive.
      m.through = Array.from(new Set([m.from!, ...m.through, m.to!]));
    }
    if (marks.length >= slots - 1 && (m.kind !== "point" || !m.to))
      return notice("Send this plan or undo a mark first.");
    setReleased(false);
    if (extending.current && m.kind === "point" && m.to) {
      const id = m.to;
      // A dwell while reaching the next member must not take the place of
      // the selection. The voice transcript still has the timing of that visit.
      const prior = marks.filter((m) => m.kind !== "hover" || m.to !== id);
      const previous = prior.at(-1);
      const extend =
        !released &&
        previous &&
        ["point", "group", "hover"].includes(previous.kind);
      const ids = extend ? previous.through : [];
      const members = ids.includes(id)
        ? ids.filter((k) => k !== id)
        : [...ids, id];
      const rest = extend ? prior.slice(0, -1) : prior;
      setMarks(
        members.length
          ? [
              ...rest,
              group(members, areas.current, extend ? previous.at : m.at),
            ]
          : rest,
      );
      return;
    }
    setMarks((old) => [
      ...old.filter(
        (x) => !(x.kind === "hover" && (x.to === m.from || x.to === m.to)),
      ),
      m,
    ]);
  }
  function toggleVoice(held = false) {
    if (
      (!planning && !idle) ||
      mic.busy ||
      canvas.busy ||
      (live.current && !held)
    )
      return;
    if (access === "locked" || !access) {
      if (access === "locked") select("access");
      else notice("Waiting for the studio connection.");
      return;
    }
    if (idle) {
      // Carry the selected IDs, never whatever happens to be under the pointer.
      voiceSelection.current = start(undefined, true, true)?.at;
    } else if (!mic.recording) {
      const last = marks.at(-1);
      voiceSelection.current = anchored ? last?.at : undefined;
      if (!playhead.current) player.stop();
    }
    if (held) return mic.hold();
    void mic.toggle();
  }
  function toggleInk() {
    if ((!idle && !planning) || live.current || canvas.busy) return;
    if (idle) start(cursor.current ?? undefined);
    setAnnotating(!annotating);
  }
  function writeAt(first?: string, anchor?: Point) {
    const box = canvas.viewport();
    const at = anchor ??
      cursor.current ?? {
        x: box.left + box.width / 2 - 100,
        y: box.top + box.height / 2,
      };
    if (!writing.current?.value) {
      const pointed =
        cursor.current && !anchor && !markList.current.length && !log.reference
          ? hit(at, areas.current)
          : undefined;
      writingStart.current = { at, time: Date.now(), pointed };
      if (pointed) setFocus(pointed);
    }
    player.stopReply();
    writing.current?.begin(at, first);
  }

  async function send() {
    if (!planning || live.current || (mic.busy && !mic.pending.current)) return;
    if (access === "locked") return select("access");
    stringKey.cancel();
    letters.cancel();
    const token = ++active.current;
    const count = speech.current.length;
    if (mic.recording) await mic.toggle();
    else if (mic.busy) await mic.pending.current;
    if (
      active.current !== token ||
      ((mic.recording || mic.busy) && speech.current.length === count)
    )
      return;
    const text = writing.current?.value.trim() ?? "";
    const written = !!text;
    const first = writingStart.current;
    if (log.payload && !written && !speech.current.length)
      return notice("Type or say what you’d like to do with that moment.");
    if (!markList.current.length && !speech.current.length && !written)
      return notice("Point, type or speak before pressing Enter.");
    const start = first?.time ?? Date.now();
    const end = Date.now();
    // Pin the object under the first letter. A later deliberate selection
    // takes precedence over the place where the words were written.
    const target =
      written && !markList.current.length && !log.reference
        ? first?.pointed
        : undefined;
    const submitted: Mark[] =
      target && first
        ? [
            {
              kind: "hover",
              at: start,
              end,
              points: [first.at],
              from: target,
              to: target,
              through: [target],
            },
          ]
        : markList.current;
    const segments: Speech[] = written
      ? [
          ...speech.current,
          {
            text,
            start,
            end,
            focus: target ? [{ at: start, id: target, words: text }] : [],
          },
        ]
      : speech.current;
    if (target) setMarks(submitted);
    const turn: HistoryCapture = {
      board,
      marks: submitted,
      speech: segments,
      playhead: playhead.current,
      source: written ? "typed" : "board",
    };
    const plan = submitted.map((m) => ({
      ...m,
      points: sample(m.points, 32).map((p) => [
        Math.round(p.x),
        Math.round(p.y),
      ]),
      speech: segments
        .filter((s) => m.at <= s.end && m.end >= s.start)
        .map((s) => wordsAt(m, s)),
    }));
    setAnnotating(false);
    setPhase("working");
    setFocus("");
    setLabel("Reading your marks…");
    try {
      const res = await request("direct", {
        board,
        previous:
          segments.length && !log.payload ? lastTurn.current : undefined,
        history: log.payload,
        written: written || undefined,
        outputs: segments.length
          ? outputContext(
              board,
              resolve,
              submitted.flatMap((m) => m.through),
              siblings?.flatMap((a) => (a.frame ? [a.frame.format] : [])),
            )
          : undefined,
        catalog: segments.length
          ? catalog(
              entries,
              board.assets
                ?.filter((asset) =>
                  submitted.some(
                    (m) =>
                      m.through.includes(asset.id) ||
                      m.from === asset.id ||
                      m.to === asset.id,
                  ),
                )
                .map((a) => a.ref),
            )
          : undefined,
        playhead: playhead.current,
        world: canvas.world(),
        offsets: layout,
        layout: Object.fromEntries(
          [...boxes()].map(([id, r]) => [
            id,
            [r.x, r.y, r.width, r.height].map(Math.round),
          ]),
        ),
        marks: plan,
        speech: segments,
        canUndo: canUndo,
      });
      const result = await res.json();
      if (token !== active.current) return;
      let reply = result.report as string;
      const requestText = segments.map((s) => s.text).join(" ");
      const focus = submitted.flatMap((m) =>
        m.kind === "link" ? [m.from, m.to] : m.through,
      );
      let note: number | undefined;
      function report(
        status: HistoryCapture["status"],
        after?: Scene,
        changed?: string[],
        created?: string,
      ) {
        log.record({ ...turn, reply, status, after, changed, created });
        if (written) {
          note = writing.current?.commit();
          writing.current?.reply(reply);
          writingStart.current = null;
          setWrittenReply(true);
        }
        log.attach(undefined);
      }
      if (result.answer) {
        report("answered");
        reset();
        if (
          submitted.length === 1 &&
          ["group", "point"].includes(submitted[0].kind)
        )
          canvas.restoreSelection(submitted[0].through);
        lastTurn.current = exchange(requestText, reply, focus, "answered");
        if (!written) {
          setAnswer(reply);
          player.playText(reply.slice(0, 160)).catch(() => {});
        }
        return;
      }
      if (result.undo) {
        report("undone");
        undo();
        reset();
        if (!written) notice(reply);
        return;
      }
      if (
        result.authoring?.type === "versions" &&
        result.authoring.source === "current"
      ) {
        if (!parent || !source)
          throw Error("Select the asset in its parent board.");
        const change = versions(
          pages,
          parent,
          source.id,
          result.authoring.formats,
          result.authoring.frames,
        );
        if (!workspace.addVersions(change.page))
          throw Error("Try another format.");
        staged.current = { board: parent, focus: change.created };
        report("applied");
        back();
        notice(reply);
        if (!written) player.playText(reply.slice(0, 160)).catch(() => {});
        return;
      }
      if (result.authoring) {
        const change = author(pages, current, result.authoring, entries);
        if (!save(change.page, change.child)) throw Error("Try another asset.");
        if (change.hint) {
          reply = change.hint;
          result.review = true;
        }
        result.created = change.created;
        result.changed = change.changed;
        result.board = change.page.board;
        staged.current = { board: current };
      } else if (result.changed.length) {
        // A tentative pairing must not move the cards underneath the hand
        // correcting it. Reserve section layout and history for Keep.
        if (result.review && !result.created)
          setTentative({ board: result.board, offsets: result.offsets });
        else {
          replace(result.board, result.offsets);
          const rows = result.board.sections as Scene["sections"];
          if (
            result.created ||
            rows?.some(
              (row) =>
                row.items.length !== track(board, row.kind)?.items.length,
            )
          )
            staged.current = { board: current };
        }
      }
      const accepted =
        !result.review && submitted.length === 1 && submitted[0].kind === "link"
          ? [resolvedLink(submitted[0], board, result.board, areas.current)]
          : submitted;
      if (accepted !== submitted) setMarks(accepted);
      setChanged(result.changed);
      setLabel(reply);
      lastTurn.current = exchange(
        requestText,
        reply,
        result.changed.length ? result.changed : focus,
        result.review ? "clarifying" : "applied",
      );
      report(
        result.review ? "clarifying" : "applied",
        result.board,
        result.changed,
        result.created,
      );
      saved.current = {
        reference: log.reference,
        marks: accepted,
        said: speech.current,
        written: written && first ? { text, at: first.at, note } : undefined,
        label: reply,
        created: result.created,
        playhead: playhead.current,
        before: board,
      };
      setPhase(result.review ? "review" : "done");
      if (!written)
        player.playText(reply.slice(0, 160)).catch((e) => {
          if (e.name !== "AbortError") notice(e.message);
        });
    } catch (e) {
      if (token === active.current) {
        log.record({ ...turn, status: "failed" });
        setPhase("plan");
        setLabel("");
        notice((e as Error).message);
      }
    }
  }
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => {
      if (saved.current?.created)
        canvas.boardProps.canvas.pick(saved.current.created);
      setPhase("idle");
      setWrittenReply(false);
      setMarks([]);
      setChanged([]);
      setSaid([]);
      speech.current = [];
      setLabel("");
    }, 2000);
    return () => clearTimeout(t);
  }, [done]);
  useEffect(() => {
    request("status", {})
      .then((r) => r.json())
      .then((r) => setAccess(r.access))
      .catch(() => notice("Studio connection unavailable."));
  }, []);
  // Install the new key owner in the same commit as a phase change.
  // A fresh S can arrive on the first frame of the result.
  useLayoutEffect(() => {
    const editable =
      "input,textarea,select,[contenteditable],.dialkit-root,.popover";
    const canWrite = () =>
      planning &&
      !selected &&
      !annotating &&
      !live.current &&
      !mic.recording &&
      !mic.busy &&
      !canvas.busy &&
      !inModal;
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
      writeAt((letters.cancel()?.key ?? "") + text);
    }
    function key(e: KeyboardEvent) {
      if (inModal || e.defaultPrevented || e.repeat) return;
      const target = e.target as HTMLElement;
      if (
        e.key === "Dead" ||
        e.key === "Process" ||
        e.isComposing ||
        e.keyCode === 229
      ) {
        if (canWrite() && !target.closest(editable))
          writeAt(letters.cancel()?.key);
        return;
      }
      if (e.key === "Escape") {
        stringKey.cancel();
        letters.cancel();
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
        } else if (annotating) {
          live.current = null;
          setAnnotating(false);
          if (
            !marks.length &&
            !mic.recording &&
            !mic.busy &&
            !said.length &&
            !typed &&
            !log.reference
          )
            reset();
        } else if (review || done) pullBack();
        else if (!idle) reset();
        else if (canvas.busy) return;
        else if (player.playing || player.preview) {
          e.preventDefault();
          player.stop();
        } else if (!hasSelection && !canvas.busy) {
          if (historyOpen) showHistory(false);
          else if (library) showLibrary(false);
          else if (!board.workspace) back();
        }
        return;
      }
      if (target.closest(editable) || canvas.busy) return;
      const k = e.key.toLowerCase();
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey &&
        k === "i" &&
        idle
      ) {
        e.preventDefault();
        const id = cardTarget();
        if (id) openCard(id, "inspect");
        return;
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey &&
        k === "a" &&
        idle &&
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
        else if (done && !e.shiftKey) {
          undo();
          reset();
        } else if (idle) e.shiftKey ? redo() : undo();
        return;
      }
      if (e.metaKey || e.ctrlKey) return;
      if (canWrite() && [...e.key].length === 1) {
        const first = letters.cancel();
        if (!first && !typed && e.key === " " && target.closest("button,a"))
          return;
        e.preventDefault();
        if (
          !first &&
          !typed &&
          (e.key === keys.pull ||
            e.key === keys.voice ||
            e.key === keys.annotate)
        ) {
          if (e.key === keys.pull) {
            letters.queue(e.key);
            stringKey.down(true);
          } else
            letters.queue(
              e.key,
              e.key === keys.voice ? () => toggleVoice() : toggleInk,
            );
        } else {
          stringKey.cancel();
          writeAt(
            first
              ? first.key + e.key
              : e.key === " " && !typed
                ? undefined
                : e.key,
          );
        }
        return;
      }
      if (e.altKey) return;
      if (
        k === "enter" &&
        target.closest("button:not([data-id]),a,[role=button]:not([data-id])")
      )
        return;
      if (k === "enter" && idle && !selected) {
        const id = e.shiftKey ? target.dataset.id : cardTarget();
        if (!id && !target.dataset.id) return;
        e.preventDefault();
        if (id && e.shiftKey) canvas.togglePick(id);
        else if (id) activate(id);
        return;
      }
      if (k === keys.pull && !live.current && (idle || planning || done)) {
        e.preventDefault();
        if (!planning) {
          const target = start(cursor.current ?? undefined, true, true);
          if (cursor.current && !target)
            setFocus(hit(cursor.current, areas.current) ?? "");
        }
        stringKey.down(planning);
      } else if (k === keys.annotate) toggleInk();
      else if (k === keys.voice && review) {
        pullBack();
        void mic.toggle();
      } else if (k === keys.voice) toggleVoice();
      else if (k === "enter" && planning) {
        e.preventDefault();
        void send();
      } else if (k === "backspace" && planning) undoMark();
      else if (idle && hasSelection && (k === "backspace" || k === "delete")) {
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
      if (target.closest(".history")) {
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
    if (planning && !annotating && source && focus && focus !== source)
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
    if (idle) return answer ? "answer" : hasSelection ? "selected" : "rest";
    if (!planning) return phase;
    if (showVoice) return recording || mic.busy ? "listening" : "ready";
    if (annotating) return "drawing";
    if (typed) return "writing";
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
  return (
    <main
      className={[library && "library-open", historyOpen && "history-open"]
        .filter(Boolean)
        .join(" ")}
      style={tuningStyle(tune)}
      onDragEnd={() => setExternal(undefined)}
      onPlayCapture={player.preview ? player.stopReply : undefined}
      onPointerDown={(e) => {
        if (!(e.target as HTMLElement).closest("button,.popover,.script-card"))
          select("");
      }}
    >
      <header>
        <Location
          workspace={workspace}
          idle={idle}
          selected={selected}
          select={select}
          open={library}
          toggle={() => {
            select("");
            showLibrary(!library);
          }}
          back={back}
          edit={() => create({ kind: "asset", id: current })}
          restore={resetBoard}
        />
        <span className="spacer" />
        <HistoryButton
          open={historyOpen}
          toggle={() => {
            select("");
            showHistory(!historyOpen);
          }}
        />
        <button
          className="icon"
          aria-label="Undo"
          title="Undo"
          disabled={planning ? !marks.length : !idle || !canUndo}
          onClick={planning ? undoMark : undo}
        >
          <Undo2 />
        </button>
        <button
          className="icon"
          aria-label="Redo"
          title="Redo"
          disabled={!idle || !canRedo}
          onClick={redo}
        >
          <Redo2 />
        </button>
        <i className="divider" />
        {access === "locked" && (
          <button
            className="unlock"
            aria-label="Unlock live tools"
            title="Unlock live tools"
            onClick={() => select("access")}
          >
            <LockKeyhole />
            Unlock live tools
          </button>
        )}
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
        <AddMenu
          workspace={workspace}
          show={selected === "add"}
          toggle={() => select(selected === "add" ? "" : "add")}
          idle={idle}
          create={create}
          section={addSection}
          graphic={createGraphic}
          photo={() => {
            select("");
            imagePicker.current?.click();
          }}
        />
        {board.workspace ? (
          <button
            className="dark create-asset"
            disabled={!idle}
            onClick={() => create({ kind: "asset" })}
          >
            <Clapperboard />
            New asset
          </button>
        ) : sequence.duration > 0 ? (
          <button
            className="dark preview"
            disabled={!idle}
            aria-label={
              boardPlaying
                ? player.preparing
                  ? "Cancel preview"
                  : "Stop preview"
                : "Play entire edit"
            }
            title={boardPlaying ? "Stop preview" : "Play entire edit"}
            onClick={() => player.play("board")}
          >
            {boardPlaying && player.preparing ? (
              <LoaderCircle className="cut-loading" />
            ) : boardPlaying ? (
              <Square fill="currentColor" />
            ) : (
              <Play fill="currentColor" />
            )}
            <span aria-hidden>
              {time(boardPlaying ? player.elapsed : sequence.duration)}
            </span>
          </button>
        ) : null}
      </header>
      <div className="workspace">
        {library && (
          <Library
            entries={entries}
            player={player}
            resolve={resolve}
            idle={idle}
            current={board.title!}
            currentId={current}
            close={() => showLibrary(false)}
            add={addItem}
          />
        )}
        <section
          className="surface"
          tabIndex={-1}
          aria-label={board.title || "Workspace"}
          inert={!idle}
          {...canvas.surfaceProps}
          onDragOver={(e) => {
            if (
              !idle ||
              (!e.dataTransfer.types.includes("Files") &&
                !e.dataTransfer.types.includes("application/x-studio-item"))
            )
              return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            const dest = findDrop(
              board,
              e.dataTransfer.types.includes("Files")
                ? "shots"
                : draggedKind(e.dataTransfer.types),
              canvas.toWorld(point(e)),
            );
            setExternal((last) =>
              last?.index === dest?.index && last?.kind === dest?.kind
                ? last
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
            layout={layout}
            theme={tune.surface.radius + tune.surface.paper}
            camera={canvas.camera}
            working={working ? activeIds : []}
            changed={changed}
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
                  New asset
                </button>
              )}
            <Board
              key={current}
              board={shifted?.board ?? tentative?.board ?? board}
              brief={
                !board.workspace && !Object.keys(layout).length
                  ? page.description
                  : undefined
              }
              resolve={resolve}
              add={addTo}
              remove={removeSection}
              drop={proposed?.drop ?? target}
              proposed={proposed}
              companion={membership?.read?.id}
              inspect={activate}
              change={replace}
              selected={selected}
              select={select}
              player={player}
              focus={focus}
              canvas={
                shifted
                  ? { ...canvas.boardProps.canvas, layout: positions(shifted) }
                  : canvas.boardProps.canvas
              }
              changed={changed}
            />
          </div>
          {!proposed && canvas.overlay}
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
            close={() => showHistory(false)}
            planning={planning}
            recording={recording}
            disabled={!idle && !planning}
            onPick={pickHistory}
          />
        )}
      </div>
      {creator && (
        <CreateCard
          renameWorkspace={
            !!board.workspace && !!creator.id && creator.kind === "asset"
          }
          kind={creator.kind}
          initial={formInitial}
          locked={access !== "open"}
          close={() => setCreator(undefined)}
          save={createItem}
        />
      )}
      <Handwriting
        ref={writing}
        page={current}
        layout={layout}
        camera={canvas.camera}
        areas={areas}
        targets={targets}
        pen={pen}
        strandTip={strandTip}
        active={planning && !annotating && !recording && !mic.busy && !selected}
        onSubmit={() => void send()}
        onChange={setTyped}
      />
      <Strand
        pen={pen}
        pointing={planning && (annotating || !anchored)}
        pointerPaused={canvas.busy || inModal || (!planning && !idle)}
        sidebar={library || historyOpen}
        history={historyOpen}
        phase={phase}
        tune={tune}
        marquee={marquee}
        annotating={annotating}
        cursor={cursor}
        shift={shift}
        arranging={canvas.busy}
        marks={marks}
        live={live}
        pointer={pointer}
        strandTip={strandTip}
        areas={areas}
        level={mic.level}
        reply={recording ? mic.replyLevel : player.replyLevel}
        speaking={recording ? mic.speaking : player.speaking}
      />
      {!idle && (
        <div
          role="region"
          aria-label="String plan"
          tabIndex={-1}
          className={"paper " + phase + (annotating ? " annotating" : "")}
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
            setMarquee(undefined);
            live.current = null;
            setFocus("");
          }}
        />
      )}
      {inspecting && (
        <Inspector
          resolve={resolve}
          id={inspecting}
          record={log.record}
          openShared={(ref) => enter(ref, inspecting)}
          creating={!!newCard}
          board={newCard?.page.board ?? board}
          locked={access !== "open"}
          unlock={unlock}
          close={(next, details) => {
            inspectId("");
            setNewCard(undefined);
            if (details) {
              if (workspace.updateDetails(details)) restore(page);
            } else if (next && newCard) {
              const added = { ...newCard.page, board: next };
              if (newCard.created?.startsWith("asset"))
                floatCard(added, newCard.created);
              stage({ ...newCard, page: added });
            } else if (next) replace(next);
          }}
        />
      )}
      <div className="zoom floating">
        <button
          aria-label="Zoom out"
          disabled={!idle || zoom <= 0.15}
          onClick={() => canvas.zoomBy(1 / 1.15)}
        >
          <Minus />
        </button>
        <button disabled={!idle} title="Fit board (F)" onClick={canvas.fit}>
          {Math.round(zoom * 100)}%
        </button>
        <button
          aria-label="Zoom in"
          disabled={!idle || zoom >= 4}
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
      {planning && !historyOpen && <HistoryReference log={log} />}
      <div
        className={"dock " + phase}
        data-state={dockState()}
        data-written={writtenReply || undefined}
      >
        <span className="dock-center" aria-hidden />
        <div className="aperture-content">
          {idle && answer && (
            <div className="hint answer" role="status">
              {answer}
            </div>
          )}
          {idle && (
            <button
              className="pull"
              aria-label="Pull string"
              aria-keyshortcuts={keys.pull}
              title={`Tap ${keys.pull.toUpperCase()} to pick up · Hold to speak`}
              onPointerDown={(e) => {
                if (e.button === 0) {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = point(e);
                }
              }}
              onPointerMove={(e) => {
                if (!drag.current) return;
                const p = point(e);
                if (idle && distance(drag.current, p) > 6) start(p, false);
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
            </button>
          )}
          {(!idle || hasSelection) && (
            <>
              {!idle && !marquee && !showVoice && !writtenReply && (
                <div
                  className="hint"
                  aria-live="polite"
                  data-marks={marks.length}
                  data-targets={targets.join(" ")}
                >
                  {label ||
                    (typed
                      ? "Enter to send · Shift Enter for a new line"
                      : log.reference
                        ? "Type or speak to refer back"
                        : "") ||
                    (annotating
                      ? `Draw on the board · ${keys.annotate.toUpperCase()} to finish`
                      : targets.length
                        ? pick?.kind === "group"
                          ? "Shift-click to adjust the selection"
                          : pick?.kind === "point"
                            ? "Shift-click to add another object"
                            : "Point to another object or press Enter to send"
                        : "Point, type or speak · Drag between cards")}
                  {review && match?.to && (
                    <span className="repair">
                      Drag from {describe(board, match.to)} to correct
                    </span>
                  )}
                </div>
              )}
              <div className={"tools" + (showVoice ? " with-voice" : "")}>
                {showVoice && (
                  <div
                    className="hint conversation"
                    data-marks={marks.length}
                    data-targets={targets.join(" ")}
                    aria-live="polite"
                  >
                    <div className="utterance">
                      {mic.answer && <span className="speaker">You</span>}
                      <CaptionText
                        className={"user-words" + (!words ? " waiting" : "")}
                        edit={editWords}
                        highlight={
                          recording || mic.busy
                            ? undefined
                            : transcript || undefined
                        }
                      >
                        {words ||
                          (recording
                            ? mic.delayed
                              ? "Recording… Words will appear when you stop."
                              : "Listening…"
                            : mic.pending.current
                              ? "Finishing…"
                              : "Connecting…")}
                      </CaptionText>
                    </div>
                    {mic.answer && (
                      <div className="utterance live-reply">
                        <span className="speaker">Agent</span>
                        <CaptionText>{mic.answer}</CaptionText>
                      </div>
                    )}
                    {recording && mic.offline && !mic.answer && (
                      <div className="voice-fallback">
                        Live replies unavailable. You can still send your plan.
                      </div>
                    )}
                  </div>
                )}
                <div className="tool-row">
                  {planning && !recording && !mic.busy && (
                    <button
                      className="reel"
                      title={`Put string away (${keys.pull.toUpperCase()})`}
                      aria-keyshortcuts={keys.pull + " Escape"}
                      aria-label="Put string away"
                      onClick={reset}
                    >
                      <X />
                      {!showVoice && <kbd>{keys.pull}</kbd>}
                    </button>
                  )}
                  {(planning || idle) && (
                    <>
                      <i className="divider" />
                      <button
                        className={recording ? "voice recording" : "voice"}
                        onClick={() => toggleVoice()}
                        disabled={mic.busy}
                        aria-pressed={recording}
                        aria-keyshortcuts={keys.voice}
                        aria-label={recording ? "Stop recording" : "Voice"}
                        title={`${recording ? "Stop recording" : "Voice"} (${keys.voice.toUpperCase()})`}
                      >
                        <Mic />
                        {!showVoice && (
                          <>
                            <span>Voice</span>
                            <kbd>{keys.voice}</kbd>
                          </>
                        )}
                      </button>
                      {!showVoice && (idle || annotating || !!marks.length) && (
                        <button
                          className="ink"
                          aria-label="Annotate"
                          aria-keyshortcuts={keys.annotate}
                          aria-pressed={annotating}
                          title={`Annotate (${keys.annotate.toUpperCase()})`}
                          onClick={toggleInk}
                        >
                          <Pencil />
                          <span>Draw</span>
                          <kbd>{keys.annotate}</kbd>
                        </button>
                      )}
                      {idle && canvas.picked.length === 1 && (
                        <>
                          <i className="divider" />
                          <button
                            className="inspect"
                            aria-label="Inspect"
                            title="Inspect (Space)"
                            onClick={() =>
                              openCard(canvas.picked[0], "inspect")
                            }
                            aria-keyshortcuts="Space Meta+I Control+I"
                          >
                            <SlidersHorizontal />
                            <span>Inspect</span>
                            <kbd>Space</kbd>
                          </button>
                        </>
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
                          aria-description={
                            membership.read
                              ? `Also moves ${membership.read.name} ${member ? "to scratch space" : "back into Voiceover"}`
                              : undefined
                          }
                          title={
                            (member
                              ? "Move to scratch space"
                              : "Include in playback") +
                            (membership.read
                              ? " with " + membership.read.name
                              : "")
                          }
                          onClick={() => {
                            const { next } = membership;
                            const hint =
                              !member && voiceHint(next.board, [one]);
                            if (hint) return notice(hint);
                            save(next);
                            requestAnimationFrame(canvas.fit);
                          }}
                        >
                          {member ? (
                            <>
                              <CircleMinus />
                              <span>Set aside</span>
                            </>
                          ) : (
                            <>
                              <CirclePlus />
                              <span>
                                Add to{" "}
                                {track(board, accepts(one)!)?.name ??
                                  trackNames[accepts(one)!]}
                              </span>
                            </>
                          )}
                        </button>
                      )}
                      {planning && !showVoice && !!marks.length && (
                        <>
                          <i className="divider" />
                          <button
                            className="icon"
                            aria-label="Remove last mark"
                            title="Remove last mark"
                            onClick={undoMark}
                          >
                            <Undo2 />
                          </button>
                        </>
                      )}
                      {planning &&
                        (showVoice || !!marks.length || !!typed.trim()) && (
                          <button
                            className="send"
                            aria-label="Send"
                            aria-keyshortcuts="Enter"
                            title="Press Enter to send your plan"
                            onClick={() => void send()}
                            disabled={mic.busy && !mic.pending.current}
                          >
                            <ArrowUp />
                          </button>
                        )}
                    </>
                  )}
                  {working && <button onClick={reset}>Cancel</button>}
                  {(review || done) && (
                    <>
                      <button onClick={() => pullBack()}>
                        <Undo2 />
                        {writtenReply ? "Edit words" : "Pull back"}
                      </button>
                      <button onClick={() => pullBack(false)}>Redraw</button>
                      {!writtenReply && (
                        <button
                          onClick={() => {
                            pullBack();
                            void mic.toggle();
                          }}
                        >
                          <Mic />
                          Correct
                        </button>
                      )}
                      {!!changed.length && (
                        <button className="dark" onClick={accept}>
                          <Check />
                          Keep
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      {idle && saved.current && (
        <button
          className="recall floating"
          aria-label="Pull back last string"
          title="Pull back last string"
          onClick={() => pullBack()}
        >
          <Undo2 />
          Pull back last string
        </button>
      )}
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
        : campaign());
  const ok = !saved || (await loadPhotos(pages).catch(() => false));
  if (stamp !== revision) return;
  const url = new URL(location.href);
  if (citrus) url.searchParams.set("workspace", "sola");
  else url.searchParams.delete("workspace");
  if (url.href !== location.href) history.replaceState(history.state, "", url);
  const warning = !ok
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
