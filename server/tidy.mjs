import { visibleCards, voiceTargets } from "../src/grounding.mjs";

export const tidyTool = {
  type: "function",
  function: {
    name: "tidy",
    description:
      "Line up voice cards in a row under their assigned pictures. Give all and only the selected line IDs, or the named lines if there is no selection. Leave the pictures, wording and assignments alone.",
    strict: true,
    parameters: {
      type: "object",
      properties: {
        ids: {
          type: "array",
          items: { type: "string" },
          minItems: 1,
          maxItems: 32,
        },
      },
      required: ["ids"],
      additionalProperties: false,
    },
  },
};

const ask = (report) => ({ review: true, report });
// World coordinates pick up small rounding errors when zoomed out.
const close = (a, b) => Math.abs(a - b) < 0.01;
const overlaps = (x, w, left, width) => x < left + width && left < x + w;
const bottom = ([, top, , height]) => top + height;
const measured = (box) =>
  Array.isArray(box) &&
  box.length === 4 &&
  box.every(Number.isFinite) &&
  box[2] > 0 &&
  box[3] > 0;

export function tidyCards(
  { board, layout = {}, offsets = {}, marks = [] },
  args,
) {
  const { lines } = board;
  const shots = voiceTargets(board);
  const cards = visibleCards(board);
  const byId = new Map(lines.map((line) => [line.id, line]));
  const ids = args?.ids;
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 32 ||
    Object.keys(args).length !== 1 ||
    new Set(ids).size !== ids.length ||
    !ids.every((id) => typeof id === "string" && byId.has(id))
  )
    return ask("Which voice cards should I line up?");

  const groups = marks.filter((m) => m.kind === "group" || m.kind === "circle");
  const selected = new Set(
    groups.flatMap((m) => m.through).filter((id) => byId.has(id)),
  );
  if (
    groups.length &&
    (selected.size !== ids.length || ids.some((id) => !selected.has(id)))
  )
    return ask("Which selected lines should I put under their pictures?");

  if (
    new Set(cards.map(({ id }) => id)).size !== cards.length ||
    cards.some(({ id }) => !measured(layout?.[id])) ||
    !offsets ||
    Object.values(offsets).some(
      (p) =>
        !Number.isFinite(p?.x) ||
        !Number.isFinite(p?.y) ||
        !Number.isSafeInteger(p?.z),
    )
  )
    return ask(
      "I couldn't read the card positions. Can you select them again?",
    );

  const targets = [];
  for (const id of ids) {
    const matches = shots.filter((shot) => shot.line === id);
    if (matches.length !== 1)
      return ask("Which picture should " + byId.get(id).name + " sit under?");
    const shot = layout[matches[0].id];
    const [, , width, height] = layout[id];
    const x = shot[0] + (shot[2] - width) / 2;
    if (targets.some((t) => overlaps(x, width, t.x, t.width)))
      return ask(
        "Those lines would overlap. Can you spread their pictures apart?",
      );
    targets.push({ id, x, width, height, shot });
  }

  // Subtract the manual offsets to recover the responsive grid's original
  // gap, including the picture captions and the space for the voice heading.
  const home = lines
    .map(({ id }) => layout[id][1] - (offsets[id]?.y ?? 0))
    .sort((a, b) => a - b);
  const edge = Math.max(
    ...shots.map(({ id }) => bottom(layout[id]) - (offsets[id]?.y ?? 0)),
  );
  const gap = home[Math.floor(home.length / 2)] - edge;
  let row =
    Math.max(...targets.map((t) => bottom(t.shot))) + (gap > 0 ? gap : 20);
  const peers = lines
    .filter(({ id }) => !ids.includes(id))
    .map(({ id }) => layout[id][1]);
  if (peers.length && peers.every((y) => close(y, peers[0])))
    row = Math.max(row, peers[0]);

  // Keep a single row. Processing blockers by bottom edge means a later
  // downward shift can never run back into a card we already cleared.
  const blockers = cards
    .filter(({ id }) => !ids.includes(id))
    .map(({ id }) => layout[id]);
  for (const box of blockers.sort((a, b) => bottom(a) - bottom(b))) {
    const [x, y, width, height] = box;
    if (
      targets.some(
        (t) =>
          overlaps(t.x, t.width, x, width) &&
          overlaps(row, t.height, y, height),
      )
    )
      row = bottom(box) + 20;
  }

  const next = { ...offsets };
  const changed = [];
  let z = Math.max(0, ...Object.values(offsets).map((p) => p.z));
  for (const target of targets) {
    const { id } = target;
    const dx = target.x - layout[id][0];
    const dy = row - layout[id][1];
    if (close(dx, 0) && close(dy, 0)) continue;
    const x = (offsets[id]?.x ?? 0) + dx;
    const y = (offsets[id]?.y ?? 0) + dy;
    z++;
    if (
      Math.max(Math.abs(dx), Math.abs(dy)) > 4096 ||
      Math.max(Math.abs(x), Math.abs(y)) > 16384 ||
      !Number.isSafeInteger(z)
    )
      return ask("Can you bring the cards closer together first?");
    next[id] = { x: close(x, 0) ? 0 : x, y: close(y, 0) ? 0 : y, z };
    changed.push(id);
  }
  const names = new Intl.ListFormat("en").format(
    changed.map((id) => byId.get(id).name),
  );
  return {
    offsets: next,
    changed,
    report: changed.length
      ? "Aligned " + names + " with the assigned pictures."
      : "Those voice cards are already lined up.",
  };
}
