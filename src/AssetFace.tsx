import {
  ArrowUpRight,
  Crop,
  Clapperboard,
  FileText,
  LoaderCircle,
  Music2,
  Layers,
  Play,
  Square,
  StickyNote,
  Type,
} from "lucide-react";
import type { ReactNode } from "react";
import type { usePlayer } from "./audio";
import {
  type AssetCard,
  type Framing,
  type Board,
  type NoteCard,
  type MusicCard,
  type Graphic,
  time,
  preciseTime,
} from "./model";
import { Artwork, ArtworkStack } from "./Artwork";
import { composition } from "./composition";
import { CompositionPicture } from "./CompositionPicture";
import { cropStyle } from "./frames.mjs";
import { Waveform } from "./Waveform";
import peaks from "./music-peaks.json";
import { poster } from "./photos";
import { Photo, lookStyle } from "./Photo";
import { coverShot } from "./workspace";
import { track } from "./sections";
import { cueStart, isEffect, trackLength } from "./tracks.mjs";

export type Player = ReturnType<typeof usePlayer>;
type Props = {
  picked: boolean;
  inspect: (id: string) => void;
  click: (id: string, detail: number) => void;
};
function face(id: string, { picked, inspect, click }: Props) {
  return {
    role: "button",
    tabIndex: 0,
    "aria-pressed": picked,
    "data-id": id,
    onClick: (e: React.MouseEvent) => click(id, e.detail),
    "aria-keyshortcuts": "Space Enter Shift+Enter",
    onDoubleClick: (e: React.MouseEvent) => {
      if (!e.shiftKey && !(e.target as Element).closest("button,input"))
        inspect(id);
    },
  };
}

export function GraphicFace({
  graphic: g,
  board,
  ...props
}: Props & { graphic: Graphic; board: Board }) {
  const names = g.over.map(
    (id) =>
      [...board.shots, ...board.cuts, ...(board.assets ?? [])].find(
        (c) => c.id === id,
      )?.name,
  );
  const label =
    names.length > 1 ? names.length + " shots" : (names[0] ?? "All shots");
  return (
    <div {...face(g.id, props)} aria-label={g.name} className="art-card">
      <span className="art-mat">
        <span className="artwork-stack">
          <Artwork graphic={g} />
        </span>
      </span>
      <span className="art-meta">
        <Layers />
        <b>{g.name}</b>
        <small>
          {track(board, "graphics")?.items.includes(g.id) ? label : "Graphic"}
        </small>
      </span>
    </div>
  );
}

function CoverArt({
  board,
  resolve,
  output,
}: {
  board: Board;
  output?: Framing;
  resolve: (id: string) => Board | undefined;
}) {
  const { layers, pictures } = composition(board, resolve, output);
  const cover = coverShot(board);
  const frame = pictures.find((p) => p.shot === cover) ?? pictures[0];
  if (!frame) return null;
  return (
    <>
      {output && (
        <img
          className="frame-poster"
          alt=""
          draggable={false}
          src={poster(frame.shot.image)}
          style={{ ...lookStyle(frame.shot.look), ...cropStyle(frame.crop) }}
        />
      )}
      <ArtworkStack layers={layers} seconds={(frame.start + frame.end) / 2} />
    </>
  );
}

export function AssetFace({
  asset,
  content,
  player,
  compact,
  active,
  board,
  resolve,
  ...props
}: Props & {
  asset: AssetCard;
  content: Board;
  board: Board;
  player: Player;
  compact: boolean;
  active: boolean;
  resolve: (id: string) => Board | undefined;
}) {
  const playing = player.playing === asset.id;
  const live = playing || active;
  const music = !!track(content, "music")?.items.length;
  const facts = asset.frame
    ? "Linked · " + asset.frame.format
    : [
        asset.count
          ? asset.count + " shot" + (asset.count === 1 ? "" : "s")
          : "",
        asset.voice ? "1 voiceover track" : "",
        music ? "Music" : "",
      ]
        .filter(Boolean)
        .join(" · ");
  const cover = coverShot(content);
  const brief = !asset.duration && !facts ? asset.description : "";
  const label = asset.duration
    ? playing
      ? time(Math.ceil(asset.duration - player.elapsed))
      : preciseTime(asset.duration)
    : "";
  return (
    <>
      <div
        {...face(asset.id, props)}
        data-ref={asset.ref}
        data-format={asset.frame?.format}
        aria-label={asset.name}
        aria-description={brief || facts || "Empty asset"}
        className={"composition-card" + (compact ? " compact" : "")}
      >
        <div className="composition-cover" data-cover={asset.cover}>
          {asset.cover >= 0 ? (
            !asset.frame && <Photo image={asset.cover} look={cover?.look} />
          ) : (
            <div className="blank-cover" title={brief || undefined}>
              {asset.duration ? <Music2 /> : <Clapperboard />}
              {brief && <p>{brief}</p>}
            </div>
          )}
          {(!live || player.preparing) &&
            (!!asset.frame ||
              !!content.graphics?.length ||
              !!content.assets?.length) && (
              <CoverArt
                board={content}
                resolve={resolve}
                output={asset.frame}
              />
            )}
          {live && !player.preparing && (
            <CompositionPicture
              board={active ? board : content}
              frame={active ? undefined : asset.frame}
              seconds={player.elapsed}
              resolve={resolve}
              clips={player.clips}
              prime
            />
          )}
          {playing && (
            <span className="clip-progress">
              <span
                style={{
                  transform: "scaleX(" + player.elapsed / asset.duration + ")",
                }}
              />
            </span>
          )}
        </div>
        <div className="asset-details">
          <div>
            <strong title={asset.name}>
              {asset.frame ? content.title : asset.name}
            </strong>
            <span>{facts || "Empty asset"}</span>
          </div>
          <button
            className="icon enter-asset"
            title={
              asset.frame ? "Adjust framing (Space)" : "Open board (Enter)"
            }
            aria-label={"Open " + asset.name}
            onClick={(e) => {
              e.stopPropagation();
              props.inspect(asset.id);
            }}
          >
            {!asset.frame && !compact && (
              <span aria-hidden>
                Open <kbd>Enter</kbd>
              </span>
            )}
            {asset.frame ? <Crop /> : <ArrowUpRight />}
          </button>
        </div>
      </div>
      {!!asset.duration && (
        <button
          className="asset-play"
          aria-label={(playing ? "Stop " : "Play ") + asset.name}
          onClick={() => player.play(asset.id)}
        >
          {playing && player.preparing ? (
            <LoaderCircle className="cut-loading" />
          ) : playing ? (
            <Square fill="currentColor" />
          ) : (
            <Play fill="currentColor" />
          )}
          {label}
        </button>
      )}
    </>
  );
}

export function WrittenFace({ note, ...props }: Props & { note: NoteCard }) {
  const Icon = { note: StickyNote, text: Type, document: FileText }[note.kind];
  return (
    <div {...face(note.id, props)} className={"written-card " + note.kind}>
      <div className="meta">
        <Icon />
        <strong>{note.name}</strong>
      </div>
      <p>{note.text}</p>
    </div>
  );
}

export function MusicFace({
  music,
  play,
  ...props
}: Props & { music: MusicCard; play: ReactNode }) {
  return (
    <div {...face(music.id, props)} className="script-card music-card">
      <div className="meta">
        {play}
        {music.name}
        <span className="spacer" />
        {preciseTime(trackLength(music.track))}
      </div>
      <Waveform samples={peaks[music.track]} music bars={72} />
      <div className="music-info">
        <Music2 />
        {isEffect(music.track)
          ? "Cue at " + preciseTime(cueStart(music.at))
          : music.duck
            ? "Ducks under voice"
            : "Music"}
        <span className="spacer" />
        {Math.round(music.volume * 100)}%
      </div>
    </div>
  );
}
