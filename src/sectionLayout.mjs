export const names = {
  shots: "Shots",
  voice: "Voiceover",
  music: "Music",
  graphics: "Graphics",
};
export const width = 270,
  gap = 20,
  inset = 18,
  heading = 54,
  stride = width + gap;
export const heights = { shots: 214, voice: 184, music: 118, graphics: 184 };
const columns = (count) => Math.min(4, Math.max(2, count));

/** @param {import("./model").Board} board
 * @param {import("./model").SectionKind} kind
 */
export function track(board, kind) {
  return board.sections?.find((s) => s.kind === kind);
}
/** @param {import("./model").Section} s */
export function sectionBox(s) {
  const count = s.items.length,
    rows = Math.ceil(count / 4);
  const height = count ? rows * (heights[s.kind] + gap) - gap : 106;
  return {
    x: s.x,
    y: s.y,
    width: columns(count) * stride - gap + 2 * inset,
    height: height + heading + inset,
  };
}
/** @param {import("./model").Board} board
 * @param {import("./model").SectionKind} kind
 * @returns {import("./model").Section}
 */
export function addTrack(board, kind) {
  const present = track(board, kind);
  if (present) return present;
  const others = (board.sections ??= []);
  const s = {
    kind,
    id: kind,
    name: names[kind],
    items: [],
    x: others[0]?.x ?? -298,
    y: Math.max(-262, ...others.map((o) => o.y + sectionBox(o).height + gap)),
  };
  others.push(s);
  return s;
}
