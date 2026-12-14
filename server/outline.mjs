import { isWorkspaceCall } from "./authoring.mjs";
import { tool } from "./choices.mjs";

// The model proposes public, checkable instructions. Only a normal tool
// call made against the evolving scene can enact any one of them.
const item = {
  label: {
    type: "string",
    minLength: 1,
    maxLength: 64,
    description:
      "Short verb and subject for the checklist, up to 64 characters.",
  },
  instruction: {
    type: "string",
    minLength: 1,
    maxLength: 640,
    description:
      "One verifiable part of the user's request. Preserve exact names, numbers, quoted words and dependencies. Up to 640 characters.",
  },
};

export const planEdits = tool(
  "plan_edits",
  "Use alone for dependent steps or incompatible tools, such as creating a cut then making versions of that new cut, or writing separate cards. Bundle compatible adjustments. Prefer one arrange for layout, versions for multiple sizes, and direct tools for simple edits.",
  {
    interpretation: {
      type: "string",
      minLength: 1,
      maxLength: 96,
      description:
        "A short headline for the goal, about 8 words. Put details in the steps. No internal keys.",
    },
    steps: {
      type: "array",
      minItems: 2,
      maxItems: 6,
      items: {
        type: "object",
        additionalProperties: false,
        properties: item,
        required: Object.keys(item),
      },
    },
  },
);

// A workspace operation creates or addresses local IDs on the client.
// Ask for the ordering before applying any of a mixed batch.
export function needsOutline(calls) {
  if (calls.length < 2) return false;
  // One overlay can hold several layers on the same film. Two films
  // need two destinations, even when both use the same source graphic.
  if (calls.every((c) => c.name === "overlay"))
    return (
      calls.some((c) => c.args?.destination !== calls[0].args?.destination) ||
      calls.reduce((n, c) => n + (c.args?.layers?.length ?? 0), 0) > 8
    );
  return (
    calls.some(isWorkspaceCall) ||
    calls.some((c) => c.name === "plan_edits" || c.name === "alternate_take") ||
    calls.length > 40 ||
    calls.filter((c) => c.name === "move").length > 5
  );
}
