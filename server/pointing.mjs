// A tool can name only a spot captured in this turn. Coordinates never
// need to make a round trip through a model or change with the camera.
export const spotIds = (spots) => spots.map((_, i) => "p" + (i + 1));

export function spotIndex(spots, id) {
  return Array.isArray(spots) ? spotIds(spots).indexOf(id) : -1;
}

export function validSpots(spots, marks) {
  return (
    Array.isArray(spots) &&
    spots.length <= 12 &&
    spots.every(
      (s) =>
        s &&
        ["arrow", "hover", "typing", "click"].includes(s.kind) &&
        [s.x, s.y].every((n) => Number.isInteger(n) && Math.abs(n) <= 16384) &&
        Number.isSafeInteger(s.at) &&
        s.at >= 0 &&
        (s.words === undefined ||
          (typeof s.words === "string" && s.words.length <= 160)) &&
        (s.kind === "arrow"
          ? marks.some(
              (m) => m?.shape === "arrow" && m.from === s.from && !m.to,
            )
          : s.from === undefined) &&
        Object.keys(s).every((k) =>
          ["x", "y", "kind", "at", "words", "from"].includes(k),
        ),
    )
  );
}
