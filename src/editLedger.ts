import type { Board } from "./model";
import { openFilms } from "./sections.ts";
import { displayFilms } from "./surface.ts";
import { refresh, type Workspace } from "./workspace.ts";

// A log entry reverses only its own changes. Keep later edits on independent
// cards, and refuse to guess if two edits changed the same field.
const conflict = Symbol("later change");
function equal(a: unknown, b: unknown) {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function undoFields(before: unknown, after: unknown, now: unknown): unknown {
  if (equal(before, after)) return now;
  if (equal(after, now)) return before;
  if (record(before) && record(after) && record(now)) {
    const result = { ...now };
    for (const key of new Set([
      ...Object.keys(before),
      ...Object.keys(after),
    ])) {
      const value = undoFields(before[key], after[key], now[key]);
      if (value === conflict) return conflict;
      if (value === undefined) delete result[key];
      else result[key] = value;
    }
    return result;
  }
  if (Array.isArray(before) && Array.isArray(after) && Array.isArray(now)) {
    // A changed order, creation or deletion can affect other references.
    // Reverse those only when the whole collection is still as we left it.
    if (before.length !== after.length || before.length !== now.length)
      return conflict;
    const result = [];
    for (let i = 0; i < before.length; i++) {
      const id = before[i]?.id;
      if (!id || id !== after[i]?.id || id !== now[i]?.id) return conflict;
      const item = undoFields(before[i], after[i], now[i]);
      if (item === conflict) return conflict;
      result.push(item);
    }
    return result;
  }
  return conflict;
}

// Apply only the fields edited inside an open card. A pan or drag needn't
// freeze a draft, and committing it can't rewind somebody else's adjustment.
export function applyDraft(original: Board, draft: Board, current: Board) {
  const result = undoFields(draft, original, current);
  return result === conflict ? undefined : (result as Board);
}

// Reconcile only the fields the agent actually changed. Comparing in the
// original view keeps local track IDs from referring to a different film.
// Preserve a user's more recent grip when both changed the placement hint.
export function mergeTurn(
  start: Workspace,
  staged: Workspace,
  live: Workspace,
) {
  if (start === live) return staged;
  const view = (pages: Workspace) => pages.home.surface;
  const changedView = view(start)?.open !== view(live)?.open;
  const prior = openFilms(start.home);
  const now = changedView ? displayFilms(live, prior, view(start)?.open) : live;
  if (view(now)?.open !== view(start)?.open) return;
  const placed = view(now)?.placed;
  if (!equal(placed, view(start)?.placed) && view(staged)) {
    staged = {
      ...staged,
      home: {
        ...staged.home,
        surface: { ...view(staged)!, placed: view(start)?.placed },
      },
    };
  }
  const merged = undoFields(staged, start, now);
  if (merged === conflict) return;
  const next = refresh(merged as Workspace);
  return changedView
    ? displayFilms(next, openFilms(live.home), view(live)?.open)
    : next;
}

type Step = {
  before: Workspace;
  after: Workspace;
  key: string;
  restores?: string;
};
export type Reversal = { key: string; undone: boolean };
export function editLedger(initial: Workspace) {
  let current = initial;
  const available = new Map<string, boolean>();
  const past: Step[] = [],
    future: Step[] = [];
  function push(step: Step) {
    available.clear();
    past.push(step);
    if (past.length > 40) past.shift();
    current = step.after;
  }
  function record(next: Workspace, restores?: string) {
    const key = crypto.randomUUID();
    push({ before: current, after: next, key, restores });
    future.length = 0;
    return key;
  }
  function candidate(key: string) {
    if (past.some((s) => s.restores === key)) return;
    const step = past.find((s) => s.key === key);
    if (!step) return;
    if (step === past.at(-1)) return step.before;
    // A text or dial change may be independent. For structural edits, an
    // apparently unrelated later change could rely on a newly created ID.
    if (
      signature(step.before) !== signature(step.after) ||
      signature(current) !== signature(step.after)
    )
      return;
    const revised = undoFields(step.before, step.after, current);
    if (revised === conflict) return;
    try {
      return refresh(revised as Workspace);
    } catch {
      return;
    }
  }
  function undo(): Reversal | undefined {
    const step = past.pop();
    if (!step) return;
    available.clear();
    future.push(step);
    current = step.before;
    return { key: step.restores ?? step.key, undone: !step.restores };
  }
  return {
    get pages() {
      return current;
    },
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
    record,
    view: (next: Workspace) => {
      available.clear();
      current = next;
    },
    undo,
    redo(): Reversal | undefined {
      const step = future.pop();
      if (!step) return;
      push(step);
      return { key: step.restores ?? step.key, undone: !!step.restores };
    },
    available: (key: string) => {
      if (!available.has(key)) available.set(key, !!candidate(key));
      return available.get(key)!;
    },
    revert(key: string): Reversal | undefined {
      const revised = candidate(key);
      if (!revised) return;
      if (past.at(-1)?.key === key) return undo();
      record(revised, key);
      return { key, undone: true };
    },
  };
}

function signature(pages: Workspace) {
  return JSON.stringify(
    Object.entries(pages).map(([ref, { board: b, surface }]) => [
      ref,
      surface?.open,
      b.sections?.map((s) => s.items),
      b.shots.map((s) => [s.id, s.line, s.voiceEnd]),
      b.cuts.map((c) => [c.id, c.first, c.second, c.line, c.voiceEnd]),
      b.assets?.map((a) => [a.id, a.ref]),
      b.lines.map((l) => l.id),
      b.notes?.map((n) => n.id),
      b.music?.map((m) => [m.id, m.duck?.lines]),
      b.graphics?.map((g) => [g.id, g.over]),
    ]),
  );
}
