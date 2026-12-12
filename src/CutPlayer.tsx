import { useEffect, useEffectEvent, useRef, useState } from "react";
import { LoaderCircle, Pause, Play, Scissors } from "lucide-react";
import { time, timings, type Board, type Cut, type CutMix } from "./model";
import { lookStyle } from "./Photo";
import "./cut-player.css";

type Playback = "paused" | "playing" | "loading" | "error";
const handle = 1.5;
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(n, max));

// Both recordings have spare material on either side of the visible shot.
// Schedule sound on a single audio clock, independent of the frame rate.
function transport(
  videos: HTMLVideoElement[],
  split: number,
  end: number,
  paint: (time: number) => void,
  status: (state: Playback) => void,
  finish: (error?: string) => void,
) {
  const offsets = [handle, handle - split];
  const controller = new AbortController();
  let ctx: AudioContext | undefined;
  let buffers: Promise<AudioBuffer[]> | undefined;
  let sources: AudioBufferSourceNode[] = [];
  let gains: GainNode[] = [];
  let origin = 0,
    at = 0,
    frame = 0,
    version = 0;
  let settings: CutMix;

  // One download per take feeds both decoders. A local URL supports instant
  // seeks even if the host doesn't provide partial responses.
  const clips = videos.map(async (video, i) => {
    const response = await fetch(video.dataset.clip!, {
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

  function mix(cut: CutMix) {
    settings = cut;
    if (!ctx || !gains.length) return;
    const volume = clamp(cut.volume ?? 1, 0, 1);
    if (gains.length === 1) {
      gains[0].gain.value = volume;
      return;
    }
    const now = ctx.currentTime;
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
      if (local < 0 || (local >= split + handle * 2 && !i)) {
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
    sources = [];
    gains = [];
    status("paused");
  }
  function fail() {
    pause();
    status("error");
    finish("Preview unavailable");
  }

  async function play(start = at >= end ? 0 : at) {
    pause();
    if (document.hidden) return;
    at = start;
    picture(false);
    const token = version;
    status("loading");
    try {
      const clock = (ctx ??= new AudioContext());
      const resumed = clock.resume();
      buffers ??= Promise.all(
        clips.map(async (clip) =>
          clock.decodeAudioData(await (await clip).arrayBuffer()),
        ),
      );
      const [audio] = await Promise.all([buffers, resumed]);
      if (token !== version) return;
      origin = clock.currentTime - at;
      gains = audio.map(() => clock.createGain());
      mix(settings);
      sources = audio.flatMap((buffer, i) => {
        const local = at + offsets[i];
        if (local >= buffer.duration) return [];
        const node = clock.createBufferSource();
        node.buffer = buffer;
        node.connect(gains[i]).connect(clock.destination);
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
    if (sources.length) return void play(value);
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
  inline?: { preview: string; finishClip(error?: string): void },
) {
  const root = useRef<HTMLSpanElement>(null);
  const player = useRef<ReturnType<typeof transport> | null>(null);
  const [position, paint] = useState(0);
  const [state, status] = useState<Playback>("paused");
  const playing = state === "playing" || state === "loading";
  const cut = "first" in asset ? asset : undefined;
  const clips = (cut ? [cut.first, cut.second] : [asset.id]).map((id) => {
    const i = board.shots.findIndex((s) => s.id === id);
    return { shot: board.shots[i], duration: timings[i + 1] - timings[i] };
  });
  const [first, second] = clips;
  const split = first.duration,
    end = split + (second?.duration ?? 0);
  const settings = cut ?? straight;
  const enabled = !inline || inline.preview === asset.id;
  const at = enabled ? position : 0;
  const autoPlay = !!inline;
  const finish = useEffectEvent((message?: string) => {
    if (enabled) inline?.finishClip(message);
  });
  const initialMix = useEffectEvent(() => settings);
  useEffect(() => {
    if (!enabled) return;
    const videos = Array.from(root.current!.querySelectorAll("video"));
    const p = transport(videos, split, end, paint, status, finish);
    player.current = p;
    p.mix(initialMix());
    if (autoPlay) void p.play();
    return () => {
      player.current = null;
      p.dispose();
      paint(0);
    };
  }, [
    enabled,
    split,
    end,
    first.shot.image,
    second?.shot.image,
    asset.id,
    autoPlay,
  ]);
  useEffect(() => player.current?.mix(settings), [settings]);

  const picture = (
    <span ref={root} className="cut-frames">
      {(enabled ? clips : [first]).map(({ shot }, i) => {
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
              src={`/clip-${shot.image}.webp`}
              alt=""
              draggable={false}
            />
            {enabled && (
              <video
                data-clip={`/clip-${shot.image}.webm`}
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

export function CutPlayer({ cut, board }: { cut: Cut; board: Board }) {
  const { picture, playing, state, at, split, end, player } = useClip(
    board,
    cut,
  );
  const sound = split + cut.offset;
  const resume = useRef(false);
  return (
    <div className="cut-player">
      {picture}
      {state === "error" && <span role="status">Preview unavailable</span>}
      <div className="cut-transport">
        <button
          type="button"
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
          {time(at)} / {time(end)}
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
            aria-valuetext={time(at) + " of " + time(end)}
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
          onClick={() => player.current?.play(split - 2)}
        >
          <Scissors />
          Preview cut
        </button>
      </div>
    </div>
  );
}
