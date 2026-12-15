import { clipFields } from "./media.mjs";
import { nextCutId } from "./join.mjs";
import { editorKind } from "../src/direction.mjs";
import {
  activeFrame,
  addressedIds,
  editable,
  scriptScope,
  selectedIds,
} from "./scope.mjs";
import { canEditHandoff } from "./handoff.mjs";
import { wordingTarget } from "./wording.mjs";
import { spotIds } from "./pointing.mjs";

export function tool(name, description, properties) {
  return {
    type: "function",
    function: {
      name,
      description,
      strict: true,
      parameters: {
        type: "object",
        properties,
        required: Object.keys(properties),
        additionalProperties: false,
      },
    },
  };
}
export const pick = (...values) => ({ type: "string", enum: values });
export const sides = ["above", "below", "left", "right"];

const editors = {
  version: ["reframe"],
  graphic: ["graphic"],
  music: ["mix_music"],
  line: [
    "control",
    "alternate_take",
    "mix_voice",
    "place_read",
    "replace_words",
    "rewrite",
    "cast",
  ],
  shot: ["control", "alternate_take", "grade", "trim_shot", "shot_sound"],
  cut: ["control", "edit_cut", "join"],
};

// Scope by what the user can edit here. The language model decides what
// they meant. Validation in each tool still protects against a bad plan.
export function choicesFor(input, all, { shots, lines, spoken }) {
  const { inspector, board, marks } = input;
  const isComposition = (id) => board.assets?.some((a) => a.id === id);
  const kind = editorKind(inspector);
  const selected = selectedIds(marks);
  const shelfOnly = input.library && !addressedIds(marks)?.length;
  const picks = marks.filter((m) => m.kind === "group" || m.kind === "circle");
  const selection = picks.at(-1)?.through;
  const pair =
    selection?.length === 2 && selection.every((id) => shots.includes(id))
      ? selection
      : null;
  const has = (cards) => cards?.some((c) => editable(input, c.id));
  const any = (ids) => !selected || ids.some((id) => selected.includes(id));
  const clip = has(board.cuts);
  const canJoin = !!pair || (!picks.length && shots.length >= 2);
  const writableVoice = has(board.lines);
  const script = scriptScope(input);
  const readings = lines.filter((id) => editable(script, id));
  const writableShot = any(shots);
  const anchor = selected?.length === 1 && selected[0];
  const relative = anchor && lines.includes(anchor);
  const word = spoken && wordingTarget(input);
  const allowed = {
    undo: input.canUndo !== false,
    grade: writableShot || relative || !!activeFrame(input),
    cast: readings.length,
    rewrite: readings.length,
    replace_words: readings.length,
    swap: writableShot,
    assign: writableShot || any(lines) || clip,
    tidy: any(lines),
    join: canJoin || clip,
    edit_cut: clip,
    control: writableShot || writableVoice || clip,
    mix_voice: writableVoice,
    place_read: writableVoice,
    trim_shot: writableShot,
    shot_sound: writableShot,
    mix_music: has(board.music),
    reframe: board.assets?.some((a) => a.frame && editable(input, a.id)),
    alternate_take: !!word,
    handoff: spoken && canEditHandoff(input),
    graphic:
      !board.workspace ||
      has(board.graphics) ||
      !selected?.some((id) => /^(shot|asset|cut)/.test(id)),
  };
  const available = all.filter(({ function: { name } }) => {
    if (name === "report") return true;
    if (shelfOnly)
      return ["compose", "reuse", "write_card", "overlay"].includes(name);
    if (
      name === "graphic" &&
      !inspector &&
      all.some((t) => t.function.name === "overlay") &&
      (addressedIds(marks)?.some(isComposition) ||
        marks.some(
          (m) => m.kind === "link" && [m.from, m.to].some(isComposition),
        ))
    )
      return false;
    if (input.brief) return name === "compose";
    if (inspector) {
      return (
        editors[kind]?.includes(name) && (name !== "alternate_take" || word)
      );
    }
    return !Object.hasOwn(allowed, name) || allowed[name];
  });

  const tools = available.map((t) => {
    const {
      name,
      description,
      parameters: { properties },
    } = t.function;
    if (["replace_words", "rewrite", "cast"].includes(name))
      return tool(name, description, {
        ...properties,
        line: pick(...readings),
      });
    if (input.spots?.length && !inspector && !input.brief) {
      if (name === "move")
        return tool(
          name,
          description +
            " To move to a spot on empty canvas, use relation=point, anchor=the spot ID and gap=dx=dy=0.",
          {
            ...properties,
            relation: pick(...properties.relation.enum, "point"),
          },
        );
      if (["compose", "write_card", "reuse", "versions"].includes(name))
        return tool(name, description, {
          ...properties,
          spot: {
            type: ["string", "null"],
            enum: [...spotIds(input.spots), null],
            description:
              "Where to center a new loose card when the user points to a spot. Otherwise null.",
          },
        });
    }
    if (inspector && name === "shot_sound")
      return tool(
        name,
        "Set the voiceover and/or camera sound for this shot. Leave unchanged fields null.",
        {
          ...properties,
          target: pick(inspector),
          line: {
            ...properties.line,
            enum: [...lines, "none", null],
            description: "Use a voice line ID or none to clear.",
          },
        },
      );
    if (inspector && name === "join")
      return tool(
        name,
        "Change the joined clip's sound offset in seconds. Negative for early (J), positive for late (L), zero for straight.",
        { offset: properties.offset },
      );
    if (inspector && name !== "report") {
      const field = properties.target
        ? "target"
        : properties.line
          ? "line"
          : "shot";
      return tool(name, description, {
        ...properties,
        [field]: pick(inspector),
      });
    }
    if (name === "alternate_take" && word)
      return tool(name, description, { ...properties, target: pick(word) });
    if (name === "grade" && anchor && !shots.includes(anchor)) {
      const references = relative ? sides : [];
      return tool(name, description, {
        ...properties,
        shot: pick(...references, ...(activeFrame(input) ? ["frame"] : [])),
      });
    }
    if (canJoin && name === "join") {
      const id = nextCutId(board.cuts);
      const action = pair
        ? `Join ${pair[0]} followed by ${pair[1]}. Sound offset in seconds, negative for early (J), positive for late (L), zero for straight.`
        : description;
      return tool(
        name,
        action +
          (id ? " A new clip gets ID " + id + "." : "") +
          " Include requested lengths and outer fades here. Use null to leave edges alone.",
        {
          ...(pair ? { offset: properties.offset } : properties),
          ...clipFields,
        },
      );
    }
    return t;
  });
  return { tools, pair };
}
