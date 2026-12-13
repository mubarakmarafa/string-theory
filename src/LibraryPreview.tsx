import { useEffect, useEffectEvent, useRef } from "react";
import { usePlayer } from "./audio";
import { type Player } from "./AssetFace";
import { type Resolve } from "./composition";
import { CompositionPicture } from "./CompositionPicture";
import { useClip } from "./CutPlayer";
import { isEffect } from "./tracks.mjs";
import { material, type Board } from "./model";
import { type contents } from "./workspace";

export type Entry = ReturnType<typeof contents>[number];

export function sourceBoard(entry: Entry, resolve: Resolve) {
  if (entry.groupId !== "builtin") return resolve(entry.groupId);
  if (entry.track === undefined) return material;
  return {
    shots: [],
    cuts: [],
    lines: [],
    music: [
      {
        id: entry.key,
        name: entry.name,
        track: entry.track,
        volume: isEffect(entry.track) ? 0.9 : 0.28,
      },
    ],
  };
}

type Props = {
  entry: Entry;
  board: Board;
  resolve: Resolve;
  player: Player;
};

function Clip({ board, entry, player }: Props) {
  const clip =
    entry.kind === "shot"
      ? board.shots.find((s) => s.id === entry.source)!
      : board.cuts.find((c) => c.id === entry.source)!;
  const { picture } = useClip(board, clip, {
    preview: clip.id,
    finishClip: player.finishClip,
  });
  return picture;
}

// IDs are local to their source board. Give the one audition in progress
// its own board context while the shared transport controls its lifetime.
function Take({ board, entry, player, resolve }: Props) {
  const audition = usePlayer(board, player.finishClip, resolve);
  const started = useRef(false);
  const start = useEffectEvent(() => {
    audition.play(
      entry.kind === "asset" ? "board" : (entry.source ?? entry.key),
    );
  });
  const finish = useEffectEvent(() => player.finishClip());
  useEffect(() => {
    start();
  }, []);
  useEffect(() => {
    if (audition.playing) started.current = true;
    else if (started.current) finish();
  }, [audition.playing]);
  if (entry.kind !== "asset" || audition.preparing || !audition.playing)
    return null;
  return (
    <CompositionPicture
      board={board}
      frame={entry.frame}
      resolve={resolve}
      seconds={audition.elapsed}
      clips={audition.clips}
      prime
    />
  );
}

export function LibraryPreview(props: Props) {
  return props.entry.kind === "shot" || props.entry.kind === "cut" ? (
    <Clip {...props} />
  ) : (
    <Take {...props} />
  );
}
