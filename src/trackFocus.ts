import { objects, type Mark, type SectionKind, type Speech } from "./model.ts";
import { openFilms, track } from "./sections.ts";
import type { Workspace } from "./workspace.ts";
import type { resolveDirection } from "./spokenDirection.ts";

export type StripReference = {
  id: string;
  name: string;
  parent: { id: string; name: string; track: SectionKind };
};
type Index = Map<string, StripReference>;
type Direction = ReturnType<typeof resolveDirection>;

// Only one film lends its local IDs to the shared board. The string can
// still touch any visible timeline, including another film's "shot1".
export function stripIndex(pages: Workspace): Index {
  const { home } = pages;
  const strips: Index = new Map();
  for (const owner of openFilms(home)) {
    const asset = home.board.assets?.find((a) => a.id === owner);
    if (!asset) continue;
    const current = home.surface?.open === owner;
    const board = current ? home.board : pages[asset.ref]?.board;
    if (!board) continue;
    const names = new Map(objects(board).map((c) => [c.id, c.name]));
    for (const row of board.sections ?? []) {
      const parent = { id: owner, name: asset.name, track: row.kind };
      for (const local of row.items) {
        const name = names.get(local);
        if (name === undefined) continue;
        const id = owner + "/" + local;
        strips.set(id, { id, name, parent });
        if (current) strips.set(local, { id: local, name, parent });
      }
    }
  }
  return strips;
}

function hits(mark: Mark) {
  return mark.kind === "link" && mark.from && mark.to
    ? [mark.from, mark.to]
    : mark.through;
}

// Crossing a strip while drawing an arrow doesn't aim at it. Neither
// does a frame brought along automatically by a paused player.
export function pointedFilm(strips: Index, marks: Mark[]) {
  const aimed = marks
    .filter((m) => !m.playback && m.kind !== "hover")
    .flatMap(hits);
  // As in the live conversation, the last dwell is the focus unless
  // there was a deliberate pick. Keep the original order in the transcript.
  const visited = marks
    .filter((m) => m.kind === "hover")
    .flatMap(hits)
    .reverse();
  for (const id of [...aimed, ...visited]) {
    const strip = strips.get(id);
    if (strip) return strip.parent.id;
  }
}

function visitedIds(marks: Mark[], speech: Speech[]) {
  return new Set([
    ...marks.flatMap((m) => [...m.through, m.from, m.to]),
    ...speech.flatMap((s) => s.focus.map((f) => f.id)),
  ]);
}

// Send descriptions for just the other strips actually visited. These
// references can never alias an editable card in the current film.
export function otherStrips(
  strips: Index,
  marks: Mark[],
  speech: Speech[] = [],
) {
  const result: StripReference[] = [];
  for (const id of visitedIds(marks, speech)) {
    const strip = id?.includes("/") && strips.get(id);
    if (strip) result.push(strip);
  }
  return result.length ? result : undefined;
}

// Translate the saved gesture after switching the editable film. Opening
// a film can renumber its local cards to avoid a new loose card. Match
// positions only across that projection, never across a user's reorder.
export function projectDirection(
  direction: Direction,
  strips: Index,
  before: Workspace,
  after: Workspace = before,
): Direction {
  const owner = after.home.surface?.open;
  const switched = before !== after;
  if (
    !switched &&
    !Array.from(visitedIds(direction.marks, direction.speech)).some((id) =>
      id?.startsWith(owner + "/"),
    )
  )
    return direction;
  const asset = before.home.board.assets?.find((a) => a.id === owner);
  const board = asset && before[asset.ref]?.board;
  const rename = (id: string) => {
    const strip = strips.get(id);
    if (!strip) return id;
    const { parent } = strip;
    const local = id.split("/").at(-1)!;
    if (parent.id !== owner) return parent.id + "/" + local;
    if (!switched) return local;
    const index = board
      ? (track(board, parent.track)?.items.indexOf(local) ?? -1)
      : -1;
    const next = track(after.home.board, parent.track)?.items[index];
    // Keep an expired address out of the local namespace so the
    // validator can reject it before any edit.
    return next ?? parent.id + "/" + local;
  };
  const mapSpeech = (s: Speech) => ({
    ...s,
    focus: s.focus.map((f) => ({ ...f, id: rename(f.id) })),
  });
  return {
    ...direction,
    marks: direction.marks
      .filter((m) => !m.playback || !switched)
      .map((m) => ({
        ...m,
        through: m.through.map(rename),
        from: m.from && rename(m.from),
        to: m.to && rename(m.to),
      })),
    speech: direction.speech.map(mapSpeech),
    spoken: direction.spoken.map(mapSpeech),
  };
}
