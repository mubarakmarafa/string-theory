import { frameAt } from "../src/grounding.mjs";

// Multi-step plans can contain a link as well as an earlier selection.
// A link has its own endpoints. Don't reinterpret it as a group.
export function selectedIds(marks) {
  const picks = marks.filter((m) =>
    ["group", "circle", "point"].includes(m.kind),
  );
  if (!picks.length || marks.some((m) => m.kind === "link")) return;
  return [...new Set(picks.flatMap((m) => m.through))];
}

// A card created earlier in this turn can receive controls immediately.
export function editable(input, id, created) {
  if (input.inspector) return id === input.inspector;
  if (created && id === created) return true;
  const ids = selectedIds(input.marks);
  return (
    !ids ||
    ids.includes(id) ||
    input.board.shots.some((s) => ids.includes(s.id) && s.line === id)
  );
}

export function activeFrame(input) {
  const frame = frameAt(input.board, input.playhead);
  if (!frame) return;
  const target = frame.card === "board" ? frame.picture : frame.card;
  return selectedIds(input.marks)?.includes(target) ? frame : undefined;
}

// A line belongs to all its uses. Selecting the line itself addresses all
// of them. Pointing at one shot should never change another by surprise.
export function voiceScope(input, id) {
  if (input.inspector) return;
  const picked =
    selectedIds(input.marks) ??
    input.marks.filter((m) => m.kind === "hover").flatMap((m) => m.through);
  if (!picked.length || picked.includes(id)) return;
  const uses = input.board.shots.filter((s) => s.line === id);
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
