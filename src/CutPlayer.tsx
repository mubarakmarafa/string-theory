import { isStill } from "./sources.mjs";
import { poster } from "./photos";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { LoaderCircle, Pause, Play, Scissors } from "lucide-react";
import { time, type Board, type Cut, type CutMix } from "./model";
import type { usePlayer } from "./audio";
import { lookStyle } from "./Photo";
import { cutTiming, shotDuration } from "./timing.mjs";
import "./cut-player.css";

type Playback = "paused" | "playing" | "loading" | "error";
type Timing = { start: number; split: number; end: number };
const handle = 1.5;
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(n, max));

// Both recordings have spare material on either side of the visible shot.
// Schedule sound on a single audio clock, independent of the frame rate.
function transport(
  videos: HTMLVideoElement[],
  muted: boolean[],
  { start, split, end }: Timing,
  settings: CutMix,
  paint: (time: number) => void,
  status: (state: Playback) => void,
  finish: (error?: string) => void,
) {
  const offsets = [handle + start, handle - split];
  const controller = new AbortController();
  let ctx: AudioContext | undefined;
  let buffers: Promise<(AudioBuffer | undefined)[]> | undefined;
  let sources: AudioBufferSourceNode[] = [];
  let gains: GainNode[] = [];
  let master: GainNode | undefined;
  let origin = 0,
    at = 0,
    frame = 0,
    version = 0;

  // One download per take feeds both decoders. A local URL supports instant
  // seeks even if the host doesn't provide partial responses.
  const clips = videos.map(async (video, i) => {
    if (!video.dataset.clip) return;
    const response = await fetch(video.dataset.clip, {
      signal: controller.signal,
    });
    if (!response.ok) throw Error("Clip unavailable");
    const blob = await response.blob();
    controller.signal.throwIfAborted();
    video.src = URL.createObjectURL(blob);
    video.currentTime = Math.max(0, at + offsets[i]);
    return blob;
  });
  void Promise.all(clips).catch(() => {
    if (!controller.signal.aborted) fail();
  });

  function mix(cut: CutMix, timing: Timing) {
    settings = cut;
    if (
      start !== timing.start ||
      split !== timing.split ||
      end !== timing.end
    ) {
      // A trim moves the time origin. Keep the source frame under the
      // playhead when possible, and keep an unopened preview at its start.
      const next = at === 0 ? 0 : at + timing.split - split;
      ({ start, split, end } = timing);
      offsets[0] = handle + start;
      offsets[1] = handle - split;
      seek(clamp(next, 0, end));
      return;
    }
    schedule();
  }

  function schedule() {
    if (!ctx || !gains.length) return;
    const cut = settings;
    const volume = clamp(cut.volume ?? 1, 0, 1);
    if (!master) {
      gains[0].gain.value = volume;
      return;
    }
    const now = ctx.currentTime;
    // The whole clip fades independently of the two overlapping sources.
    // Enter either ramp at the correct level after a seek or a live edit.
    const attack = clamp(cut.fadeIn ?? 0, 0, Math.min(5, end));
    const release = clamp(cut.fadeOut ?? 0, 0, Math.min(5, end - attack));
    const elapsed = clamp(now - origin, 0, end);
    const level = Math.min(
      1,
      attack ? elapsed / attack : 1,
      release ? (end - elapsed) / release : 1,
    );
    const envelope = master.gain;
    envelope.cancelScheduledValues(now);
    envelope.setValueAtTime(level, now);
    if (elapsed < attack) envelope.linearRampToValueAtTime(1, origin + attack);
    if (release && elapsed < end) {
      if (elapsed < end - release && attack < end - release)
        envelope.setValueAtTime(1, origin + end - release);
      envelope.linearRampToValueAtTime(0, origin + end);
    }

    const point = origin + split;
    const center = point + clamp(cut.offset, -handle, handle);
    const half = clamp(cut.fade ?? 0, 0, 1) / 2;
    const from = Math.max(point - handle, center - half);
    const to = Math.min(point + handle, center + half);
    // Recalculate the level inside the fade too, including after a seek.
    const progress =
      now >= to ? 1 : now <= from ? 0 : (now - from) / (to - from);
    gains.forEach(({ gain }, i) => {
      const first = i ? 0 : volume;
      const last = i ? volume : 0;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(first + (last - first) * progress, now);
      if (now < from) gain.setValueAtTime(first, from);
      if (now < to) {
        if (half) gain.linearRampToValueAtTime(last, to);
        else gain.setValueAtTime(last, to);
      }
    });
  }

  function picture(running: boolean) {
    paint(at);
    videos.forEach((video, i) => {
      if (!video.src) return;
      const local = at + offsets[i];
      if (local < 0 || (!i && at >= split + handle)) {
        video.pause();
        if (local < 0 && video.currentTime) video.currentTime = 0;
        return;
      }
      if (
        !running ||
        (!video.seeking && Math.abs(video.currentTime - local) > 0.09)
      )
        video.currentTime = local;
      if (running && video.paused && !video.ended) {
        const token = version;
        void video.play().catch(() => {
          if (token === version) fail();
        });
      }
    });
  }
  function pause() {
    version++;
    cancelAnimationFrame(frame);
    videos.forEach((v) => v.pause());
    sources.forEach((s) => s.stop());
    gains.forEach((g) => g.disconnect());
    master?.disconnect();
    master = undefined;
    sources = [];
    gains = [];
    status("paused");
  }
  function fail() {
    pause();
    status("error");
    finish("Preview unavailable");
  }

  async function play(position = at >= end ? 0 : at) {
    pause();
    if (document.hidden) return;
    at = clamp(position, 0, end);
    picture(false);
    const token = version;
    status("loading");
    try {
      const clock = (ctx ??= new AudioContext());
      const resumed = clock.resume();
      // Preserve the original source slots. Muting the first clip must not
      // turn the second clip into the outgoing side of a J- or L-cut.
      buffers ??= Promise.all(
        clips.map(async (clip, i) => {
          const blob = await clip;
          if (blob && !muted[i])
            return clock.decodeAudioData(await blob.arrayBuffer());
        }),
      );
      const [audio] = await Promise.all([buffers, resumed]);
      if (token !== version) return;
      origin = clock.currentTime - at;
      if (audio.length > 1) {
        master = clock.createGain();
        master.connect(clock.destination);
      }
      gains = audio.map(() => clock.createGain());
      schedule();
      sources = audio.flatMap((buffer, i) => {
        if (!buffer) return [];
        const local = at + offsets[i];
        if (local >= buffer.duration) return [];
        const node = clock.createBufferSource();
        node.buffer = buffer;
        node.connect(gains[i]).connect(master ?? clock.destination);
        node.start(origin + Math.max(at, -offsets[i]), Math.max(0, local));
        node.stop(origin + end);
        return [node];
      });
      status("playing");
      function tick() {
        at = Math.min(end, clock.currentTime - origin);
        if (at >= end) pause();
        picture(at < end);
        if (at < end) frame = requestAnimationFrame(tick);
        else finish();
      }
      tick();
    } catch {
      buffers = undefined;
      if (token === version) fail();
    }
  }
  function seek(value: number) {
    if (gains.length) return void play(value);
    at = value;
    picture(false);
  }
  function hidden() {
    if (document.hidden) pause();
  }
  document.addEventListener("visibilitychange", hidden);
  picture(false);
  return {
    play,
    pause,
    seek,
    mix,
    dispose() {
      document.removeEventListener("visibilitychange", hidden);
      pause();
      controller.abort();
      for (const video of videos) {
        if (video.src) URL.revokeObjectURL(video.src);
        video.removeAttribute("src");
        video.load();
      }
      void ctx?.close();
    },
  };
}

type Shot = Board["shots"][number];
const straight: CutMix = { offset: 0 };

// Only the inspector or the active canvas card owns a transport. Idle cards
// use the opening picture without fetching video or creating an audio clock.
export function useClip(
  board: Board,
  asset: Shot | Cut,
  inline?: {
    preview: string;
    finishClip(error?: string): void;
    transport?: { current: { pause(): void } | null };
  },
) {
  const root = useRef<HTMLSpanElement>(null);
  const player = useRef<ReturnType<typeof transport> | null>(null);
  const [position, paint] = useState(0);
  const [state, status] = useState<Playback>("paused");
  const playing = state === "playing" || state === "loading";
  const cut = "first" in asset ? asset : undefined;
  const clips = (cut ? [cut.first, cut.second] : [asset.id]).map((id) =>
    board.shots.find((s) => s.id === id)!,
  );
  const [first, second] = clips;
  const duration = shotDuration(board, first.id);
  const { start, split, end }: Timing = cut
    ? cutTiming(board, cut)
    : { start: 0, split: duration, end: duration };
  const settings = cut ?? straight;
  const enabled = !inline || inline.preview === asset.id;
  const at = enabled ? Math.min(position, end) : 0;
  const autoPlay = !!inline;
  const active = inline?.transport;
  const finish = useEffectEvent((message?: string) => {
    if (enabled) inline?.finishClip(message);
  });
  const create = useEffectEvent((videos: HTMLVideoElement[]) =>
    transport(
      videos,
      clips.map((shot) => !!shot.sourceMuted),
      { start, split, end },
      settings,
      paint,
      status,
      finish,
    ),
  );
  useEffect(() => {
    if (!enabled) return;
    const videos = Array.from(root.current!.querySelectorAll("video"));
    const p = create(videos);
    player.current = p;
    if (active) active.current = p;
    if (autoPlay) void p.play();
    return () => {
      if (active?.current === p) active.current = null;
      player.current = null;
      p.dispose();
      paint(0);
    };
  }, [
    enabled,
    first.image,
    second?.image,
    first.sourceMuted,
    second?.sourceMuted,
    asset.id,
    autoPlay,
    active,
  ]);
  useEffect(
    () => player.current?.mix(settings, { start, split, end }),
    [settings, start, split, end],
  );

  const picture = (
    <span
      ref={root}
      className="cut-frames"
      data-seconds={enabled ? at : undefined}
    >
      {(enabled ? clips : [first]).map((shot, i) => {
        const look = shot.look,
          warm = look?.warmth ?? 0;
        return (
          <span
            key={i}
            className="cut-picture"
            style={{
              opacity: i === (!second || at < split ? 0 : 1) ? 1 : 0,
              ...lookStyle(look),
            }}
          >
            <img
              className="clip-poster"
              src={poster(shot.image)}
              alt=""
              draggable={false}
            />
            {enabled && (
              <video
                style={
                  isStill(shot.image) ? { visibility: "hidden" } : undefined
                }
                data-clip={
                  isStill(shot.image) ? undefined : `/clip-${shot.image}.webm`
                }
                muted
                playsInline
                preload="auto"
                aria-hidden="true"
              />
            )}
            {!!warm && (
              <span
                className="clip-tint"
                style={{
                  backgroundColor: `rgb(${warm > 0 ? "255 154 51" : "64 141 255"} / ${Math.abs(warm)}%)`,
                }}
              />
            )}
          </span>
        );
      })}
    </span>
  );
  return { picture, enabled, playing, state, at, split, end, player };
}

// The front of a clip and its inspector share the same playhead behaviour.
export function useCardPreview(
  board: Board,
  asset: Shot | Cut,
  player: ReturnType<typeof usePlayer>,
) {
  const { id, name } = asset;
  const {
    picture,
    enabled,
    playing,
    state,
    at,
    end,
    player: transport,
  } = useClip(board, asset, player);
  const action = playing ? "Pause" : enabled ? "Resume" : "Play";
  const progress = enabled && (
    <span className="clip-progress">
      <span style={{ transform: "scaleX(" + at / end + ")" }} />
    </span>
  );
  const control = !("image" in asset && isStill(asset.image)) && (
    <button
      className="stamp clip-toggle"
      data-preview-toggle
      aria-label={action + " " + name}
      onClick={() => {
        if (!enabled) player.previewClip(id);
        else if (playing) transport.current?.pause();
        else void transport.current?.play();
      }}
    >
      {state === "loading" ? (
        <LoaderCircle className="cut-loading" />
      ) : playing ? (
        <Pause fill="currentColor" />
      ) : (
        <Play fill="currentColor" />
      )}
      {enabled ? Math.ceil(end - at) : +end.toFixed(2)}s
    </button>
  );
  return { enabled, picture, progress, control };
}

export function CutPlayer({
  cut,
  board,
  listening,
  stopReply,
}: {
  cut: Cut;
  board: Board;
  listening: boolean;
  stopReply(): void;
}) {
  const { picture, playing, state, at, split, end, player } = useClip(
    board,
    cut,
  );
  const sound = clamp(split + clamp(cut.offset, -handle, handle), 0, end);
  const stamp = (seconds: number) =>
    end < 1 || !Number.isInteger(end)
      ? "0:" + seconds.toFixed(2).padStart(5, "0")
      : time(seconds);
  const resume = useRef(false);
  useEffect(() => {
    if (listening) {
      resume.current = false;
      player.current?.pause();
    }
  }, [listening, player]);
  return (
    <div className="cut-player" onClickCapture={stopReply}>
      {picture}
      {state === "error" && <span role="status">Preview unavailable</span>}
      <div className="cut-transport">
        <button
          type="button"
          data-preview-toggle
          aria-label={playing ? "Pause cut" : "Play cut"}
          onClick={() =>
            playing ? player.current?.pause() : player.current?.play()
          }
        >
          {state === "loading" ? (
            <LoaderCircle className="cut-loading" />
          ) : playing ? (
            <Pause fill="currentColor" />
          ) : (
            <Play fill="currentColor" />
          )}
        </button>
        <span className="cut-time">
          {stamp(at)} / {stamp(end)}
        </span>
        <div className="cut-track">
          <div className="cut-rail">
            <div style={{ width: (100 * at) / end + "%" }} />
            <i style={{ left: (100 * split) / end + "%" }} />
            {sound !== split && (
              <i
                className="sound-cut"
                style={{ left: (100 * sound) / end + "%" }}
              />
            )}
          </div>
          <input
            type="range"
            min={0}
            max={end}
            step={0.01}
            value={at}
            aria-label="Cut position"
            aria-valuetext={stamp(at) + " of " + stamp(end)}
            onPointerDown={(e) => {
              resume.current = playing;
              e.currentTarget.setPointerCapture(e.pointerId);
              player.current?.pause();
            }}
            onLostPointerCapture={() => {
              if (resume.current) void player.current?.play();
              resume.current = false;
            }}
            onChange={(e) => player.current?.seek(e.target.valueAsNumber)}
          />
        </div>
        <button
          type="button"
          title="Preview cut"
          aria-label="Preview cut"
          onClick={() => player.current?.play(Math.max(0, split - 2))}
        >
          <Scissors />
          Preview cut
        </button>
      </div>
    </div>
  );
}
