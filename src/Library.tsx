import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  AudioLines,
  Check,
  ChevronRight,
  Clapperboard,
  FileText,
  Film,
  Grid2X2,
  List,
  Play,
  Square,
  Link2,
  Layers,
  ListFilter,
  LoaderCircle,
  Music2,
  Plus,
  Search,
  StickyNote,
  Type,
  Upload,
  X,
} from "lucide-react";
import { useDrawerDwell } from "./useDrawerDwell";
import { Photo } from "./Photo";
import { type Look, type Board, time, preciseTime } from "./model";
import { type Player } from "./AssetFace";
import { type Resolve } from "./composition";
import { LibraryPreview, sourceBoard, type Entry } from "./LibraryPreview";
import { takeLength } from "./timing.mjs";
import { isEffect, trackLength } from "./tracks.mjs";
import { recordedTake, takeFile, isStill } from "./sources.mjs";
import { Waveform } from "./Waveform";
import { vectorAssets } from "./Artwork";
import peaks from "./peaks.json";
import musicPeaks from "./music-peaks.json";
import "./library.css";

// Lay out the drawer and the camera once. Animate the browser's painted
// copies so drag coordinates and fit measurements stay in the real layout.
export function useDrawers() {
  const [open, setOpen] = useState({ library: false, history: false });
  const last = useRef<keyof typeof open>("history");
  useEffect(() => {
    const narrow = matchMedia("(max-width: 1260px)");
    function resize() {
      if (narrow.matches)
        setOpen((state) =>
          state.history && state.library
            ? {
                history: last.current === "history",
                library: last.current === "library",
              }
            : state,
        );
    }
    narrow.addEventListener("change", resize);
    return () => narrow.removeEventListener("change", resize);
  }, []);
  function show(which: keyof typeof open, next: boolean) {
    if (next === open[which]) return;
    if (next) last.current = which;
    const update = () =>
      setOpen((previous) =>
        next && matchMedia("(max-width: 1260px)").matches
          ? { history: which === "history", library: which === "library" }
          : { ...previous, [which]: next },
      );
    const root = document.documentElement;
    if (
      !document.startViewTransition ||
      !CSS.supports("view-transition-name: match-element") ||
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      root.dataset.travel ||
      root.dataset.drawer
    ) {
      update();
      return;
    }
    const anchor = document.querySelector(".picked > [data-id], .pull .ball");
    const before = anchor?.getBoundingClientRect();
    root.dataset.drawer = next ? "open" : "close";
    const transition = document.startViewTransition(() => {
      flushSync(update);
      // The strand is drawn on a full-screen canvas. Its snapshot tracks
      // either the moving dock or the selected card, including any zoom.
      const after = anchor?.getBoundingClientRect();
      if (!before?.width || !after?.width) return;
      const scale = after.width / before.width;
      const x = after.x - before.x * scale;
      const y = after.y - before.y * scale;
      root.style.setProperty(
        "--strand-shift",
        `translate(${x}px, ${y}px) scale(${scale})`,
      );
    });
    void transition.finished.finally(() => {
      delete root.dataset.drawer;
      root.style.removeProperty("--strand-shift");
    });
  }
  return {
    ...open,
    showLibrary: (open: boolean) => show("library", open),
    showHistory: (open: boolean) => show("history", open),
  };
}

const kinds = {
  asset: { icon: Clapperboard, label: "Compositions" },
  shot: { icon: Film, label: "Shots" },
  cut: { icon: Film, label: "Joined clips" },
  line: { icon: AudioLines, label: "Voiceover" },
  music: { icon: Music2, label: "Music" },
  graphic: { icon: Layers, label: "Graphics" },
  note: { icon: StickyNote, label: "Notes" },
  text: { icon: Type, label: "Text" },
  document: { icon: FileText, label: "Documents" },
};

export type LibraryEntry = {
  key: string;
  group: string;
  groupId?: string;
  kind: keyof typeof kinds;
  name: string;
  detail: string;
  image?: number;
  look?: Look;
  text?: string;
  disabled?: string;
};

// Keep the match in the visible part of a narrow row, including matches
// deep in a document. Let CSS ellipsize only the remaining suffix.
function matchText(value: string, term: string) {
  if (!term) return value;
  const index = value.toLowerCase().indexOf(term);
  if (index < 0) return value;
  const before = value.slice(0, index);
  const room = Math.max(0, Math.floor((22 - term.length) / 2));
  const prefix =
    before.length <= room
      ? before
      : "…" + before.slice(before.length - room).replace(/^\S*\s*/, "");
  const end = index + term.length;
  return (
    <>
      {prefix}
      <mark>{value.slice(index, end)}</mark>
      {value.slice(end, end + 50)}
    </>
  );
}

const envelopes: Record<string, number[]> = peaks;

// Only probe an existing recording. Browsing or filtering the library
// should never synthesize a new read.
function useTakeDuration(line?: Board["lines"][number]) {
  const url = line && takeFile(line.text, line.voice);
  const [length, setLength] = useState<number>();
  useEffect(() => {
    setLength(undefined);
    if (!url) return;
    const audio = new Audio();
    audio.preload = "metadata";
    audio.onloadedmetadata = () => setLength(audio.duration);
    audio.src = url;
    return () => {
      audio.onloadedmetadata = null;
      audio.removeAttribute("src");
    };
  }, [url]);
  return length && line ? takeLength(length, line.sound) : undefined;
}

type Media = { player: Player; resolve: Resolve };

const itemSelector = "button[data-library-key]";

// Keys are local to the library. A reference can point at a source already
// on the board, even when the normal drag-to-copy action would be disabled.
export function libraryPick(element: Element | null) {
  return element?.closest<HTMLElement>(itemSelector)?.dataset.libraryKey;
}

function Item({
  entry,
  add,
  onPick,
  picked,
  term,
  player,
  resolve,
}: {
  entry: Entry;
  add(key: string): void;
  onPick?(key: string): void;
  picked: boolean;
  term: string;
} & Media) {
  const { name, key, image, kind, disabled } = entry;
  const Icon = kinds[kind].icon;
  const action = onPick
    ? "Reference "
    : kind === "asset"
      ? "Link "
      : "Add a copy of ";
  const blocked = onPick ? undefined : disabled;
  const type =
    kind === "shot" && isStill(image)
      ? "Image"
      : kind === "music" && isEffect(entry.track)
        ? "Sound"
        : kinds[kind].label;
  const board = sourceBoard(entry, resolve);
  const style =
    kind === "graphic"
      ? board?.graphics?.find((g) => g.id === entry.source)?.style
      : undefined;
  const line =
    kind === "line"
      ? board?.lines.find((l) => l.id === entry.source)
      : undefined;
  const recording = useTakeDuration(line);
  const duration =
    kind === "music" ? trackLength(entry.track) : (entry.duration ?? recording);
  const preview = "library:" + key;
  const active = player.preview === preview;
  const canPlay =
    !!board && (!!duration || !!line) && !(kind === "shot" && isStill(image));
  const samples = line
    ? envelopes[recordedTake(line.text, line.voice) ?? ""]
    : entry.track !== undefined
      ? musicPeaks[entry.track]
      : undefined;
  const at = term ? entry.detail.toLowerCase().indexOf(term) : -1;
  const start = Math.max(0, at - 40);
  const end = Math.max(start + 160, at + term.length);
  const detail =
    (start ? "…" : "") +
    entry.detail.slice(start, end) +
    (end < entry.detail.length ? "…" : "");
  const description =
    term && at < 0 && type.toLowerCase().includes(term)
      ? type + " · " + detail
      : detail;
  const summary =
    duration && canPlay && !detail.includes(preciseTime(duration))
      ? detail.split(" · ")[0] +
        " · " +
        (duration < 2 ? preciseTime(duration) : time(Math.round(duration)))
      : detail;
  const label = active ? "Stop preview of " + name : "Preview " + name;
  return (
    <div
      className="library-entry"
      data-kind={kind}
      data-previewing={active || undefined}
    >
      <button
        type="button"
        className="library-item"
        data-library-key={key}
        aria-label={blocked ? name + " · " + blocked : action + name}
        aria-pressed={onPick ? picked : undefined}
        aria-description={
          entry.group +
          " · " +
          (summary === detail ? detail : summary + " · " + detail)
        }
        title={[
          blocked || action + name + (onPick ? "" : " to the board"),
          detail,
          entry.group,
        ].join("\n")}
        disabled={!!blocked}
        draggable={!onPick && !blocked}
        onDragStart={({ dataTransfer }) => {
          dataTransfer.effectAllowed = "copy";
          dataTransfer.setData("application/x-studio-item", key);
          // Dragover can read types, but the actual payload is protected until drop.
          dataTransfer.setData("application/x-studio-" + kind, "");
          dataTransfer.setData("application/x-studio-key-" + key, "");
        }}
        onClick={({ currentTarget }) => {
          if (onPick) {
            onPick(key);
            document
              .querySelector<HTMLElement>(".paper.plan")
              ?.focus({ preventScroll: true });
            return;
          }
          // WebKit can leave focus on the board after a click. Keep Escape
          // inside Assets if a link disables a row or a source moves to a board.
          const focus =
            kind === "asset" || entry.groupId === "builtin"
              ? currentTarget.closest("aside")
              : currentTarget;
          focus?.focus({ preventScroll: true });
          add(key);
        }}
      >
        <span className="library-thumb" aria-hidden="true">
          {image !== undefined && image >= 0 ? (
            <Photo image={image} look={entry.look} />
          ) : style === "vignette" || style === "wordmark" ? (
            <img
              className={"library-art " + style}
              src={vectorAssets[style]}
              draggable={false}
              alt=""
            />
          ) : samples ? (
            <Waveform samples={samples} music={kind === "music"} />
          ) : entry.text ? (
            <span className="library-excerpt">
              {matchText(entry.text, term)}
            </span>
          ) : (
            <Icon />
          )}
          {active && board && (
            <LibraryPreview
              board={board}
              entry={entry}
              resolve={resolve}
              player={player}
            />
          )}
        </span>
        <span className="library-label">
          <span>{matchText(name, term)}</span>
          <small>
            {matchText(blocked || (term ? description : summary), term)}
          </small>
        </span>
        {onPick
          ? picked && <Check aria-hidden="true" />
          : !blocked &&
            (kind === "asset" ? <Link2 /> : <Plus className="add-copy" />)}
      </button>
      {canPlay && !onPick && (
        <button
          className="library-preview"
          type="button"
          aria-label={label}
          title={label}
          onClick={() =>
            active ? player.finishClip() : player.previewClip(preview)
          }
        >
          {active ? (
            <Square fill="currentColor" />
          ) : (
            <Play fill="currentColor" />
          )}
          {!!duration && (
            <span>
              {duration < 2
                ? preciseTime(duration)
                : time(Math.round(duration))}
            </span>
          )}
        </button>
      )}
    </div>
  );
}

export function Library({
  entries,
  current,
  currentId,
  player,
  resolve,
  idle,
  planning,
  reference,
  onPick,
  close,
  add,
}: {
  entries: Entry[];
  idle: boolean;
  planning?: boolean;
  reference?: string;
  onPick?(key: string): void;
  current: string;
  currentId?: string;
  close(): void;
  add(key: string): void;
} & Media) {
  const pick = planning ? onPick : undefined;
  const dwell = useDrawerDwell(!!pick, itemSelector, (button) => {
    const key = libraryPick(button);
    if (key && key !== reference) pick?.(key);
  });
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LibraryEntry["kind"] | "">("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const anchor = useRef<{ row: HTMLElement; offset: number } | null>(null);
  function switchView(next: typeof view) {
    if (next === view) return;
    const panel = list.current!;
    const { top, bottom } = panel.getBoundingClientRect();
    const rows = [...panel.querySelectorAll<HTMLElement>(".library-entry")];
    const visible = (row: HTMLElement) => {
      const box = row.getBoundingClientRect();
      return box.bottom > top && box.top < bottom;
    };
    const row =
      rows.find(
        (r) => r.matches(":focus-within, [data-previewing]") && visible(r),
      ) ?? rows.find(visible);
    if (row)
      anchor.current = { row, offset: row.getBoundingClientRect().top - top };
    setView(next);
  }
  useLayoutEffect(() => {
    const panel = list.current!;
    if (anchor.current) {
      const { row, offset } = anchor.current;
      anchor.current = null;
      const rect = row.getBoundingClientRect();
      const target = Math.max(
        0,
        Math.min(offset, panel.clientHeight - rect.height),
      );
      panel.scrollTop += rect.top - panel.getBoundingClientRect().top - target;
    }
  }, [view]);
  useLayoutEffect(() => {
    list.current!.scrollTop = 0;
  }, [filter, query]);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const term = query.trim().toLowerCase();
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    if (filter && entry.kind !== filter) continue;
    if (
      term &&
      ![
        entry.name,
        entry.group,
        entry.detail,
        entry.text,
        kinds[entry.kind].label,
      ].some((s) => s?.toLowerCase().includes(term))
    )
      continue;
    // Two boards may share a name. The built-in catalog also has two groups.
    const key = (entry.groupId ?? "") + "/" + entry.group;
    const items = groups.get(key) ?? [];
    items.push(entry);
    groups.set(key, items);
  }
  useLayoutEffect(() => {
    if (document.querySelector("#library-toggle:focus-visible"))
      search.current?.focus();
  }, []);
  useLayoutEffect(() => {
    const panel = list.current!;
    const edges = () => {
      const { scrollTop, clientHeight, scrollHeight } = panel;
      panel.toggleAttribute("data-above", scrollTop > 1);
      panel.toggleAttribute(
        "data-below",
        scrollTop + clientHeight < scrollHeight - 1,
      );
    };
    edges();
    const resize = new ResizeObserver(edges);
    resize.observe(panel);
    panel.addEventListener("scroll", edges);
    return () => {
      resize.disconnect();
      panel.removeEventListener("scroll", edges);
    };
  }, [filter, query, collapsed, entries, view]);
  useLayoutEffect(() => {
    if (
      player.preview.startsWith("library:") &&
      !list.current?.querySelector("[data-previewing]")
    )
      player.finishClip();
  }, [filter, query, collapsed, entries, player.preview]);
  function dismiss() {
    close();
    document.getElementById("library-toggle")?.focus({ preventScroll: true });
  }
  function clear() {
    setQuery("");
    setFilter("");
    search.current?.focus();
  }
  return (
    <aside
      id="asset-library"
      tabIndex={-1}
      aria-label="Asset library"
      className="library"
      data-view={view}
      data-planning={!!pick || undefined}
      inert={!idle && !pick}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          if (pick && !filter && !query) return;
          e.preventDefault();
          e.stopPropagation();
          if (filter || query) clear();
          else dismiss();
        }
        if (
          e.key === " " ||
          e.key === "Enter" ||
          (e.target as HTMLElement).matches("input,select")
        )
          e.stopPropagation();
      }}
    >
      <div className="library-heading">
        Assets
        <div className="library-modes" role="group" aria-label="Asset view">
          {(["grid", "list"] as const).map((mode) => {
            const label = mode === "grid" ? "Grid view" : "List view";
            return (
              <button
                key={mode}
                type="button"
                aria-label={label}
                aria-pressed={view === mode}
                title={label}
                onPointerDown={(e) => {
                  if (list.current?.contains(document.activeElement))
                    e.preventDefault();
                }}
                onClick={() => switchView(mode)}
              >
                {mode === "grid" ? <Grid2X2 /> : <List />}
              </button>
            );
          })}
        </div>
      </div>
      <div className="library-filters">
        <div className="library-search">
          <label htmlFor="asset-query" aria-hidden="true">
            <Search />
          </label>
          <input
            ref={search}
            id="asset-query"
            role="searchbox"
            aria-label="Search assets"
            placeholder="Search assets"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCollapsed([]);
            }}
          />
          {!!query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                search.current?.focus();
              }}
            >
              <X />
            </button>
          )}
        </div>
        <label className="library-filter" title="Filter by type">
          <ListFilter />
          <select
            aria-label="Filter by type"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value as typeof filter);
              setCollapsed([]);
            }}
          >
            <option value="">All assets</option>
            {Object.entries(kinds).map(([key, item]) => (
              <option key={key} value={key}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {filter && (
        <button
          type="button"
          className="library-chip"
          aria-label={"Clear filter · " + kinds[filter].label}
          onClick={() => setFilter("")}
        >
          {kinds[filter].label}
          <X />
        </button>
      )}
      <div
        ref={list}
        className="library-list"
        {...dwell}
        data-searching={!!term || undefined}
      >
        {[...groups].map(([id, items]) => {
          const { group: name, groupId } = items[0];
          const here = currentId ? groupId === currentId : name === current;
          const open = !collapsed.includes(id);
          return (
            <div key={id} role="group" aria-label={name}>
              <button
                type="button"
                className="library-group"
                aria-expanded={open}
                onClick={() =>
                  setCollapsed(
                    open
                      ? [...collapsed, id]
                      : collapsed.filter((g) => g !== id),
                  )
                }
              >
                <span title={name}>{matchText(name, term)}</span>
                {here && <small>· Current</small>}
                <span className="count">{items.length}</span>
                <ChevronRight />
              </button>
              {open && (
                <div className="library-items">
                  {items.map((entry) => (
                    <Item
                      key={entry.key}
                      entry={entry}
                      add={add}
                      onPick={pick}
                      picked={entry.key === reference}
                      term={term}
                      player={player}
                      resolve={resolve}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {!groups.size && (
          <div className="library-empty" role="status">
            {term || filter ? (
              <>
                No matching assets
                <button type="button" onClick={clear}>
                  Clear filters
                </button>
              </>
            ) : (
              "Your assets will appear here."
            )}
          </div>
        )}
      </div>
      <footer className="library-tip">
        {pick
          ? "Point or click to add context."
          : "Click or drag to link compositions or copy items."}
      </footer>
    </aside>
  );
}

const fields = {
  asset: { label: "composition", body: "Description", limit: 400 },
  line: { label: "voice line", body: "Spoken words", limit: 120 },
  note: { label: "note", body: "Note", limit: 1200 },
  text: { label: "text", body: "Text", limit: 1200 },
  document: { label: "document", body: "Document", limit: 8000 },
};

export function CreateCard({
  renameWorkspace,
  kind,
  initial,
  close,
  save,
  locked,
}: {
  kind: keyof typeof fields;
  renameWorkspace?: boolean;
  initial?: { name: string; text: string };
  close(): void;
  save(
    name: string,
    text: string,
    draft: boolean,
    signal: AbortSignal,
  ): Promise<void>;
  locked: boolean;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController | null>(null);
  const backdrop = useRef(false);
  const picker = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLTextAreaElement>(null);
  const [name, setName] = useState(initial?.name ?? "");
  const [text, setText] = useState(initial?.text ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { label, limit, body: title } = fields[kind];
  const asset = kind === "asset";
  const canDraft = asset && !initial && !locked;
  const ready = asset || !!text.trim();
  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    if (asset) dialog.querySelector("input")?.focus();
    else body.current?.focus();
    return () => {
      pending.current?.abort();
      dialog.close();
    };
  }, [asset]);
  function cancel() {
    pending.current?.abort();
    close();
  }
  async function submit(draft: boolean) {
    if (pending.current || !ready || (draft && (!canDraft || !text.trim())))
      return;
    const request = new AbortController();
    pending.current = request;
    modal.current?.focus();
    setBusy(true);
    setError("");
    try {
      await save(
        name.trim(),
        kind === "document" ? text : text.trim(),
        draft,
        request.signal,
      );
    } catch (e) {
      if (!request.signal.aborted)
        setError(e instanceof Error ? e.message : "Couldn’t save. Try again.");
    } finally {
      pending.current = null;
      if (!request.signal.aborted) setBusy(false);
    }
  }
  async function read(file: File) {
    setError("");
    if (!/\.(txt|md)$/i.test(file.name))
      return setError("Choose a .txt or .md file.");
    const tooLong = "Choose a file with up to 8,000 characters.";
    if (file.size > 4 * limit) return setError(tooLong);
    try {
      const content = await file.text();
      if (content.length > limit) return setError(tooLong);
      if (!content.trim() || content.includes("\0"))
        return setError("Choose a file containing plain text.");
      setName((prev) => prev || file.name.replace(/\.[^.]+$/, "").slice(0, 42));
      setText(content);
      body.current?.focus();
    } catch {
      setError("Can’t read that file. Try pasting its text.");
    }
  }
  return (
    <dialog
      ref={modal}
      className="create-card"
      data-kind={kind}
      aria-labelledby="card-heading"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (
          e.key === "Enter" &&
          (e.ctrlKey || e.metaKey) &&
          (e.target as Element).matches("textarea,input") &&
          !e.nativeEvent.isComposing
        ) {
          e.preventDefault();
          if (!e.repeat) void submit(canDraft && !!text.trim());
        }
      }}
      onPointerDown={(e) => {
        backdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdrop.current && e.target === e.currentTarget) cancel();
      }}
    >
      <form
        aria-busy={busy}
        onSubmit={(e) => {
          e.preventDefault();
          void submit(false);
        }}
      >
        <div className="pop-head">
          <strong id="card-heading">
            {renameWorkspace
              ? "Rename workspace"
              : (initial ? "Edit " : "New ") + label}
          </strong>
          <button
            className="icon"
            type="button"
            aria-label="Close"
            onClick={cancel}
          >
            <X />
          </button>
        </div>
        <label>
          Name
          <input
            value={name}
            disabled={busy}
            maxLength={42}
            placeholder={renameWorkspace ? "Workspace" : "Untitled " + label}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {!renameWorkspace && (
          <>
            <div className="create-field">
              <label htmlFor="card-body">{title}</label>
              {asset && <small>Optional</small>}
              {kind === "document" && (
                <>
                  <input
                    hidden
                    ref={picker}
                    type="file"
                    accept=".txt,.md"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) void read(file);
                    }}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => picker.current?.click()}
                  >
                    <Upload /> Import .txt or .md
                  </button>
                </>
              )}
              {(kind === "line" || text.length > limit * 0.8) && (
                <small>
                  {text.length} / {limit}
                </small>
              )}
            </div>
            <textarea
              id="card-body"
              ref={body}
              value={text}
              maxLength={limit}
              disabled={busy}
              rows={kind === "document" ? 12 : 4}
              placeholder={
                asset ? "A 15-second cut that ends on a laugh" : undefined
              }
              onChange={(e) => {
                setText(e.target.value);
                setError("");
              }}
            />
          </>
        )}
        {asset && !initial && (
          <p>
            {locked
              ? "Unlock live tools to draft with the agent."
              : "The agent can turn this brief into a cut using existing shots."}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="create-actions">
          {(!asset || initial || busy) && (
            <button type="button" onClick={cancel}>
              Cancel
            </button>
          )}
          {!(canDraft && busy) && (
            <button
              type="submit"
              className={canDraft && text.trim() ? undefined : "dark"}
              disabled={busy || !ready}
            >
              {initial
                ? "Save changes"
                : asset
                  ? "Create empty"
                  : "Add " + label}
            </button>
          )}
          {canDraft && (
            <button
              type="button"
              className={text.trim() ? "dark" : undefined}
              disabled={busy || !text.trim()}
              onClick={() => void submit(true)}
            >
              {busy ? (
                <>
                  <LoaderCircle className="spin" /> Drafting…
                </>
              ) : (
                "Draft with agent"
              )}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
