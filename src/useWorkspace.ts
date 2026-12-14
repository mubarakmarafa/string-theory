import { useEffect, useState, useMemo, useRef, useCallback } from "react";
import {
  type Change,
  home,
  libraryEntries,
  nameComposition,
  type Workspace,
} from "./workspace";
import {
  expanded,
  displayFilms,
  focusFilm,
  initialSurface,
  saveSurface,
  toggleFilm,
} from "./surface";
import { editLedger, type Reversal } from "./editLedger";
import { openFilms, type Page } from "./sections";
import type { AssetCard } from "./model";

type Details = Pick<AssetCard, "ref" | "name" | "description">;

export function useWorkspace(
  notice: (message: string) => void,
  initial: Workspace,
  storageKey: string,
) {
  const [ledger] = useState(() => editLedger(initialSurface(initial)));
  const [pages, setPages] = useState(ledger.pages);
  const page = pages.home;
  const active = expanded(page);
  const opened = useMemo(() => openFilms(page), [page]);
  const lastTransaction = useRef<string | undefined>(undefined);
  const reversed = useRef<(change: Reversal) => void>(undefined);
  const entries = useMemo(() => libraryEntries(pages), [pages]);
  const resolve = useCallback((id: string) => pages[id]?.board, [pages]);
  // The first visit should not write a demo. An undo back to that same
  // object does need to replace the previously saved edit.
  const persisted = useRef(pages);
  useEffect(() => {
    if (persisted.current === pages) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(pages));
      persisted.current = pages;
    } catch {
      notice(
        "Storage is full or unavailable. Changes will last until you close this tab.",
      );
    }
  }, [pages, storageKey]);

  function commit(next: () => Workspace, view = false) {
    try {
      const result = next();
      if (result === pages) return false;
      if (view) ledger.view(result);
      else lastTransaction.current = ledger.record(result);
      setPages(result);
      return true;
    } catch (e) {
      notice(
        e instanceof Error ? e.message : "Couldn’t change the composition.",
      );
      return false;
    }
  }
  function change(next: Page, child?: Change["child"], base = pages) {
    return commit(() => saveSurface(base, next, child));
  }
  // A free drop changes only the positions of the cards in hand. Leave
  // every timeline and any edits that arrived during the drag alone.
  function moveLoose(ids: string[], positions: Page["layout"]) {
    const latest = ledger.pages;
    const { home } = latest;
    if (!ids.length || ids.some((id) => !home.layout[id] || !positions[id]))
      return false;
    const layout = { ...home.layout };
    for (const id of ids) layout[id] = positions[id];
    return commit(() => ({
      ...latest,
      home: { ...home, layout, surface: { ...home.surface!, placed: ids } },
    }));
  }
  function updateDetails({ ref, name, description }: Details) {
    return commit(() => nameComposition(pages, ref, name, description));
  }
  function restore(change?: Reversal) {
    if (!change) return;
    lastTransaction.current = undefined;
    reversed.current?.(change);
    // Undo the edit in the user's current view, even if they've since
    // brought another timeline alongside it.
    const stillHere = opened.filter((id) =>
      ledger.pages.home.board.assets?.some(
        (a) =>
          a.id === id &&
          a.ref === page.board.assets?.find((b) => b.id === id)?.ref,
      ),
    );
    if (stillHere.length === opened.length) {
      try {
        ledger.view(displayFilms(ledger.pages, stillHere, active?.id));
      } catch {
        // An older snapshot may have no room to project this film. Its
        // recorded view is always safe to show.
      }
    }
    setPages(ledger.pages);
    return ledger.pages.home;
  }
  return {
    pages,
    // A card can commit a draft and open a second editor in one event.
    latest: () => ledger.pages,
    publish: (next: Workspace) => commit(() => next),
    page,
    current: home,
    entries,
    resolve,
    change,
    moveLoose,
    updateDetails,
    active,
    opened,
    title: page.surface!.title,
    rename: (title: string) =>
      change({
        ...page,
        surface: { ...page.surface!, title },
        board: active ? page.board : { ...page.board, title },
      }),
    // Opening a composition can also finish an edit in the same key event.
    expand: (id: string) => commit(() => toggleFilm(ledger.pages, id), true),
    focus: (id: string) => commit(() => focusFilm(ledger.pages, id), true),
    lastTransaction,
    reversed,
    canUndo: ledger.canUndo,
    canRedo: ledger.canRedo,
    undo: () => restore(ledger.undo()),
    redo: () => restore(ledger.redo()),
    canRevert: ledger.available,
    revert: (key: string) => restore(ledger.revert(key)),
  };
}
