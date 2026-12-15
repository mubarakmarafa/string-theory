import {
  useRef,
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
} from "react";
import { type Board, type MusicCard, type Sound, type Speech } from "./model";
import { composition, soloMusic, type Resolve } from "./composition";
import { speechIntervals, type ReadInterval } from "./music";
import { measuredRead, preparedSeconds, takeLength } from "./timing.mjs";
import { prepareScore } from "./scoreAudio";
import { liveTake } from "./live";
import { microphone, type SpeechResult } from "./microphone";
import { watchPaper } from "./pointing";
import { quiet, speechPace, type VoicePolicy } from "./conversation";
import { VoiceMeter } from "./voiceWave";
import { activePerformance, takeFile as prepared } from "./sources.mjs";
import { performanceAudio } from "./performanceAudio";

export type { VoicePolicy } from "./conversation";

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
// A review can reuse an auditioned line, but must never request a new take.
export async function cachedRead(text: string, voice: number) {
  return (await takes.get(voice + ":" + text))?.source;
}

function take(line: Board["lines"][number]): Promise<Take> {
  const performance = activePerformance(line);
  if (performance) return performanceAudio(performance);
  const { text, voice } = line;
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
      const source =
        activePerformance(line) || prepared(line.text, line.voice)
          ? take(line)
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
  policy: VoicePolicy = quiet,
) {
  const [media] = useState(() => new Audio());
  const [replyLevel] = useState(() => new VoiceMeter());
  const speaking = useRef(false);
  const voice = useRef(policy);
  const confirmation = useRef<AbortController | null>(null);
  const run = useRef(0),
    timer = useRef(0);
  const score = useRef<AbortController | null>(null);
  const clips = useRef(new Map<string, string>());
  const mix = useRef<Sound | undefined>(undefined);
  const transport = useRef<{ pause(): void } | null>(null);
  const playStrip = useRef<((id: string) => void) | null>(null);
  const pausedAudio = useRef<{ source: object; position: number } | null>(null);
  const monitor = useRef<{ id: string; seconds: number; pause(): void } | null>(
    null,
  );
  const [preview, setPreview] = useState("");
  const [playing, setPlaying] = useState(""),
    [elapsed, setElapsed] = useState(0),
    [preparing, setPreparing] = useState(false);
  const [reads, setReads] = useState<ReadInterval[]>([]);
  const mixer = useRef<((music: MusicCard) => void) | null>(null);
  const release = useCallback(() => {
    clearInterval(timer.current);
    run.current++;
    confirmation.current?.abort();
    confirmation.current = null;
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
  useLayoutEffect(() => {
    const previous = voice.current;
    voice.current = policy;
    if (!confirmation.current) return;
    if (!policy.conversation || previous.voice !== policy.voice) release();
    else
      media.defaultPlaybackRate = media.playbackRate = speechPace(policy.pace);
  }, [policy.conversation, policy.voice, policy.pace, media, release]);
  function stop() {
    pausedAudio.current = null;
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
  // A spoken answer belongs to an open call. Keep it out of the cache of
  // user-authored recordings, and abort synthesis as soon as they hang up.
  async function playText(text: string) {
    if (!voice.current.conversation || !text.trim()) return;
    if (confirmation.current) release();
    const controller = new AbortController();
    confirmation.current = controller;
    const id = run.current;
    try {
      const response = await request(
        "speak",
        { text, voice: voice.current.voice },
        AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
      );
      const source = await response.blob();
      if (id === run.current && voice.current.conversation)
        await start(source, "reply", { rate: speechPace(voice.current.pace) });
    } catch (error) {
      if (id !== run.current) return;
      release();
      throw error;
    }
  }
  function readPosition() {
    return media.paused
      ? 0
      : Math.max(0, takeLength(media.currentTime, mix.current));
  }
  function toggleAudio(id: string) {
    const line = board.lines.find((l) => l.id === id);
    const source = line ?? board.music?.find((m) => m.id === id);
    if (!source) return;
    if (playing !== id) {
      const resume = pausedAudio.current;
      return play(id, resume?.source === source ? resume.position : 0);
    }
    const position = line ? readPosition() : elapsed;
    stop();
    pausedAudio.current = { source, position };
  }
  function play(
    id: string,
    from = 0,
    onTakeLength?: (seconds: number) => void,
    audition?: { board: Board; until?: number; resumeRead?: boolean },
  ) {
    stop();
    // A comparison switches between two recordings of the same card.
    if (!audition && playing === id) return;
    const playback = audition?.board ?? board;
    setPlaying(id);
    const token = run.current;
    function fail(error: Error) {
      if (token !== run.current) return;
      stop();
      notice(error.message);
    }
    const asset = playback.assets?.find((a) => a.id === id);
    const music = playback.music?.find((m) => m.id === id);
    if (id !== "board" && !asset && !music) {
      const picture =
        playback.shots.find((s) => s.id === id) ??
        playback.cuts.find((c) => c.id === id);
      const line = playback.lines.find((l) => l.id === (picture?.line ?? id));
      if (!line) return fail(Error("Assign a voice line to hear it here."));
      mix.current = line.sound;
      const preview = async () => {
        if (onTakeLength) setPreparing(true);
        const performance = activePerformance(line);
        const url = !performance && prepared(line.text, line.voice);
        const source = url || (await take(line)).source;
        if (token !== run.current) return;
        const sound = mix.current;
        if (performance && (sound?.start ?? 0) >= performance.seconds)
          throw Error("This take starts past the end. Reduce the trim.");
        const startAt = (sound?.start ?? 0) + from * (sound?.rate ?? 1);
        await start(source, id, from ? { ...sound, start: startAt } : sound);
        // A full preview needs a seekable clock in edited seconds. Keep
        // single-tap auditions on the canvas free of unnecessary updates.
        if (token !== run.current || !onTakeLength) return;
        onTakeLength(takeLength(performance?.seconds ?? media.duration, sound));
        setPreparing(false);
        const tick = () => setElapsed(takeLength(media.currentTime, sound));
        timer.current = window.setInterval(tick, 60);
        tick();
      };
      preview().catch(fail);
      return;
    }
    // A linked card is an entry point into the same edit. Prepare all the
    // voices and source sound together before the first frame starts.
    async function playSequence() {
      const scene = asset ? resolve?.(asset.ref) : playback;
      if (!scene) throw Error("This composition is unavailable.");
      // An isolated song still has its own fades and a seekable clock.
      const plan = music ? soloMusic(music) : composition(scene, resolve);
      if (!plan.duration)
        throw Error("Add a shot, voice or music to a section first.");
      // Give the picture and music a short lead-in for the comparison.
      // Don't play a fragment of the previous sentence or synthesize it.
      const until = Math.min(plan.duration, audition?.until ?? Infinity);
      const audible = (cue: { start: number; end: number }) =>
        !audition || (cue.start < until && cue.end > from);
      const beds = plan.beds.filter(audible);
      const voices = plan.voices.filter((cue) =>
        audition?.resumeRead
          ? audible(cue)
          : !audition || (cue.start >= from && cue.start < until),
      );
      setPreparing(true);
      const controller = new AbortController();
      score.current = controller;
      const [clock, cues] = await Promise.all([
        prepareScore(beds, controller.signal, clips.current),
        Promise.all(
          voices.map(async (cue) => {
            const { line } = cue;
            const recording = await take(line);
            const { source, duration } = recording;
            const phrases = beds.some((b) => b.music)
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
        if (t >= until) return stop();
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
    readPosition,
    toggleAudio,
    playStrip,
    play,
    stop,
    playText,
    stopReply: release,
    updateSound,
    updateMusic: (song: MusicCard) => mixer.current?.(song),
    replyLevel,
    speaking,
    transport,
    monitor,
    preview,
    previewClip,
    finishClip,
  };
}

async function transcribe(
  blob: Blob,
  signal: AbortSignal,
): Promise<{ text: string; words: { start: number; text: string }[] }> {
  const reader = new FileReader();
  const data = await new Promise<string>((ok, fail) => {
    reader.onload = () => ok(String(reader.result).split(",")[1]);
    reader.onerror = fail;
    reader.readAsDataURL(blob);
  });
  signal.throwIfAborted();
  const response = await request(
    "listen",
    { data, type: blob.type },
    AbortSignal.any([signal, AbortSignal.timeout(26000)]),
  );
  return response.json();
}

export function useSpeech(
  onSegment: (s: Speech) => void,
  onDiscard: (start: number) => void,
  notice: (s: string) => void,
  context: () => string,
  { policy, muted }: { policy?: VoicePolicy; muted?: boolean } = {},
) {
  const latest = useRef({ onSegment, onDiscard, notice, context, policy });
  latest.current = { onSegment, onDiscard, notice, context, policy };
  const live = useRef<ReturnType<typeof liveTake> | null>(null);
  const input = useRef<ReturnType<typeof microphone> | null>(null);
  const segment = useRef<Speech | null>(null);
  const paper = useRef<ReturnType<typeof watchPaper> | null>(null);
  const pending = useRef<Promise<SpeechResult> | null>(null);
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
  const [started, setStarted] = useState<number>(),
    [busy, setBusy] = useState(false);
  const [level] = useState(() => new VoiceMeter());

  useLayoutEffect(() => {
    live.current?.configure(policy ?? quiet);
  }, [policy?.conversation, policy?.pace, policy?.voice]);

  function focus(id: string, at: number) {
    const s = segment.current;
    if (!s || at < s.start || s.focus.at(-1)?.id === id) return;
    s.focus.push({ id, at });
    return s.start;
  }
  function forget(id: string) {
    const s = segment.current;
    if (s) s.focus = s.focus.filter((f) => f.id !== id);
  }
  function clear() {
    setAnswer("");
    setPartial("");
    setOffline(false);
    setDelayed(false);
  }
  async function start() {
    if (muted || input.current) return;
    clear();
    setBusy(true);
    const owner = microphone({
      listen(stream, part) {
        // Late events from a previous segment must never overwrite the
        // next segment's captions or turn the voice indicator back on.
        const current = () => segment.current === part;
        if (!live.current) level.start(stream);
        clear();
        segment.current = part;
        paper.current = watchPaper(part);
        live.current = liveTake(
          stream,
          async (action, signal, voice) => {
            const response = await request(
              action,
              { voice },
              AbortSignal.any([signal, AbortSignal.timeout(6500)]),
            );
            return response.json();
          },
          () => latest.current.context(),
          (text) => current() && setPartial(text),
          (text) => current() && setAnswer(text),
          (lost) => current() && setOffline(lost),
          () => current() && setDelayed(true),
          latest.current.policy,
        );
        pending.current = owner.done;
        setStarted(part.start);
        setBusy(false);
        return live.current;
      },
      pause: policy && (() => !speaking.current && level.current < 0.03),
      stopped() {
        level.stop();
        live.current = null;
        segment.current = null;
        paper.current = null;
        setStarted(undefined);
        setAnswer("");
      },
      transcribe,
      segment: (part) => latest.current.onSegment(part),
      discard: (at) => latest.current.onDiscard(at),
      notice: (message) => latest.current.notice(message),
    });
    input.current = owner;
    void owner.done.then(() => {
      if (input.current !== owner) return;
      input.current = null;
      pending.current = null;
      setBusy(false);
      clear();
    });
    await Promise.race([owner.start(), owner.done]);
  }
  function cancel() {
    input.current?.cancel();
    input.current = null;
    pending.current = null;
    clear();
    setBusy(false);
  }
  function finish(): Promise<SpeechResult> {
    if (!input.current) return Promise.resolve("empty");
    setBusy(true);
    return input.current.finish();
  }
  // A silent interaction can take over during permission, recording or
  // transcription. Keep captioned words and leave already sent takes alone.
  function silence() {
    if (!input.current) return;
    if (segment.current && partial.trim()) void finish();
    else if (!pending.current || segment.current) cancel();
  }
  useLayoutEffect(() => {
    if (muted) silence();
  }, [muted]);
  function seal(keepListening: boolean) {
    const sent = input.current?.seal(keepListening);
    if (sent && !keepListening) {
      // An immediate new pickup owns its own captions and indicators,
      // even if the final words from this session are still in flight.
      input.current = null;
      pending.current = null;
      clear();
      setBusy(false);
    }
    return sent;
  }
  function toggle() {
    return input.current ? finish() : start();
  }
  function hold() {
    if (input.current) return;
    void start();
    const owner = input.current;
    return () => {
      if (owner === input.current) void finish();
    };
  }
  useEffect(() => {
    const stop = () => cancel();
    const hidden = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", stop);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, []);
  return {
    recording: started !== undefined,
    started,
    busy,
    start,
    silence,
    finish,
    seal,
    toggle,
    hold,
    focus,
    paper,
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
