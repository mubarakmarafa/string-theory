import { composition, type Resolve } from "./composition.ts";
import { fullBleed } from "./graphics.mjs";
import type { Board, Framing, Format } from "./model";
import { describePicture } from "./sources.mjs";

// A version's parts are local addresses, even inside a nested sequence.
// Never send the linked source document, notes, dials or unused takes.
function parts(board: Board, resolve?: Resolve, frame?: Framing) {
  const { pictures, layers } = composition(board, resolve, frame);
  // A full-frame layer has no per-format position handles. It still has a
  // local address for the next instruction, even when the film is folded.
  const placements = Array.from(
    new Map(
      layers
        .filter((l) => !l.key.includes("."))
        .map(({ key, graphic: g }) => [
          key,
          {
            key,
            name: g.name,
            style: g.style,
            fit: g.fit,
            over: g.over,
            edge: g.edge,
            offset: g.offset,
            duration: g.duration,
            opacity: g.opacity,
            fade: g.fade,
          },
        ]),
    ).values(),
  );
  return {
    ...(placements.length && { layers: placements }),
    pictures: pictures.slice(0, 48).map(({ key, start, end, shot, crop }) => ({
      key,
      name: shot.name,
      content: describePicture(shot.image),
      crop,
      start,
      end,
    })),
    graphics: Array.from(
      new Map(
        layers
          .filter(({ graphic }) => !fullBleed(graphic))
          .map(({ key, graphic: g }) => [
            key,
            { key, name: g.name, x: g.x, y: g.y, size: g.size, style: g.style },
          ]),
      ).values(),
    ).slice(0, 32),
  };
}
export function outputContext(
  board: Board,
  resolve?: Resolve,
  ids: string[] = [],
  existing?: Format[],
  recent?: string,
) {
  const requested = board.assets?.filter((a) => ids.includes(a.id)) ?? [];
  const recentAsset = board.assets?.find((a) => a.id === recent);
  const assets = requested.length
    ? requested
    : ids.length
      ? []
      : (board.assets ?? []);
  const outputs: Record<
    string,
    ReturnType<typeof parts> & { existing?: Format[] }
  > = {};
  if (
    !board.workspace &&
    !requested.length &&
    existing &&
    board.sections?.some((s) => s.kind === "shots" && s.items.length)
  )
    outputs.current = { ...parts(board, resolve), existing };
  // Keep the last edited composition in the bounded view unless a fresh
  // composition selection replaces it. Local layer keys need this owner.
  const visible =
    recentAsset && !requested.length
      ? [recentAsset, ...assets.filter((a) => a !== recentAsset)]
      : assets;
  for (const asset of visible.slice(0, 8)) {
    const content = resolve?.(asset.ref);
    if (content && asset.count)
      outputs[asset.id] = parts(content, resolve, asset.frame);
  }
  return Object.keys(outputs).length ? outputs : undefined;
}
