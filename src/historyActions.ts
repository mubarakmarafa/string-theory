import { visibleCards } from "./grounding.mjs";
import {
  adjustments,
  preciseTime,
  type Board,
  type Graphic,
  type Point,
} from "./model.ts";
import { names, track } from "./sectionLayout.mjs";
import { shotDuration } from "./timing.mjs";
import { isEffect } from "./tracks.mjs";
import { activePerformance } from "./sources.mjs";
import type { LayerEdit } from "./layerEdit";
import type { Change } from "./workspace";

export type EditEvidence = {
  assembly?: Change["assembly"];
  board?: Board;
  after?: Board;
  changed?: string[];
  created?: string;
  beforeOffsets?: Record<string, Point>;
  afterOffsets?: Record<string, Point>;
};

const percent = (n: number) => Math.round(n * 100) + "%";
const seconds = (n: number) => +n.toFixed(2) + "s";
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

// Show the words that actually changed, even if the agent supplied the
// entire sentence. Keep long rewrites and the contents of notes off the shelf.
function scriptChange(before: string, after: string, name: string) {
  const parts = (s: string) => s.split(/([\s.,!?…]+)/u).filter(Boolean);
  const left = parts(before);
  const right = parts(after);
  while (left.length && left[0] === right[0]) {
    left.shift();
    right.shift();
  }
  while (left.length && left.at(-1) === right.at(-1)) {
    left.pop();
    right.pop();
  }
  const a = left.join("").trim();
  const b = right.join("").trim();
  if (a && b && a.length + b.length <= 40 && !/[:/@]/.test(before + after))
    return "“" + a + "” → “" + b + "” · " + name;
  return "Rewrote " + name;
}

function layerDetails(edit: LayerEdit) {
  const { x, y, size, opacity, fit, duration, offset, fade, edge } =
    edit.settings ?? {};
  const details = [];
  if (x != null && y != null && fit !== "fill") {
    const row = y <= 20 ? "Top" : y >= 80 ? "Bottom" : "";
    const column = x <= 20 ? "left" : x >= 80 ? "right" : "";
    if (row && column) details.push(row + " " + column);
    else if (x === 50 && y === 50) details.push("Centred");
    else details.push("X " + x + "%, Y " + y + "%");
  }
  if (fit) details.push(fit === "fill" ? "Full frame" : "Inset");
  if (opacity != null) details.push(opacity + "% opacity");
  if (size != null) details.push(size + "% size");
  if (duration != null)
    details.push(
      duration
        ? (edge === "end" && !offset ? "Last " : "") + seconds(duration)
        : "Full length",
    );
  if (offset != null && offset > 0) details.push(seconds(offset) + " offset");
  if (fade != null) details.push(seconds(fade) + " fade");
  if (edit.stack) details.push(edit.stack === "front" ? "In front" : "At back");
  return details;
}

// The small shelf already has the speaker's direction. Lead with the
// setting that landed while the log keeps the full destination and verb.
export function layerReceipt(assembly: EditEvidence["assembly"]) {
  if (!assembly?.edits || assembly.edits.length !== 1) return;
  const details = layerDetails(assembly.edits[0]);
  if (details.length) return [assembly.names[0], ...details].join(" · ");
}

// A folded film's local layers are absent from the outer board diff. Read
// the accepted edit so moving an existing layer never sounds like a copy.
function layerAction(name: string, film: string, edit?: LayerEdit) {
  if (!edit?.target) return "Layered " + name + " over " + film;
  const { x, y, size } = edit.settings ?? {};
  const details = layerDetails(edit);
  const verb =
    x != null || y != null ? "Moved " : size != null ? "Resized " : "Adjusted ";
  return [verb + name + " on " + film, ...details].join(" · ");
}

// A title like “Jo’s smile” could belong to a note, a shot or a cut.
// Keep the type ahead of the title so it survives a narrow toolbar.
function cardType(card: ReturnType<typeof visibleCards>[number]) {
  if ("ref" in card) return card.frame ? "version" : "composition";
  if ("first" in card) return "cut";
  if ("image" in card) return "shot";
  if ("voice" in card) return "voice line";
  if ("track" in card) return isEffect(card.track) ? "sound effect" : "music";
  if ("style" in card) return "graphic";
  return card.kind;
}

// Describe only the effects that survived a turn. A proposed tool call can
// be rejected, or a later step can reverse it before anything is committed.
export function changes({
  assembly,
  board,
  after,
  changed,
  beforeOffsets,
  afterOffsets,
}: EditEvidence): string[] {
  if (!board) return [];
  const next = after ?? board;
  const before = new Map(visibleCards(board).map((c) => [c.id, c]));
  const result = new Map(visibleCards(next).map((c) => [c.id, c]));
  const describe = (id: string) =>
    before.get(id)?.name || result.get(id)?.name || "the card";
  if (assembly && after && result.has(assembly.destination)) {
    const { names, destination } = assembly;
    if (assembly.layers)
      return names.map((name, i) =>
        layerAction(name, describe(destination), assembly.edits?.[i]),
      );
    const items =
      names.length < 4 ? names.join(" → ") : names.length + " cards";
    return ["Added " + items + " to " + describe(destination)];
  }
  const actions: string[] = [];
  const placed = new Set<string>();
  function list(ids: string[]) {
    return ids.length === 1 ? describe(ids[0]) : ids.length + " cards";
  }
  function overlay(g: Graphic) {
    return (
      "Placed " +
      describe(g.id) +
      " over " +
      (g.over.length ? list(g.over) : "the full edit") +
      (g.duration ? " · " + seconds(g.duration) : "")
    );
  }

  for (const kind of ["shots", "voice", "music", "graphics"] as const) {
    const row = track(next, kind);
    const title = row?.name || track(board, kind)?.name || names[kind];
    const prev = track(board, kind)?.items ?? [];
    const items = row?.items ?? [];
    const added = items.filter((id) => !prev.includes(id) && result.has(id));
    const removed = prev.filter((id) => !items.includes(id) && result.has(id));
    for (const id of [...added, ...removed]) placed.add(id);
    const one = added.length === 1 ? result.get(added[0]) : undefined;
    if (one && "track" in one && isEffect(one.track))
      actions.push(
        "Cued " +
          one.name +
          " at " +
          preciseTime(one.at ?? 0) +
          " · " +
          percent(one.volume),
      );
    else if (one && "style" in one) actions.push(overlay(one));
    else if (added.length) {
      const locations = kind === "shots" && next.title;
      const subject =
        locations && added.length < 4
          ? added.map(describe).join(" → ")
          : list(added);
      actions.push("Added " + subject + " to " + (locations || title));
    }
    if (removed.length)
      actions.push("Moved " + list(removed) + " to the canvas");
    if (
      !same(
        prev.filter((id) => items.includes(id)),
        items.filter((id) => prev.includes(id)),
      )
    )
      actions.push("Reordered " + title);
  }
  const removed = [...before.keys()].filter((id) => !result.has(id));
  if (removed.length) {
    const fromTrack = removed.filter((id) =>
      board.sections?.some((s) => s.items.includes(id)),
    );
    const elsewhere = removed.filter((id) => !fromTrack.includes(id));
    if (fromTrack.length)
      actions.push(
        "Removed " +
          list(fromTrack) +
          " from " +
          (board.title || "the composition"),
      );
    if (elsewhere.length)
      actions.push("Removed " + list(elsewhere) + " from the canvas");
  }

  const moved: string[] = [];
  const graded: string[] = [];
  const replacements: string[] = [];
  for (const [id, to] of result) {
    const from = before.get(id);
    const name = to.name;
    if (!from) {
      if (!placed.has(id)) actions.push("Added " + cardType(to) + " · " + name);
      continue;
    }
    if (changed && !changed.includes(id)) continue;
    const p = beforeOffsets?.[id],
      q = afterOffsets?.[id];
    if (p && q && (q.x !== p.x || q.y !== p.y) && !placed.has(id))
      moved.push(id);
    if ("image" in from && "image" in to && from.image !== to.image) {
      replacements.push(id);
      continue;
    }
    if (
      from.name !== name &&
      !("style" in to) &&
      !("kind" in to && "kind" in from && to.text !== from.text)
    )
      actions.push("Renamed " + from.name + " to " + name);
    if ("dials" in to) {
      const old = "dials" in from ? from.dials : undefined;
      for (const dial of to.dials ?? []) {
        if (!old?.some((d) => d.name === dial.name))
          actions.push("Added " + dial.name + " control to " + name);
      }
    }
    if ("text" in to && "text" in from && from.text !== to.text)
      actions.push(
        "voice" in to && "voice" in from
          ? scriptChange(from.text, to.text, name)
          : "Rewrote " + name,
      );

    if (
      ("image" in to || "first" in to) &&
      ("image" in from || "first" in from)
    ) {
      if ((from.line ?? "") !== (to.line ?? ""))
        actions.push(
          to.line
            ? "Paired " + describe(to.line) + " with " + name
            : "Unlinked the voice from " + name,
        );
      if ((from.voiceDelay ?? 0) !== (to.voiceDelay ?? 0) && to.line)
        actions.push(
          "Set delay to " +
            seconds(to.voiceDelay ?? 0) +
            " on " +
            describe(to.line),
        );
      if (from.voiceEnd !== to.voiceEnd && to.line)
        actions.push("Adjusted the span of " + describe(to.line));
    }
    if ("image" in to && "image" in from) {
      if (
        adjustments.some(
          (key) => (from.look?.[key] ?? 0) !== (to.look?.[key] ?? 0),
        )
      )
        graded.push(id);
      if (!!from.sourceMuted !== !!to.sourceMuted)
        actions.push((to.sourceMuted ? "Muted " : "Unmuted ") + name);
      if (shotDuration(board, id) !== shotDuration(next, id))
        actions.push("Set " + name + " to " + seconds(shotDuration(next, id)));
    } else if ("first" in to && "first" in from) {
      // A private picture can change under a cut, but only the visible
      // cut should ever appear in a reference.
      if (
        [to.first, to.second].some((key) => {
          const prev = board.shots.find((s) => s.id === key && s.hidden);
          const now = next.shots.find((s) => s.id === key && s.hidden);
          return prev && now && !same(prev.look, now.look);
        })
      )
        graded.push(id);
      if (from.before !== to.before || from.after !== to.after)
        actions.push("Trimmed " + name);
      if (from.offset !== to.offset)
        actions.push("Adjusted the audio cut on " + name);
      if (
        from.fade !== to.fade ||
        from.volume !== to.volume ||
        from.fadeIn !== to.fadeIn ||
        from.fadeOut !== to.fadeOut
      )
        actions.push("Mixed " + name);
    } else if (
      "voice" in to &&
      "voice" in from &&
      "text" in to &&
      "text" in from
    ) {
      if (from.voice !== to.voice) actions.push("Changed the voice on " + name);
      if (!same(from.performance, to.performance)) {
        const take = activePerformance(to);
        actions.push(
          take
            ? "Used your retake of " + name + " · " + seconds(take.seconds)
            : "Restored the original read of " + name,
        );
      }
      if (!same(from.sound, to.sound))
        actions.push("Adjusted the read on " + name);
    } else if ("track" in to && "track" in from) {
      if (isEffect(to.track) && placed.has(id)) continue;
      if ((from.at ?? 0) !== (to.at ?? 0))
        actions.push("Cued " + name + " at " + preciseTime(to.at ?? 0));
      if (from.volume !== to.volume)
        actions.push("Set volume to " + percent(to.volume) + " on " + name);
      if (!same(from.duck, to.duck)) actions.push("Changed ducking on " + name);
      if (from.fadeIn !== to.fadeIn || from.fadeOut !== to.fadeOut)
        actions.push("Changed fades on " + name);
    } else if ("style" in to && "style" in from) {
      if (placed.has(id)) continue;
      if (
        !same(from.over, to.over) &&
        track(next, "graphics")?.items.includes(id)
      )
        actions.push(overlay(to));
      else if (!same(from, to) && from.text === to.text)
        actions.push("Adjusted " + name);
    } else if ("ref" in to && "ref" in from && !same(from.frame, to.frame)) {
      actions.push("Reframed " + name);
    }
  }
  if (replacements.length) {
    const [a, b] = replacements;
    const image = (scene: Board, id: string) =>
      scene.shots.find((s) => s.id === id)?.image;
    if (
      replacements.length === 2 &&
      image(board, a) === image(next, b) &&
      image(board, b) === image(next, a)
    )
      actions.push("Swapped " + describe(a) + " and " + describe(b));
    else actions.push("Replaced footage on " + list(replacements));
  }
  if (graded.length) actions.push("Adjusted color on " + list(graded));
  if (moved.length) actions.push("Moved " + list(moved));
  return actions;
}
