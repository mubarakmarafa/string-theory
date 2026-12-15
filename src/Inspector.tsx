import type { HistoryCapture } from "./historyLog";
import { track, Dial } from "./Dial";
import { outputContext } from "./outputContext";
import { AssetEdit } from "./AssetEdit";
import { referencedIn, swapOptions, swapPictures } from "./clipReferences.mjs";
import { FrameEdit } from "./FrameEdit";
import { formatName } from "./frames.mjs";
import { GraphicEdit } from "./GraphicEdit";
import {
  activePerformance,
  delivery,
  isStill,
  pictureLimit,
} from "./sources.mjs";
import {
  includeGraphic,
  validGraphic,
  spansFor,
  stackGraphic,
} from "./graphics.mjs";
import { MusicEdit } from "./MusicEdit";
import {
  type Ref,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeftRight,
  ArrowUp,
  Mic,
  Stop,
  LockKeyhole,
  Scissors,
  Spinner,
  AudioLines,
  Check,
  Columns,
  Pause,
  Play,
  Reset,
  Sliders,
  Sparkles,
  X,
} from "./icons";
import {
  type AssetCard,
  type Board,
  type Speech,
  keys,
  lines,
  voices,
  neutral,
  describe,
} from "./model";
import {
  dialogue,
  rememberScene,
  inspectorView,
  exchange,
} from "./direction.mjs";
import { readBoard, frameAt } from "./grounding.mjs";
import { ReadTiming } from "./ReadTiming";
import { minimumDuration } from "./narration.mjs";
import { Photo, Motion } from "./Photo";
import type { CardEditor } from "./InlineCard";
import { inspectKey, inspectKeys, togglesInspector } from "./shortcuts";
import { applyDraft } from "./editLedger";
import { turn } from "./turn";
import { CutPlayer, useCardPreview } from "./CutPlayer";
import { cutTiming, shotDuration, program } from "./timing.mjs";
import { request, usePlayer, useSpeech } from "./audio";
import "./inspector.css";

function ShotPreview({
  board,
  shot,
  player,
}: {
  board: Board;
  shot: Board["shots"][number];
  player: ReturnType<typeof usePlayer>;
}) {
  const { enabled, picture, progress, control } = useCardPreview(
    board,
    shot,
    player,
  );
  return (
    <>
      {enabled ? (
        picture
      ) : (
        <>
          <Photo image={shot.image} look={shot.look} />
          {player.playing === shot.id && !isStill(shot.image) && (
            <Motion image={shot.image} look={shot.look} />
          )}
        </>
      )}
      {progress}
      {control}
    </>
  );
}

function playbackUnit(sample: Record<string, number | undefined>) {
  const keys = Object.keys(sample);
  if (keys.length !== 1) return;
  const key = keys[0];
  const value = sample[key];
  if (value == null) return;
  if (key === "volume") return Math.round(value * 100) + "%";
  if (key === "rate") return value.toFixed(2) + "×";
  if (["start", "fade", "offset"].includes(key)) return value.toFixed(2) + " s";
}

function playbackSummary(line: Board["lines"][number]) {
  const labels = { rate: "speed", volume: "volume", start: "skipped" };
  return (Object.keys(labels) as (keyof typeof labels)[])
    .filter(
      (key) =>
        line.sound?.[key] != null &&
        !line.dials?.some((d) => key in d.samples[0]),
    )
    .map((key) => playbackUnit({ [key]: line.sound![key] }) + " " + labels[key])
    .join(" · ");
}

export function Inspector({
  ref,
  board,
  expanded,
  resolve,
  creating = false,
  inline = false,
  muted = false,
  record,
  openShared,
  id,
  close,
  locked,
  unlock,
}: {
  ref?: Ref<CardEditor>;
  creating?: boolean;
  inline?: boolean;
  muted?: boolean;
  record?: (turn: HistoryCapture) => string | undefined;
  openShared: (ref: string) => void;
  locked: boolean;
  unlock: (code: string) => Promise<void>;
  board: Board;
  expanded?: string;
  resolve?: (id: string) => Board | undefined;
  id: string;
  close: (
    next?: Board,
    details?: Pick<AssetCard, "ref" | "name" | "description">,
    entryKey?: string,
  ) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null),
    panel = useRef<HTMLDivElement>(null),
    preview = useRef<HTMLDivElement>(null),
    ground = useRef<HTMLDivElement>(null);
  const run = useRef<ReturnType<typeof turn> | null>(null),
    tabbing = useRef(false),
    closing = useRef(false);
  const originalBoard = useRef(board).current;
  const [draft, setDraft] = useState(board);
  const draftEntry = useRef<string | undefined>(undefined);
  const [showCode, setShowCode] = useState(false);
  const [asking, setAsking] = useState(false);
  const [prompt, setPrompt] = useState("");
  const pending = useRef<AbortController | null>(null);
  const [error, setError] = useState("");
  const [answer, setAnswer] = useState("");
  const [lastTurn, remember] = useState<ReturnType<typeof exchange>>();
  const player = usePlayer(draft, setError, resolve);
  const asset = draft.assets?.find((a) => a.id === id);
  const version = asset?.frame ? asset : undefined;
  const source = asset && !asset.frame ? asset : undefined;
  const content = asset && resolve?.(asset.ref);
  const [details, setDetails] = useState({
    name: source?.name ?? "",
    description: source?.description ?? "",
  });
  const graphic = draft.graphics?.find((g) => g.id === id);
  const song = draft.music?.find((s) => s.id === id);
  const [compare, setCompare] = useState(false);
  const i = draft.shots.findIndex((s) => s.id === id);
  const shot = draft.shots[i],
    line = draft.lines.find((l) => l.id === id);
  const assigned = line ?? draft.lines.find((l) => l.id === shot?.line);
  const performanceTake = line?.performance;
  const original =
    line?.original ??
    (board.workspace === undefined
      ? lines[draft.lines.indexOf(line!)]
      : undefined);
  const slot =
    draft.sections?.find((s) => s.kind === "shots")?.items.indexOf(id) ??
    (draft.workspace === undefined ? i : -1);
  const defaultVoice = draft.lines[slot];
  const swaps = shot ? swapOptions(draft, id) : [];
  const count = line?.text.trim().split(/\s+/).filter(Boolean).length;
  const wording = assigned?.wording;
  const shared =
    !!shot && draft.shots.some((s) => s !== shot && s.line === shot.line);
  const replay = useRef(false);
  // Wait for the player to see the new draft before auditioning the other take.
  useLayoutEffect(() => {
    if (!replay.current) return;
    replay.current = false;
    player.play(id);
  }, [draft]);
  const mix = line && playbackSummary(line);
  const cut = draft.cuts.find((c) => c.id === id);
  const references = shot || cut ? referencedIn(board, id, resolve) : [];
  const uses = references.length > 0 && (
    <dl className="clip-uses">
      <dt>Referenced in</dt>
      {references.map((edit) => (
        <dd key={edit.id}>{edit.name}</dd>
      ))}
    </dl>
  );
  const sendAfterVoice = useRef(false);
  const spoken = useRef<Speech | undefined>(undefined);
  const field = useRef<HTMLTextAreaElement>(null);
  const adjusting = () =>
    preview.current?.querySelector<HTMLElement>(".frame-box")?.dataset
      .adjusting;
  function pausedAt() {
    if (!cut) return;
    const at =
      preview.current?.querySelector<HTMLElement>(".cut-frames")?.dataset
        .seconds;
    if (at !== undefined && Number.isFinite(Number(at))) return Number(at);
  }
  const discuss = useMemo(
    () =>
      rememberScene((part?: string, seconds?: number) =>
        dialogue(
          {
            ...inspectorView(readBoard(draft, {}, {}, [], expanded), id),
            inspector: id,
            frame:
              seconds === undefined
                ? undefined
                : frameAt(draft, { id, seconds }),
            previous: lastTurn,
            ...(version && {
              outputs: outputContext(draft, resolve, [id]),
              adjusting: part,
            }),
          },
          id,
        ),
      ),
    [draft, id, resolve, version, lastTurn, expanded],
  );
  const mic = useSpeech(
    (part) => {
      if (closing.current) return;
      const text = [prompt.trim(), part.text].filter(Boolean).join(" ");
      spoken.current = { ...part, text };
      setPrompt(text);
      if (sendAfterVoice.current) void ask(text);
    },
    () => {
      sendAfterVoice.current = false;
    },
    setError,
    () => discuss(adjusting(), pausedAt()),
    { muted },
  );
  const listening = mic.recording || mic.busy;
  useLayoutEffect(() => {
    const el = field.current;
    if (el && listening) el.scrollTop = el.scrollHeight;
  }, [listening, mic.partial]);
  function voice(send = false) {
    if (muted || locked || asking || closing.current) return;
    if (mic.busy) {
      if (send && mic.pending.current) sendAfterVoice.current = true;
      return;
    }
    // A disabled control drops focus to the document. Keep the next key
    // inside this inspector while a take or edit is finishing.
    panel.current?.focus({ preventScroll: true });
    sendAfterVoice.current = send;
    if (!mic.recording) {
      player.stop();
      setError("");
      setAnswer("");
    }
    if (mic.recording) {
      void mic.finish().then((result) => {
        if (result === "empty" && !closing.current)
          setError("No speech detected. Try again or type your request.");
      });
    } else void mic.start();
  }
  const length = cut && cutTiming(draft, cut);
  const look = shot?.look ?? neutral;
  function flip(back: boolean) {
    if (creating) return Promise.resolve();
    const face = document.querySelector<HTMLElement>(`[data-id="${id}"]`);
    if (!face) return Promise.resolve();
    run.current = turn(
      face,
      panel.current!,
      preview.current!,
      ground.current!,
      back,
    );
    return run.current.finished;
  }
  useLayoutEffect(() => {
    const dialog = modal.current!;
    if (!inline) dialog.showModal();
    panel.current?.focus({ preventScroll: true });
    if (!inline) void flip(false);
    return () => {
      pending.current?.abort();
      run.current?.cancel();
      if (!inline) dialog.close();
    };
  }, []);
  useImperativeHandle(ref, () => ({
    finish: (keep) => exit(keep) === true,
    play: () => {
      if (asking || listening || closing.current) return;
      if (line || song) return player.toggleAudio(id);
      panel.current
        ?.querySelector<HTMLButtonElement>("[data-preview-toggle]")
        ?.click();
    },
  }));
  function exit(save = false, open = false) {
    if (closing.current || (save && (asking || listening))) return;
    if (save && line && !line.text.trim())
      return setError("Write a line first, or press Escape to cancel.");
    if (
      save &&
      graphic &&
      draft.sections?.some((s) => s.kind === "shots" && s.items.length) &&
      draft.sections.some(
        (s) => s.kind === "graphics" && s.items.includes(id),
      ) &&
      !spansFor(graphic, program(draft, resolve).cues).length
    )
      return setError("Choose a picture in the cut or reduce the offset.");
    if (save && graphic && !validGraphic(graphic, draft))
      return setError("Write a few words or choose a shape.");
    const edited = line
      ? {
          ...draft,
          lines: draft.lines.map((l) =>
            l === line ? { ...l, text: l.text.trim() } : l,
          ),
        }
      : draft;
    const next =
      save && inline ? applyDraft(originalBoard, edited, board) : edited;
    if (!next)
      return setError(
        "This card changed on the board. Press Escape and open it again.",
      );
    closing.current = true;
    mic.cancel();
    pending.current?.abort();
    player.stop();
    const finish = () => {
      const name = details.name.trim() || source?.name;
      const description = details.description.trim();
      const changed =
        save && (creating || JSON.stringify(next) !== JSON.stringify(board));
      close(
        changed ? next : undefined,
        save &&
          source &&
          name &&
          (source.name !== name || source.description !== description)
          ? { ref: source.ref, name, description }
          : undefined,
        changed ? draftEntry.current : undefined,
      );
      if (open && asset) openShared(asset.ref);
    };
    if (inline) finish();
    else void flip(true).then(finish);
    return true;
  }
  function change(next: Board) {
    setCompare(false);
    remember(undefined);
    setError("");
    setAnswer("");
    if (player.playing && song) {
      const nextSong = next.music?.find((s) => s.id === id);
      if (nextSong) player.updateMusic(nextSong);
    } else if (player.playing) {
      const take = next.lines.find(
        (item) => item.id === (shot ? next.shots[i].line : id),
      );
      if (
        assigned &&
        take?.id === assigned.id &&
        (!shot || next.shots[i].image === shot.image) &&
        player.playing === id &&
        take.text === assigned.text &&
        take.voice === assigned.voice &&
        activePerformance(take)?.id === activePerformance(assigned)?.id &&
        (take.sound?.start ?? 0) === (assigned.sound?.start ?? 0)
      )
        player.updateSound(take.sound);
      else player.stop();
    }
    setDraft(next);
  }
  function editShot(fields: Partial<typeof shot>) {
    change({
      ...draft,
      shots: draft.shots.map((s) => (s === shot ? { ...s, ...fields } : s)),
    });
  }
  function editLine(fields: Partial<Board["lines"][number]>) {
    change({
      ...draft,
      lines: draft.lines.map((l) => (l === assigned ? { ...l, ...fields } : l)),
    });
  }
  async function ask(value = prompt) {
    const direction = value.trim();
    if (!direction || asking || closing.current) return;
    panel.current?.focus({ preventScroll: true });
    const controller = new AbortController();
    pending.current = controller;
    setAsking(true);
    setError("");
    setAnswer("");
    try {
      if (locked) {
        await unlock(direction);
        setPrompt("");
        return;
      }
      const now = Date.now();
      const seconds = pausedAt();
      const response = await request(
        "direct",
        {
          board: draft,
          expanded,
          inspector: id,
          previous: lastTurn,
          ...(version && {
            outputs: outputContext(draft, resolve, [id]),
            adjusting: adjusting(),
          }),
          playhead: seconds === undefined ? undefined : { id, seconds },
          marks: [{ kind: "group", through: [id], at: now, end: now }],
          speech: [
            spoken.current ?? {
              text: direction,
              start: now,
              end: now,
              focus: [],
            },
          ],
        },
        controller.signal,
      );
      const result = await response.json();
      if (controller.signal.aborted) return;
      const entry = record?.({
        source: "inspector",
        board: draft,
        after: result.board,
        selected: [id],
        typed: !spoken.current,
        text: direction,
        speech: spoken.current ? [spoken.current] : undefined,
        reply: result.report,
        playhead: seconds === undefined ? undefined : { id, seconds },
        changed: result.changed,
        status: result.answer
          ? "answered"
          : result.review
            ? "clarifying"
            : "draft",
      });
      const turn = exchange(
        direction,
        result.report,
        [id],
        result.answer ? "answered" : result.review ? "clarifying" : "applied",
      );
      if (result.answer) {
        remember(turn);
        setPrompt("");
        spoken.current = undefined;
        setAnswer(result.report);
        return;
      }
      if (result.review || !result.changed?.includes(id)) {
        remember(turn);
        return setError(result.report || "Try another adjustment.");
      }
      change(result.board);
      draftEntry.current = entry;
      setAnswer(result.report);
      remember(turn);
      spoken.current = undefined;
      setPrompt("");
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (!controller.signal.aborted) setAsking(false);
    }
  }
  function editCut(fields: Partial<NonNullable<typeof cut>>) {
    change({
      ...draft,
      cuts: draft.cuts.map((c) => (c === cut ? { ...c, ...fields } : c)),
    });
  }
  function timing(offset: number) {
    editCut({
      offset,
      dials: cut?.dials?.filter((d) => !("offset" in d.samples[0])),
    });
  }
  function trim(side: "before" | "after", value: number) {
    if (!cut) return;
    const fields = { [side]: value };
    const { end } = cutTiming(draft, { ...cut, ...fields });
    const fades = (cut.fadeIn ?? 0) + (cut.fadeOut ?? 0);
    // A shorter clip can run out of room for the original ramps.
    // Reduce them together, preserving their relative lengths.
    if (fades > end) {
      fields.fadeIn = Math.round(((cut.fadeIn ?? 0) * end * 100) / fades) / 100;
      fields.fadeOut = Math.round((end - fields.fadeIn) * 100) / 100;
    }
    editCut(fields);
  }
  const isPlaying = player.playing === id;
  const wordingSwitch = assigned && wording && (
    <>
      <button
        type="button"
        role="switch"
        className="wording-switch"
        aria-checked={wording.on}
        aria-describedby={shared ? "shared-wording" : undefined}
        disabled={shared || !assigned.text.trim()}
        title={shared ? undefined : wording.other}
        onClick={() => {
          replay.current = isPlaying && wording.other !== assigned.text;
          editLine({
            text: wording.other,
            wording: {
              ...wording,
              other: assigned.text.trim(),
              on: !wording.on,
            },
          });
        }}
      >
        {wording.name}
        <span aria-hidden="true" />
      </button>
      {shared && (
        <p id="shared-wording" className="quote">
          Several shots use this line. Open {assigned.name} to switch them
          together.
        </p>
      )}
    </>
  );
  const play = (
    <button
      className="mini-play"
      data-preview-toggle={line ? true : undefined}
      disabled={!assigned?.text.trim()}
      aria-label={isPlaying ? "Stop preview" : "Play preview"}
      onClick={() => player.play(id)}
    >
      {isPlaying ? <Pause /> : <Play />}
    </button>
  );
  const reset = (
    <button
      className="icon"
      title="Reset adjustments"
      aria-label="Reset adjustments"
      disabled={!shot?.look && !shot?.dials?.length}
      onClick={() => editShot({ look: undefined, dials: undefined })}
    >
      <Reset />
    </button>
  );
  return (
    <dialog
      ref={modal}
      open={inline || undefined}
      className={inline ? "inspector inline-inspector" : "inspector"}
      aria-label={"Inspect " + describe(board, id)}
      onPointerDownCapture={() => (tabbing.current = false)}
      onCancel={(e) => {
        e.preventDefault();
        exit();
      }}
      onKeyDown={(e) => {
        const target = e.target as HTMLElement;
        const editing = target.closest(
          "textarea, select, input:not([type=range]), [contenteditable]",
        );
        // Let the board distinguish a Space tap from Space + drag, including
        // the first gesture after opening a card or adjusting a dial.
        if (
          inline &&
          !editing &&
          !e.nativeEvent.isComposing &&
          ((e.key === "Escape" &&
            e.currentTarget.closest(".surface[data-gesture]")) ||
            e.key.toLowerCase() === "f" ||
            (e.key === " " &&
              !asking &&
              !listening &&
              !(tabbing.current && target.closest("button,summary"))))
        )
          return;
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Tab") tabbing.current = true;
        if (e.key === "Escape" && listening) {
          e.preventDefault();
          if (!e.repeat) mic.cancel();
          return;
        }
        if (e.key === "Escape" || togglesInspector(e)) {
          e.preventDefault();
          if (!e.repeat) exit(e.key !== "Escape");
          return;
        }
        if (asking || e.metaKey || e.ctrlKey || e.altKey) return;
        if (
          e.key === " " &&
          !listening &&
          !inline &&
          target === panel.current
        ) {
          e.preventDefault();
          if (!e.repeat)
            panel.current
              ?.querySelector<HTMLButtonElement>("[data-preview-toggle]")
              ?.click();
          return;
        }
        if (source || locked) return;
        if (e.key === "Enter" && listening && !target.closest("button")) {
          e.preventDefault();
          if (!e.repeat) voice(true);
        } else if (e.key.toLowerCase() === keys.voice && !editing && !muted) {
          e.preventDefault();
          if (!e.repeat) voice(listening);
        } else if (
          e.key === "Enter" &&
          !e.shiftKey &&
          (e.target === panel.current || e.target === field.current)
        ) {
          e.preventDefault();
          if (!e.repeat) void ask();
        }
      }}
    >
      {!inline && <div className="veil" ref={ground} onClick={() => exit()} />}
      <div
        ref={panel}
        tabIndex={-1}
        className={
          "inspector-panel " +
          (asset
            ? "version-edit"
            : graphic
              ? "graphic-edit"
              : song
                ? "music-edit"
                : shot
                  ? "shot-edit"
                  : cut
                    ? "cut-edit"
                    : "line-edit")
        }
      >
        <div className="inspector-head">
          <span>
            {source
              ? "Composition"
              : version
                ? creating
                  ? "New version"
                  : "Version"
                : graphic
                  ? graphic.style === "media"
                    ? "Overlay"
                    : "Graphic"
                  : song
                    ? "Music"
                    : shot
                      ? slot >= 0
                        ? "Shot " + String(slot + 1).padStart(2, "0")
                        : isStill(shot.image)
                          ? "Image"
                          : "Clip"
                      : cut
                        ? "Joined clip"
                        : "Voiceover"}
          </span>
          <span className="slash">/</span>
          <strong>{describe(draft, id)}</strong>
          <span className="spacer" />
          <button
            className="icon"
            aria-label="Close inspector"
            title="Cancel (Esc)"
            onClick={() => exit()}
          >
            <X />
          </button>
        </div>
        <div className="inspect-content" inert={asking || listening}>
          {source && content && (
            <AssetEdit
              asset={{ ...source, ...details }}
              content={content}
              versions={draft.assets?.flatMap((a) =>
                a.ref === source.ref && a.frame ? [a.frame.format] : [],
              )}
              player={player}
              preview={preview}
              resolve={resolve}
              open={() => exit(true, true)}
              edit={setDetails}
            />
          )}
          {version && content && (
            <FrameEdit
              board={draft}
              asset={version}
              content={content}
              player={player}
              creating={creating}
              preview={preview}
              resolve={resolve}
              open={() => exit(true, true)}
              edit={(frame) =>
                change({
                  ...draft,
                  assets: draft.assets?.map((a) =>
                    a === version
                      ? {
                          ...a,
                          name: formatName(content.title, frame.format),
                          frame,
                        }
                      : a,
                  ),
                })
              }
            />
          )}
          {graphic && (
            <GraphicEdit
              board={draft}
              graphic={graphic}
              include={() => change(includeGraphic(draft, graphic.id))}
              reorder={(where) =>
                change(stackGraphic(draft, graphic.id, where))
              }
              resolve={resolve}
              preview={preview}
              player={player}
              edit={(next) =>
                change({
                  ...draft,
                  graphics: draft.graphics?.map((g) =>
                    g === graphic ? next : g,
                  ),
                })
              }
            />
          )}
          {song && (
            <MusicEdit
              board={draft}
              song={song}
              resolve={resolve}
              preview={preview}
              player={player}
              edit={(s) =>
                change({
                  ...draft,
                  music: draft.music?.map((m) => (m === song ? s : m)),
                })
              }
            />
          )}

          {cut && (
            <div className="inspect-body">
              <div className="visual">
                <div className="asset" ref={preview}>
                  <CutPlayer
                    board={draft}
                    cut={cut}
                    listening={listening}
                    stopReply={player.stopReply}
                  />
                </div>
                <div className="cut-sources">
                  {[cut.first, cut.second].map((id) => {
                    const s = draft.shots.find((s) => s.id === id)!;
                    return (
                      <div key={id}>
                        <span className="related">
                          <Photo image={s.image} look={s.look} />
                        </span>
                        {s.name}
                      </div>
                    );
                  })}
                </div>
                {uses}
              </div>
              <div className="parameters">
                <div className="section-title">
                  <Scissors />
                  <strong>Transition</strong>
                  <span className="spacer" />
                  <button
                    className="icon"
                    aria-label="Reset clip adjustments"
                    title="Reset clip adjustments"
                    onClick={() =>
                      editCut({
                        offset: 0,
                        fade: undefined,
                        fadeIn: undefined,
                        fadeOut: undefined,
                        before: undefined,
                        after: undefined,
                        volume: undefined,
                        dials: undefined,
                      })
                    }
                  >
                    <Reset />
                  </button>
                </div>
                <div className="cut-mode">
                  {["J-cut", "Straight", "L-cut"].map((name, i) => (
                    <button
                      key={name}
                      aria-pressed={Math.sign(cut.offset) === i - 1}
                      onClick={() =>
                        timing((i - 1) * (Math.abs(cut.offset) || 0.6))
                      }
                    >
                      <svg viewBox="0 0 32 20" aria-hidden="true">
                        {[0, 1].map((j) => {
                          const split = j ? 16 + (i - 1) * 7 : 16;
                          return (
                            <g key={j}>
                              <rect
                                width={split - 1}
                                height="8"
                                rx="2"
                                x="0"
                                y={1 + j * 10}
                                fill="currentColor"
                              />
                              <rect
                                width={31 - split}
                                height="8"
                                rx="2"
                                x={split + 1}
                                y={1 + j * 10}
                                fill="currentColor"
                                opacity=".36"
                              />
                            </g>
                          );
                        })}
                      </svg>
                      {name}
                    </button>
                  ))}
                </div>
                <div className="timing-label">
                  <span>Sound cut</span>
                  <output>
                    {cut.offset > 0 ? "+" : ""}
                    {cut.offset.toFixed(2)} s
                  </output>
                </div>
                <input
                  className="offset"
                  type="range"
                  min="-1.5"
                  max="1.5"
                  step=".05"
                  aria-label="Sound cut"
                  value={cut.offset}
                  style={track(cut.offset, -1.5, 1.5)}
                  onDoubleClick={() => timing(0)}
                  onChange={(e) => timing(+e.target.value)}
                />
                <p className="quote">
                  {cut.offset === 0
                    ? "Picture and sound change together."
                    : cut.offset < 0
                      ? "The next clip’s sound starts before the picture changes."
                      : "The first clip’s sound continues into the next picture."}
                </p>
                {length && (cut.before != null || cut.after != null) && (
                  <div className="extra-dials">
                    <Dial
                      label="Before cut"
                      min={0.25}
                      max={length.firstDuration}
                      step={0.01}
                      value={length.split}
                      reset={length.firstDuration}
                      display={length.split.toFixed(2) + " s"}
                      change={(value) => trim("before", value)}
                    />
                    <Dial
                      label="After cut"
                      min={0.25}
                      max={length.secondDuration}
                      step={0.01}
                      value={cut.after ?? length.secondDuration}
                      reset={length.secondDuration}
                      display={
                        (cut.after ?? length.secondDuration).toFixed(2) + " s"
                      }
                      change={(value) => trim("after", value)}
                    />
                  </div>
                )}
                {length && (cut.fadeIn != null || cut.fadeOut != null) && (
                  <div className="extra-dials">
                    {(["fadeIn", "fadeOut"] as const).map((key) => (
                      <Dial
                        key={key}
                        label={key === "fadeIn" ? "Fade in" : "Fade out"}
                        value={cut[key] ?? 0}
                        min={0}
                        step={0.01}
                        max={Math.max(
                          0,
                          Math.min(
                            5,
                            length.end -
                              (cut[key === "fadeIn" ? "fadeOut" : "fadeIn"] ??
                                0),
                          ),
                        )}
                        display={(cut[key] ?? 0).toFixed(2) + " s"}
                        change={(value) => editCut({ [key]: value })}
                      />
                    ))}
                  </div>
                )}
                {!!cut.dials?.length && (
                  <div className="extra-dials">
                    {cut.dials.map((d) => (
                      <Dial
                        key={d.name}
                        label={d.name}
                        min={0}
                        value={d.amount}
                        display={playbackUnit(d.samples[d.amount])}
                        change={(amount) =>
                          editCut({
                            dials: cut.dials?.map((x) =>
                              d === x ? { ...x, amount } : x,
                            ),
                            ...d.samples[amount],
                          })
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
          {shot && (
            <div className="inspect-body">
              <div className="visual">
                <div ref={preview} className="asset">
                  <ShotPreview
                    board={
                      compare
                        ? {
                            ...draft,
                            shots: draft.shots.map((s) =>
                              s === shot ? { ...s, look: undefined } : s,
                            ),
                          }
                        : draft
                    }
                    shot={compare ? { ...shot, look: undefined } : shot}
                    player={player}
                  />
                </div>
                {(swaps.length > 0 || uses || shot.look) && (
                  <div className="asset-foot">
                    {uses}
                    {swaps.length > 0 && (
                      <>
                        <ArrowLeftRight /> Swap with
                        <div className="swap-strip">
                          {swaps.map((s) => (
                            <button
                              key={s.id}
                              className="swap"
                              title={"Swap with " + s.name}
                              aria-label={"Swap with " + s.name}
                              onClick={() =>
                                change(swapPictures(draft, shot, s))
                              }
                            >
                              <Photo image={s.image} look={s.look} />
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                    {shot.look && (
                      <>
                        <span className="spacer" />
                        <button
                          className="compare"
                          aria-pressed={compare}
                          onClick={() => setCompare(!compare)}
                        >
                          <Columns />
                          {compare ? "Edited" : "Original"}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
              <div className="parameters">
                <div className="section-title">
                  {look.name === neutral.name ? <Sliders /> : <Sparkles />}
                  <strong>{look.name}</strong>
                  <span className="spacer" />
                  {reset}
                </div>
                {shot.dials?.map((d) => (
                  <Dial
                    key={d.name}
                    label={d.name}
                    min={0}
                    value={d.amount}
                    change={(amount) =>
                      editShot({
                        dials: shot.dials?.map((x) =>
                          d === x ? { ...x, amount } : x,
                        ),
                        look: { ...look, ...d.samples[amount] },
                      })
                    }
                  />
                ))}
                {look.controls
                  .filter(
                    (key) => !shot.dials?.some((d) => key in d.samples[0]),
                  )
                  .map((key) => (
                    <Dial
                      key={key}
                      label={key[0].toUpperCase() + key.slice(1)}
                      value={look[key]}
                      change={(value) =>
                        editShot({ look: { ...look, [key]: value } })
                      }
                    />
                  ))}
                {draft.sections && (
                  <Dial
                    label="Duration"
                    value={shotDuration(draft, id)}
                    min={minimumDuration(draft, id)}
                    max={Math.max(
                      shotDuration(board, id),
                      pictureLimit(shot.image),
                    )}
                    step={0.05}
                    reset={shotDuration(board, id)}
                    change={(duration) => editShot({ duration })}
                    display={shotDuration(draft, id) + " s"}
                  />
                )}
                <div className="inspect-audio">
                  {play}
                  <label>
                    Voiceover
                    <select
                      aria-label="Voiceover"
                      value={shot.line}
                      onChange={(e) =>
                        editShot({
                          line: e.target.value,
                          voiceEnd: undefined,
                          voiceDelay: undefined,
                        })
                      }
                    >
                      <option value="">No voiceover</option>
                      {draft.lines.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {!shot.line && !isStill(shot.image) && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => editShot({ sourceMuted: !shot.sourceMuted })}
                  >
                    {shot.sourceMuted
                      ? "Restore source sound"
                      : "Mute source sound"}
                  </button>
                )}
                {wordingSwitch}
                <p className="quote">{assigned?.text}</p>
                {defaultVoice && shot.line !== defaultVoice.id && (
                  <button
                    className="text-button"
                    onClick={() =>
                      editShot({
                        line: defaultVoice.id,
                        voiceEnd: undefined,
                        voiceDelay: undefined,
                      })
                    }
                  >
                    Restore {defaultVoice.name}
                  </button>
                )}
              </div>
            </div>
          )}
          {line && (
            <div className="inspect-body">
              <div className="visual" ref={preview}>
                <div className="script-preview">
                  <div className="script-bar">
                    {play} {line.name}
                    <span className="spacer" />
                    {line.text.length} / 120
                  </div>
                  <textarea
                    aria-label="Script wording"
                    maxLength={120}
                    value={line.text}
                    onChange={(e) => editLine({ text: e.target.value })}
                  />
                  <div className="script-bar">
                    {count} {count === 1 ? "word" : "words"}
                    <span className="spacer" />
                    {original !== undefined && (
                      <button
                        className="text-button"
                        onClick={() => editLine({ text: original })}
                        disabled={line.text === original}
                      >
                        Restore original
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div className="parameters">
                <div className="section-title">
                  <AudioLines />
                  <strong>Voice</strong>
                </div>
                <div className="voice-select">
                  <i className={"swatch v" + line.voice} />
                  <select
                    value={line.voice}
                    aria-label="Voice"
                    onChange={(e) => editLine({ voice: +e.target.value })}
                  >
                    {voices.map((v, j) => (
                      <option key={v} value={j}>
                        {v} · {delivery[j]}
                      </option>
                    ))}
                  </select>
                </div>
                {wordingSwitch}
                {line.performance &&
                  performanceTake?.text === line.text &&
                  performanceTake.voice === line.voice && (
                    <button
                      type="button"
                      className="wording-switch"
                      role="switch"
                      aria-checked={!performanceTake.off}
                      onClick={() => {
                        replay.current = isPlaying;
                        editLine({
                          performance: {
                            ...performanceTake,
                            off: !performanceTake.off,
                          },
                        });
                      }}
                    >
                      Use my retake
                      <span aria-hidden="true" />
                    </button>
                  )}
                {mix && <p className="quote">{mix}</p>}
                {line.dials?.map((d) => (
                  <Dial
                    key={d.name}
                    label={d.name}
                    min={0}
                    value={d.amount}
                    display={playbackUnit(d.samples[d.amount])}
                    change={(amount) =>
                      editLine({
                        dials: line.dials?.map((x) =>
                          d === x ? { ...x, amount } : x,
                        ),
                        sound: { ...line.sound, ...d.samples[amount] },
                      })
                    }
                  />
                ))}
                {(!!line.dials?.length || !!mix) && (
                  <button
                    className="text-button"
                    onClick={() =>
                      editLine({ dials: undefined, sound: undefined })
                    }
                  >
                    Reset playback
                  </button>
                )}
                <ReadTiming board={draft} id={line.id} change={change} />
              </div>
            </div>
          )}
        </div>
        {error && (
          <div role="status" className="inspect-message">
            {error}
          </div>
        )}
        {answer && !error && (
          <div role="status" className="inspect-message proposal">
            {answer}
          </div>
        )}
        {mic.recording && mic.answer && (
          <div role="status" className="inspect-message proposal">
            {mic.answer}
          </div>
        )}
        <div className="inspector-foot">
          {source ? null : locked && !showCode ? (
            <button onClick={() => setShowCode(true)}>
              <LockKeyhole />
              Unlock to ask for controls
            </button>
          ) : (
            <form
              className="ask-control"
              onSubmit={(e) => {
                e.preventDefault();
                if (listening) voice(true);
                else void ask();
              }}
            >
              {asking ? (
                <Spinner className="spin" />
              ) : locked ? (
                <LockKeyhole />
              ) : (
                <button
                  className="ask-voice"
                  type="button"
                  aria-label={mic.recording ? "Stop voice" : "Start voice"}
                  title={`Toggle voice (${keys.voice.toUpperCase()})`}
                  aria-pressed={mic.recording}
                  disabled={mic.busy || muted}
                  onClick={() => voice()}
                >
                  {mic.recording ? <Stop /> : <Mic />}
                </button>
              )}
              {locked ? (
                <input
                  autoFocus
                  aria-label="Private demo code"
                  placeholder="Private demo code"
                  type="password"
                  maxLength={340}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  disabled={asking}
                />
              ) : (
                <textarea
                  ref={field}
                  rows={1}
                  aria-label="Ask for a control"
                  maxLength={340}
                  placeholder={
                    listening
                      ? mic.recording
                        ? "Listening…"
                        : mic.pending.current
                          ? "Finishing…"
                          : "Connecting…"
                      : version
                        ? "Ask to reframe a picture or move a title…"
                        : graphic
                          ? graphic.style === "media"
                            ? "Ask to move or time this overlay…"
                            : "Ask to move, style or time this graphic…"
                          : song
                            ? "Ask for a mix, like duck under speech…"
                            : cut
                              ? "Ask for a control, like a crossfade…"
                              : shot
                                ? "Ask for a control, like golden hour…"
                                : "Ask for a control, like pace…"
                  }
                  readOnly={listening}
                  value={
                    listening
                      ? [prompt, mic.partial].filter(Boolean).join(" ")
                      : prompt
                  }
                  onChange={(e) => {
                    const text = e.target.value;
                    // Preserve the take's timing after editing the words.
                    if (spoken.current) {
                      const { start, end } = spoken.current;
                      spoken.current = text.trim()
                        ? { start, end, text: text.trim(), focus: [] }
                        : undefined;
                    }
                    setPrompt(text);
                  }}
                  disabled={asking}
                />
              )}
              <button
                type="submit"
                aria-label={locked ? "Unlock" : "Add control"}
                disabled={
                  asking || mic.busy || (!mic.recording && !prompt.trim())
                }
              >
                <ArrowUp />
              </button>
            </form>
          )}
          <span className="spacer" />
          {!inline && <button onClick={() => exit()}>Cancel</button>}
          <button
            className="dark"
            aria-keyshortcuts={inline ? inspectKeys : undefined}
            title={
              inline ? "Apply and minimize (" + inspectKey + ")" : undefined
            }
            disabled={asking || listening || (!!line && !line.text.trim())}
            onClick={() => exit(true)}
          >
            <Check />
            {creating ? (version ? "Create version" : "Add graphic") : "Done"}
            {inline && <kbd aria-hidden>{inspectKey}</kbd>}
          </button>
        </div>
      </div>
    </dialog>
  );
}
