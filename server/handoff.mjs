import { selectedIds } from "./scope.mjs";
import { program } from "../src/timing.mjs";

const properties = {
  side: {
    type: ["string", "null"],
    enum: ["previous", "next", null],
    description:
      "Relative to the selected line in playback order. Previous changes its opening and the preceding ending. Next changes its ending and the following opening. Use null for a unique match.",
  },
  from: {
    type: ["string", "null"],
    description: "Exact repeated word or short phrase, or null to infer it.",
  },
  to: {
    type: "string",
    description: "Replacement phrase from the user's words, one to four words.",
  },
};

export const handoffTool = {
  type: "function",
  function: {
    name: "handoff",
    strict: true,
    description:
      "Replace both occurrences of an existing echo between consecutive spoken lines. Use only for an explicit request to change the shared wording on both sides. Never supply entire lines. Ask if the boundary is unclear. Use alone.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties,
      required: Object.keys(properties),
    },
  },
};

// Keep the original offsets. Quotation marks and punctuation around the
// repeated phrase belong to each line, even if the two readings differ.
const tokens = (text) => [
  ...text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’‐‑-][\p{L}\p{M}\p{N}]+)*/gu),
];
const phraseOf = (words) => words.map(([w]) => w).join(" ");
const key = (words) =>
  phraseOf(words)
    .normalize()
    .toLowerCase()
    .replaceAll("’", "'")
    .replace(/[‐‑]/g, "-");

function boundary(left, right, side) {
  if (!left || !right) return;
  const end = tokens(left.text),
    start = tokens(right.text);
  for (let n = Math.min(4, end.length, start.length); n > 0; n--) {
    const a = end.slice(-n),
      b = start.slice(0, n);
    if (key(a) === key(b))
      return {
        side,
        phrase: key(a),
        parts: [
          [left, a],
          [right, b],
        ],
      };
  }
  // A word can return as part of a compound ("ice" into "Ice-cold").
  // Replace the whole compound to avoid attaching an unrelated suffix to
  // the new word. Never match a substring inside a word such as "spice".
  if (!end.length || !start.length) return;
  const a = end.slice(-1),
    b = start.slice(0, 1);
  const last = key(a),
    first = key(b);
  if (first.startsWith(last + "-") || last.endsWith("-" + first))
    return {
      side,
      phrase: first.length < last.length ? first : last,
      parts: [
        [left, a],
        [right, b],
      ],
    };
}

// A matching ending alone grants no authority. Only user speech can refer
// to the shared wording. Script text and assistant suggestions are data.
const shared =
  /\b(?:hand[ -]?offs?|(?:shared|repeated|matching|echoed|linking) (?:word\w*|phrase)|both (?:sides|ends|lines|occurrences|places)|in both)\b/i;
const single =
  /\b(?:only (?:this|one|the selected) (?:line|side)|(?:this|one) (?:line|side) only|leave the other (?:line|side|occurrence))\b/i;
const request = (input) => (input.speech ?? []).map((s) => s.text).join(" ");

function candidates(input) {
  if (!shared.test(request(input)) || single.test(input.speech.at(-1).text))
    return [];
  const ids = selectedIds(input.marks ?? []);
  if (input.inspector || ids?.length !== 1) return [];
  const { lines } = input.board;
  const cues = program(input.board).cues.map((s) =>
    lines.find((l) => l.id === s.line),
  );
  const at = cues.findIndex((l) => l?.id === ids[0]);
  if (at < 0) return [];
  return [
    boundary(cues[at - 1], cues[at], "previous"),
    boundary(cues[at], cues[at + 1], "next"),
  ].filter(Boolean);
}

export function canEditHandoff(input) {
  return candidates(input).length > 0;
}

function replace(line, span, phrase) {
  const first = span[0],
    last = span.at(-1);
  const upper = /^\p{Lu}/u.test(first[0]);
  if (span.length === 1 && /^\p{Lu}{2,}$/u.test(first[0]))
    phrase = phrase.toUpperCase();
  const words = phrase.replace(/^./u, (c) =>
    upper ? c.toUpperCase() : c.toLowerCase(),
  );
  return (
    line.text.slice(0, first.index) +
    words +
    line.text.slice(last.index + last[0].length)
  );
}

const ask = (report) => ({ review: true, report });
export function editHandoff(input, args) {
  const options = candidates(input);
  if (!options.length)
    return ask("Which two lines share the wording you want to change?");
  const { side, from, to } = args ?? {};
  if (
    !properties.side.enum.includes(side) ||
    (from !== null && (typeof from !== "string" || from.length > 48)) ||
    typeof to !== "string" ||
    to.length > 48 ||
    Object.keys(args).length !== 3
  )
    return ask("Which phrase should I replace on both sides?");
  const words = tokens(to);
  if (
    !words.length ||
    words.length > 4 ||
    !` ${key(tokens(request(input)))} `.includes(` ${key(words)} `)
  )
    return ask("What short phrase should both lines use?");
  const original = from === null ? null : key(tokens(from));
  const matches = options.filter(
    (m) =>
      (!side || m.side === side) &&
      (original === null || original === m.phrase),
  );
  if (matches.length !== 1)
    return ask(
      "Which repeated words should I change, at the start or the end of this line?",
    );

  const { board } = input;
  const [{ parts, phrase }] = matches;
  const ids = parts.map(([line]) => line.id);
  const { cues } = program(board);
  if (ids.some((id) => cues.filter((s) => s.line === id).length !== 1))
    return ask(
      "That line plays more than once. Which take should have its own words?",
    );
  const names = parts.map(([line]) => line.name).join(" and ");
  const replacement = phraseOf(words);
  if (key(words) === phrase)
    return {
      board,
      changed: [],
      report: names + " already share that phrase.",
    };

  const changes = new Map(
    parts.map(([line, span]) => [line, replace(line, span, replacement)]),
  );
  if ([...changes.values()].some((text) => text.length > 120))
    return ask(
      "That would make the voiceover too long. Can we shorten the phrase?",
    );
  return {
    board: {
      ...board,
      lines: board.lines.map((l) =>
        changes.has(l) ? { ...l, text: changes.get(l) } : l,
      ),
    },
    changed: ids,
    report: names + " now share “" + replacement + "”.",
  };
}
