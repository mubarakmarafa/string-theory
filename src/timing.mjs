// Original unsectioned boards used a fixed four-slot clock. Copies carry a
// duration, so changing a picture or moving its card keeps its running time.
export const timings = [0, 8, 15, 22, 30];
export const musicLength = 30;

export function shotDuration(board, id) {
  const index = board.shots.findIndex((shot) => shot.id === id);
  const shot = board.shots[index];
  if (!shot) return NaN;
  const source = board.sections || index >= 4 ? shot.image : index;
  return shot.duration ?? timings[source + 1] - timings[source];
}

// All visible times, including a paused frame, start at zero on the card.
// Only the source decoder needs to know how much of the first shot to skip.
export function cutTiming(board, cut) {
  const firstDuration = shotDuration(board, cut.first);
  const secondDuration = shotDuration(board, cut.second);
  const split = cut.before ?? firstDuration;
  const end = split + (cut.after ?? secondDuration);
  return {
    firstDuration,
    secondDuration,
    start: firstDuration - split,
    split,
    end,
  };
}

function members(board, kind) {
  return board.sections?.find((s) => s.kind === kind)?.items ?? [];
}

/** @param {import("./model").Board} board */
export function soundtrack(board) {
  return members(board, "music").flatMap(
    (id) => board.music?.filter((m) => m.id === id) ?? [],
  );
}

/**
 * The sequence is defined by section order, independent of the physical
 * positions of cards or the order in which they arrived on the board.
 * A server read can use the duration carried on each link. In the browser,
 * a resolver lets the player follow the current versions of its children.
 *
 * @param {import("./model").Board} board
 * @param {(ref: string) => import("./model").Board | undefined} [resolve]
 * @returns {{duration:number, cues:{id:string,start:number,end:number,line?:string}[]}}
 */
export function program(board, resolve) {
  const lengths = new Map();
  function linked(asset) {
    if (!resolve) return asset.duration;
    if (!lengths.has(asset.ref)) {
      lengths.set(asset.ref, 0);
      const child = resolve(asset.ref);
      if (child) lengths.set(asset.ref, sequence(child).duration);
    }
    return lengths.get(asset.ref);
  }
  function sequence(scene) {
    const cues = [];
    let duration = 0;
    const voiceIds = scene.sections
      ? members(scene, "voice")
      : scene.lines.map((line) => line.id);
    const voices = new Set(
      voiceIds.filter((id) => scene.lines.some((l) => l.id === id)),
    );
    function add(id, length, line) {
      if (!Number.isFinite(length) || length <= 0) return;
      const start = duration;
      duration += length;
      cues.push({
        id,
        start,
        end: duration,
        ...(voices.has(line) ? { line } : {}),
      });
    }
    const pictures = scene.sections
      ? members(scene, "shots")
      : scene.shots.map((s) => s.id);
    for (const id of pictures) {
      const shot = scene.shots.find((s) => s.id === id && !s.hidden);
      const cut = scene.cuts?.find((c) => c.id === id);
      const asset = scene.assets?.find((c) => c.id === id);
      if (shot) add(id, shotDuration(scene, id), shot.line);
      else if (cut) add(id, cutTiming(scene, cut).end, cut.line);
      else if (asset) add(id, linked(asset));
    }
    // An audio-only composition can be played without a placeholder shot.
    if (!duration) for (const id of voices) add(id, 8, id);
    if (!duration) duration = soundtrack(scene).length * musicLength;
    return { duration, cues };
  }
  return sequence(board);
}
