import { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { flushSync } from "react-dom";
import {
  type Change,
  type RemovedFraming,
  home,
  type Workspace,
  refresh,
  contents,
} from "./workspace";
import type { Page } from "./sections";
import type { AssetCard } from "./model";

type Details = Pick<AssetCard, "ref" | "name" | "description">;

type Step = {
  page: Page;
  add?: Change["child"];
  remove?: string;
  framing?: RemovedFraming;
  details?: Details;
  contentOnly?: boolean;
};
type History = { past: Step[]; future: Step[] };

// Entering a card changes the camera and the scope of undo. A correction
// inside one asset should never undo a change in a neighboring one.
export function useWorkspace(
  notice: (message: string) => void,
  initial: Workspace,
  storageKey: string,
) {
  const [pages, setPages] = useState(initial);
  const [path, setPath] = useState([home]);
  const current = path.at(-1)!;
  const page = pages[current];
  // A link can still be in another board's undo stack after creation of
  // its source was undone. Keep just those sources until a link returns.
  const suspended = useRef(new Map<string, Page>());
  const histories = useRef(new Map<string, History>());
  const history = histories.current.get(current) ?? { past: [], future: [] };
  const entries = useMemo(() => contents(pages, current), [pages, current]);
  const resolve = useCallback((id: string) => pages[id]?.board, [pages]);
  const mounted = useRef(false);
  const navigation = useRef<ViewTransition | null>(null);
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

  function apply(
    step: Step,
    mode: "undo" | "redo" | "edit",
    destination = current,
  ) {
    const previous = pages[destination];
    // A parent can rename an asset between two edits inside it. Rewinding
    // a cut should leave that newer name and brief in place.
    const next = step.contentOnly
      ? {
          ...step.page,
          description: previous.description,
          board: { ...step.page.board, title: previous.board.title },
        }
      : step.page;
    let tree = { ...pages, [destination]: next };
    const inverse: Step = {
      page: previous,
      contentOnly:
        next.description === previous.description &&
        next.board.title === previous.board.title,
    };
    if (step.details) {
      // A link mirrors its source. Undo just the shared fields from here,
      // preserving edits made inside the board since this card was turned.
      const { ref, name, description } = step.details;
      const source = tree[ref];
      if (!source) return false;
      inverse.details = {
        ref,
        name: source.board.title!,
        description: source.description,
      };
      tree[ref] = {
        ...source,
        board: { ...source.board, title: name },
        description,
      };
    }
    if (step.add) {
      // Another board may already have restored and edited the source.
      tree[step.add.ref] ??= step.add.page;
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
    const revived: string[] = [];
    function restoreLinks(from: Page) {
      for (const { ref } of from.board.assets ?? []) {
        if (tree[ref]) continue;
        const child = suspended.current.get(ref);
        if (!child) continue;
        tree[ref] = child;
        revived.push(ref);
        restoreLinks(child);
      }
    }
    restoreLinks(step.page);
    if (step.add) restoreLinks(tree[step.add.ref]);
    try {
      const removed: RemovedFraming = {};
      tree = refresh(tree, { restore: step.framing, removed });
      if (Object.keys(removed).length) inverse.framing = removed;
    } catch {
      notice("That would create a circular link between assets.");
      return false;
    }
    const { past, future } = histories.current.get(destination) ?? {
      past: [],
      future: [],
    };
    histories.current.set(
      destination,
      mode === "undo"
        ? { past: past.slice(0, -1), future: [...future, inverse] }
        : {
            past: [...past.slice(-39), inverse],
            future: mode === "redo" ? future.slice(0, -1) : [],
          },
    );
    if (inverse.add) suspended.current.set(inverse.add.ref, inverse.add.page);
    for (const ref of revived) suspended.current.delete(ref);
    if (step.add) suspended.current.delete(step.add.ref);
    // An undone creation with no other references can be recovered directly
    // from its own redo step. Drop these snapshots when history moves on.
    if (suspended.current.size) {
      const reachable = new Set<string>();
      function collect(p: Page) {
        for (const a of p.board.assets ?? []) {
          const source = suspended.current.get(a.ref);
          if (!source || reachable.has(a.ref)) continue;
          reachable.add(a.ref);
          collect(source);
        }
      }
      for (const h of histories.current.values()) {
        for (const entry of [...h.past, ...h.future]) {
          collect(entry.page);
          if (entry.add) collect(entry.add.page);
        }
      }
      for (const ref of suspended.current.keys())
        if (!reachable.has(ref)) suspended.current.delete(ref);
    }
    setPages(tree);
    return true;
  }
  function change(next: Page, child?: Change["child"]) {
    return apply({ page: next, add: child }, "edit");
  }
  const origins = useRef<string[]>([]);
  function travel(next: string[], cardId?: string) {
    const entering = next.length > path.length;
    const dest = next.at(-1)!;
    const ref = entering ? dest : path[next.length];
    const origin = document.documentElement;
    const id = entering ? cardId : origins.current[next.length - 1];
    if (entering) origins.current.push(id ?? "");
    else origins.current.length = next.length - 1;
    const card = () => {
      const source = `[data-ref="${CSS.escape(ref)}"]`;
      return (
        (id &&
          document.querySelector<HTMLElement>(
            `[data-id="${CSS.escape(id)}"]${source}`,
          )) ||
        document.querySelector<HTMLElement>(source)
      );
    };
    function update() {
      flushSync(() => setPath(next));
      const surface = document.querySelector<HTMLElement>(".surface");
      (entering ? surface : (card() ?? surface))?.focus({
        preventScroll: true,
      });
    }
    if (
      !document.startViewTransition ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      update();
      return;
    }
    function anchor() {
      const box = card()?.getBoundingClientRect(),
        surface = document
          .querySelector(".board-scene")
          ?.getBoundingClientRect();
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
    navigation.current?.skipTransition();
    if (entering) anchor();
    origin.dataset.travel = entering ? "in" : "out";
    const transition = document.startViewTransition(() => {
      update();
      if (!entering) anchor();
    });
    navigation.current = transition;
    void transition.finished.finally(() => {
      if (navigation.current !== transition) return;
      navigation.current = null;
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
    updateDetails: (details: Details) => apply({ page, details }, "edit"),
    addVersions: (updated: Page) => {
      const parent = path.at(-2);
      return !!parent && apply({ page: updated }, "edit", parent);
    },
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
    enter: (ref: string, cardId?: string) => {
      if (pages[ref] && !path.includes(ref)) travel([...path, ref], cardId);
    },
    back: (index = path.length - 2) => {
      if (index >= 0 && index < path.length - 1)
        travel(path.slice(0, index + 1));
    },
  };
}
