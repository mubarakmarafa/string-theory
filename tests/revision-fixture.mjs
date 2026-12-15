import { workingDay } from "../src/campaign.ts";
import { initialSurface, saveSurface } from "../src/surface.ts";
import { author, libraryEntries } from "../src/workspace.ts";

export const original = "Peter Piper picked a peck of pickled peppers.";
export const corrected = "Peter Piper picked a pack of pickled peppers.";
export const request = 'Uh, could you change "peck" to "pack"?';
export const correct = (line, find = "peck", replacement = "pack") => ({
  name: "replace_words",
  args: { line, find, replacement },
});

// A loose read beside an unrelated cut paused late in the film.
export function revisionScene() {
  let pages = initialSurface(workingDay());
  function add(action) {
    const edit = author(pages, "home", action, libraryEntries(pages));
    pages = saveSurface(pages, edit.page, edit.child);
    return edit.changed;
  }
  add({
    type: "assemble",
    destination: "asset1",
    ids: ["shot5", "shot6", "shot7", "shot8", "shot9"],
  });
  const [line] = add({
    type: "write",
    kind: "line",
    name: "Peter Piper",
    text: original,
    voice: 0,
    id: null,
    include: false,
  });
  return { pages, line };
}
