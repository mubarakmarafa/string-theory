import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  time,
  type AssetCard,
  type Board,
  type Cut,
  type Graphic,
  type MusicCard,
} from "./model";
import type { Player } from "./AssetFace";
import type { Resolve } from "./composition";
import { AudioLines, Expand, Pause, Play, Spinner, X } from "./icons";
import { CompositionPicture } from "./CompositionPicture";
import { usePlayer } from "./audio";
import { useClip } from "./CutPlayer";
import { Artwork } from "./Artwork";
import { mediaDuration } from "./graphics.mjs";
import { isStill, recordedTake } from "./sources.mjs";
import { preparedSeconds } from "./timing.mjs";
import { trackLength } from "./tracks.mjs";
import { lookStyle } from "./Photo";
import { poster } from "./photos";
import { Waveform } from "./Waveform";
import { previewMotion } from "./previewMotion";
import peaks from "./peaks.json";
import musicPeaks from "./music-peaks.json";
import "./media-preview.css";

type Shot = Board["shots"][number];
type Line = Board["lines"][number];
type Media = AssetCard | Shot | Cut | Graphic | MusicCard | Line;
type Source = {
  board: Board;
  resolve: Resolve;
  media: Media;
  trigger: HTMLButtonElement;
  position: number;
  photoAspect?: number;
};
const Preview = createContext<
  ((media: Media, trigger: HTMLButtonElement, position?: number) => void) | null
>(null);
const Closing = createContext(false);

export function PreviewButton({
  media,
  position,
}: {
  media: Media;
  position?: number;
}) {
  const open = useContext(Preview);
  if (!open) return null;
  return (
    <button
      className="preview-open"
      aria-haspopup="dialog"
      title="Full-screen preview"
      aria-label={"Preview " + media.name}
      onClick={(e) => {
        e.stopPropagation();
        open(media, e.currentTarget, position);
      }}
    >
      <Expand />
    </button>
  );
}

// One audition at a time. Hold the same edit while it plays, even if an
// agent finishes a later change or the original card moves underneath it.
export function PreviewScope({
  board,
  resolve,
  player,
  children,
}: Pick<Source, "board" | "resolve"> & {
  player: Player;
  children: ReactNode;
}) {
  const [preview, setPreview] = useState<Source>();
  return (
    <Preview
      value={(media, trigger, position) => {
        const audio =
          player.playing === media.id
            ? "track" in media
              ? player.elapsed
              : player.readPosition()
            : 0;
        // The board has already decoded the photo. Give the opening
        // frame its final proportions before the dialog image loads.
        const photo =
          "image" in media && isStill(media.image)
            ? trigger.parentElement?.querySelector<HTMLImageElement>(
                ".clip-poster",
              )
            : undefined;
        player.stop();
        setPreview({
          board,
          resolve,
          media,
          trigger,
          position: position ?? audio,
          photoAspect: photo?.naturalHeight
            ? photo.naturalWidth / photo.naturalHeight
            : undefined,
        });
      }}
    >
      {children}
      {preview &&
        createPortal(
          <PreviewDialog {...preview} close={() => setPreview(undefined)} />,
          document.body,
        )}
    </Preview>
  );
}

function PreviewDialog({
  board,
  resolve,
  media,
  trigger,
  position,
  photoAspect,
  close: unmount,
}: Source & { close(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const motion = useRef<Animation | undefined>(undefined);
  const [closing, setClosing] = useState(false);
  const close = () => setClosing(true);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog
      .querySelector<HTMLButtonElement>(".preview-toggle")
      ?.focus({ preventScroll: true });
    motion.current = previewMotion(dialog, trigger);
    return () => {
      motion.current?.cancel();
      dialog.close();
      if (trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [trigger]);
  useLayoutEffect(() => {
    if (!closing) return;
    const opening = motion.current;
    if (!opening) return unmount();
    const dialog = ref.current!;
    const back = previewMotion(dialog, trigger, opening);
    if (!back) return unmount();
    motion.current = back;
    // A quick reversal can land a few frames before the dimming clears.
    // Don't wait for descendants such as a looping buffering spinner.
    const effects = [back, ...dialog.getAnimations()];
    void Promise.allSettled(effects.map((effect) => effect.finished)).then(
      unmount,
    );
  }, [closing]);
  return (
    <dialog
      className="media-preview"
      ref={ref}
      data-closing={closing || undefined}
      inert={closing}
      aria-label={"Preview " + media.name}
      aria-describedby={
        "text" in media && "voice" in media ? "preview-script" : undefined
      }
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) close();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          close();
        } else if (
          e.key === " " &&
          !(e.target as Element).closest(".preview-close")
        ) {
          e.preventDefault();
          if (!e.repeat)
            ref.current
              ?.querySelector<HTMLButtonElement>(".preview-toggle")
              ?.click();
        }
      }}
    >
      <strong className="preview-name">{media.name}</strong>
      <button
        className="preview-close"
        aria-label="Close preview"
        title="Close preview (Esc)"
        onClick={close}
      >
        <X />
      </button>
      <Closing value={closing}>
        {"image" in media && isStill(media.image) ? (
          <Still shot={media} photoAspect={photoAspect} />
        ) : "image" in media || "first" in media ? (
          <Film board={board} clip={media} position={position} />
        ) : "style" in media ? (
          <Design graphic={media} />
        ) : (
          <Recording
            board={board}
            media={media}
            resolve={resolve}
            position={position}
          />
        )}
      </Closing>
    </dialog>
  );
}

function Still({ shot, photoAspect }: { shot: Shot; photoAspect?: number }) {
  const [aspect, setAspect] = useState(photoAspect ?? 16 / 9);
  const warmth = shot.look?.warmth ?? 0;
  return (
    <Stage aspect={aspect}>
      <img
        alt={shot.name}
        draggable={false}
        src={poster(shot.image)}
        style={lookStyle(shot.look)}
        onLoad={(e) =>
          setAspect(
            e.currentTarget.naturalWidth / e.currentTarget.naturalHeight,
          )
        }
      />
      {!!warmth && (
        <span
          className="preview-tint"
          style={{
            background: `rgb(${warmth > 0 ? "255 154 51" : "64 141 255"} / ${Math.abs(warmth)}%)`,
          }}
        />
      )}
    </Stage>
  );
}

function Film({
  board,
  clip,
  position,
}: {
  board: Board;
  clip: Shot | Cut;
  position: number;
}) {
  const { picture, playing, state, at, end, player } = useClip(board, clip);
  useEffect(() => {
    if (position) player.current?.seek(position);
  }, [position, player]);
  return (
    <Stage
      transport={{
        playing,
        loading: state === "loading",
        at,
        end,
        error: state === "error" ? "Couldn’t play this clip." : undefined,
        play: (t) => player.current?.play(t),
        pause: () => player.current?.pause(),
        seek: (t) => player.current?.seek(t),
      }}
    >
      {picture}
    </Stage>
  );
}

function Design({ graphic }: { graphic: Graphic }) {
  const end = mediaDuration(graphic);
  const [at, seek] = useState(0);
  const [origin, start] = useState<number>();
  const playing = origin !== undefined;
  useEffect(() => {
    if (origin === undefined) return;
    let frame: number;
    const tick = (now: number) => {
      const t = (now - origin) / 1000;
      seek(Math.max(0, Math.min(end, t)));
      if (t >= end) start(undefined);
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [origin, end]);
  return (
    <Stage
      kind="art-mat"
      transport={
        Number.isFinite(end)
          ? {
              at,
              end,
              playing,
              seek,
              pause: () => start(undefined),
              play: (t) => start(performance.now() - t * 1000),
            }
          : undefined
      }
    >
      <span className="artwork-stack">
        <Artwork
          graphic={graphic}
          paused={!playing}
          elapsed={Math.min(at, end - 0.001)}
        />
      </span>
    </Stage>
  );
}

const samples: Record<string, number[]> = peaks;
function Recording({
  board,
  media,
  resolve,
  position,
}: Pick<Source, "board" | "resolve" | "position"> & {
  media: AssetCard | MusicCard | Line;
}) {
  const [error, notice] = useState("");
  const [parked, seek] = useState(position);
  const [from, setFrom] = useState(0);
  const [length, measure] = useState(
    "text" in media ? preparedSeconds(media) : undefined,
  );
  const player = usePlayer(board, notice, resolve);
  const playing = !!player.playing;
  const end =
    "ref" in media
      ? media.duration
      : "track" in media
        ? trackLength(media.track)
        : (length ?? 0);
  const at = playing ? (player.preparing ? from : player.elapsed) : parked;
  const transport = {
    at,
    end,
    playing,
    error,
    loading: player.preparing,
    play(t: number) {
      notice("");
      setFrom(t);
      seek(0);
      player.play(media.id, t, "text" in media ? measure : undefined);
    },
    pause() {
      seek(at);
      player.stop();
    },
    seek,
  };
  if ("ref" in media && media.count) {
    const content = resolve(media.ref);
    const [w, h] = (media.frame?.format ?? "16:9").split(":").map(Number);
    return (
      <Stage transport={transport} aspect={w / h} kind="reel-picture">
        {content && (
          <CompositionPicture
            board={content}
            seconds={Math.min(at, end - 0.001)}
            clips={player.clips}
            paused={!playing || player.preparing}
            prime={playing}
            frame={media.frame}
            resolve={resolve}
          />
        )}
      </Stage>
    );
  }
  const bars =
    "text" in media
      ? samples[recordedTake(media.text, media.voice) ?? ""]
      : "track" in media
        ? musicPeaks[media.track]
        : undefined;
  return (
    <Stage transport={transport} kind="preview-audio">
      {"text" in media && (
        <span id="preview-script" className="preview-script">
          {media.text}
        </span>
      )}
      {bars ? (
        <span className="preview-wave">
          <Waveform samples={bars} bars={108} music={"track" in media} />
          <span
            style={{
              clipPath: `inset(0 ${end ? 100 * (1 - at / end) : 100}% 0 0)`,
            }}
          >
            <Waveform samples={bars} bars={108} music={"track" in media} />
          </span>
        </span>
      ) : (
        <AudioLines />
      )}
    </Stage>
  );
}

type Transport = {
  playing: boolean;
  loading?: boolean;
  error?: string;
  at: number;
  end: number;
  play(t: number): void;
  pause(): void;
  seek(t: number): void;
};

function stamp(t: number) {
  const tenths = Math.round(t * 10);
  return time(tenths / 10) + "." + (tenths % 10);
}

function Stage({
  children,
  kind = "",
  aspect = 16 / 9,
  transport: p,
}: {
  children: ReactNode;
  kind?: string;
  aspect?: number;
  transport?: Transport;
}) {
  const resume = useRef(false);
  const closing = useContext(Closing);
  useLayoutEffect(() => {
    if (!closing) return;
    resume.current = false;
    if (p?.playing) p.pause();
  }, [closing]);
  const style =
    kind === "preview-audio"
      ? undefined
      : {
          aspectRatio: aspect,
          width: `min(100cqw, ${100 * aspect}cqh)`,
        };
  const label = p?.playing ? "Pause preview" : "Play preview";
  function toggle() {
    if (!p) return;
    if (p.playing) p.pause();
    else p.play(p.end && p.at >= p.end - 0.005 ? 0 : p.at);
  }
  return (
    <>
      <div className="preview-stage">
        {p ? (
          <button
            className={"preview-screen " + kind}
            style={style}
            tabIndex={-1}
            aria-label={p.playing ? "Pause" : "Play"}
            onClick={toggle}
          >
            {children}
          </button>
        ) : (
          <div className={"preview-screen " + kind} style={style}>
            {children}
          </div>
        )}
      </div>
      {p && (
        <div className="preview-controls">
          {p.error && <span role="status">{p.error}</span>}
          <button
            className="preview-toggle"
            aria-label={label}
            title={label + " (Space)"}
            aria-keyshortcuts="Space"
            onClick={toggle}
          >
            {p.loading ? (
              <Spinner className="cut-loading" />
            ) : p.playing ? (
              <Pause />
            ) : (
              <Play />
            )}
          </button>
          <span>{stamp(p.at)}</span>
          <div className="cut-track">
            <div className="cut-rail">
              <div
                style={{ width: (p.end ? (p.at / p.end) * 100 : 0) + "%" }}
              />
            </div>
            <input
              type="range"
              aria-label="Seek preview"
              disabled={!p.end}
              min={0}
              max={p.end}
              step={0.01}
              value={p.at}
              aria-valuetext={stamp(p.at) + " of " + stamp(p.end)}
              onPointerDown={(e) => {
                resume.current = p.playing;
                e.currentTarget.setPointerCapture(e.pointerId);
                if (p.playing) p.pause();
              }}
              onLostPointerCapture={(e) => {
                if (resume.current) p.play(e.currentTarget.valueAsNumber);
                resume.current = false;
              }}
              onChange={(e) => {
                const t = e.currentTarget.valueAsNumber;
                if (p.playing) p.pause();
                p.seek(t);
              }}
            />
          </div>
          <span>{p.end ? stamp(p.end) : "–:––"}</span>
        </div>
      )}
    </>
  );
}
