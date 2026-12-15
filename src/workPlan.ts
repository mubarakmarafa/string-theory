import { referencedFilms } from "./direction.mjs";
import type { HistoryPayload } from "./historyLog.ts";
import type { StripReference } from "./trackFocus.ts";
import type { Board, Mark as Gesture, Speech } from "./model.ts";
import type { Spot } from "./pointing.ts";
import { place, sizeOf } from "./sections.ts";
import { objects } from "./model.ts";
import { outputContext } from "./outputContext.ts";
import { expanded, placedTargets, saveSurface } from "./surface.ts";
import { foldedSize, surfaceLayout, worldBounds } from "./surfaceLayout.ts";
import {
  author,
  applyEdit,
  catalog,
  home,
  libraryEntries,
  nameComposition,
  versions,
  type Change,
  type Direction,
  type Workspace,
} from "./workspace.ts";
import type { Camera, Layout } from "./useCanvas";
import { validOutline } from "./planValidation.mjs";

type Step = { label: string; instruction: string };
type Finished = { summary: string; targets: string[] };
export type Task = { label: string; summary?: string; targets?: string[] };
export type Work = { interpretation: string; tasks: Task[] };
type Outline = { interpretation: string; steps: Step[] };
type Rename = { type: "rename_composition"; target: string; name: string };
type Proposed = {
  board: Board;
  review?: boolean;
  changed: string[];
  offsets?: Layout;
  created?: string;
  report: string;
  undo?: boolean;
  answer?: boolean;
  performance?: { target: string };
  unchanged?: boolean;
  authoring?: Direction | Rename;
  landing?: number;
  interpretation?: string;
  steps?: Task[];
};
type Staged = Proposed & {
  pages?: Workspace;
  assembly?: Change["assembly"];
  work?: Work;
};
type Mark = Pick<Gesture, "kind" | "through" | "from" | "to" | "playback">;
type Brief = {
  marks: Mark[];
  otherStrips?: StripReference[];
  speech: Speech[];
  spots?: Spot[];
  library?: string;
  previous?: { placement?: { destination?: string } };
  history?: HistoryPayload;
  written?: boolean;
  playhead?: unknown;
  canUndo: boolean;
};
type Checkpoint = Step & { finished: Finished[] };

// Re-measure the staged board before each dependent step. A new composition
// is a valid destination now, even if it wasn't visible when the user spoke.
export function snapshot(
  pages: Workspace,
  timeline: boolean,
  brief: Brief,
  view: Camera,
  screen?: Record<string, number[]>,
  step?: Checkpoint,
) {
  const page = pages.home;
  const { board } = page;
  const source = expanded(page);
  const resolve = (ref: string) => pages[ref]?.board;
  const { layout: offsets, rects } = surfaceLayout(page, timeline, resolve);
  const world = worldBounds(rects);
  const { marks, speech, library, previous } = brief;
  const ids = marks.flatMap((m) =>
    m.kind === "link" && m.from && m.to ? [m.from, m.to] : m.through,
  );
  // A previous step can make the very film we need to address. Keep
  // that destination visible even if the pointer stayed over a loose take.
  if (step) for (const done of step.finished) ids.push(...done.targets);
  const picked = board.assets
    ?.filter((a) => ids.includes(a.id))
    .map((a) => a.ref);
  const siblings = source && board.assets?.filter((a) => a.ref === source.ref);
  return {
    ...brief,
    board,
    expanded: source?.id,
    step,
    outputs: speech.length
      ? outputContext(
          board,
          resolve,
          ids,
          siblings?.flatMap((a) => (a.frame ? [a.frame.format] : [])),
          brief.history
            ? referencedFilms(brief.history)[0]
            : previous?.placement?.destination,
        )
      : undefined,
    catalog:
      speech.length || library
        ? catalog(libraryEntries(pages), picked, library)
        : undefined,
    world,
    offsets,
    layout:
      screen ??
      Object.fromEntries(
        Object.entries(world).map(([id, [x, y, w, h]]) => [
          id,
          [
            view.x + x * view.zoom,
            view.y + y * view.zoom,
            w * view.zoom,
            h * view.zoom,
          ].map(Math.round),
        ]),
      ),
    canUndo: !step && brief.canUndo,
  };
}

// A new card can use the same grip as a drag. Pin the indicated centre
// so a neighbouring open film makes room for it, even after a fold.
function land(change: Change, spot: Spot | undefined) {
  const { page, created, changed } = change;
  if (!spot || !created || !changed.length)
    throw Error("Point to that spot again.");
  const layout = { ...page.layout };
  const boxes = changed.map((id) => {
    const asset = page.board.assets?.find((a) => a.id === id);
    return asset ? foldedSize(asset) : sizeOf(id, false, page.board);
  });
  const gap = 24;
  let x =
    spot.x -
    (boxes.reduce((w, b) => w + b.width, 0) + gap * (boxes.length - 1)) / 2;
  for (const [i, id] of changed.entries()) {
    const box = boxes[i];
    const y = spot.y - box.height / 2;
    if (!layout[id] || Math.max(Math.abs(x), Math.abs(y)) > 16384)
      throw Error("Choose a closer spot on the canvas.");
    layout[id] = { ...layout[id], x, y };
    x += box.width + gap;
  }
  return place(page, changed, undefined, layout);
}

function stage(
  pages: Workspace,
  result: Proposed,
  timeline: boolean,
  shown: Layout,
  spots?: Spot[],
): Staged {
  const page = pages.home;
  const { authoring: action, steps, interpretation } = result;
  let change: Change | undefined;
  let next: Workspace | undefined;
  let changed = result.changed;
  if (action?.type === "rename_composition") {
    const asset = page.board.assets?.find(
      (a) => a.id === action.target && !a.frame,
    );
    if (!asset) throw Error("That composition is no longer here.");
    next = nameComposition(pages, asset.ref, action.name);
    changed = next.home.board
      .assets!.filter((a) => a.ref === asset.ref)
      .map((a) => a.id);
  } else if (action) {
    const active = expanded(page);
    if (action.type === "versions" && action.source === "current") {
      if (!active) throw Error("Choose the original composition.");
      change = versions(pages, home, active.id, action.formats, action.frames);
    } else {
      change = author(pages, home, action, libraryEntries(pages));
    }
    const placed =
      result.landing === undefined
        ? change.page
        : land(change, spots?.[result.landing]);
    next = saveSurface(pages, placed, change.child);
    changed = change.changed;
  } else if (changed?.length && (!result.review || result.created)) {
    const { insets } = surfaceLayout(
      page,
      timeline,
      (ref) => pages[ref]?.board,
    );
    const edit = applyEdit(page, result.board, result.offsets, shown, insets);
    next = saveSurface(pages, edit);
  }
  return {
    ...result,
    pages: next,
    board: next?.home.board ?? result.board ?? page.board,
    report: change?.hint || result.report,
    review: !!(change?.hint || result.review),
    changed: next
      ? placedTargets(page.board, next.home.board, changed)
      : (changed ?? []),
    created: change?.created ?? result.created,
    assembly: change?.assembly,
    work:
      steps?.length && interpretation
        ? {
            interpretation,
            tasks: steps.map(({ label, summary, targets }) => ({
              label,
              summary,
              targets,
            })),
          }
        : undefined,
  };
}

// The runner is deliberately outside React. It holds one private copy until
// all steps are checked. Aborting a later request cannot leave a half-cut film.
export async function runTurn({
  start,
  timeline,
  brief,
  view,
  screen,
  signal,
  ask,
  progress,
}: {
  start: Workspace;
  timeline: boolean;
  brief: Brief;
  view: Camera;
  screen?: Record<string, number[]>;
  signal: AbortSignal;
  ask: (
    context: ReturnType<typeof snapshot>,
  ) => Promise<Proposed | { plan: Outline }>;
  progress: (work: Work) => void;
}): Promise<Staged> {
  signal.throwIfAborted();
  const initial = snapshot(start, timeline, brief, view, screen);
  const first = await ask(initial);
  signal.throwIfAborted();
  if (!("plan" in first))
    return stage(start, first, timeline, initial.offsets, brief.spots);
  if (!validOutline(first.plan))
    throw Error("I couldn’t verify the plan. Nothing changed.");
  const { interpretation, steps } = first.plan;
  const tasks: Task[] = steps.map(({ label }) => ({ label }));
  const finished: Finished[] = [];
  const changed = new Set<string>(),
    created = new Set<string>();
  let draft = start;
  let assembly: Change["assembly"];
  let lastCreated: string | undefined;
  let landing: number | undefined;
  const work = () => ({ interpretation, tasks: [...tasks] });
  for (const [index, step] of steps.entries()) {
    signal.throwIfAborted();
    progress(work());
    // Only add cards made by this plan to a deliberate selection. Never
    // turn an unscoped request into an accidental single-card selection.
    const visible = new Set(objects(draft.home.board).map((o) => o.id));
    const marks = brief.marks.map((m) => ({ ...m, through: [...m.through] }));
    const selected = marks.find((m) =>
      ["group", "point", "circle"].includes(m.kind),
    );
    if (selected && created.size) {
      delete selected.playback;
      selected.through = [...new Set([...selected.through, ...created])].filter(
        (id) => visible.has(id),
      );
    }
    const context = snapshot(
      draft,
      timeline,
      { ...brief, marks },
      view,
      index ? undefined : screen,
      { ...step, finished: [...finished] },
    );
    const proposed = await ask(context);
    signal.throwIfAborted();
    if ("plan" in proposed || proposed.undo || proposed.performance)
      throw Error("I couldn’t verify that step. Nothing changed.");
    const result = stage(
      draft,
      proposed,
      timeline,
      context.offsets,
      brief.spots,
    );
    if (
      (result.review || !result.pages || result.answer) &&
      !result.unchanged
    ) {
      return {
        board: start.home.board,
        changed: [],
        review: true,
        work: work(),
        report: result.report + " No steps were applied.",
      };
    }
    draft = result.pages ?? draft;
    if (result.assembly) assembly = result.assembly;
    if (result.created) lastCreated = result.created;
    if (result.landing !== undefined) landing = result.landing;
    for (const id of result.changed) {
      if (!visible.has(id)) created.add(id);
      changed.add(id);
    }
    const record = {
      summary: result.report.slice(0, 240),
      targets: result.changed.slice(0, 40),
    };
    finished.push(record);
    tasks[index] = { label: step.label, ...record };
  }
  const visible = new Set(objects(draft.home.board).map((o) => o.id));
  return {
    board: draft.home.board,
    pages: draft === start ? undefined : draft,
    report: finished.map((s) => s.summary).join(" "),
    changed: [...changed].filter((id) => visible.has(id)),
    created: lastCreated,
    landing,
    assembly,
    work: work(),
    review: false,
    offsets: surfaceLayout(draft.home, timeline, (ref) => draft[ref]?.board)
      .layout,
  };
}
