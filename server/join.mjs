import { visibleCards } from "../src/grounding.mjs";
import { heights, width as cardWidth } from "../src/sectionLayout.mjs";

const cutIds = ["cut1", "cut2", "cut3", "cut4"];
export const nextCutId = (cuts = []) =>
  cutIds.find((k) => !cuts.some((c) => c.id === k));
const shot = { type: ["string", "null"] };

export const joinTool = {
  type: "function",
  function: {
    name: "join",
    description:
      "Create a separate joined clip from two shots. Set target to null, choose first and second by selection order or left to right in a circle. To change an existing clip's audio transition set target to its cut ID and first and second to null. Offset is audio timing in seconds. Use 0 for a straight cut, negative for a J-cut (early), positive for an L-cut (late).",
    strict: true,
    parameters: {
      type: "object",
      properties: {
        first: shot,
        second: shot,
        target: { type: ["string", "null"], enum: [...cutIds, null] },
        offset: { type: "number", minimum: -1.5, maximum: 1.5 },
      },
      required: ["first", "second", "target", "offset"],
      additionalProperties: false,
    },
  },
};

const ask = (report) => ({ review: true, report });
const position = (n) => Number.isFinite(n) && Math.abs(n) <= 16384;
const measured = (box) =>
  Array.isArray(box) &&
  box.length === 4 &&
  box.every(position) &&
  box[2] > 0 &&
  box[2] <= 4096 &&
  box[3] > 0 &&
  box[3] <= 4096;

// Joined cards start at the board centre. Reserve the original row header
// even when its shots have moved. Earlier cuts may already occupy that spot.
function aboveBoard(board, layout, offsets, sourceWidth) {
  // A timeline cell can be only a few pixels wide. Its joined clip
  // opens as a full loose card, including the caption underneath.
  const sheet = board.workspace || board.sections;
  const width = sheet ? cardWidth : sourceWidth;
  const height = sheet ? heights.shots : width / 1.5 + 36;
  const gap = 24;
  let top = Infinity,
    z = 0;
  for (const { id } of visibleCards(board)) {
    const box = layout[id];
    const prior = offsets[id];
    if (prior) {
      if (
        !position(prior.x) ||
        !position(prior.y) ||
        !Number.isSafeInteger(prior.z)
      )
        return;
      z = Math.max(z, prior.z);
    }
    if (!box) {
      if (cutIds.includes(id)) {
        if (!prior) return;
        top = Math.min(top, prior.y);
      }
      continue;
    }
    if (!measured(box)) return;
    top = Math.min(top, box[1]);
    if (!sheet && board.shots.some((s) => s.id === id))
      top = Math.min(top, box[1] - (prior?.y ?? 0) - 44);
  }
  const y = top - gap - height;
  if (!position(y) || !Number.isSafeInteger(z + 1)) return;
  return { x: -width / 2, y, z: z + 1 };
}

export function joinClips(
  { board, marks = [], layout = {}, offsets = {} },
  args,
) {
  const cuts = board.cuts ?? [];
  const { first, second, target, offset } = args ?? {};
  if (
    !Number.isFinite(offset) ||
    Math.abs(offset) > 1.5 ||
    Object.keys(args).length !== 4
  )
    return ask("How early or late should the audio change, up to 1.5 seconds?");
  const timing =
    offset === 0 ? "a straight cut" : offset < 0 ? "a J-cut" : "an L-cut";
  const picks = marks.filter((m) => m.kind === "group" || m.kind === "circle");
  if (target !== null) {
    const prior = cuts.find((c) => c.id === target);
    if (
      !cutIds.includes(target) ||
      !prior ||
      first !== null ||
      second !== null ||
      picks.some((m) => m.through.length !== 1 || m.through[0] !== target)
    )
      return ask("Which joined clip should I adjust?");
    const updated = { ...prior, offset };
    if (prior.dials)
      updated.dials = prior.dials.filter(
        (d) => !Object.hasOwn(d.samples[0], "offset"),
      );
    if (
      prior.offset === offset &&
      prior.dials?.length === updated.dials?.length
    )
      return ask("That transition is already set. How should I change it?");
    return {
      board: { ...board, cuts: cuts.map((c) => (c === prior ? updated : c)) },
      offsets,
      changed: [target],
      report: "Set " + prior.name + " to " + timing + ".",
    };
  }

  const id = nextCutId(cuts);
  if (!id || cuts.length >= cutIds.length)
    return ask("There are four joined clips. Which one should I adjust?");
  const shots = new Map(
    board.shots.filter((s) => !s.hidden).map((s) => [s.id, s]),
  );
  let pair = [first, second];
  if (
    first === second ||
    !pair.every((k) => shots.has(k)) ||
    picks.some(
      (m) =>
        m.through.length !== 2 || !pair.every((k) => m.through.includes(k)),
    )
  )
    return ask("Which two shots should I join?");
  if (!pair.every((k) => measured(layout[k])))
    return ask("Can you select those two shots again?");

  // A loop's contact points and incidental hover marks are not its members.
  const pick = picks.at(-1);
  if (pick?.kind === "group") pair = pick.through;
  if (pick?.kind === "circle")
    pair.sort(
      (a, b) => layout[a][0] - layout[b][0] || layout[a][1] - layout[b][1],
    );
  const location = aboveBoard(board, layout, offsets, layout[pair[0]][2]);
  if (!location)
    return ask("Can you make space above the shots and try again?");
  const clip = {
    id,
    name: "Cut " + id.slice(3),
    first: pair[0],
    second: pair[1],
    offset,
  };
  return {
    board: { ...board, cuts: [...cuts, clip] },
    offsets: { ...offsets, [id]: location },
    changed: [id],
    created: id,
    report:
      "Joined " +
      shots.get(clip.first).name +
      " and " +
      shots.get(clip.second).name +
      " with " +
      timing +
      ".",
  };
}
