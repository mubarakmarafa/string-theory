import { useRef, useState, useEffect, useCallback } from "react";
import {
  type Board,
  type MusicCard,
  type Sound,
  type Speech,
  alignSpeech,
} from "./model";
import { composition, soloMusic, type Resolve } from "./composition";
import { speechIntervals, type ReadInterval } from "./music";
import { measuredRead, preparedSeconds } from "./timing.mjs";
import { prepareScore } from "./scoreAudio";
import { liveTake } from "./live";
import { VoiceMeter } from "./voiceWave";
import { takeFile as prepared } from "./sources.mjs";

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
type Take = { source: string | Blob; duration: number };

// Cache the in-flight work too. Two shots can share a line, and stopping a
// preview then starting the ad should only pay for a single reading.
const takes = new Map<string, Promise<Take>>();
function take(text: string, voice: number) {
  const key = voice + ":" + text;
  const cached = takes.get(key);
  if (cached) return cached;
  const pending = loadTake(text, voice).catch((error) => {
    if (takes.get(key) === pending) takes.delete(key);
    throw error;
  });
  if (takes.size >= 32) takes.delete(takes.keys().next().value!);
  takes.set(key, pending);
  return pending;
}

async function loadTake(text: string, voice: number): Promise<Take> {
  let source: Take["source"] | undefined = prepared(text, voice);
  if (!source) {
    const response = await request(
      "speak",
      { text, voice },
      AbortSignal.timeout(30000),
    );
    source = await response.blob();
  }
  const probe = new Audio();
  probe.preload = "metadata";
  const url = typeof source === "string" ? source : URL.createObjectURL(source);
  try {
    const duration = await new Promise<number>((resolve, reject) => {
      const fail = () => reject(Error("Couldn’t read this take. Try again."));
      const timer = setTimeout(fail, 12000);
      probe.onerror = () => {
        clearTimeout(timer);
        fail();
      };
      probe.onloadedmetadata = () => {
        clearTimeout(timer);
        if (Number.isFinite(probe.duration) && probe.duration > 0)
          resolve(probe.duration);
        else fail();
      };
      probe.src = url;
    });
    // Some browsers count the MP3 encoder padding as part of the line.
    // The prepared takes have exact decoded lengths. New speech uses the
    // measured media duration until there is a recording to compare.
    const decoded = preparedSeconds({ text, voice });
    return { source, duration: decoded ?? duration };
  } finally {
    if (source instanceof Blob) URL.revokeObjectURL(url);
  }
}

// Cache only the analysis of this exact take. Adjusting pace or trimming
// its head maps the same intervals to the new playback clock.
const analysis = new WeakMap<Take, Promise<ReadInterval["phrases"]>>();
async function voicedParts(recording: Take, at: number, sound?: Sound) {
  let pending = analysis.get(recording);
  if (!pending) {
    pending = (async () => {
      const source = recording.source;
      const data =
        typeof source === "string"
          ? await (
              await fetch(source, { signal: AbortSignal.timeout(6000) })
            ).arrayBuffer()
          : await source.arrayBuffer();
      const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(
        data,
      );
      return speechIntervals(audio.getChannelData(0), audio.sampleRate);
    })().catch(() => undefined);
    analysis.set(recording, pending);
  }
  const trim = sound?.start ?? 0,
    rate = sound?.rate ?? 1;
  return (await pending)
    ?.filter((p) => p.end > trim)
    .map((p) => ({
      start: at + Math.max(0, p.start - trim) / rate,
      end: at + (Math.min(p.end, recording.duration) - trim) / rate,
    }));
}

// Opening an inspector may read prepared files and settled takes. Only a
// deliberate preview can request synthesis of an unheard line.
export async function knownReads(
  voices: ReturnType<typeof composition>["voices"],
) {
  const reads: ReadInterval[] = [];
  let pending = false;
  await Promise.all(
    voices.map(async (cue) => {
      const { line } = cue;
      const source = prepared(line.text, line.voice)
        ? take(line.text, line.voice)
        : takes.get(line.voice + ":" + line.text);
      if (!source) {
        pending = true;
        return;
      }
      try {
        const recording = await source;
        const { start, end } = measuredRead(cue, recording.duration);
        reads.push({
          start,
          end,
          line: line.id,
          scope: cue.scope,
          sound: line.sound,
          phrases: await voicedParts(recording, start, line.sound),
        });
      } catch {
        pending = true;
      }
    }),
  );
  return { reads: reads.sort((a, b) => a.start - b.start), pending };
}

export function usePlayer(
  board: Board,
  notice: (s: string) => void,
  resolve?: Resolve,
) {
  const [media] = useState(() => new Audio());
  const [replyLevel] = useState(() => new VoiceMeter());
  const speaking = useRef(false);
  const run = useRef(0),
    timer = useRef(0);
  const score = useRef<AbortController | null>(null);
  const clips = useRef(new Map<string, string>());
  const mix = useRef<Sound | undefined>(undefined);
  const transport = useRef<{ pause(): void } | null>(null);
  const [preview, setPreview] = useState("");
  const [playing, setPlaying] = useState(""),
    [elapsed, setElapsed] = useState(0),
    [preparing, setPreparing] = useState(false);
  const [reads, setReads] = useState<ReadInterval[]>([]);
  const mixer = useRef<((music: MusicCard) => void) | null>(null);
  const release = useCallback(() => {
    clearInterval(timer.current);
    run.current++;
    score.current?.abort();
    score.current = null;
    mixer.current = null;
    for (const url of clips.current.values()) URL.revokeObjectURL(url);
    clips.current.clear();
    media.onended = null;
    media.pause();
    if (media.src.startsWith("blob:")) URL.revokeObjectURL(media.src);
    speaking.current = false;
    replyLevel.stop();
  }, [media, replyLevel]);
  useEffect(() => release, [release]);
  function stop() {
    release();
    setPlaying("");
    setReads([]);
    setPreview("");
    setPreparing(false);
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
  function updateSound(sound?: Sound) {
    mix.current = sound;
    media.defaultPlaybackRate = media.playbackRate = sound?.rate ?? 1;
    media.volume = sound?.volume ?? 1;
  }
  async function start(source: Take["source"], preview: string, sound?: Sound) {
    const id = run.current;
    const a = media;
    if (a.src.startsWith("blob:")) URL.revokeObjectURL(a.src);
    a.src = typeof source === "string" ? source : URL.createObjectURL(source);
    // Changing the source can reset the playback rate. Apply it per cue.
    updateSound(sound);
    a.currentTime = sound?.start ?? 0;
    a.onended = () => {
      if (id !== run.current || preview === "board") return;
      // A spoken confirmation can finish over a still-paused video.
      if (preview === "reply") release();
      else stop();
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
  async function playText(
    text: string,
    voice = 0,
    preview = "reply",
    sound?: Sound,
  ) {
    const id = run.current;
    mix.current = sound;
    try {
      const source = prepared(text, voice) ?? (await take(text, voice)).source;
      if (id === run.current) await start(source, preview, mix.current);
    } catch (error) {
      if (id === run.current) throw error;
    }
  }
  function play(id: string, from = 0) {
    stop();
    if (playing === id) return;
    setPlaying(id);
    const token = run.current;
    function fail(error: Error) {
      if (token !== run.current) return;
      stop();
      notice(error.message);
    }
    const asset = board.assets?.find((a) => a.id === id);
    const music = board.music?.find((m) => m.id === id);
    if (id !== "board" && !asset && !music) {
      const picture =
        board.shots.find((s) => s.id === id) ??
        board.cuts.find((c) => c.id === id);
      const line = board.lines.find((l) => l.id === (picture?.line ?? id));
      if (!line) return fail(Error("Assign a voice line to hear it here."));
      playText(line.text, line.voice, id, line.sound).catch(fail);
      return;
    }
    // A linked card is an entry point into the same edit. Prepare all the
    // voices and source sound together before the first frame starts.
    async function playSequence() {
      const scene = asset ? resolve?.(asset.ref) : board;
      if (!scene) throw Error("This composition is unavailable.");
      // An isolated song still has its own fades and a seekable clock.
      const plan = music ? soloMusic(music) : composition(scene, resolve);
      if (!plan.duration)
        throw Error("Add a shot, voice or music to a section first.");
      setPreparing(true);
      const controller = new AbortController();
      score.current = controller;
      const [clock, cues] = await Promise.all([
        prepareScore(plan.beds, controller.signal, clips.current),
        Promise.all(
          plan.voices.map(async (cue) => {
            const { line } = cue;
            const recording = await take(line.text, line.voice);
            const { source, duration } = recording;
            const phrases = plan.beds.some((b) => b.music)
              ? await voicedParts(recording, cue.start, line.sound)
              : undefined;
            const { start, end } = measuredRead(cue, duration);
            return {
              start,
              end,
              line: line.id,
              scope: cue.scope,
              phrases,
              until: cue.end,
              source,
              sound: line.sound,
            };
          }),
        ),
      ]);
      if (token !== run.current) return;
      setPreparing(false);
      setReads(
        cues.map(({ start, end, line, scope, phrases, sound }) => ({
          start,
          end,
          line,
          scope,
          phrases,
          sound,
        })),
      );
      const sequence = clock(cues, from);
      mixer.current = sequence.update;
      const seconds = sequence.time;
      let index = -1;
      function tick() {
        const t = seconds();
        if (t >= plan.duration) return stop();
        setElapsed(t);
        // Let the element reach its natural end. The decoder may start
        // a few frames after the clock, especially on first playback.
        const next = cues.findIndex((cue) => t >= cue.start && t < cue.until);
        if (next !== index) {
          index = next;
          if (next < 0) return media.pause();
          const cue = cues[next];
          if (t >= cue.end) return media.pause();
          const skip = Math.max(0, from - cue.start) * (cue.sound?.rate ?? 1);
          const sound = skip
            ? { ...cue.sound, start: (cue.sound?.start ?? 0) + skip }
            : cue.sound;
          start(cue.source, "board", sound).catch((error) => {
            if (next === index) fail(error);
          });
        }
      }
      timer.current = window.setInterval(tick, 60);
      tick();
    }
    playSequence().catch(fail);
  }
  return {
    playing,
    preparing,
    clips: clips.current,
    reads,
    elapsed,
    play,
    stop,
    playText,
    stopReply: release,
    updateSound,
    updateMusic: (song: MusicCard) => mixer.current?.(song),
    replyLevel,
    speaking,
    transport,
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
  // This release belongs to one recording only. If permission arrives after
  // key-up, toggle's generation check immediately closes the new stream.
  function hold() {
    if (rec.current || busy) return;
    void toggle();
    const owner = generation.current;
    return () => {
      if (owner !== generation.current) return;
      if (rec.current?.state === "recording") rec.current.stop();
      else if (!pending.current) cancel();
    };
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
    hold,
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
