import { frameAt, voiceTargets } from "../src/grounding.mjs";
import { exchange } from "../src/direction.mjs";

export function previousEdit(input) {
  const p = input.previous;
  if (!p || !input.speech?.length || input.history) return;
  const last = exchange(p.request, p.reply, p.focus, p.status, p.placement);
  if (!last?.placement) return last;
  const { destination, layers } = last.placement;
  const visible = input.outputs?.[destination]?.layers;
  if (
    input.inspector ||
    !input.board.assets?.some((a) => a.id === destination) ||
    !layers.every((key) => visible?.some((g) => g.key === key))
  )
    delete last.placement;
  return last;
}

// A link can accompany an earlier selection without clearing its limits.
// Only its endpoints count. Pairing and playback need the selection alone.
export function selectedIds(marks, { includeLinks = true } = {}) {
  const picks = marks.filter((m) =>
    ["group", "circle", "point"].includes(m.kind),
  );
  // When voice is the only way a card was indicated, preserve its scope
  // alongside any links. A standalone link can still be corrected by name.
  if (!picks.length && includeLinks && marks.some((m) => m.kind === "link"))
    picks.push(...marks.filter((m) => m.kind === "hover"));
  if (!picks.length) return;
  const ids = new Set(picks.flatMap((m) => m.through));
  if (includeLinks)
    for (const mark of marks)
      if (mark.kind === "link") ids.add(mark.from).add(mark.to);
  return [...ids];
}

// A stationary pointer can name an object when there is no selection.
// Let a deliberate selection take precedence over incidental visits.
export function addressedIds(marks) {
  const selected = selectedIds(marks);
  if (selected) return selected;
  const visited = new Set(
    marks.filter((m) => m.kind === "hover").flatMap((m) => m.through),
  );
  return visited.size ? [...visited] : undefined;
}

// Preserve the order of deliberate choices. A lasso's contents and
// cards crossed on the way to a target have no implied playback order.
export function gestureOrder(marks) {
  const ids = new Set();
  for (const m of marks) {
    if (m.playback) continue;
    if (m.kind === "group" || m.kind === "point")
      for (const id of m.through) ids.add(id);
    else if (m.kind === "link" || m.shape === "arrow") {
      if (m.from) ids.add(m.from);
      if (m.to) ids.add(m.to);
    }
  }
  return [...ids];
}

// A card created earlier in this turn can receive controls immediately.
export function editable(input, id, created) {
  if (input.board.shots.some((s) => s.hidden && s.id === id)) return false;
  if (input.inspector) return id === input.inspector;
  if (created && id === created) return true;
  const ids = selectedIds(input.marks);
  return (
    !ids ||
    ids.includes(id) ||
    (input.playhead?.speaking === true && activeFrame(input)?.voice === id) ||
    voiceTargets(input.board).some((s) => ids.includes(s.id) && s.line === id)
  );
}

export function activeFrame(input) {
  const frame = frameAt(input.board, input.playhead);
  if (!frame) return;
  const target = frame.cue ?? frame.card;
  return selectedIds(input.marks, { includeLinks: false })?.includes(target)
    ? frame
    : undefined;
}

// Starting the string over a paused edit brings its frame along as a
// group of one. A voice card under the pointer is a more specific subject
// for a script correction. Keep the frame intact for picture tools.
export function scriptScope(input) {
  if (input.inspector) return input;
  const selected = selectedIds(input.marks);
  const frame = activeFrame(input);
  // Older plans did not distinguish a picked shot from an automatic frame.
  // Only infer the latter for a single matching group with no other gesture.
  if (
    selected &&
    (selected.length !== 1 ||
      !frame ||
      input.marks.some(
        (m) =>
          m.kind !== "hover" && (m.kind !== "group" || m.playback === false),
      ))
  )
    return input;
  const pointed = input.marks
    .filter((m) => m.kind === "hover")
    .flatMap((m) => m.through)
    .filter((id) => input.board.lines.some((line) => line.id === id));
  if (pointed.length)
    return { ...input, marks: [{ kind: "group", through: pointed }] };
  // A silent frame cannot identify a read. Leave the script available by
  // name just as it would be if the player had never been opened.
  if (
    frame &&
    !frame.voice &&
    input.marks.some((m) => m.playback) &&
    !voiceTargets(input.board).some(
      (shot) => shot.line && selected.includes(shot.id),
    )
  )
    return { ...input, marks: [] };
  return input;
}

// A line belongs to all its uses. Selecting the line itself addresses all
// of them. Pointing at one shot should never change another by surprise.
export function voiceScope(input, id) {
  if (input.inspector) return;
  const picked = addressedIds(input.marks);
  if (!picked?.length || picked.includes(id)) return;
  const uses = voiceTargets(input.board).filter((s) => s.line === id);
  const other = uses.find((s) => !picked.includes(s.id));
  if (other && uses.some((s) => picked.includes(s.id))) {
    const line = input.board.lines.find((l) => l.id === id);
    return (
      line.name +
      " also plays over " +
      other.name +
      ". Select the line to change every use."
    );
  }
}

// The recording belongs to a line. An explicit line wins over a picture
// beside it. A picture alone can only stand in for one unshared read.
export function performanceTargets(plan) {
  const input = scriptScope(plan);
  const { board, marks } = input;
  const lines = board.lines.filter((l) => l.text.trim()).map((l) => l.id);
  const picked = addressedIds(marks);
  if (!picked) return lines; // A direction can also name the line.
  const direct = lines.filter((id) => picked.includes(id));
  if (direct.length) return direct;
  const playing = input.playhead?.speaking && activeFrame(input)?.voice;
  if (playing && lines.includes(playing))
    return voiceScope(input, playing) ? [] : [playing];
  const assigned = voiceTargets(board)
    .filter((c) => picked.includes(c.id))
    .map((c) => c.line);
  const linked = lines.filter((id) => assigned.includes(id));
  return linked.length === 1 && !voiceScope(input, linked[0]) ? linked : [];
}
