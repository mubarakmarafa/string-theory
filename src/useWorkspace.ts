import { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { flushSync } from "react-dom";
import {
  type Change,
  home,
  loadWorkspace,
  refresh,
  storageKey,
  contents,
} from "./workspace";
import type { Page } from "./sections";

type Step = { page: Page; add?: Change["child"]; remove?: string };
type History = { past: Step[]; future: Step[] };

// Entering a card changes the camera and the scope of undo. A correction
// inside one asset should never undo a change in a neighboring one.
export function useWorkspace(notice: (message: string) => void) {
  const [pages, setPages] = useState(loadWorkspace);
  const [path, setPath] = useState([home]);
  const current = path.at(-1)!;
  const page = pages[current];
  const histories = useRef(new Map<string, History>());
  const history = histories.current.get(current) ?? { past: [], future: [] };
  const entries = useMemo(() => contents(pages, current), [pages, current]);
  const resolve = useCallback((id: string) => pages[id]?.board, [pages]);
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(pages));
    } catch {
      notice(
        "Storage is full or unavailable. Changes will last until you close this tab.",
      );
    }
  }, [pages]);

  function apply(step: Step, mode: "undo" | "redo" | "edit") {
    let tree = { ...pages, [current]: step.page };
    const inverse: Step = { page };
    if (step.add) {
      tree[step.add.ref] = step.add.page;
      inverse.remove = step.add.ref;
    }
    if (
      step.remove &&
      !Object.values(tree).some((p) =>
        p.board.assets?.some((a) => a.ref === step.remove),
      )
    ) {
      inverse.add = { ref: step.remove, page: tree[step.remove] };
      delete tree[step.remove];
    }
    try {
      tree = refresh(tree);
    } catch {
      notice("That would create a circular link between assets.");
      return false;
    }
    const { past, future } = history;
    histories.current.set(
      current,
      mode === "undo"
        ? { past: past.slice(0, -1), future: [...future, inverse] }
        : {
            past: [...past.slice(-39), inverse],
            future: mode === "redo" ? future.slice(0, -1) : [],
          },
    );
    setPages(tree);
    return true;
  }
  function change(next: Page, child?: Change["child"]) {
    return apply({ page: next, add: child }, "edit");
  }
  function travel(next: string[]) {
    const entering = next.length > path.length;
    const dest = next.at(-1)!;
    const ref = entering ? dest : path[next.length];
    const origin = document.documentElement;
    const update = () => setPath(next);
    if (
      !document.startViewTransition ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      update();
      return;
    }
    function anchor() {
      const tile = document.querySelector<HTMLElement>(
        '[data-ref="' + ref + '"]',
      );
      const box = tile?.getBoundingClientRect(),
        surface = document.querySelector(".surface")?.getBoundingClientRect();
      if (box && surface)
        origin.style.setProperty(
          "--entry",
          box.x +
            box.width / 2 -
            surface.x +
            "px " +
            (box.y + box.height / 2 - surface.y) +
            "px",
        );
    }
    if (entering) anchor();
    origin.dataset.travel = entering ? "in" : "out";
    const transition = document.startViewTransition(() => {
      flushSync(update);
      if (!entering) anchor();
    });
    void transition.finished.finally(() => {
      delete origin.dataset.travel;
      origin.style.removeProperty("--entry");
    });
  }
  return {
    pages,
    page,
    path,
    current,
    entries,
    resolve,
    change,
    canUndo: !!history.past.length,
    canRedo: !!history.future.length,
    undo: () => {
      const step = history.past.at(-1);
      if (step && apply(step, "undo")) return step.page;
    },
    redo: () => {
      const step = history.future.at(-1);
      if (step && apply(step, "redo")) return step.page;
    },
    enter: (ref: string) => {
      if (pages[ref] && !path.includes(ref)) travel([...path, ref]);
    },
    back: (index = path.length - 2) => {
      if (index >= 0 && index < path.length - 1)
        travel(path.slice(0, index + 1));
    },
  };
}
