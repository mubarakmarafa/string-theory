import { useRef, useState, useEffect, useCallback } from "react";
import {
  type Board,
  type Sound,
  type Speech,
  lines,
  timings,
  alignSpeech,
} from "./model";
import { liveTake } from "./live";
import { VoiceMeter } from "./voiceWave";

export async function request(
  action: string,
  body: object,
  signal?: AbortSignal,
) {
  const response = await fetch("/api/studio", {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      "X-Demo": sessionStorage.getItem("demo") ?? "",
    },
    body: JSON.stringify({ action, ...body }),
  });
  if (!response.ok)
    throw Error(
      (await response.json().catch(() => null))?.error ||
        "Could not reach the studio. Try again.",
    );
  return response;
}
const cache = new Map<string, string>();
export function usePlayer(board: Board, notice: (s: string) => void) {
  const [media] = useState(() => new Audio());
  const [replyLevel] = useState(() => new VoiceMeter());
  const speaking = useRef(false);
  const run = useRef(0),
    timer = useRef(0);
  const [preview, setPreview] = useState("");
  const [playing, setPlaying] = useState(""),
    [elapsed, setElapsed] = useState(0);
  const release = useCallback(() => {
    clearInterval(timer.current);
    run.current++;
    media.onended = null;
    media.pause();
    speaking.current = false;
    replyLevel.stop();
  }, [media, replyLevel]);
  useEffect(() => release, [release]);
  function stop() {
    release();
    setPlaying("");
    setPreview("");
    setElapsed(0);
  }
  function previewClip(id: string) {
    stop();
    setPreview(id);
  }
  function finishClip(error?: string) {
    setPreview("");
    if (error) notice(error);
  }
  async function playText(
    text: string,
    voice = 0,
    preview = "reply",
    sound?: Sound,
  ) {
    const id = run.current;
    const i = lines.indexOf(text),
      key = voice + text;
    let url = i >= 0 ? "/take-" + voice + "-" + i + ".mp3" : cache.get(key);
    if (!url) {
      const r = await request("speak", { text, voice });
      url = URL.createObjectURL(await r.blob());
      cache.set(key, url);
    }
    if (run.current !== id) return;
    const a = media;
    a.src = url;
    // Reuse the original take. A new source can reset the playback rate as
    // it loads, so set both rates on each cue, including spoken replies.
    a.defaultPlaybackRate = a.playbackRate = sound?.rate ?? 1;
    a.volume = sound?.volume ?? 1;
    a.currentTime = sound?.start ?? 0;
    a.onended = () => {
      if (preview !== "board" && id === run.current) stop();
    };
    await a.play();
    if (preview === "reply" && id === run.current) {
      speaking.current = true;
      // Meter a copy so analysis can never interrupt confirmation playback.
      const source = a as HTMLAudioElement & {
        captureStream?: () => MediaStream;
      };
      try {
        if (source.captureStream)
          replyLevel.start(source.captureStream(), "owned");
      } catch {
        // Some browsers can play a response but cannot expose its samples.
      }
    }
  }
  function play(id: string) {
    stop();
    if (playing === id) return;
    setPlaying(id);
    const shot = board.shots.find((s) => s.id === id);
    function cue(line: string) {
      // Late speech from an earlier cue must not replace the current line.
      const token = ++run.current;
      const obj = board.lines.find((l) => l.id === line)!;
      playText(obj.text, obj.voice, id, obj.sound).catch((err) => {
        if (token === run.current) {
          stop();
          notice(err.message);
        }
      });
    }
    if (id !== "board") {
      cue(shot?.line ?? id);
      return;
    }
    const origin = performance.now();
    let index = -1;
    timer.current = window.setInterval(() => {
      const t = (performance.now() - origin) / 1000;
      if (t >= 30) return stop();
      setElapsed(t);
      const next = timings.findLastIndex((v) => v <= t);
      if (next !== index) {
        index = next;
        cue(board.shots[next].line);
      }
    }, 60);
  }
  return {
    playing,
    elapsed,
    play,
    stop,
    playText,
    replyLevel,
    speaking,
    preview,
    previewClip,
    finishClip,
  };
}

async function transcribe(
  blob: Blob,
): Promise<{ text: string; words: { start: number; text: string }[] }> {
  const reader = new FileReader();
  const data = await new Promise<string>((ok, fail) => {
    reader.onload = () => ok(String(reader.result).split(",")[1]);
    reader.onerror = fail;
    reader.readAsDataURL(blob);
  });
  return await (await request("listen", { data, type: blob.type })).json();
}

export function useSpeech(
  onSegment: (s: Speech) => void,
  onDiscard: (start: number) => void,
  notice: (s: string) => void,
  context: () => string,
) {
  const latest = useRef(context);
  latest.current = context;
  const live = useRef<ReturnType<typeof liveTake> | null>(null);
  const [partial, setPartial] = useState(""),
    [answer, setAnswer] = useState(""),
    [delayed, setDelayed] = useState(false),
    [offline, setOffline] = useState(false);
  const [replyLevel] = useState(() => ({
    get current() {
      return live.current?.audio.level ?? 0;
    },
  }));
  const [speaking] = useState(() => ({
    get current() {
      return live.current?.audio.speaking ?? false;
    },
  }));
  const [recording, setRecording] = useState(false),
    [busy, setBusy] = useState(false);
  const [level] = useState(() => new VoiceMeter());
  const rec = useRef<MediaRecorder | null>(null),
    segment = useRef<Speech | null>(null);
  const pending = useRef<Promise<void> | null>(null),
    generation = useRef(0);
  function focus(id: string, at: number) {
    const s = segment.current;
    if (!s || s.focus.at(-1)?.id === id) return;
    s.focus.push({ id, at });
    return s.start;
  }
  function forget(id: string) {
    const s = segment.current;
    if (s) s.focus = s.focus.filter((f) => f.id !== id);
  }
  async function toggle() {
    if (rec.current) {
      if (rec.current.state === "recording") rec.current.stop();
      return pending.current;
    }
    if (busy) return;
    const epoch = ++generation.current;
    pending.current = null;
    setPartial("");
    setAnswer("");
    setOffline(false);
    setDelayed(false);
    setBusy(true);
    let stream: MediaStream | undefined;
    try {
      const acquired = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      stream = acquired;
      if (epoch !== generation.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const recorder = new MediaRecorder(stream);
      rec.current = recorder;
      const s: Speech = { start: Date.now(), end: 0, text: "", focus: [] };
      segment.current = s;
      const parts: Blob[] = [];
      recorder.ondataavailable = (e) => parts.push(e.data);
      recorder.start();
      level.start(stream);
      const take = liveTake(
        stream,
        async (action, signal) => {
          const response = await request(
            action,
            {},
            AbortSignal.any([signal, AbortSignal.timeout(6500)]),
          );
          return response.json();
        },
        () => latest.current(),
        setPartial,
        setAnswer,
        () => setOffline(true),
        () => setDelayed(true),
      );
      live.current = take;
      setRecording(true);
      setBusy(false);
      pending.current = new Promise<void>((resolve) => {
        const timeout = setTimeout(() => {
          if (recorder.state !== "inactive") recorder.stop();
        }, 45000);
        recorder.onstop = async () => {
          clearTimeout(timeout);
          acquired.getTracks().forEach((t) => t.stop());
          if (epoch !== generation.current) return resolve();
          level.stop();
          rec.current = null;
          setRecording(false);
          setBusy(true);
          setAnswer("");
          s.end = Date.now();
          try {
            let result = await take.finish();
            if (epoch !== generation.current) return;
            if (!result)
              result = await transcribe(
                new Blob(parts, { type: recorder.mimeType }),
              );
            if (take.replies.length) s.replies = take.replies.slice(-6);
            if (epoch === generation.current) {
              s.text = result.text;
              alignSpeech(s, result.words ?? []);
              if (s.text) onSegment(s);
              else notice("No speech detected. Try V again.");
            }
          } catch (e) {
            if (epoch === generation.current) notice((e as Error).message);
          } finally {
            if (epoch === generation.current) {
              live.current = null;
              if (!s.text) onDiscard(s.start);
              segment.current = null;
              setBusy(false);
            }
            resolve();
          }
        };
      });
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      if (epoch !== generation.current) return;
      level.stop();
      rec.current = null;
      segment.current = null;
      setBusy(false);
      setRecording(false);
      notice("Microphone unavailable. Check browser permissions.");
    }
  }
  function cancel() {
    generation.current++;
    live.current?.close();
    live.current = null;
    setAnswer("");
    setPartial("");
    level.stop();
    if (rec.current?.state === "recording") rec.current.stop();
    rec.current = null;
    segment.current = null;
    pending.current = null;
    setBusy(false);
    setRecording(false);
  }
  useEffect(() => () => cancel(), []);
  return {
    recording,
    busy,
    toggle,
    focus,
    forget,
    cancel,
    pending,
    level,
    partial,
    answer,
    offline,
    delayed,
    replyLevel,
    speaking,
  };
}
