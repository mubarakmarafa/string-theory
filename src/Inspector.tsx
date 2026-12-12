import { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  ArrowUp,
  LockKeyhole,
  Scissors,
  LoaderCircle,
  AudioLines,
  Check,
  Columns2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { type Board, lines, voices, neutral, timings, describe } from "./model";
import { Photo, Motion } from "./Photo";
import { turn } from "./turn";
import { CutPlayer } from "./CutPlayer";
import { request, usePlayer } from "./audio";
import "./inspector.css";

function replacePicture(
  shot: Board["shots"][number],
  source: Board["shots"][number],
) {
  const { image, look, name, dials } = source;
  return { ...shot, image, look, name, dials };
}

function track(value: number, min: number, max: number) {
  const at = (n: number) => (100 * (n - min)) / (max - min);
  const zero = Math.max(min, Math.min(max, 0));
  return {
    backgroundImage: `linear-gradient(to right,#e7e7e8 ${at(Math.min(zero, value))}%,#323232 0,#323232 ${at(Math.max(zero, value))}%,#e7e7e8 0)`,
  };
}
export function Dial({
  label,
  value,
  change,
  min = -100,
  max = 100,
}: {
  label: string;
  value: number;
  change: (v: number) => void;
  min?: number;
  max?: number;
}) {
  const zero = Math.max(min, Math.min(max, 0));
  return (
    <label className="adjust">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        aria-label={label}
        style={track(value, min, max)}
        onDoubleClick={() => change(zero)}
        onChange={(e) => change(+e.target.value)}
      />
      <output>
        {value > 0 && min < 0 ? "+" : ""}
        {value}
      </output>
    </label>
  );
}

export function Inspector({
  board,
  id,
  close,
  locked,
  unlock,
}: {
  locked: boolean;
  unlock: (code: string) => Promise<void>;
  board: Board;
  id: string;
  close: (next?: Board) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null),
    panel = useRef<HTMLDivElement>(null),
    preview = useRef<HTMLDivElement>(null),
    ground = useRef<HTMLDivElement>(null);
  const run = useRef<ReturnType<typeof turn> | null>(null),
    closing = useRef(false);
  const [draft, setDraft] = useState(board);
  const [showCode, setShowCode] = useState(false);
  const [asking, setAsking] = useState(false);
  const [prompt, setPrompt] = useState("");
  const pending = useRef<AbortController | null>(null);
  const [error, setError] = useState("");
  const player = usePlayer(draft, setError);
  const [compare, setCompare] = useState(false);
  const i = draft.shots.findIndex((s) => s.id === id);
  const shot = draft.shots[i],
    line = draft.lines.find((l) => l.id === id);
  const cut = draft.cuts.find((c) => c.id === id);
  const look = shot?.look ?? neutral;
  const source = () =>
    document.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
  function flip(back: boolean) {
    run.current = turn(
      source(),
      panel.current!,
      preview.current!,
      ground.current!,
      back,
    );
    return run.current.finished;
  }
  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    panel.current?.focus({ preventScroll: true });
    void flip(false);
    return () => {
      pending.current?.abort();
      run.current?.cancel();
      dialog.close();
    };
  }, []);
  function exit(save = false) {
    if (closing.current) return;
    if (save && line && !line.text.trim()) return;
    closing.current = true;
    pending.current?.abort();
    player.stop();
    const next = line
      ? {
          ...draft,
          lines: draft.lines.map((l) =>
            l === line ? { ...l, text: l.text.trim() } : l,
          ),
        }
      : draft;
    void flip(true).then(() =>
      close(
        save && JSON.stringify(next) !== JSON.stringify(board)
          ? next
          : undefined,
      ),
    );
  }
  function change(next: Board) {
    setCompare(false);
    setError("");
    if (player.playing) {
      const take = line && next.lines.find((item) => item.id === id);
      if (
        take &&
        player.playing === id &&
        take.text === line.text &&
        take.voice === line.voice &&
        (take.sound?.start ?? 0) === (line.sound?.start ?? 0)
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
      lines: draft.lines.map((l) => (l === line ? { ...l, ...fields } : l)),
    });
  }
  async function ask() {
    const direction = prompt.trim();
    if (!direction || asking) return;
    const controller = new AbortController();
    pending.current = controller;
    setAsking(true);
    setError("");
    try {
      if (locked) {
        await unlock(direction);
        setPrompt("");
        return;
      }
      const now = Date.now();
      const response = await request(
        "direct",
        {
          board: draft,
          inspector: id,
          marks: [{ kind: "group", through: [id], at: now, end: now }],
          speech: [{ text: direction, start: now, end: now, focus: [] }],
        },
        controller.signal,
      );
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (result.review || !result.changed?.includes(id))
        return setError(result.report || "Try another adjustment.");
      change(result.board);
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
  function swap(other: typeof shot) {
    change({
      ...draft,
      shots: draft.shots.map((s) =>
        s === shot
          ? replacePicture(s, other)
          : s === other
            ? replacePicture(s, shot)
            : s,
      ),
    });
  }
  const isPlaying = player.playing === id;
  const play = (
    <button
      className="mini-play"
      disabled={!!line && !line.text.trim()}
      aria-label={isPlaying ? "Stop preview" : "Play preview"}
      onClick={() => player.play(id)}
    >
      {isPlaying ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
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
      <RotateCcw />
    </button>
  );
  return (
    <dialog
      ref={modal}
      className="inspector"
      aria-label={"Inspect " + describe(board, id)}
      onCancel={(e) => {
        e.preventDefault();
        exit();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (
          e.key === "Escape" ||
          ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "i")
        ) {
          e.preventDefault();
          if (!e.repeat) exit();
        }
      }}
    >
      <div className="veil" ref={ground} onClick={() => exit()} />
      <div
        ref={panel}
        tabIndex={-1}
        className={
          "inspector-panel " +
          (shot ? "shot-edit" : cut ? "cut-edit" : "line-edit")
        }
      >
        <div className="inspector-head">
          <span>
            {shot
              ? "Shot " + String(i + 1).padStart(2, "0")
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
        <div inert={asking}>
          {cut && (
            <div className="inspect-body">
              <div className="visual">
                <div className="asset" ref={preview}>
                  <CutPlayer board={draft} cut={cut} />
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
              </div>
              <div className="parameters">
                <div className="section-title">
                  <Scissors />
                  <strong>Transition</strong>
                  <span className="spacer" />
                  <button
                    className="icon"
                    aria-label="Reset transition"
                    title="Reset transition"
                    onClick={() =>
                      editCut({
                        offset: 0,
                        fade: undefined,
                        volume: undefined,
                        dials: undefined,
                      })
                    }
                  >
                    <RotateCcw />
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
                {!!cut.dials?.length && (
                  <div className="extra-dials">
                    {cut.dials.map((d) => (
                      <Dial
                        key={d.name}
                        label={d.name}
                        min={0}
                        value={d.amount}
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
                  <Photo
                    image={shot.image}
                    look={compare ? undefined : shot.look}
                  />
                  {isPlaying && (
                    <Motion
                      image={shot.image}
                      look={compare ? undefined : shot.look}
                    />
                  )}
                  <span className="stamp">{timings[i + 1] - timings[i]}s</span>
                </div>
                <div className="asset-foot">
                  <ArrowLeftRight />
                  Swap with
                  {draft.shots
                    .filter((s) => s !== shot)
                    .map((s) => (
                      <button
                        key={s.id}
                        className="swap"
                        title={"Swap with " + s.name}
                        aria-label={"Swap with " + s.name}
                        onClick={() => swap(s)}
                      >
                        <Photo image={s.image} look={s.look} />
                      </button>
                    ))}
                  <span className="spacer" />
                  <button
                    className="compare"
                    disabled={!shot.look}
                    aria-pressed={compare}
                    onClick={() => setCompare(!compare)}
                  >
                    <Columns2 />
                    {compare ? "Edited" : "Original"}
                  </button>
                </div>
              </div>
              <div className="parameters">
                <div className="section-title">
                  {look.name === neutral.name ? (
                    <SlidersHorizontal />
                  ) : (
                    <Sparkles />
                  )}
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
                <div className="inspect-audio">
                  {play}
                  <label>
                    Voiceover
                    <select
                      aria-label="Voiceover"
                      value={shot.line}
                      onChange={(e) => editShot({ line: e.target.value })}
                    >
                      {draft.lines.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="quote">
                  {draft.lines.find((l) => l.id === shot.line)?.text}
                </p>
                {shot.line !== draft.lines[i].id && (
                  <button
                    className="text-button"
                    onClick={() => editShot({ line: draft.lines[i].id })}
                  >
                    Restore {draft.lines[i].name}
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
                    {line.text.trim().split(/\s+/).filter(Boolean).length} words
                    <span className="spacer" />
                    <button
                      className="text-button"
                      onClick={() =>
                        editLine({ text: lines[draft.lines.indexOf(line)] })
                      }
                      disabled={line.text === lines[draft.lines.indexOf(line)]}
                    >
                      Restore original
                    </button>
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
                        {v} · {j ? "Deep" : "Warm"}
                      </option>
                    ))}
                  </select>
                </div>
                {line.dials?.map((d) => (
                  <Dial
                    key={d.name}
                    label={d.name}
                    min={0}
                    value={d.amount}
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
                {!!line.dials?.length && (
                  <button
                    className="text-button"
                    onClick={() =>
                      editLine({ dials: undefined, sound: undefined })
                    }
                  >
                    Reset playback
                  </button>
                )}
                <div className="line-shots">
                  <strong>Used in</strong>
                  {draft.shots
                    .filter((s) => s.line === line.id)
                    .map((s) => (
                      <div key={s.id}>
                        <span className="related">
                          <Photo image={s.image} look={s.look} />
                        </span>
                        {s.name}
                      </div>
                    ))}
                  {!draft.shots.some((s) => s.line === line.id) && (
                    <p className="quote">No shots use this line yet.</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
        {error && (
          <div role="status" className="inspect-message">
            {error}
          </div>
        )}
        <div className="inspector-foot">
          {locked && !showCode ? (
            <button onClick={() => setShowCode(true)}>
              <LockKeyhole />
              Unlock to ask for controls
            </button>
          ) : (
            <form
              className="ask-control"
              onSubmit={(e) => {
                e.preventDefault();
                void ask();
              }}
            >
              {asking ? (
                <LoaderCircle className="spin" />
              ) : locked ? (
                <LockKeyhole />
              ) : (
                <Sparkles />
              )}
              <input
                key={String(locked)}
                autoFocus={locked && showCode}
                aria-label={locked ? "Private demo code" : "Ask for a control"}
                type={locked ? "password" : "text"}
                maxLength={340}
                placeholder={
                  locked
                    ? "Private demo code"
                    : cut
                      ? "Ask for a control, like a crossfade…"
                      : shot
                        ? "Ask for a control, like golden hour…"
                        : "Ask for a control, like pace…"
                }
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                disabled={asking}
              />
              <button
                type="submit"
                aria-label={locked ? "Unlock" : "Add control"}
                disabled={asking || !prompt.trim()}
              >
                <ArrowUp />
              </button>
            </form>
          )}
          <span className="spacer" />
          <button onClick={() => exit()}>Cancel</button>
          <button
            className="dark"
            disabled={asking || (!!line && !line.text.trim())}
            onClick={() => exit(true)}
          >
            <Check />
            Done
          </button>
        </div>
      </div>
    </dialog>
  );
}
