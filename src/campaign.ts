import {
  initial,
  material,
  type Board,
  type Framing,
  type NoteCard,
} from "./model.ts";
import { dinner } from "./sources.mjs";
import { initialDuck } from "./mixSpec.mjs";
import { newGraphic } from "./graphics.mjs";
import { trackNames } from "./tracks.mjs";
import { addTrack, centerSections, emptyPage, type Page } from "./sections.ts";
import { assetInfo, type Workspace } from "./workspace.ts";

// A day's work left on the table. These use the same sources, links and
// timing as cards made by hand. Nothing in playback knows the example.
function picture(board: Board, image: number, seconds?: number, line = "") {
  const id = "shot" + (board.shots.length + 1);
  const source = material.shots[image];
  board.shots.push({
    ...source,
    id,
    line,
    duration: seconds ?? source.duration,
  });
  if (seconds !== undefined) addTrack(board, "shots").items.push(id);
  return id;
}

function sound(board: Board, track: number, volume: number, at?: number) {
  const id = "music" + (board.music!.length + 1);
  board.music!.push({
    id,
    name: trackNames[track],
    track,
    volume,
    ...(at !== undefined && { at }),
  });
  return id;
}

function put(page: Page, id: string, x: number, y: number) {
  page.layout[id] = { x, y, z: Object.keys(page.layout).length + 1 };
}

function writing(
  page: Page,
  kind: NoteCard["kind"],
  name: string,
  text: string,
  x: number,
  y: number,
) {
  const id = "note" + (page.board.notes!.length + 1);
  page.board.notes!.push({ id, kind, name, text });
  put(page, id, x, y);
}

function roughCut() {
  const cut = emptyPage(
    "One more chair",
    "30s launch film for Alder Ring. Jo drops in to return a bowl. Mina presses and holds the ring to save the scrape of Jo’s usual chair. Keep the conversation outside the hold. We still need an ending.",
  );
  const b = cut.board;
  b.lines = dinner.map((text, i) => ({
    ...initial.lines[0],
    id: "line" + (i + 1),
    voice: i === 0 ? 2 : 0,
    text,
    original: text,
    name: ["Jo · Doorstep", "Mina · Welcome", "Mina · Memory", "Mina · Aside"][
      i
    ],
  }));
  addTrack(b, "voice").items.push("line1", "line2");
  picture(b, 4, 3.75, "line1");
  b.cover = picture(b, 5, 3, "line2");
  picture(b, 6, 2.25);
  picture(b, 7, 3);
  // Leave the two inserts quiet enough to hear the little pulse and the wood.
  b.shots[2].sourceMuted = true;
  b.shots[3].sourceMuted = true;
  const music = addTrack(b, "music");
  music.items.push(
    sound(b, 2, 0.31),
    sound(b, 5, 0.9, 8.62),
    sound(b, 4, 0.86, 9.32),
  );
  b.music![0].duck = { ...initialDuck };
  b.music![0].fadeOut = 0.5;
  centerSections(b);

  // Auditions just beyond the ends of their rows. The room and the last
  // two lines should only be heard once someone chooses a home for them.
  put(cut, "line3", 52, -49);
  put(cut, "line4", 346, -30);
  put(cut, sound(b, 6, 0.55, 12), 344, 207);
  put(cut, picture(b, 8), 675, -332);
  put(cut, picture(b, 10), 977, -359);
  put(cut, picture(b, 11), 658, -74);
  put(cut, picture(b, 13), 964, -109);

  const logo = {
    ...newGraphic(b),
    style: "wordmark" as const,
    name: "Alder wordmark",
    text: "",
    x: 50,
    y: 50,
    edge: "end" as const,
    duration: 2.5,
    fade: 0.28,
  };
  b.graphics = [logo];
  const shade = {
    ...newGraphic(b),
    style: "vignette" as const,
    name: "Vignette",
    text: "",
    opacity: 42,
  };
  b.graphics.push(shade);
  put(cut, logo.id, 683, 183);
  put(cut, shade.id, 982, 152);
  return cut;
}

function studies() {
  const vertical = emptyPage(
    "The sound",
    "Six seconds for Shorts. Can we understand the gesture without a line of copy?",
  );
  const hands = vertical.board;
  hands.cover = picture(hands, 6, 2.5);
  picture(hands, 7, 3.5);
  hands.shots.forEach((s) => (s.sourceMuted = true));
  addTrack(hands, "music").items.push(sound(hands, 4, 0.9, 2.83));
  centerSections(hands);
  writing(
    vertical,
    "text",
    "Caption test",
    "That little scrape your chair makes.",
    368,
    -162,
  );
  put(vertical, picture(hands, 12), 352, 57);
  writing(
    vertical,
    "document",
    "Felt pads · script 01",
    "Mina   Hang on a sec. Will you do that again?\nJo   What, pull the chair out?\nMina   Yeah. I want to save that sound.\nJo   You’re the one who told me to put felt on the feet.",
    -621,
    -181,
  );
  const feed = emptyPage(
    "Stay for dinner",
    "Feed edit. Try opening on the food and let the laugh carry across the cut. Still needs a last frame.",
  );
  const table = feed.board;
  table.cover = picture(table, 9, 2.5);
  picture(table, 8, 4.5);
  centerSections(table);
  put(feed, picture(table, 14), 368, -196);
  put(feed, sound(table, 3, 0.28), 380, 74);
  writing(
    feed,
    "document",
    "Elbows · script 02",
    "Mina   My mum always said you can get one more round a table.\nJo   Your mum had a much bigger table.\nMina   Fair enough. Budge up a bit.\nJo   Hang on, my sleeve’s in your soup.",
    -618,
    -105,
  );
  return { vertical, feed };
}

export function campaign(): Workspace {
  const home = emptyPage("Alder Ring", "", true);
  const film = roughCut();
  const { vertical, feed } = studies();
  const pages = { home, film, vertical, feed };
  function pin(
    ref: "film" | "vertical" | "feed",
    x: number,
    y: number,
    frame?: Framing,
  ) {
    const cards = home.board.assets!;
    const asset = assetInfo(
      ref,
      pages[ref],
      "asset" + (cards.length + 1),
      frame,
    );
    cards.push(asset);
    put(home, asset.id, x, y);
  }
  pin("film", -440, -285);
  pin("vertical", 53, -320, {
    format: "9:16",
    crops: {
      shot1: { x: 64, y: 50, zoom: 100 },
      shot2: { x: 48, y: 50, zoom: 100 },
    },
    placements: {},
  });
  pin("feed", 305, -278, {
    format: "4:5",
    crops: {
      shot1: { x: 49, y: 50, zoom: 100 },
      shot2: { x: 33, y: 50, zoom: 100 },
    },
    placements: {},
  });
  writing(
    home,
    "note",
    "Film · 30s",
    "Save the sound of someone staying.\n\nHold on the chair. Bring the scrape back under the laugh?",
    -762,
    -284,
  );
  writing(
    home,
    "document",
    "Bowl · script 03",
    dinner.map((line, i) => (i ? "Mina" : "Jo") + "   " + line).join("\n\n"),
    -747,
    -62,
  );
  put(home, picture(home.board, 12), -773, 155);
  put(home, picture(home.board, 11), -426, 91);
  put(home, sound(home.board, 3, 0.3), -429, 333);
  writing(
    home,
    "text",
    "End copy",
    "Alder Ring\nA screen-free memory journal.",
    -117,
    184,
  );
  put(home, picture(home.board, 14), 207, 190);
  return pages;
}
