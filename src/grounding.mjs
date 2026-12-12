import { cutTiming, shotDuration, timings } from "./timing.mjs";

// Descriptions travel with the prepared footage when two slots trade places.
export const footage = [
  "Sunlit oranges on a tree in a grove",
  "An orange Sola can in close-up",
  "A slice of orange in fizzy bubbles",
  "A Sola can on the coast by the sea",
];

function box(rect) {
  if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isFinite))
    return;
  const [x, y, w, h] = rect;
  if (w <= 0 || h <= 0) return;
  return { x: x + w / 2, y: y + h / 2, w, h };
}

// "Directly above" needs a common column. Requiring half of the smaller
// card to overlap rules out diagonals. Near ties are a reason to ask.
export function neighbors(layout, id) {
  const a = box(layout[id]);
  if (!a) return;
  const candidates = { above: [], below: [], left: [], right: [] };
  for (const [other, rect] of Object.entries(layout)) {
    if (other === id) continue;
    const b = box(rect);
    if (!b) continue;
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const across = Math.abs(dx),
      down = Math.abs(dy);
    if (across <= Math.max(a.w, b.w) / 2 && down >= (a.h + b.h) / 2 - 0.5) {
      const gap = down - (a.h + b.h) / 2;
      candidates[dy < 0 ? "above" : "below"].push([other, gap]);
    }
    if (down <= Math.max(a.h, b.h) / 2 && across >= (a.w + b.w) / 2 - 0.5) {
      const gap = across - (a.w + b.w) / 2;
      candidates[dx < 0 ? "left" : "right"].push([other, gap]);
    }
  }
  const near = {};
  for (const [side, options] of Object.entries(candidates)) {
    options.sort((a, b) => a[1] - b[1]);
    if (options.length && (!options[1] || options[1][1] - options[0][1] > 1))
      near[side] = options[0][0];
  }
  return near;
}

const seconds = (n) => Math.round(n * 1000) / 1000;

// Only the card ID and elapsed seconds cross the wire. Derive both sources
// from this board so a frame cannot name a different card or a removed take.
export function frameAt(board, playhead) {
  if (!playhead || !Number.isFinite(playhead.seconds) || playhead.seconds < 0)
    return;
  const { id, seconds: at } = playhead;
  const cut = board.cuts?.find((c) => c.id === id);
  let picture = id,
    sound = id,
    local = at;
  if (cut) {
    const { start, split, end } = cutTiming(board, cut);
    if (!(at <= end)) return;
    picture = at < split ? cut.first : cut.second;
    local = at < split ? at + start : at - split;
    sound = at < split + cut.offset ? cut.first : cut.second;
  } else if (id === "board") {
    if (at >= timings.at(-1)) return;
    const index = timings.findLastIndex((time) => at >= time);
    picture = board.shots[index].id;
    sound = board.shots[index].line;
    local = at - timings[index];
  } else if (!(at <= shotDuration(board, id))) return;
  const shot = board.shots.find((s) => s.id === picture);
  if (shot)
    return {
      card: id,
      seconds: seconds(at),
      picture,
      name: shot.name,
      sourceSeconds: seconds(local),
      sound,
    };
}

// Both the live conversation and the editing turn see the same cut, voices
// and relationships. Keep the sampled programs out of the model's input.
export function readBoard(board, layout = {}, world = layout) {
  const card = ({ id, name, dials }, type) => ({
    id,
    name,
    type,
    bounds: layout[id]?.map(Math.round),
    near: neighbors(world, id),
    controls: dials?.map(({ name, amount, samples }) => ({
      name,
      amount,
      from: samples[0],
      to: samples[100],
    })),
  });
  return {
    shots: board.shots.map((shot, index) => ({
      ...card(shot, "shot"),
      position: index + 1,
      cue: [timings[index], timings[index + 1]],
      picture: footage[shot.image],
      line: shot.line,
      look: shot.look,
    })),
    cuts: (board.cuts ?? []).map(({ dials, ...cut }) => ({
      ...cut,
      ...card({ ...cut, dials }, "cut"),
      timing: cutTiming(board, cut),
      // The editor references the footage and its sound bed. Script
      // revisions only change the voice track of the full ad.
      audio: "Source sound only. No script or narration.",
      voiceoverLines: [],
    })),
    lines: board.lines.map((line) => ({
      ...card(line, "line"),
      sound: line.sound,
      wording: line.wording && {
        name: line.wording.name,
        selected: line.wording.on ? "alternate" : "original",
        original: line.wording.on ? line.wording.other : line.text,
        alternate: line.wording.on ? line.text : line.wording.other,
      },
      text: line.text,
      voice: ["Mara", "Leo"][line.voice],
      usedBy: board.shots.filter((s) => s.line === line.id).map((s) => s.id),
    })),
  };
}
