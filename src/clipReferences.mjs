/** @typedef {import("./model").Board} Board */
/** @typedef {Board["shots"][number]} Shot */

/** @param {Board} board @param {string} id */
function inTrack(board, id) {
  return (
    board.sections?.some((row) => row.items.includes(id)) ?? !board.workspace
  );
}

// A folded edit has its own local IDs. Only its explicit instance links
// identify the canvas original. Matching names or pixels would conflate takes.
/** @param {Board} board @param {string} id @param {import("./composition").Resolve} [resolve] */
export function referencedIn(board, id, resolve) {
  if (!resolve || inTrack(board, id)) return [];
  const seen = new Set();
  return (board.assets ?? []).filter((asset) => {
    if (inTrack(board, asset.id)) return false;
    const key = asset.ref + "/" + (asset.frame?.format ?? "");
    if (seen.has(key)) return false;
    seen.add(key);
    const edit = resolve(asset.ref);
    return edit?.sections?.some((row) =>
      row.items.some((placed) => edit.instances?.[placed] === id),
    );
  });
}

/** @param {Board} board @param {string} id */
export function swapOptions(board, id) {
  if (!inTrack(board, id)) return [];
  // A take already in the sequence appears once, in its timeline position.
  const placed = board.sections?.find((row) => row.kind === "shots")?.items;
  const sources = new Set(placed?.map((item) => board.instances?.[item]));
  return board.shots.filter(
    (s) => s.id !== id && !s.hidden && !sources.has(s.id),
  );
}

// Keep timing, voice and mute with the slot. Two slots trade pictures.
// Dropping a loose take into a slot leaves the source on the canvas intact.
/** @param {Board} board @param {Shot} a @param {Shot} b @returns {Board} */
export function swapPictures(board, a, b) {
  const instances = { ...board.instances };
  function replace(slot, source) {
    if (inTrack(board, slot.id)) {
      const original = inTrack(board, source.id)
        ? board.instances?.[source.id]
        : source.id;
      if (original) instances[slot.id] = original;
      else delete instances[slot.id];
    } else if (inTrack(board, source.id)) return slot;
    const { image, look, name, dials } = source;
    return { ...slot, image, look, name, dials };
  }
  const shots = board.shots.map((s) =>
    s === a ? replace(a, b) : s === b ? replace(b, a) : s,
  );
  const next = { ...board, shots };
  if (Object.keys(instances).length) next.instances = instances;
  return next;
}
