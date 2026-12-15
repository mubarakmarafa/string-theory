import type { Board } from "./model";
import { place, sectionOf, type Drop } from "./sections.ts";
import { canvasSource } from "./sectionLayout.mjs";
import { expanded, focusFilm, placedTargets, saveSurface } from "./surface.ts";
import { isEffect } from "./tracks.mjs";
import {
  author,
  home,
  voiceHint,
  type Change,
  type Workspace,
  type libraryEntries,
} from "./workspace.ts";

type Entries = ReturnType<typeof libraryEntries>;
export type Pickup =
  { cards: string[] } | { strip: string } | { entry: string };
export type Landing = Drop & { seconds?: number };
export type Insertion = {
  board: Board;
  ids: string[];
  cards?: string[];
};
export type Offer = Landing & { insertion?: Insertion; problem?: string };

// Preview and release use the same edit. Moving between open films must
// carry the source trim, even if both films have a local "shot1".
export function prepareDrop(
  pages: Workspace,
  entries: Entries,
  drop: Landing,
  pickup: Pickup,
) {
  const base = drop.destination ? focusFilm(pages, drop.destination) : pages;
  function add(): Change {
    if ("cards" in pickup) {
      const page = place(base.home, pickup.cards, drop);
      return {
        page,
        changed: pickup.cards,
        hint: voiceHint(page.board, pickup.cards),
      };
    }
    let key: string;
    let library = entries;
    if ("strip" in pickup) {
      const id = pickup.strip;
      const source = expanded(pages.home);
      const board = pages.home.board;
      if (!source || !sectionOf(board, id)) throw Error("Choose a clip first.");
      const local = canvasSource(board, id);
      if (id.startsWith("asset") && local)
        return { page: place(base.home, [local], drop), changed: [local] };
      const entry = entries.find(
        (e) => e.groupId === source.ref && e.source === id,
      );
      if (!entry) throw Error("Choose the original composition on the canvas.");
      key = entry.key;
      library = [{ ...entry, local }];
    } else key = pickup.entry;
    return author(
      base,
      home,
      { type: "reuse", ids: [key], include: true },
      library,
      undefined,
      drop,
    );
  }
  const change = add();
  const { board } = change.page;
  if (drop.seconds !== undefined && change.changed.length === 1) {
    board.music = board.music?.map((m) =>
      m.id === change.changed[0] && isEffect(m.track)
        ? { ...m, at: drop.seconds }
        : m,
    );
  }
  return { base, change };
}

// Project through the same instance and link checks as a real drop. The
// original card keeps its identity. Nothing enters the undo log on hover.
export function offerDrop(
  pages: Workspace,
  entries: Entries,
  drop: Landing,
  pickup: Pickup,
): Offer {
  try {
    const { base, change } = prepareDrop(pages, entries, drop, pickup);
    if (change.hint) return { ...drop, problem: change.hint };
    const { board } = saveSurface(base, change.page).home;
    return {
      ...drop,
      insertion: {
        board,
        ids: placedTargets(base.home.board, board, change.changed),
        cards: "cards" in pickup ? pickup.cards : undefined,
      },
    };
  } catch (error) {
    return { ...drop, problem: (error as Error).message };
  }
}
