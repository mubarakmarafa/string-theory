import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointer,
  type MouseEvent as ReactMouse,
} from "react";
import { align, type Guide, type Rect } from "./align";
import { resultView } from "./resultView";
import type { Point, SectionKind } from "./model";
import "./canvas.css";

// World coordinates share one origin across loose cards and section slots.
export type Layout = Record<string, Point & { z: number }>;
export type Camera = Point & { zoom: number };
type Card = Rect & { id: string };
type Options = {
  layout: Layout;
  result?: { key: string; targets: Rect[]; positioned?: boolean };
  commit: (drag: Drag, release: Point) => void;
  moveSection?: (kind: SectionKind, delta: Point) => void;
  page?: string;
  sidebar: boolean;
  enabled: boolean;
  marking: () => boolean;
  cursor: { readonly current: Point | null };
  select: (id: string) => void;
  onSpaceTap?: () => void;
};
type Drag = {
  kind: "move";
  layout: Layout;
  guides: Guide[];
  at: Point;
  ids: string[];
  grip: Point;
};
type Preview =
  | { kind: "pan" }
  | Drag
  | { kind: "section"; section: SectionKind; delta: Point }
  | { kind: "marquee"; box: Rect };
type Gesture = {
  pointer: number;
  start: Point;
  view: Camera;
  previous: string[];
  additive: boolean;
  active: boolean;
} & (
  | { kind: "pan" }
  | { kind: "section"; section: SectionKind }
  | { kind: "marquee"; faces: [string, DOMRect][] }
  | {
      kind: "move";
      id: string;
      origin: Point;
      moving: Card[];
      others: Card[];
      bounds: Rect;
      last?: Drag;
    }
);

const home: Camera = { x: 0, y: 0, zoom: 1 };
const here = (e: ReactPointer) => ({ x: e.clientX, y: e.clientY });
const scale = (n: number) => Math.min(4, Math.max(0.15, n));
function zoomAround(view: Camera, anchor: Point, factor: number) {
  const zoom = scale(view.zoom * factor);
  const ratio = zoom / view.zoom;
  return {
    x: anchor.x + (view.x - anchor.x) * ratio,
    y: anchor.y + (view.y - anchor.y) * ratio,
    zoom,
  };
}
function bounds(cards: Rect[]): Rect {
  const x = Math.min(...cards.map((c) => c.x));
  const y = Math.min(...cards.map((c) => c.y));
  return {
    x,
    y,
    width: Math.max(...cards.map((c) => c.x + c.width)) - x,
    height: Math.max(...cards.map((c) => c.y + c.height)) - y,
  };
}
function touches(a: Rect, b: Rect) {
  return (
    a.x <= b.x + b.width &&
    b.x <= a.x + a.width &&
    a.y <= b.y + b.height &&
    b.y <= a.y + a.height
  );
}

// Both the free board and a spoken plan measure the box in viewport pixels.
export function marqueeBox(start: Point, end: Point): Rect {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

export function marqueeSelection(
  box: Rect,
  faces: Iterable<[string, Rect]>,
  previous: readonly string[] = [],
) {
  const hits = Array.from(faces)
    .filter(([, face]) => touches(box, face))
    .sort(
      ([a, one], [b, two]) =>
        one.y - two.y || one.x - two.x || a.localeCompare(b),
    )
    .map(([id]) => id);
  return [...new Set([...previous, ...hits])];
}

// Read layout at the start of a gesture only. Captions travel with their shot.
function measure(pane: HTMLElement, camera: Camera, framing = false) {
  const screen = pane.getBoundingClientRect();
  function world(el: Element) {
    const b = el.getBoundingClientRect();
    return {
      x: (b.x - screen.x - camera.x) / camera.zoom,
      y: (b.y - screen.y - camera.y) / camera.zoom,
      width: b.width / camera.zoom,
      height: b.height / camera.zoom,
    };
  }
  const cards = Array.from(
    pane.querySelectorAll<HTMLElement>("[data-card]"),
    (el) => {
      const id = el.dataset.card!;
      // The very first frame of a fold can still show the old footprint.
      // Frame the destination, but let a drag grab the visible pixels.
      if (framing && el.classList.contains("tile")) {
        const { left, top, width, height, transform } = el.style;
        if (width && height && (transform || (left && top))) {
          const offset = transform && new DOMMatrixReadOnly(transform);
          return {
            id,
            x: offset ? offset.m41 : parseFloat(left),
            y: offset ? offset.m42 : parseFloat(top),
            width: parseFloat(width),
            height: parseFloat(height),
          };
        }
      }
      return { id, ...world(el) };
    },
  );
  const sections = Array.from(
    pane.querySelectorAll("[data-section], .board-brief, [data-track-detail]"),
    world,
  );
  return { cards, screen, sections };
}

export function useCanvas({
  layout,
  result,
  commit,
  enabled,
  marking,
  cursor,
  select,
  onSpaceTap,
  moveSection,
  page,
  sidebar,
}: Options) {
  const surface = useRef<HTMLElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const [center, setCenter] = useState({ x: 0, y: 0 });
  const [view, setView] = useState(home);
  const [picked, setPicked] = useState<string[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [hand, setHand] = useState(false);
  const gesture = useRef<Gesture | null>(null);
  const space = useRef<"held" | "pan" | null>(null);
  const blockClick = useRef(false);
  const views = useRef(
    new Map<string, { view: Camera; center: Point; manual: boolean }>(),
  );
  const prior = useRef(page);
  const manual = useRef(false);
  const glideFrame = useRef(0);
  const following = useRef(false);
  const lastResult = useRef<{ key: string; center: Point; moved?: boolean }>(
    undefined,
  );
  const drawer = useRef(sidebar);
  const beforeDrawer = useRef<Camera | null>(null);
  const tap = useEffectEvent(() => onSpaceTap?.());

  // World (0, 0) is the centre of the original board. Camera translation is
  // measured from the surface corner for the field and from the centre for CSS.
  const camera = {
    x: center.x + view.x,
    y: center.y + view.y,
    zoom: view.zoom,
  };
  // The zero-sized board sits at the world origin. Read it alongside its
  // cards. A drawer may have moved it before ResizeObserver runs, or the
  // hand may have zoomed while a previous turn was transcribing.
  function projection(): Camera {
    const board =
      surface.current!.querySelector<HTMLElement>(".workspace-board")!;
    const { x, y } = board.getBoundingClientRect();
    return { x, y, zoom: Number(board.style.getPropertyValue("--board-zoom")) };
  }
  function stopGlide() {
    cancelAnimationFrame(glideFrame.current);
    following.current = false;
  }
  // A new mark holds one set of screen coordinates. If it follows an
  // undo or a fold immediately, finish just the moving hit areas first.
  function settleTargets() {
    stopGlide();
    const board = surface.current?.querySelector(".workspace-board");
    for (const motion of board?.getAnimations({ subtree: true }) ?? []) {
      if (
        motion.id === "change-side" ||
        (motion instanceof CSSTransition &&
          /^(left|top|transform|translate|width|height|padding-.+|margin-.+)$/.test(
            motion.transitionProperty,
          ))
      )
        motion.finish();
    }
  }
  function steer(byHand = true) {
    stopGlide();
    if (byHand && lastResult.current) lastResult.current.moved = true;
    manual.current = true;
    beforeDrawer.current = null;
  }
  function zoomBy(factor: number, anchor: Point = { x: 0, y: 0 }) {
    steer();
    setView((v) => zoomAround(v, anchor, factor));
  }
  function fit() {
    if (lastResult.current) lastResult.current.moved = true;
    fitBoard(setView);
  }
  function fitBoard(apply: (goal: Camera) => void) {
    const pane = surface.current;
    if (!pane) return;
    stopGlide();
    manual.current = false;
    beforeDrawer.current = null;
    const { screen, cards, sections } = measure(pane, camera, true);
    if (!cards.length && !sections.length) {
      apply(home);
      return;
    }
    const all = bounds([...sections, ...cards]);
    const height = Math.max(180, screen.height - 164);
    const zoom = Math.min(
      1,
      (screen.width - 100) / all.width,
      height / all.height,
    );
    const z = scale(zoom);
    apply({
      x: -(all.x + all.width / 2) * z,
      y: -(all.y + all.height / 2) * z,
      zoom: z,
    });
  }
  // A drawer or a fold can reveal just the selection. After a hand move
  // in Fit view, include the neighbours that gave way and leave room
  // above the tools. Pan by the minimum distance and only zoom if needed.
  function revealSelection(
    ids: string[] | null = picked,
    apply: (goal: Camera) => void = setView,
  ) {
    const pane = surface.current;
    if (!pane || (ids && !ids.length)) return;
    const { cards } = measure(pane, camera, true);
    const selected = ids
      ? cards.filter((card) => ids.includes(card.id))
      : cards;
    if (!selected.length) return;
    const box = bounds(selected);
    const x = center.x - 28;
    // The usable centre already excludes the height of the toolbar.
    const y = center.y - (ids ? 28 : 12);
    const zoom = scale(
      Math.min(view.zoom, (2 * x) / box.width, (2 * y) / box.height),
    );
    const shift = (
      offset: number,
      edge: number,
      origin: number,
      length: number,
    ) =>
      Math.min(
        edge - (origin + length) * zoom,
        Math.max(-edge - origin * zoom, (offset * zoom) / view.zoom),
      );
    apply({
      x: shift(view.x, x, box.x, box.width),
      y: shift(view.y, y, box.y, box.height),
      zoom,
    });
  }
  function keepInView() {
    if (
      manual.current ||
      gesture.current ||
      surface.current?.inert ||
      surface.current?.querySelector(".inline-card")
    )
      return;
    revealSelection(null, (goal) => glideTo(goal, 240));
  }
  function glideTo(goal: Camera, duration: number, follow = false) {
    stopGlide();
    if (view.x === goal.x && view.y === goal.y && view.zoom === goal.zoom)
      return;
    following.current = follow;
    function arrive() {
      setView(goal);
      // A card passing under a still hand isn't a spoken reference.
      if (follow)
        glideFrame.current = requestAnimationFrame(() => {
          following.current = false;
        });
    }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return arrive();
    const start = performance.now();
    function glide(now: number) {
      const t = Math.max(0, (now - start) / duration);
      if (t >= 1) return arrive();
      const ease = t * t * (3 - 2 * t);
      setView({
        x: view.x + (goal.x - view.x) * ease,
        y: view.y + (goal.y - view.y) * ease,
        zoom: view.zoom + (goal.zoom - view.zoom) * ease,
      });
      glideFrame.current = requestAnimationFrame(glide);
    }
    glideFrame.current = requestAnimationFrame(glide);
  }
  function frameFilm(id: string) {
    const follow = (goal: Camera) => glideTo(goal, 270);
    if (manual.current) revealSelection([id], follow);
    else fitBoard(follow);
  }
  const fitFromKeyboard = useEffectEvent(fit);
  const viewport = () => surface.current!.getBoundingClientRect();
  function toWorld(p: Point) {
    const box = viewport();
    return {
      x: (p.x - box.x - camera.x) / camera.zoom,
      y: (p.y - box.y - camera.y) / camera.zoom,
    };
  }
  function cancel() {
    const g = gesture.current;
    if (g) {
      blockClick.current = true;
      setPicked(g.previous);
      if (g.kind === "pan") setView(g.view);
      gesture.current = null;
      setPreview(null);
    }
    setHand(false);
    space.current = null;
  }

  useLayoutEffect(() => {
    const pane = surface.current!;
    function resize() {
      const padding = parseFloat(getComputedStyle(pane).paddingBottom);
      setCenter({
        x: pane.clientWidth / 2,
        y: (pane.clientHeight - padding) / 2,
      });
      if (gesture.current) cancel();
    }
    // Fit before the drawer transition captures its destination.
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(pane);
    return () => observer.disconnect();
  }, [sidebar]);

  useLayoutEffect(() => {
    if (!page || !center.x) return;
    const old = prior.current;
    const toggled = drawer.current !== sidebar;
    drawer.current = sidebar;
    if (old && page !== old) {
      views.current.set(old, {
        view: beforeDrawer.current ?? view,
        center,
        manual: manual.current,
      });
      beforeDrawer.current = null;
      prior.current = page;
      cancel();
      setPicked([]);
      const stored = views.current.get(page);
      // Opening the library on a child board can narrow its parent.
      // Restore the exact view only when it still has the same space.
      if (
        stored &&
        (stored.manual ||
          (stored.center.x === center.x && stored.center.y === center.y))
      ) {
        manual.current = stored.manual;
        setView(stored.view);
        return;
      }
    } else if (manual.current) {
      if (toggled && sidebar) beforeDrawer.current = view;
      if (toggled && !sidebar) {
        if (beforeDrawer.current) setView(beforeDrawer.current);
        beforeDrawer.current = null;
      } else revealSelection();
      return;
    }
    fitBoard(setView);
  }, [page, center.x, center.y]);

  const busy = useEffectEvent(() => !!gesture.current || marking());
  const revealResult = useEffectEvent(() => {
    const pane = surface.current;
    if (!pane || !result?.targets.length || busy()) return;
    const main = pane.closest("main")!;
    const summary =
      main.querySelector(".brief-reply") ??
      main.querySelector(".dock .shelf-body");
    if (!summary) return;
    const goal = resultView(
      view,
      center,
      bounds(result.targets),
      pane.getBoundingClientRect(),
      summary.getBoundingClientRect(),
      main
        .querySelector(".handwriting-pad:not([data-closing])")
        ?.getBoundingClientRect(),
      result.positioned,
    );
    if (goal === view) return;
    steer(false);
    glideTo(goal, 380, true);
  });
  // A drawer can push the writing pad over the result. Recheck the room
  // then, unless the user has taken over the camera since the edit.
  useLayoutEffect(() => {
    if (!result?.targets.length || !center.x) return;
    const last = lastResult.current;
    if (last?.key === result.key && (last.moved || last.center === center))
      return;
    lastResult.current = { key: result.key, center };
    stopGlide();
    const frame = requestAnimationFrame(revealResult);
    glideFrame.current = frame;
    return () => {
      cancelAnimationFrame(frame);
      if (following.current) stopGlide();
    };
  }, [page, center.x, center.y, result?.key]);

  // The paper owns drawing while the surface is inert. Whichever layer
  // is on top, the hand should steer exactly the same camera.
  useLayoutEffect(() => {
    const pane = surface.current!;
    const input = enabled ? pane : (paper.current ?? pane);
    const anchor = (p: { clientX: number; clientY: number }) => {
      const { left, top } = pane.getBoundingClientRect();
      return { x: p.clientX - left - center.x, y: p.clientY - top - center.y };
    };
    let pinch: { at: Point; scale: number } | undefined;
    function wheel(e: WheelEvent) {
      const target = e.target as Element;
      if (target.closest(".popover")) return;
      if (target.closest(".inline-card") && !e.ctrlKey && !e.metaKey) {
        // Scroll a long set of controls locally. Elsewhere on the card the
        // same two fingers pan the board, and pinch always zooms the board.
        for (
          let el: Element | null = target;
          el && el !== pane;
          el = el.parentElement
        ) {
          if (
            (e.deltaY &&
              el.scrollHeight > el.clientHeight + 1 &&
              /auto|scroll/.test(getComputedStyle(el).overflowY)) ||
            (e.deltaX &&
              el.scrollWidth > el.clientWidth + 1 &&
              /auto|scroll/.test(getComputedStyle(el).overflowX))
          )
            return;
        }
      }
      e.preventDefault();
      if (pinch || busy()) return;
      if (e.ctrlKey || e.metaKey) {
        const notched = e.deltaMode !== 0 || Math.abs(e.deltaY) >= 50;
        const gain = e.deltaMode === 1 ? 0.12 : notched ? 0.0015 : 0.015;
        const factor = Math.exp(
          Math.min(0.35, Math.max(-0.35, -e.deltaY * gain)),
        );
        zoomBy(factor, anchor(e));
      } else {
        steer();
        const sideways = e.shiftKey && !e.deltaX;
        const unit =
          e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? pane.clientHeight : 1;
        const x = (sideways ? e.deltaY : e.deltaX) * unit,
          y = sideways ? 0 : e.deltaY * unit;
        setView((v) => ({ ...v, x: v.x - x, y: v.y - y }));
      }
    }
    // Safari can report a cumulative pinch scale instead of Ctrl-wheel.
    // Use one anchor for that gesture and ignore any companion wheel events.
    function gestureZoom(e: Event) {
      const target = e.target as Element;
      if (target.closest(".popover")) return;
      e.preventDefault();
      if (busy()) {
        pinch = undefined;
        return;
      }
      const event = e as MouseEvent & { scale: number };
      if (e.type === "gesturestart") {
        const p = cursor.current;
        const at =
          event.clientX || event.clientY
            ? anchor(event)
            : p
              ? anchor({ clientX: p.x, clientY: p.y })
              : { x: 0, y: 0 };
        pinch = { at, scale: 1 };
      }
      if (!pinch || !Number.isFinite(event.scale) || event.scale <= 0) return;
      if (event.scale !== pinch.scale)
        zoomBy(event.scale / pinch.scale, pinch.at);
      pinch.scale = event.scale;
    }
    const events = new AbortController();
    const options = { passive: false, signal: events.signal };
    input.addEventListener("wheel", wheel, options);
    for (const name of ["gesturestart", "gesturechange"])
      input.addEventListener(name, gestureZoom, options);
    // A gesture can end over a drawer or outside the window.
    function release(e: Event) {
      if (pinch && e.cancelable) e.preventDefault();
      pinch = undefined;
    }
    window.addEventListener("gestureend", release, {
      ...options,
      capture: true,
    });
    window.addEventListener("blur", release, options);
    return () => events.abort();
  }, [enabled, center, cursor]);

  useEffect(() => {
    if (!enabled) {
      cancel();
      setPicked([]);
      return;
    }
    const pane = surface.current!;
    // Shift and Space can turn on :focus-visible long after a pointer click.
    // Remember how focus arrived until it actually moves to another control.
    let keyboardButton: Element | null = null;
    let tabbing = false;
    const pointerMoved = () => pane.removeAttribute("data-strip-keys");
    function focus(e: FocusEvent) {
      if (e.target instanceof HTMLElement && e.target.matches("[data-id]"))
        e.target.toggleAttribute(
          "data-pointer-focus",
          !e.target.matches(":focus-visible"),
        );
      keyboardButton =
        e.target instanceof Element
          ? e.target.closest("button:not(.shot):focus-visible")
          : null;
      // A parked pointer and keyboard focus can be on different shots.
      // Give the name to the last input without moving focus or selection.
      const strip = !!keyboardButton?.matches(
        ".ct-clip:not([data-pointer-focus])",
      );
      pane.toggleAttribute("data-strip-keys", strip);
      if (strip)
        pane.addEventListener("pointermove", pointerMoved, { once: true });
      // The clipped sheet doesn't scroll. Follow the keyboard through the
      // board without letting pointer clicks or dialog restoration pan it.
      if (
        !tabbing ||
        !(e.target instanceof Element) ||
        !pane.contains(e.target)
      )
        return;
      const box = e.target.getBoundingClientRect();
      const screen = pane.getBoundingClientRect();
      const tools = document.querySelector(".zoom")?.getBoundingClientRect();
      const bottom = Math.min(
        screen.bottom - 98,
        (tools?.top ?? screen.bottom) - 16,
      );
      const dx = Math.max(
        screen.left + 24 - box.left,
        Math.min(0, screen.right - 24 - box.right),
      );
      const dy = Math.max(
        screen.top + 24 - box.top,
        Math.min(0, bottom - box.bottom),
      );
      if (dx || dy) {
        steer();
        setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
      }
    }
    function down(e: KeyboardEvent) {
      tabbing = e.key === "Tab";
      if (
        e.defaultPrevented ||
        e.isComposing ||
        document.querySelector("dialog:modal")
      )
        return;
      if (e.key === "Escape") {
        const active = gesture.current || space.current !== null;
        cancel();
        if (!active && !e.repeat) {
          if (document.activeElement?.matches("[data-id]"))
            pane.focus({ preventScroll: true });
          setPicked([]);
        }
        return;
      }
      const target = e.target instanceof Element ? e.target : null;
      if (
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.repeat ||
        (target?.closest("textarea,input,select,[contenteditable],.popover") &&
          !target.closest('.inline-card input[type="range"]'))
      )
        return;
      if (e.key === " ") {
        if (
          keyboardButton &&
          keyboardButton === target &&
          !target?.hasAttribute("data-id") &&
          !target?.closest(".inline-card")
        )
          return;
        if (space.current !== null || gesture.current) return;
        e.preventDefault();
        space.current = "held";
        setHand(true);
      } else if (e.key.toLowerCase() === "f" && !gesture.current)
        fitFromKeyboard();
    }
    function up(e: KeyboardEvent) {
      if (e.key === "Tab") tabbing = false;
      if (e.key !== " " || space.current === null) return;
      if (
        space.current === "held" &&
        !gesture.current &&
        !document.querySelector("dialog:modal")
      )
        tap();
      space.current = null;
      setHand(false);
    }
    window.addEventListener("focusin", focus);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", cancel);
    return () => {
      pointerMoved();
      pane.removeEventListener("pointermove", pointerMoved);
      window.removeEventListener("focusin", focus);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", cancel);
    };
  }, [enabled, center]);

  function begin(e: ReactPointer<HTMLElement>) {
    if (!enabled || gesture.current || (e.button !== 0 && e.button !== 1))
      return;
    stopGlide();
    blockClick.current = false;
    const target = e.target as Element;
    if (target.closest(".popover, .media-preview, .preview-open")) return;
    const pan = e.button === 1 || space.current !== null;
    if (!pan && target.closest(".composition-tracks")) return;
    if (
      !pan &&
      target.closest(".inline-card") &&
      (!target.closest(
        ".inline-card[data-card] :is(.inspector-head, .note-detail > div)",
      ) ||
        target.closest("input, button, select, textarea"))
    )
      return;
    // Clicking a card already reached with Tab won't fire another focusin.
    const face = target.closest("[data-id]");
    if (!pan && face && face === document.activeElement)
      face.setAttribute("data-pointer-focus", "");
    const id = target.closest<HTMLElement>("[data-card]")?.dataset.card;
    const section = target.closest<HTMLElement>("[data-handle]")?.dataset
      .handle as SectionKind | undefined;
    if (
      !pan &&
      !(id && e.shiftKey) &&
      target.closest("button:not(.shot),input,select,textarea,a")
    )
      return;
    if (pan) {
      e.preventDefault();
      if (space.current !== null) space.current = "pan";
    }
    const start = {
      pointer: e.pointerId,
      start: here(e),
      view,
      previous: picked,
      additive: e.shiftKey,
      active: false,
    };
    if (pan) {
      gesture.current = { ...start, kind: "pan" };
    } else if (section && moveSection) {
      gesture.current = { ...start, kind: "section", section };
    } else if (!id) {
      // Cache only the faces. A box grazing a caption doesn't select its shot.
      const faces: [string, DOMRect][] = [];
      for (const el of e.currentTarget.querySelectorAll<HTMLElement>(
        "[data-id]",
      ))
        faces.push([el.dataset.id!, el.getBoundingClientRect()]);
      gesture.current = { ...start, kind: "marquee", faces };
    } else {
      const { cards } = measure(e.currentTarget, camera);
      const ids = picked.includes(id) ? picked : [id];
      const moving = cards
        .filter((c) => ids.includes(c.id))
        .sort((a, b) => (layout[a.id]?.z ?? 0) - (layout[b.id]?.z ?? 0));
      gesture.current = {
        ...start,
        kind: "move",
        id,
        origin: toWorld(here(e)),
        moving,
        others: cards.filter((c) => !ids.includes(c.id)),
        bounds: bounds(moving),
      };
    }
    target.setPointerCapture(e.pointerId);
  }
  function move(e: ReactPointer<HTMLElement>) {
    const g = gesture.current;
    if (!g || e.pointerId !== g.pointer) return;
    let dx = e.clientX - g.start.x,
      dy = e.clientY - g.start.y;
    if (!g.active) {
      if (Math.hypot(dx, dy) < 4) return;
      g.active = true;
      select("");
      // Keep the order of selection, even though moving cards stack by depth.
      if (g.kind === "move" && !g.previous.includes(g.id)) setPicked([g.id]);
    }
    if (g.kind === "pan") {
      steer();
      setView({ ...g.view, x: g.view.x + dx, y: g.view.y + dy });
      setPreview({ kind: "pan" });
      return;
    }
    if (g.kind === "section") {
      setPreview({
        kind: "section",
        section: g.section,
        delta: { x: dx / view.zoom, y: dy / view.zoom },
      });
      return;
    }
    if (g.kind === "marquee") {
      const box = marqueeBox(g.start, here(e));
      setPicked(
        marqueeSelection(
          box,
          g.faces,
          g.additive || e.shiftKey ? g.previous : [],
        ),
      );
      const pane = viewport();
      setPreview({
        kind: "marquee",
        box: { ...box, x: box.x - pane.left, y: box.y - pane.top },
      });
      return;
    }
    dx /= view.zoom;
    dy /= view.zoom;
    const lock = e.shiftKey
      ? Math.abs(dx) > Math.abs(dy)
        ? "y"
        : "x"
      : undefined;
    if (lock === "x") dx = 0;
    if (lock === "y") dy = 0;
    const snap =
      e.metaKey || e.ctrlKey
        ? { dx: 0, dy: 0, guides: [] }
        : align(
            { ...g.bounds, x: g.bounds.x + dx, y: g.bounds.y + dy },
            g.others,
            view.zoom,
            lock,
          );
    const next = { ...layout };
    let z = Math.max(0, ...Object.values(layout).map((item) => item.z));
    for (const { id } of g.moving) {
      next[id] = {
        x: (layout[id]?.x ?? 0) + dx + snap.dx,
        y: (layout[id]?.y ?? 0) + dy + snap.dy,
        z: ++z,
      };
    }
    // Describe the press in the moving group's coordinates. The lifted
    // preview can shrink about this point without changing hit testing.
    g.last = {
      kind: "move",
      layout: next,
      guides: snap.guides,
      at: toWorld(here(e)),
      grip: { x: g.origin.x + dx + snap.dx, y: g.origin.y + dy + snap.dy },
      ids: g.last?.ids ?? g.moving.map((c) => c.id),
    };
    setPreview(g.last);
    return g.last;
  }
  function togglePick(id: string) {
    select("");
    setPicked((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  }
  function finish(e: ReactPointer<HTMLElement>) {
    const g = gesture.current;
    if (!g || e.pointerId !== g.pointer) return;
    // A release can carry a stale position or different modifier keys.
    // Save the last drag sample, including its guides, even if React
    // hasn't painted it yet. A quick flick can arrive without a move.
    const next = g.kind === "move" && g.last ? g.last : move(e);
    gesture.current = null;
    setPreview(null);
    blockClick.current = g.active || g.kind === "pan" || g.additive;
    if (next) commit(next, toWorld(here(e)));
    if (g.active && g.kind === "section")
      moveSection?.(g.section, {
        x: (e.clientX - g.start.x) / view.zoom,
        y: (e.clientY - g.start.y) / view.zoom,
      });
    if (!g.active && g.kind !== "pan") {
      const id = g.kind === "move" ? g.id : undefined;
      if (g.additive && id) togglePick(id);
      else setPicked(id ? [id] : []);
    }
  }
  const surfaceProps = {
    ref: surface,
    "data-gesture": preview?.kind ?? (hand ? "hand" : undefined),
    onPointerDownCapture: begin,
    onPointerMove: move,
    onPointerUp: finish,
    onPointerCancel: cancel,
    onLostPointerCapture: () => {
      if (gesture.current) cancel();
    },
    onClickCapture: (e: ReactMouse) => {
      if (blockClick.current && e.detail) {
        blockClick.current = false;
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
  const overlay =
    preview?.kind === "marquee" ? (
      <svg aria-hidden className="canvas-overlay">
        <rect className="selection-box" rx="7" {...preview.box} />
      </svg>
    ) : (
      preview?.kind === "move" &&
      preview.guides.length > 0 && (
        <svg aria-hidden className="canvas-overlay">
          <g
            transform={`translate(${camera.x} ${camera.y}) scale(${camera.zoom})`}
          >
            {preview.guides.map((line, i) => (
              <line key={i} {...line} vectorEffect="non-scaling-stroke" />
            ))}
          </g>
        </svg>
      )
    );
  const boardProps = {
    canvas: {
      view,
      layout: preview?.kind === "move" ? preview.layout : layout,
      // A reply can restore its subject while the receipt still owns input.
      picked,
      pick: (id: string) => setPicked([id]),
      dragging: preview?.kind === "move",
      lift: preview?.kind === "move" ? preview : undefined,
    },
  };
  return {
    surfaceProps,
    paper,
    camera,
    projection,
    following,
    stopGlide,
    zoomBy,
    fit,
    viewport,
    frameAdded: () => (manual.current && sidebar ? revealSelection() : fit()),
    toWorld,
    moving: preview?.kind === "move" ? preview : undefined,
    section: preview?.kind === "section" ? preview : undefined,
    toClient: (p: Point) => {
      const r = viewport();
      return {
        x: r.left + camera.x + p.x * camera.zoom,
        y: r.top + camera.y + p.y * camera.zoom,
      };
    },
    frameSelection: () => (manual.current ? revealSelection() : fit()),
    frameFilm,
    keepInView,
    settleTargets,
    boardProps,
    picked: boardProps.canvas.picked,
    overlay,
    busy: !!preview || hand,
    togglePick,
    restoreSelection: (members: string[]) => setPicked([...new Set(members)]),
    clearSelection: () => setPicked([]),
  };
}

export type BoardCanvas = ReturnType<typeof useCanvas>["boardProps"]["canvas"];
