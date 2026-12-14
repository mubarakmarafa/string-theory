import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import "./pointer.css";

// Keep the rounded tip of the original 24 px arrow on the click point.
const tip = 3.37195;
// The filled arrow's visual centre is 8 px down and right of that tip.
export const arrowCenterOffset = 8;
const arrow =
  "M5.9772 2.76754C3.98919 2.08778 2.08777 3.98917 2.76754 5.97719L7.68519 20.3592C8.43653 22.5565 11.5045 22.663 12.4064 20.523L14.7382 14.9899C14.786 14.8764 14.8764 14.786 14.9899 14.7382L20.523 12.4064C22.663 11.5045 22.5565 8.43653 20.3592 7.68519L5.9772 2.76754Z";

const controls =
  "button:not([data-id]), input, select, textarea, a, [contenteditable], [data-handle], .popover, [role=slider]";
const references =
  ".library[data-planning] .library-item, .history[data-planning] [data-history-entry], .dock.plan .turn-pick";

type Props = {
  pointing: boolean;
  planning: boolean;
  paused: boolean;
  system: boolean;
  children: ReactNode;
};

export function CanvasPointer({
  pointing,
  planning,
  paused,
  system,
  children,
}: Props) {
  const [overReference, onReference] = useState(false);
  // Put the arrow in the strand's blend group while it leads the line
  // or visits a drawer. At a crossing the picture is inverted only once.
  const inverted = pointing || (planning && overReference);
  const ref = useRef<SVGSVGElement>(null);
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const draggingControl = useRef(false);
  useLayoutEffect(() => {
    const pointer = ref.current;
    if (!pointer) {
      mouse.current = null;
      return;
    }
    const events = new AbortController();
    const { signal } = events;
    let lastHit: Element | null = null;
    const hide = () => {
      lastHit = null;
      onReference(false);
      mouse.current = null;
      pointer.removeAttribute("data-present");
    };
    const place = (hit: Element | null, x: number, y: number) => {
      if (!hit) return hide();
      mouse.current = { x, y };
      // The surface hides the native arrow, but a descendant can still
      // request a grab, resize or text cursor. Check what won the cascade
      // on entry, never on every sample of an uninterrupted move.
      if (hit !== lastHit) {
        lastHit = hit;
        const reference = hit.closest(references);
        onReference(!!reference);
        const eligible =
          reference ||
          (hit.closest(".surface,.paper.plan") && !hit.closest(controls));
        pointer.toggleAttribute("data-present", !!eligible);
        if (eligible && getComputedStyle(hit).cursor !== "none")
          pointer.removeAttribute("data-present");
      }
      if (!pointer.hasAttribute("data-present")) return;
      pointer.style.transform = `translate3d(${x - tip}px,${y - tip}px,0)`;
    };
    const follow = (e: PointerEvent) => {
      const target = e.target;
      if (
        e.pointerType !== "mouse" ||
        !(target instanceof Element) ||
        !document.hasFocus()
      )
        return hide();
      // A captured control keeps the hand until release, even if the drag
      // crosses a card. The toolbar can still hand the string to the board.
      const captured = target.hasPointerCapture(e.pointerId);
      if (!e.buttons || e.type === "pointerdown")
        draggingControl.current = false;
      if (captured && draggingControl.current) return hide();
      const hit = captured
        ? document.elementFromPoint(e.clientX, e.clientY)
        : target;
      if (e.type !== "pointermove") lastHit = null;
      place(hit, e.clientX, e.clientY);
      if (
        e.type === "pointerdown" &&
        hit?.closest(".surface") &&
        !pointer.hasAttribute("data-present")
      ) {
        draggingControl.current = true;
        mouse.current = null;
      }
    };
    // The control under a stationary mouse can change on a mode switch.
    if (mouse.current) {
      const { x, y } = mouse.current;
      place(document.elementFromPoint(x, y), x, y);
    }
    const options = { capture: true, passive: true, signal };
    window.addEventListener("pointerover", follow, options);
    window.addEventListener("pointerdown", follow, options);
    window.addEventListener("pointerup", follow, options);
    window.addEventListener("pointermove", follow, options);
    window.addEventListener("pointercancel", hide, options);
    window.addEventListener("blur", hide, { signal });
    document.documentElement.addEventListener("pointerleave", hide, { signal });
    document.addEventListener("visibilitychange", hide, { signal });
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Tab") hide();
      },
      options,
    );
    return () => events.abort();
  }, [inverted, system, planning, paused]);
  const pointer = !system && (
    <svg
      aria-hidden
      ref={ref}
      className="canvas-pointer"
      viewBox="0 0 24 24"
      data-paused={paused || undefined}
      visibility="hidden"
      fill={inverted ? "white" : "black"}
    >
      <path d={arrow} />
    </svg>
  );
  return (
    <>
      <div className="strand-ink" aria-hidden>
        {children}
        {inverted && pointer}
      </div>
      {!inverted && pointer}
    </>
  );
}
