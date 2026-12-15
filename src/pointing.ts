import type { Mark, Point, Speech } from "./model.ts";
import type { Camera } from "./useCanvas";

export type Rest = Point & {
  at: number;
  until?: number;
  words?: string;
  click?: true;
};
export type Spot = Point & {
  kind: "hover" | "click" | "typing" | "arrow";
  at: number;
  words?: string;
  from?: string;
};

// The pointer and the camera can both move before the take is transcribed.
// A spot lives in the board's coordinate system from the first sample.
export function onBoard(p: Point, view: Camera): Point {
  return {
    x: Math.round((p.x - view.x) / view.zoom),
    y: Math.round((p.y - view.y) / view.zoom),
  };
}

// Keep intentional pauses, never a continuous recording of the cursor.
// A new take owns a new timer even if the user hasn't moved their hand.
export function watchPaper(part: Speech) {
  let candidate: Rest | undefined;
  let saved = false;
  return (p: Point | undefined, zoom: number, now: number, click = false) => {
    if (part.end || now < part.start) return;
    if (
      candidate &&
      (!p || Math.hypot(p.x - candidate.x, p.y - candidate.y) * zoom > 6)
    ) {
      if (saved) candidate.until = now;
      candidate = undefined;
      saved = false;
    }
    if (!p) return;
    candidate ??= { ...p, at: now };
    if (click) Object.assign(candidate, p, { click: true });
    if (saved || (!click && now - candidate.at < 200)) return;
    const stops = (part.stops ??= []);
    if (stops.length >= 12) stops.shift();
    stops.push(candidate);
    saved = true;
  };
}

// Split the transcript once. A destination should not also be quoted
// against the last card the pointer happened to cross.
export function wordsForCards(
  part: Speech,
  words: { start: number; text: string }[],
) {
  const stops = part.stops;
  if (!stops?.length) return words;
  const remaining = words.filter((word) => {
    const time = part.start + word.start * 1000;
    // A pointing hand can finish moving just after the word starts.
    const stop = stops.findLast(
      (s) => time >= s.at - 240 && time <= (s.until ?? part.end) + 120,
    );
    if (
      !stop ||
      part.focus.some((visit) => visit.at > stop.at && visit.at <= time)
    )
      return true;
    stop.words = (stop.words ?? "") + word.text;
    return false;
  });
  for (const stop of stops)
    stop.words = stop.words?.trim().slice(0, 160) || undefined;
  return remaining;
}

export function places(marks: Mark[], speech: Speech[], typed?: Point) {
  const list: Spot[] = [];
  for (const mark of marks)
    if (mark.landing && !mark.to) {
      list.push({
        ...mark.landing,
        kind: "arrow",
        at: mark.end,
        from: mark.from,
      });
    }
  const tip = (p: Point) =>
    list.find(
      (a) => a.kind === "arrow" && Math.hypot(p.x - a.x, p.y - a.y) < 8,
    );
  for (const s of speech)
    for (const stop of s.stops ?? []) {
      // Dwelling on the tip of an arrow is still one instruction.
      const arrow = tip(stop);
      if (arrow) {
        if (stop.words) arrow.words = stop.words;
        continue;
      }
      list.push({
        kind: stop.click ? "click" : "hover",
        x: stop.x,
        y: stop.y,
        at: stop.at,
        words: stop.words,
      });
    }
  if (typed && speech.length && !tip(typed))
    list.push({ ...typed, kind: "typing", at: speech.at(-1)!.start });
  const usable = list.filter(
    (p) => Math.max(Math.abs(p.x), Math.abs(p.y)) <= 16384,
  );
  return usable.length
    ? usable.sort((a, b) => a.at - b.at).slice(-12)
    : undefined;
}
