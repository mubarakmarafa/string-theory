import { selectedIds, voiceScope } from "./scope.mjs";

const properties = {
  target: { type: "string", description: "The selected shot or line ID." },
  name: {
    type: ["string", "null"],
    description: "Short switch label, or null to keep the existing label.",
  },
  take: { type: "string", enum: ["original", "alternate"] },
  words: {
    type: ["string", "null"],
    description:
      "Complete words for that take, preserving quoted speech. Use null to recall existing words.",
  },
  select: {
    type: "boolean",
    description:
      "True only if asked to switch to this take now. Creating or revising a take alone keeps the current switch position.",
  },
};

export const wordingTool = {
  type: "function",
  function: {
    name: "alternate_take",
    strict: true,
    description:
      "Leave a named on/off switch for two wordings in a shot or line inspector, or revise or recall either wording. Original is off, alternate is on. Same speaker and mix. Create with take alternate, a name and new words. Use alone. For a simple rewrite without a switch use rewrite instead.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties,
      required: Object.keys(properties),
    },
  },
};

// A switch belongs to one voice line. Looking at a shot is enough to
// address its own voice, but not a voice shared by several shots.
export function wordingTarget(input) {
  const ids = input.inspector
    ? [input.inspector]
    : (selectedIds(input.marks) ?? [
        ...new Set(
          input.marks
            .filter((m) => m.kind === "hover")
            .flatMap((m) => m.through),
        ),
      ]);
  if (ids.length !== 1) return;
  const [id] = ids;
  if ([...input.board.shots, ...input.board.lines].some((v) => v.id === id))
    return id;
}

export function editWording(input, { target, name, take, words, select }) {
  const review = (report) => ({ review: true, report });
  if (!target || target !== wordingTarget(input))
    return review("Select one picture or voice line for the switch.");
  const board = structuredClone(input.board);
  const shot = board.shots.find((s) => s.id === target);
  const line = board.lines.find((l) => l.id === (shot?.line ?? target));
  if (!line) return review("Which line should carry these takes?");
  if (shot) {
    const conflict = voiceScope(
      {
        board,
        marks: [{ kind: "group", through: [shot.id] }],
      },
      line.id,
    );
    if (conflict) return review(conflict);
  }
  const previous = line.wording;
  if (!previous && (take !== "alternate" || words === null))
    return review("What should the alternate take say?");
  if (
    !["original", "alternate"].includes(take) ||
    typeof select !== "boolean" ||
    (words !== null &&
      (typeof words !== "string" || !words.trim() || words.length > 120))
  )
    return review("Can you give me a short line for that take?");
  const label = name === null ? previous?.name : name;
  if (
    typeof label !== "string" ||
    !label.trim() ||
    label.length > 26 ||
    /[\r\n]/.test(label)
  )
    return review("What short name should I put on the switch?");

  // Keep the active take in text. Ordinary playback, typing and rewriting
  // always use the words the reader can see. Only store the other wording.
  const original = previous?.on ? previous.other : line.text;
  const alternate = previous?.on ? line.text : previous?.other;
  const off = take === "original" ? (words?.trim() ?? original) : original;
  const on = take === "alternate" ? (words?.trim() ?? alternate) : alternate;
  if (!on || !off || on === off)
    return review("What should be different between the two takes?");
  const enabled = select ? take === "alternate" : (previous?.on ?? false);
  const text = enabled ? on : off;
  const other = enabled ? off : on;
  if (
    text === line.text &&
    previous?.other === other &&
    previous?.name === label.trim() &&
    previous?.on === enabled
  )
    return review("Those takes are already set.");
  line.text = text;
  line.wording = { name: label.trim(), on: enabled, other };
  return {
    board,
    changed: shot ? [shot.id, line.id] : [line.id],
    report:
      line.wording.name +
      " on " +
      line.name +
      ". " +
      (enabled ? "Alternate" : "Original") +
      " selected.",
  };
}
