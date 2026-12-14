import { composition, type Resolve } from "./composition.ts";
import { fullBleed } from "./graphics.mjs";
import type { Board, Framing, Format } from "./model";
import { describePicture } from "./sources.mjs";

// A version's parts are local addresses, even inside a nested sequence.
// Never send the linked source document, notes, dials or unused takes.
function parts(board: Board, resolve?: Resolve, frame?: Framing) {
  const { pictures, layers } = composition(board, resolve, frame);
  return {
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
) {
  const requested = board.assets?.filter((a) => ids.includes(a.id)) ?? [];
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
  for (const asset of assets.slice(0, 8)) {
    const content = resolve?.(asset.ref);
    if (content && asset.count)
      outputs[asset.id] = parts(content, resolve, asset.frame);
  }
  return Object.keys(outputs).length ? outputs : undefined;
}
