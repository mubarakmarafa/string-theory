import { useLayoutEffect, useRef, useState } from "react";
import { Check, Mic, Play, Reset, Spinner, Stop, X } from "./icons";
import { request, type usePlayer } from "./audio";
import { voices, type Board, type PerformanceTake } from "./model";
import { createTakeRecorder } from "./takeRecorder";
import { takeLimit } from "./takePcm.mjs";
import { audition, withPerformance, type VoiceLine } from "./retake";
import {
  discardPerformance,
  savePerformance,
  stagePerformance,
} from "./performanceAudio";
import "./retake.css";

type Step =
  | "ready"
  | "opening"
  | "recording"
  | "limit"
  | "converting"
  | "compare"
  | "retry"
  | "saving";
type Recorder = ReturnType<typeof createTakeRecorder>;
type Choice = "Current" | "Retake";
const seconds = (s: number) => +s.toFixed(2) + "s";

function Clock() {
  const [time, show] = useState(0);
  useLayoutEffect(() => {
    const at = performance.now();
    const interval = setInterval(
      () =>
        show(Math.min(takeLimit, Math.floor((performance.now() - at) / 1000))),
      200,
    );
    return () => clearInterval(interval);
  }, []);
  return (
    <span aria-hidden className="take-clock">
      0:{String(time).padStart(2, "0")}
    </span>
  );
}

export function RetakeShelf({
  line,
  board,
  player,
  immediate,
  meter,
  preview,
  keep,
  close,
}: {
  line: VoiceLine;
  board: Board;
  player: ReturnType<typeof usePlayer>;
  immediate: boolean;
  meter: (level: Recorder["level"]) => void;
  preview: (board?: Board) => void;
  keep: (board: Board) => boolean;
  close: () => void;
}) {
  const [step, setStep] = useState<Step>("ready");
  const [error, warn] = useState("");
  const [choice, choose] = useState<Choice>("Retake");
  const [solo, setSolo] = useState(false);
  const recorder = useRef<Recorder>(null);
  const controller = useRef<AbortController>(null);
  const candidate = useRef<PerformanceTake>(null);
  const retry = useRef<string>(undefined);
  const available = useRef(true);
  const current = audition(board, line.id);
  const take = candidate.current;
  const next = take && audition(withPerformance(board, line, take), line.id);
  const playing = !!player.playing;
  const recording = step === "recording";
  const comparing = step === "compare" || step === "saving";
  const converting = step === "converting";
  const blocked = step === "saving" || converting || step === "opening";
  const recordable = step === "ready" || step === "retry" || step === "compare";
  const voice = voices[line.voice];

  function release() {
    recorder.current?.cancel();
    recorder.current = null;
    controller.current?.abort();
    controller.current = null;
    retry.current = undefined;
    if (candidate.current) discardPerformance(candidate.current);
    candidate.current = null;
    player.stop();
  }

  async function record() {
    if (!recordable || document.hidden) return;
    release();
    preview();
    warn("");
    setStep("opening");
    const input = createTakeRecorder({
      onLimit: () => setStep("limit"),
      onError: (error) => {
        if (recorder.current !== input) return;
        warn(error.message);
        setStep("ready");
      },
    });
    recorder.current = input;
    meter(input.level);
    try {
      await input.start();
      if (recorder.current === input) setStep("recording");
    } catch (e) {
      if (recorder.current !== input) return;
      warn((e as Error).message);
      setStep("ready");
    }
  }

  function play(
    which: Choice,
    read: ReturnType<typeof audition>,
    alone = solo,
  ) {
    choose(which);
    preview(which === "Retake" ? read.board : undefined);
    const cue = !alone && read.cue;
    // A muted line should still be audible when listening in isolation.
    const playback =
      !cue && line.sound?.volume === 0
        ? {
            ...read.board,
            lines: read.board.lines.map((l) =>
              l.id === line.id ? { ...l, sound: { ...l.sound, volume: 1 } } : l,
            ),
          }
        : read.board;
    player.play(cue ? "board" : line.id, cue ? cue.from : 0, undefined, {
      board: playback,
      until: cue ? cue.until : undefined,
    });
  }

  async function send() {
    if (controller.current) return;
    const job = new AbortController();
    controller.current = job;
    warn("");
    setStep("converting");
    try {
      const data = retry.current ?? (await recorder.current!.stop());
      job.signal.throwIfAborted();
      retry.current = data;
      const response = await request(
        "perform",
        { voice: line.voice, data },
        AbortSignal.any([job.signal, AbortSignal.timeout(40000)]),
      );
      const converted = await stagePerformance(await response.blob(), line);
      if (job.signal.aborted) return discardPerformance(converted);
      retry.current = undefined;
      candidate.current = converted;
      const read = audition(withPerformance(board, line, converted), line.id);
      setStep("compare");
      const alone = !read.cue || !current.cue;
      setSolo(alone);
      if (read.seconds && !document.hidden) play("Retake", read, alone);
    } catch (e) {
      if (job.signal.aborted) return;
      warn(
        (e as Error).name === "TimeoutError"
          ? "That took too long. You can resend this recording."
          : (e as Error).message,
      );
      setStep(retry.current ? "retry" : "ready");
    } finally {
      if (controller.current === job) controller.current = null;
    }
  }

  async function save() {
    if (!take || !next || next.problem || step !== "compare") return;
    setStep("saving");
    player.stop();
    try {
      await savePerformance(take);
      if (!available.current || keep(next.board)) return;
      warn("Couldn’t apply this take. The current read is unchanged.");
    } catch (e) {
      warn((e as Error).message);
    }
    if (available.current) setStep("compare");
  }

  useLayoutEffect(() => {
    available.current = true;
    if (immediate) void record();
    return () => {
      available.current = false;
      release();
    };
  }, []);

  useLayoutEffect(() => {
    function suspend() {
      if (recording || step === "opening") {
        release();
        warn("Recording stopped when you left the board.");
        setStep("ready");
      } else player.stop();
    }
    const hidden = () => {
      if (document.hidden) suspend();
    };
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.isComposing ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (e.target as Element)?.closest?.(
          "input,textarea,select,[contenteditable],.dialkit-root,dialog,.popover",
        )
      )
        return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (step !== "saving") close();
        return;
      }
      if (e.key === "Enter" && (e.target as Element)?.closest?.("button,a"))
        return;
      if (e.key !== "Enter" && e.key !== "/") return;
      e.preventDefault();
      if (blocked) return;
      if (recording || step === "limit" || step === "retry") void send();
      else if (e.key === "Enter") {
        if (step === "ready") void record();
        if (next && !next.problem) void save();
      }
    }
    document.addEventListener("keydown", key);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", suspend);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", suspend);
    };
  });

  function listen(which: Choice, read: ReturnType<typeof audition>) {
    const active = choice === which && playing;
    return (
      <button
        className="take-play"
        aria-label={
          (active ? "Stop " : "Play ") +
          (which === "Current" ? "current take" : "retake")
        }
        aria-pressed={choice === which}
        disabled={step === "saving" || read.seconds === 0}
        onClick={() => (active ? player.stop() : play(which, read))}
      >
        {active ? <Stop /> : <Play />}
        {which}
        {read.seconds !== undefined && <span>{seconds(read.seconds)}</span>}
      </button>
    );
  }
  const state = {
    ready: "Ready",
    opening: "Connecting mic…",
    recording: "Recording",
    limit: "Time’s up",
    converting: "Matching voice…",
    compare: "Compare takes",
    retry: "Recording ready",
    saving: "Saving…",
  }[step];

  return (
    <section
      className="retake-shelf"
      data-step={step}
      aria-label="Voice retake"
      onMouseDown={(e) => {
        if ((e.target as Element).closest("button")) e.preventDefault();
      }}
    >
      <div className="take-top">
        <span className="take-status" role="status">
          {recording && <i aria-hidden />}
          {blocked && <Spinner className="spinner" />}
          {state}
        </span>
        {recording && <Clock />}
        <span className="take-name" title={line.name}>
          {line.name}
        </span>
        <button
          aria-label="Discard retake"
          title="Discard retake (Esc)"
          onClick={close}
          disabled={step === "saving"}
        >
          <X />
        </button>
      </div>
      <p className="take-script" dir="auto">
        {line.text}
      </p>
      {(error || next?.problem) && (
        <p className="take-error" role="alert">
          {error || next?.problem}
        </p>
      )}
      {comparing && next && (
        <div className="take-pair">
          {listen("Current", current)}
          {listen("Retake", next)}
        </div>
      )}
      <div className="take-actions">
        {next?.cue && current.cue ? (
          <button
            className="take-context"
            aria-pressed={!solo}
            title="Hear the line with the film and mix"
            onClick={() => {
              setSolo(!solo);
              if (playing)
                play(choice, choice === "Current" ? current : next, !solo);
            }}
          >
            <span aria-hidden />
            In context
          </button>
        ) : (
          <span className="take-detail">
            {step === "limit"
              ? "30s limit · Ready to send"
              : "Voice · " +
                voice +
                (line.sound?.volume === 0
                  ? " · Muted in mix"
                  : current.room
                    ? " · " + seconds(current.room) + " available"
                    : "")}
          </span>
        )}
        {recordable && (
          <button
            className={step === "ready" ? "send" : "take-again"}
            onClick={record}
            disabled={blocked}
          >
            {step === "ready" ? (
              <>
                <Mic /> Record
              </>
            ) : (
              <>
                <Reset /> Try again
              </>
            )}
          </button>
        )}
        {(recording || step === "limit" || step === "retry") && (
          <button className="send" onClick={send} aria-keyshortcuts="Enter /">
            {step === "retry" ? "Resend" : "Send take"}{" "}
            <kbd aria-hidden>Enter</kbd>
          </button>
        )}
        {next && (
          <button
            className="send"
            aria-label="Keep retake"
            title="Keep retake (Enter)"
            onClick={save}
            disabled={blocked || !!next.problem}
          >
            <Check /> Keep retake
          </button>
        )}
      </div>
    </section>
  );
}
