import {
  initial,
  material,
  type Board,
  type Framing,
  type NoteCard,
} from "./model.ts";
import { sisters } from "./sources.mjs";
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
    "Ten more minutes",
    "30s launch film for Alder Ring. It’s the sisters’ last dinner before Jo moves to Lisbon. Mina presses and holds her ring to save Jo’s laugh. Later, in the quiet kitchen, we hear Mina’s voice note and the same laugh again. Still looking for the ending.",
  );
  const b = cut.board;
  b.lines = sisters.map((text, i) => ({
    ...initial.lines[0],
    id: "line" + (i + 1),
    voice: i === 0 ? 2 : 0,
    text,
    original: text,
    name: [
      "Jo · Ten minutes",
      "Mina · Three hours",
      "Mina · Sunday",
      "Mina · Every day",
      "Mina · This bit",
    ][i],
  }));
  addTrack(b, "voice").items.push("line1", "line2");
  picture(b, 15, 3.75, "line1");
  b.shots[0].voiceDelay = 0.5;
  picture(b, 6, 3.5, "line2");
  b.cover = picture(b, 16, 3.25);
  picture(b, 8, 2.5);
  b.shots[2].sourceMuted = true;
  b.shots[3].sourceMuted = true;

  // The piano can stay at one quiet level, even under the laugh.
  const music = addTrack(b, "music");
  music.items.push(
    sound(b, 7, 0.23),
    sound(b, 5, 0.45, 4.72),
    sound(b, 8, 0.89, 6.84),
  );
  b.music![0].fadeOut = 0.45;
  centerSections(b);

  // The journal and the second listen are still on the table. Rehearse
  // trims on the loose clips without adding them to the film.
  put(cut, "line3", 41, -49);
  put(cut, "line4", 336, -33);
  put(cut, "line5", 642, -54);
  put(cut, sound(b, 9, 0.48, 21.2), 344, 207);
  function audition(image: number, duration: number, x: number, y: number) {
    const id = picture(b, image);
    b.shots.at(-1)!.duration = duration;
    put(cut, id, x, y);
  }
  audition(5, 2.5, 657, -364);
  audition(11, 3.25, 968, -389);
  audition(17, 2.25, 1260, -352);
  audition(18, 5.25, 950, -108);
  audition(13, 3.75, 1276, -85);

  const logo = {
    ...newGraphic(b),
    style: "wordmark" as const,
    name: "Alder wordmark",
    text: "",
    // Keep the small ring readable below the spoon.
    x: 93,
    y: 8,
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
  put(cut, logo.id, 659, 170);
  put(cut, shade.id, 972, 145);
  return cut;
}

function studies() {
  const vertical = emptyPage(
    "The second laugh",
    "Six seconds for Shorts. Is the little catch in Jo’s laugh enough to tell the story?",
  );
  const hands = vertical.board;
  hands.cover = picture(hands, 6, 2.5);
  picture(hands, 16, 3.5);
  hands.shots.forEach((s) => (s.sourceMuted = true));
  addTrack(hands, "music").items.push(sound(hands, 8, 0.89, 2.14));
  centerSections(hands);
  writing(
    vertical,
    "text",
    "Caption test",
    "I know that laugh anywhere.",
    368,
    -162,
  );
  put(vertical, picture(hands, 17), 352, 57);
  put(vertical, sound(hands, 10, 0.23), -621, 49);
  writing(
    vertical,
    "document",
    "Airport · script 01",
    "Mina   Are you at the gate?\nJo   Yeah. Why?\nMina   You left your keys again.\nJo   I was hoping you’d keep those.",
    -621,
    -181,
  );
  const feed = emptyPage(
    "Stay for dinner",
    "Feed edit. Open on the food. Try the quicker piano take. Still needs a last frame.",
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
    "Tomatoes · script 02",
    "Jo   You’ll come and visit?\nMina   Every weekend.\nJo   That’s a lot of flights.\nMina   You said they had good tomatoes.",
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
      shot2: { x: 54, y: 50, zoom: 100 },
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
    "Her laugh. Then the little one right at the end.\n\nCan we bring it back when Mina’s alone?",
    -762,
    -284,
  );
  writing(
    home,
    "document",
    "Sunday · script 03",
    sisters
      .map(
        (line, i) =>
          (i === 0 ? "Jo" : i === 1 ? "Mina" : "Journal") + "   " + line,
      )
      .join("\n\n"),
    -747,
    -62,
  );
  put(home, picture(home.board, 12), -773, 155);
  put(home, picture(home.board, 18), -426, 91);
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

// The first view leaves the other treatments and their spare takes in
// Assets. Coordinates are the resting positions with the film folded up.
export function workingDay(): Workspace {
  const { film, vertical, feed } = campaign();
  const home = emptyPage("Alder Ring", "", true);
  const main = assetInfo("film", film, "asset1");
  const other = assetInfo("vertical", vertical, "asset2", {
    format: "9:16",
    crops: {
      shot1: { x: 64, y: 50, zoom: 100 },
      shot2: { x: 54, y: 50, zoom: 100 },
    },
    placements: {},
  });
  home.board.assets = [main, other];
  put(home, main.id, -184, -127);
  put(home, other.id, -930, -184);
  writing(
    home,
    "note",
    "First pass",
    "Love this bit. Can we linger on Jo a little longer before we cut away?",
    -938,
    -399,
  );
  writing(
    home,
    "document",
    "Sunday · script 03",
    sisters
      .map(
        (s, i) => (i === 0 ? "Jo" : i === 1 ? "Mina" : "Journal") + "   " + s,
      )
      .join("\n\n"),
    -948,
    259,
  );
  writing(
    home,
    "note",
    "A thought for the score",
    "Daisy Bell. A computer learned to sing it. Now it’s under a voice she wants to keep.",
    -643,
    280,
  );
  const arrange = (id: string, x: number, y: number) => put(film, id, x, y);
  arrange("shot5", -653, -429);
  arrange("shot6", -649, -192);
  arrange("shot7", -657, 47);
  arrange("shot8", 382, -428);
  arrange("shot9", 388, -190);
  arrange("graphic1", 382, 48);
  arrange("graphic2", 391, 260);
  arrange("line3", 682, -364);
  arrange("line4", 690, -151);
  arrange("line5", 682, 62);
  arrange("music4", 681, 288);
  return { home, film, vertical, feed };
}
