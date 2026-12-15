import {
  cutTiming,
  shotDuration,
  program,
  voiceWindows,
  preparedSeconds,
} from "./timing.mjs";

import {
  activePerformance,
  cast,
  describePicture,
  isStill,
  pictures,
  pictureLimit,
} from "./sources.mjs";
import { isEffect, trackLength } from "./tracks.mjs";

export const footage = pictures.map((p) => p.content);

// Imported cuts can bring private source dependencies. Their visible face
// is the cut. Only that card can be picked, moved or named as a target.
/** @param {import("./model").Board} board */
export function visibleCards(board) {
  return [
    ...board.shots.filter((s) => !s.hidden),
    ...board.lines,
    ...(board.cuts ?? []),
    ...(board.assets ?? []),
    ...(board.notes ?? []),
    ...(board.music ?? []),
    ...(board.graphics ?? []),
  ];
}

export function voiceTargets(board) {
  const track = board.sections?.find((s) => s.kind === "shots");
  return [
    ...board.shots.filter((s) => !s.hidden),
    ...(board.cuts ?? []).filter((cut) => track?.items.includes(cut.id)),
  ];
}

// A strip belongs to the composition displaying it. Its loose source and
// other versions can have the same name, so derive ownership from the rows.
export function trackParents(board, expanded) {
  const owner = board.assets?.find((a) => a.id === expanded);
  const parents = new Map();
  if (!owner || board.sections?.some((s) => s.items.includes(owner.id)))
    return parents;
  for (const { kind, items } of board.sections ?? []) {
    const parent = { id: owner.id, name: owner.name, track: kind };
    for (const id of items) parents.set(id, parent);
  }
  return parents;
}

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
function readLength(line) {
  const length = preparedSeconds(line);
  return length === undefined ? undefined : seconds(length);
}

// The player knows whether speech is still audible. Derive the actual
// line ID from the clock so a playhead cannot invent another target.
export function frameAt(board, playhead) {
  if (!playhead || !Number.isFinite(playhead.seconds) || playhead.seconds < 0)
    return;
  const { id, seconds: at } = playhead;
  const cues = id === "board" ? program(board).cues : undefined;
  const cue = cues?.find((c) => c.start <= at && at < c.end);
  if (id === "board" && !cue) return;
  const target = cue?.id ?? id;
  const voice =
    cue && (playhead.speaking ?? cue.line)
      ? voiceWindows(board, cues).find((w) => w.start <= at && at < w.end)?.line
      : undefined;
  const elapsed = at - (cue?.start ?? 0);
  const cut = board.cuts?.find((c) => c.id === target);
  const linked = board.assets?.find((a) => a.id === target);
  let picture = target,
    sound = voice ?? target,
    local = elapsed;
  if (cut) {
    const { start, split, end } = cutTiming(board, cut);
    if (!(elapsed <= end)) return;
    picture = elapsed < split ? cut.first : cut.second;
    local = elapsed < split ? elapsed + start : elapsed - split;
    sound = elapsed < split + cut.offset ? cut.first : cut.second;
  } else if (linked) {
    if (!(elapsed < linked.duration)) return;
  } else if (!(elapsed <= shotDuration(board, target))) return;
  const face = linked ?? board.shots.find((s) => s.id === picture);
  if (face && (!face.hidden || cut))
    return {
      card: id,
      ...(cue && { cue: target, voice }),
      seconds: seconds(at),
      picture,
      name: face.name,
      sourceSeconds: seconds(local),
      sound,
    };
}

// Both the live conversation and the editing turn see the same cut, voices
// and relationships. Keep the sampled programs out of the model's input.
/** @param {string} [expanded] */
export function readBoard(
  board,
  layout = {},
  world = layout,
  focus = [],
  expanded,
) {
  const { duration, cues } = program(board);
  const windows = voiceWindows(board, cues);
  const at = new Map(
    cues.map((c, i) => [c.id, { position: i + 1, cue: [c.start, c.end] }]),
  );
  const section = new Map(
    board.sections?.flatMap((s) => s.items.map((id) => [id, s.kind])),
  );
  const parents = trackParents(board, expanded);
  const card = ({ id, name, dials }, type) => ({
    id,
    name,
    type,
    section: board.sections && (section.get(id) ?? "loose"),
    ...(parents.has(id) && { parent: parents.get(id) }),
    ...(board.instances?.[id] && { canvasSource: board.instances[id] }),
    ...at.get(id),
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
    title: board.title,
    level: board.workspace ? "workspace" : "composition",
    duration,
    sections: board.sections?.map(({ kind, name, items }) => ({
      kind,
      name,
      items,
    })),
    assets: board.assets?.map((asset) => ({
      ...card(asset, "asset"),
      groupId: asset.ref,
      frame: asset.frame,
      description: asset.description,
      duration: asset.duration,
      shots: asset.count,
      voice: asset.voice,
    })),
    notes: board.notes?.map((note) => ({
      ...card(note, note.kind),
      text: focus.includes(note.id) ? note.text : note.text.slice(0, 320),
      truncated: !focus.includes(note.id) && note.text.length > 320,
    })),
    graphics: board.graphics?.map((g) => ({ ...g, ...card(g, "graphic") })),
    music: board.music?.map((bed) => ({
      ...card(bed, "music"),
      track: bed.track,
      duration: trackLength(bed.track),
      ...(isEffect(bed.track) && { type: "sound effect", at: bed.at ?? 0 }),
      volume: bed.volume,
      duck: bed.duck,
      fadeIn: bed.fadeIn,
      fadeOut: bed.fadeOut,
    })),
    shots: board.shots
      .filter((s) => !s.hidden)
      .map((shot) => ({
        ...card(shot, "shot"),
        image: shot.image,
        duration: shotDuration(board, shot.id),
        ...(shot.image >= 4 && { maxSeconds: pictureLimit(shot.image) }),
        picture: describePicture(shot.image),
        ...(isStill(shot.image) && { still: true }),
        sourceMuted: shot.sourceMuted,
        line: shot.line || null,
        look: shot.look,
      })),
    cuts: (board.cuts ?? []).map(({ dials, ...cut }) => ({
      ...cut,
      ...card({ ...cut, dials }, "cut"),
      timing: cutTiming(board, cut),
      sources: [cut.first, cut.second].flatMap((id) => {
        const source = board.shots.find((s) => s.id === id && s.hidden);
        return source
          ? [
              {
                id,
                name: source.name,
                picture: describePicture(source.image),
                look: source.look,
                hidden: true,
              },
            ]
          : [];
      }),
      // A cut preview has source sound. Optional narration is only heard
      // in the containing composition, never baked into either source.
      audio: "Source sound only in cut preview.",
      voiceoverLines: cues
        .filter((c) => c.id === cut.id && c.line)
        .map((c) => c.line),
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
      voice: cast[line.voice],
      ...(activePerformance(line) && { performed: true }),
      readSeconds: readLength(line),
      usedBy: cues.filter((c) => c.line === line.id).map((c) => c.id),
      ...(board.sections && {
        readWindows: windows
          .filter((w) => w.line === line.id)
          .map((w) => ({
            startsOn: w.id,
            ...(w.start > cues[w.index].start && {
              delay: seconds(w.start - cues[w.index].start),
              startsAt: seconds(w.start),
            }),
            finishBy: cues[w.stop].id,
            availableSeconds: seconds(w.end - w.start),
          })),
      }),
    })),
  };
}
