import type { HistoryEntry, HistoryStatus } from "./historyLog";

export const arrivalDuration = 1050;
export type Arrival = { transaction: string; at: number; targets: string[] };

export function editArrival(
  entry: HistoryEntry | undefined,
  at: number,
): Arrival | undefined {
  if (!entry?.transaction || entry.status !== "applied") return;
  const targets = entry.targets
    .filter(
      (t) =>
        !t.missing &&
        (t.roles.includes("changed") || t.roles.includes("created")),
    )
    .map((t) => t.id);
  return { transaction: entry.transaction, at, targets };
}

export type Outcome = {
  status: HistoryStatus;
  transaction?: string;
  reply: string;
  actions: string[];
};
export type Direction = {
  id: number;
  request: string;
  outcome?: Outcome;
};

export function stageFor({
  status,
  transaction,
}: Pick<Outcome, "status" | "transaction">) {
  // Tool suggestions and conversational answers can also say "done".
  // Only a change the board has actually saved earns the check.
  return status === "applied" && !transaction ? "answered" : status;
}

export function shortRequest(request: string) {
  const words = request.trim().replace(/\s+/g, " ");
  const trim = words.replace(
    /^(?:(?:hey|okay|ok|um|uh)[,!]?\s+)*(?:(?:can|could|would) you (?:please )?(?!not\b|mind\b|rather\b)|please )/i,
    "",
  );
  // Use the speaker's words. In particular don't strip "don't", "not" or
  // "only", or guess at the intended action from an unfinished sentence.
  return trim && trim !== words
    ? trim.charAt(0).toUpperCase() + trim.slice(1)
    : words;
}

export function updateLine(item: Direction) {
  const result = item.outcome;
  if (!result) return "Working…";
  const stage = stageFor(result);
  if (stage === "failed") return "Couldn’t apply this · Try again";
  if (stage === "undone") return "Edit undone";
  if (stage === "applied") {
    const [first, ...rest] = result.actions;
    if (first) return rest.length ? first + " · +" + rest.length : first;
    return result.reply || "Edit applied";
  }
  return (
    result.reply || (stage === "clarifying" ? "One question" : "See reply")
  );
}
