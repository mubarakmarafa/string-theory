import {
  ArrowUpRight,
  Clapperboard,
  FileText,
  LoaderCircle,
  Music2,
  Play,
  Square,
  StickyNote,
  Type,
} from "lucide-react";
import type { ReactNode } from "react";
import type { usePlayer } from "./audio";
import {
  type AssetCard,
  type Board,
  type NoteCard,
  type MusicCard,
  time,
  preciseTime,
} from "./model";
import { CompositionPicture } from "./CompositionPicture";
import { Photo } from "./Photo";
import { coverShot } from "./workspace";
import { track } from "./sections";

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
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && e.target === e.currentTarget) {
        e.preventDefault();
        inspect(id);
      }
    },
    onDoubleClick: (e: React.MouseEvent) => {
      if (!e.shiftKey && !(e.target as Element).closest("button,input"))
        inspect(id);
    },
  };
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
  const facts = [
    asset.count ? asset.count + " shot" + (asset.count === 1 ? "" : "s") : "",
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
        aria-label={asset.name}
        aria-description={brief || facts || "Empty asset"}
        aria-keyshortcuts="Space"
        className={"composition-card" + (compact ? " compact" : "")}
      >
        <div className="composition-cover" data-cover={asset.cover}>
          {asset.cover >= 0 ? (
            <Photo image={asset.cover} look={cover?.look} />
          ) : (
            <div className="blank-cover" title={brief || undefined}>
              {asset.duration ? <Music2 /> : <Clapperboard />}
              {brief && <p>{brief}</p>}
            </div>
          )}
          {live && !player.preparing && (
            <CompositionPicture
              board={active ? board : content}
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
            <strong title={asset.name}>{asset.name}</strong>
            <span>{facts || "Empty asset"}</span>
          </div>
          <button
            className="icon enter-asset"
            title="Open asset (Space)"
            aria-label={"Open " + asset.name}
            onClick={(e) => {
              e.stopPropagation();
              props.inspect(asset.id);
            }}
          >
            <ArrowUpRight />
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
        0:30
      </div>
      <div className="music-info">
        <Music2 /> {music.duck ? "Ducks under voice" : "Music"}{" "}
        <span className="spacer" />
        {Math.round(music.volume * 100)}%
      </div>
    </div>
  );
}
