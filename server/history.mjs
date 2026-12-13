// A single, deliberately attached excerpt can come back with the next plan.
// Its targets are local to this board. Miniatures and media stay in the tab.
const label = (value, max = 240) =>
  typeof value === "string" && value.length <= max;
const optional = (value, max) => value === undefined || label(value, max);
const list = (value, max, check) =>
  Array.isArray(value) && value.length <= max && value.every(check);
const fields = (value, allowed) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.keys(value).every((key) => allowed.includes(key));
const time = (value) => Number.isFinite(value) && value >= 0;
const roles = new Set([
  "selected",
  "pointed",
  "from",
  "to",
  "frame",
  "changed",
  "created",
]);
const kinds = new Set([
  "shot",
  "cut",
  "asset",
  "music",
  "line",
  "graphic",
  "note",
  "text",
  "document",
  "unknown",
]);

export function validHistory(h, visible) {
  if (
    !fields(h, [
      "request",
      "reply",
      "status",
      "source",
      "typed",
      "part",
      "quote",
      "pointed",
      "targets",
      "replies",
      "frame",
      "visits",
    ]) ||
    !label(h.request, 2000) ||
    !label(h.reply, 600) ||
    !optional(h.quote) ||
    ![
      "applied",
      "answered",
      "clarifying",
      "draft",
      "undone",
      "failed",
    ].includes(h.status) ||
    !["board", "typed", "inspector", "create"].includes(h.source) ||
    !["request", "reply", "live", "target"].includes(h.part) ||
    (h.typed !== undefined && h.typed !== true)
  )
    return false;
  if (
    !list(
      h.targets,
      24,
      (t) =>
        fields(t, ["id", "missing", "kind", "name", "roles", "detail"]) &&
        kinds.has(t.kind) &&
        label(t.name, 96) &&
        optional(t.detail) &&
        list(t.roles, roles.size, (r) => roles.has(r)) &&
        (t.missing === true
          ? t.id === undefined
          : t.missing === undefined && visible.has(t.id)),
    )
  )
    return false;
  const pointsToTarget = (i) =>
    Number.isInteger(i) && i >= 0 && i < h.targets.length;
  const f = h.frame;
  return (
    (h.part === "target"
      ? pointsToTarget(h.pointed)
      : h.pointed === undefined) &&
    (h.visits === undefined ||
      list(
        h.visits,
        32,
        (v) =>
          fields(v, ["at", "target", "words"]) &&
          pointsToTarget(v.target) &&
          time(v.at) &&
          optional(v.words),
      )) &&
    (h.replies === undefined ||
      list(
        h.replies,
        8,
        (r) =>
          fields(r, ["after", "text"]) && label(r.after, 160) && label(r.text),
      )) &&
    (f === undefined ||
      (fields(f, [
        "target",
        "seconds",
        "sourceSeconds",
        "name",
        "sound",
        "voice",
      ]) &&
        pointsToTarget(f.target) &&
        time(f.seconds) &&
        time(f.sourceSeconds) &&
        label(f.name, 96) &&
        optional(f.sound, 96) &&
        optional(f.voice, 96)))
  );
}

// Picking a miniature is deliberate. A new mark can redirect the same
// instruction onto a different card. Quoting words alone never adds a mark.
export function referencedPlan(input) {
  const h = input.history;
  if (!h) return input;
  const plan = { ...input, previous: undefined };
  if (h.part !== "target" || input.marks.length || input.library) return plan;
  const id = h.targets[h.pointed]?.id;
  if (!id) return plan;
  return { ...plan, marks: [{ kind: "group", through: [id] }] };
}
