import {
  Clapperboard,
  Crop,
  ChevronDown,
  ChevronUp,
  AudioLines,
  Play,
  Pause,
  Spinner,
  Sliders,
  Download,
  X,
  Plus,
} from "./icons";
import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { inspectKey, inspectKeys } from "./shortcuts";
import { program } from "./timing.mjs";
import { CompositionTracks } from "./CompositionTracks";
import { CompositionPicture } from "./CompositionPicture";
import { PreviewButton } from "./MediaPreview";
import { Photo } from "./Photo";
import { ArtworkStack } from "./Artwork";
import { composition, type Layer, type Resolve } from "./composition";
import { fullBleed } from "./graphics.mjs";
import { layerFrame } from "./layerEdit";
import { coverShot } from "./workspace";
import {
  barHeight,
  foldedSize,
  frameMargin,
  screenHeight,
  tracksTop,
} from "./surfaceLayout";
import { type AssetCard, type Board, preciseTime } from "./model";
import type { Player } from "./AssetFace";
import { cropStyle } from "./frames.mjs";
import { poster } from "./photos";
import { lookStyle } from "./Photo";
import type { ComponentProps, CSSProperties } from "react";
import "./composition-section.css";

export type TrackControls = Omit<
  ComponentProps<typeof CompositionTracks>,
  | "closing"
  | "seconds"
  | "seek"
  | "reads"
  | "playing"
  | "board"
  | "resolve"
  | "picked"
  | "inspect"
  | "focus"
  | "change"
  | "addressable"
> & { reveal?: { destination: string; layers: string[] } };
type Props = TrackControls & {
  asset: AssetCard;
  board: Board;
  content: Board;
  resolve: Resolve;
  player: Player;
  open: boolean;
  current: boolean;
  activate: () => void;
  picked: string[];
  focus: string;
  inspect: (id: string) => void;
  change: (b: Board) => void;
  details: (id: string) => void;
};
// Reserve one spot for Play across the whole cut. It shouldn't jump away
// from the pointer just as a title appears or cover the proof of an edit.
function transportPosition(layers: Layer[]) {
  const items = layers
    .map((l) => l.graphic)
    .filter((g) => g.opacity && !fullBleed(g));
  if (!items.some((g) => g.y >= 65)) return;
  if (!items.some((g) => g.y <= 35)) return "top";
  if (!items.some((g) => g.y >= 65 && g.x < 65)) return;
  if (!items.some((g) => g.y <= 35 && g.x < 65)) return "top";
  return "right";
}

function coverFrame(
  board: Board,
  { pictures, layers }: ReturnType<typeof composition>,
  asset: AssetCard,
) {
  const cover = coverShot(board);
  const picture = pictures.find((p) => p.shot === cover) ?? pictures[0];
  if (!picture)
    return (
      <span className="reel-empty">
        {asset.duration ? <AudioLines /> : <Clapperboard />}
        {asset.description && <span>{asset.description}</span>}
      </span>
    );
  return (
    <>
      {asset.frame ? (
        <img
          className="frame-poster"
          draggable={false}
          src={poster(picture.shot.image)}
          alt=""
          style={{
            ...lookStyle(picture.shot.look),
            ...cropStyle(picture.crop),
          }}
        />
      ) : (
        <Photo image={picture.shot.image} look={picture.shot.look} />
      )}
      <ArtworkStack
        layers={layers}
        seconds={(picture.start + picture.end) / 2}
      />
    </>
  );
}

// Each preview owns its encoder. Folding that preview releases it.
function SaveReview({
  content,
  asset,
  resolve,
  notice,
}: Pick<Props, "content" | "asset" | "resolve" | "notice">) {
  const job = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number>();
  useEffect(() => () => job.current?.abort(), []);
  const saving = progress !== undefined;
  async function save() {
    if (job.current) {
      job.current.abort();
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    job.current = controller;
    setProgress(0);
    notice("Saving a review video. Keep this tab visible.");
    try {
      const { downloadReviewVideo } = await import("./reviewVideo");
      signal.throwIfAborted();
      await downloadReviewVideo(content, {
        signal,
        resolve,
        frame: asset.frame,
        title: asset.name,
        onProgress: (fraction) => setProgress(Math.round(fraction * 100)),
      });
      notice("Video ready. Check your downloads.");
    } catch (error) {
      if (!signal.aborted)
        notice(
          error instanceof Error
            ? error.message
            : "Couldn’t save the video. Please try again.",
        );
    } finally {
      job.current = null;
      setProgress(undefined);
    }
  }
  return (
    <button
      className="save-review"
      data-saving={saving || undefined}
      aria-label={saving ? "Cancel video export" : "Download review video"}
      title={saving ? "Cancel video export" : "Download review video"}
      onClick={() => {
        if (job.current) notice("Video export cancelled.");
        void save();
      }}
    >
      {saving ? (
        <>
          <span>{progress}%</span>
          <X />
        </>
      ) : (
        <Download />
      )}
    </button>
  );
}

export function CompositionSection({
  asset,
  board,
  content,
  resolve,
  player,
  open,
  current,
  activate,
  picked,
  focus,
  inspect,
  details,
  change,
  reveal,
  ...tracks
}: Props) {
  const [cue, park] = useState<{
    seconds: number;
    selecting: boolean;
    preview?: boolean;
  }>();
  // Keep the outgoing rows painted inside the shrinking frame. They lose
  // their hit targets immediately.
  const section = useRef<HTMLDivElement>(null);
  const [rows, showRows] = useState(open);
  useLayoutEffect(() => {
    if (open) return showRows(true);
    if (!rows) return;
    const fold = section.current?.parentElement
      ?.getAnimations()
      .find(
        (a) => "transitionProperty" in a && a.transitionProperty === "height",
      );
    if (!fold) return showRows(false);
    let current = true;
    const retire = () => {
      if (current) showRows(false);
    };
    void fold.finished.then(retire, retire);
    return () => {
      current = false;
    };
  }, [open, rows]);
  const { name, id, duration } = asset;
  const proposed = tracks.drop?.insertion?.board.assets?.find(
    (a) => a.id === id,
  );
  const count = proposed?.count ?? asset.count;
  const film = useMemo(
    () => composition(content, resolve, asset.frame),
    [content, resolve, asset.frame],
  );
  const playing =
    player.playing === id || (current && player.playing === "board");
  const t =
    playing && !player.preparing
      ? player.elapsed
      : Math.min(duration, cue?.seconds ?? 0);
  useLayoutEffect(() => park(undefined), [duration, asset.ref]);
  const show = reveal?.destination === id ? reveal : undefined;
  useLayoutEffect(() => {
    if (!show) {
      park((current) => (current?.preview ? undefined : current));
      return;
    }
    const at = layerFrame(film.layers, show.layers);
    if (at !== undefined) park({ seconds: at, selecting: true, preview: true });
  }, [show]);
  function seek(seconds: number, selecting = false) {
    if (playing) player.stop();
    park({ seconds: Math.max(0, Math.min(duration, seconds)), selecting });
  }
  function scrub(seconds: number, selecting = false) {
    // A ruler gesture supersedes the previous film's selection. A clip
    // press supplies its own selection, which may include several items.
    if (!selecting && (picked.length !== 1 || picked[0] !== id))
      tracks.select(id, false);
    if (!playing && (player.playing || player.preview)) player.stop();
    seek(seconds, selecting);
  }
  // Preserve the painted frame on pickup. A later instruction can refer
  // to a ruler position even when the composition has already been paused.
  useLayoutEffect(() => {
    if (
      !player.monitor ||
      (open && !current && !playing) ||
      (!playing && (!cue || cue.selecting || player.playing)) ||
      player.preparing
    )
      return;
    const frame = {
      id: current ? "board" : id,
      seconds: t,
      pause: () => seek(t),
    };
    player.monitor.current = frame;
    return () => {
      if (player.monitor.current === frame) player.monitor.current = null;
    };
  }, [
    player.monitor,
    player.playing,
    player.preparing,
    playing,
    cue,
    open,
    current,
    id,
    t,
  ]);
  // Play just the selected strip in the cut, including a voice that
  // crosses into it. Pause on the current frame and rewind at the out point.
  useImperativeHandle(
    current ? player.playStrip : null,
    () => (clip: string) => {
      const span =
        program(board, resolve).cues.find((c) => c.id === clip) ??
        film.layers.find((l) => l.graphic.id === clip);
      if (!span) return;
      if (playing) return seek(t, true);
      const from =
        cue && t >= span.start && t < span.end - 0.03 ? t : span.start;
      park({ seconds: span.start, selecting: true });
      player.play("board", from, undefined, {
        board,
        until: span.end,
        resumeRead: true,
      });
    },
  );
  function toggle() {
    if (playing) {
      seek(t);
      return;
    }
    player.play(id, cue?.preview || t >= duration - 0.03 ? 0 : t);
    park(undefined);
  }
  const mode = open ? "Collapse" : "Expand";
  const format = asset.frame?.format ?? "16:9";
  const suffix = " · " + format;
  const separateRatio = asset.frame && name.endsWith(suffix);
  const link = asset.frame
    ? "Linked version of " + content.title + ". Edits share the same timeline."
    : undefined;
  const inset = open ? frameMargin : 10;
  const header = open ? barHeight : 44;
  // Keep both endpoints explicit. Removing the tracks must not release
  // their space to the picture while its parent is still folding.
  const height = open
    ? screenHeight
    : foldedSize(asset).height - header - inset;
  return (
    <div
      ref={section}
      className="reel"
      role="group"
      aria-label={name}
      style={
        {
          "--shell-pad": inset + "px",
          "--reel-bar": header + "px",
          "--reel-screen": height + "px",
          "--tracks-gap": tracksTop - barHeight - screenHeight + "px",
        } as CSSProperties
      }
      data-expanded={open || undefined}
      data-current={current || undefined}
      onPointerDownCapture={(e) => {
        if (
          open &&
          !current &&
          e.button === 0 &&
          !e.shiftKey &&
          !(e.target as Element).closest(".reel-fold, .preview-open")
        )
          activate();
      }}
      onFocusCapture={(e) => {
        if (open && !current && e.target.closest(".composition-tracks"))
          activate();
      }}
      data-drop={!!tracks.drop || undefined}
      data-format={format}
    >
      <div
        className="reel-face"
        role="button"
        tabIndex={0}
        data-id={id}
        data-ref={asset.ref}
        data-format={asset.frame?.format}
        aria-pressed={picked.includes(id)}
        aria-expanded={open}
        aria-keyshortcuts={duration ? "Space " + inspectKeys : inspectKeys}
        aria-label={name}
        aria-description={link}
        onClick={(e) => {
          if (!e.detail && !(e.target as Element).closest("button"))
            tracks.select(id, e.shiftKey);
        }}
        onDoubleClick={(e) => {
          if (!e.shiftKey && !(e.target as Element).closest("button"))
            inspect(id);
        }}
      >
        <div className="reel-header">
          {asset.frame ? <Crop /> : <Clapperboard />}
          <strong title={link ?? name}>
            {separateRatio ? name.slice(0, -suffix.length) : name}
          </strong>
          {open && (
            <span className="reel-count">
              {count === 1
                ? "1 shot"
                : count
                  ? count + " shots"
                  : "Composition"}
            </span>
          )}
          <span className="spacer" />
          {separateRatio && <span title={link}>{format}</span>}
          {open && asset.count > 0 && duration > 0 && (
            <SaveReview
              content={content}
              asset={asset}
              resolve={resolve}
              notice={tracks.notice}
            />
          )}
          {open && (
            <button
              className="reel-settings"
              aria-label={"Composition settings for " + name}
              title={asset.frame ? "Framing and layout" : "Composition details"}
              onClick={() => details(id)}
            >
              <Sliders />
            </button>
          )}
          <button
            className="reel-fold"
            aria-label={mode + " " + name}
            title={mode + " (" + inspectKey + ")"}
            onClick={() => inspect(id)}
          >
            {open ? <ChevronUp /> : <ChevronDown />}
          </button>
        </div>
        <div
          className="reel-screen"
          data-seconds={cue != null || playing ? t : undefined}
        >
          <div
            className="reel-picture"
            style={{ aspectRatio: format.replace(":", "/") }}
          >
            {duration > 0 &&
            asset.count > 0 &&
            (cue != null || (playing && !player.preparing)) ? (
              <CompositionPicture
                board={content}
                frame={asset.frame}
                seconds={Math.min(t, duration - 0.003)}
                resolve={resolve}
                clips={player.clips}
                paused={!playing || player.preparing}
                prime={playing}
              />
            ) : (
              coverFrame(content, film, asset)
            )}
          </div>
          {duration > 0 ? (
            <button
              className="reel-transport"
              data-preview-toggle
              aria-keyshortcuts="Space"
              data-place={transportPosition(film.layers)}
              aria-label={(playing ? "Pause " : "Play ") + name}
              title={playing ? "Pause" : "Play composition"}
              onClick={toggle}
            >
              {playing && player.preparing ? (
                <Spinner className="cut-loading" />
              ) : playing ? (
                <Pause />
              ) : (
                <Play />
              )}
              <span className="reel-clock">
                {playing || cue != null ? (
                  <>
                    {preciseTime(t)}
                    <span className="reel-total">
                      {" "}
                      / {preciseTime(duration)}
                    </span>
                  </>
                ) : (
                  preciseTime(proposed?.duration ?? duration)
                )}
              </span>
            </button>
          ) : open ? (
            <button className="reel-fill" onClick={() => tracks.add?.("shots")}>
              <Plus />
              Add media
            </button>
          ) : null}
          {duration > 0 && <PreviewButton media={asset} position={t} />}
          {!open && playing && (
            <i
              className="reel-progress"
              style={{ transform: "scaleX(" + t / duration + ")" }}
            />
          )}
        </div>
      </div>
      {(open || rows) && (
        <CompositionTracks
          {...tracks}
          closing={!open}
          board={current ? board : content}
          addressable={current}
          resolve={resolve}
          picked={current ? picked : []}
          focus={current ? focus : ""}
          inspect={inspect}
          change={change}
          seconds={t}
          seek={scrub}
          playing={playing}
          reads={playing ? player.reads : undefined}
        />
      )}
    </div>
  );
}
