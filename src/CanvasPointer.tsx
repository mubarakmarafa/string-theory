import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { motion, useSpring, useTransform } from "motion/react";
import "./pointer.css";

// Both silhouettes fit the original 24 px artwork. Translate the arrow by
// its rounded tip (3.37195, 3.37195) and the circle by its centre (12, 12).
// Straight edges become collinear cubics. Splitting the four circular arcs
// into 1, 2, 3 and 2 cubics gives the notch somewhere to unfold.
const arrow = `M2.605247 -0.604407
  C0.617237 -1.284167 -1.284183 0.617223 -0.604413 2.605243
  C1.034804 7.399246 2.674021 12.193249 4.313238 16.987253
  C5.064577 19.184552 8.132548 19.291052 9.034447 17.151052
  C9.811714 15.306686 10.588981 13.462319 11.366248 11.617953
  C11.414047 11.504453 11.504448 11.414053 11.617947 11.366253
  C13.462314 10.588986 15.306681 9.811719 17.151048 9.034453
  C19.291048 8.132553 19.184548 5.064583 16.987248 4.313243
  C12.193248 2.674026 7.399248 1.034809 2.605247 -0.604407 Z`;
const circle = `M0 -10
  C-5.52285 -10 -10 -5.52285 -10 0
  C-10 2.7614 -8.880712 5.2614 -7.071069 7.07105
  C-5.261425 8.8807 -2.761425 10 0 10
  C1.840933 10 3.565689 9.502533 5.04717 8.634696
  C6.528652 7.766859 7.766859 6.528652 8.634696 5.04717
  C9.502533 3.565689 10 1.840933 10 0
  C10 -2.761425 8.8807 -5.261425 7.07105 -7.071069
  C5.2614 -8.880712 2.7614 -10 0 -10 Z`;

const controls =
  "button:not([data-id]), input, select, textarea, a, [contenteditable], [data-handle], .popover, [role=slider]";
const references =
  ".library[data-planning] .library-item, .history[data-planning] [data-history-entry]";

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
  // A held selection uses the arrow on paper. When the strand visits a
  // reference, the inverted point stays visible against the dark drawer.
  const dot = pointing || (planning && overReference);
  const ref = useRef<SVGSVGElement>(null);
  const inverseRef = useRef<SVGSVGElement>(null);
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const draggingControl = useRef(false);
  const pathId = useId();
  const waitingForCanvas = useRef(false);
  const shape = useSpring(dot ? 1 : 0, {
    // Critically damped. A quick re-pickup keeps its velocity.
    stiffness: 1024,
    damping: 64,
    restDelta: 0.001,
    restSpeed: 0.02,
  });
  const d = useTransform(shape, [0, 1], [arrow, circle]);
  // Bring up the inversion underneath while the black fill is still opaque.
  // Both fills share the same outline, including during a reversal.
  const black = useTransform(shape, [0.18, 1], [1, 0]);
  const white = useTransform(shape, [0, 0.18], [0, 1]);
  useLayoutEffect(() => {
    const next = dot ? 1 : 0;
    const instant =
      system || matchMedia("(prefers-reduced-motion: reduce)").matches;
    // A click can leave the mouse parked over the controls. Save this
    // pickup for the first visible frame, then let the shape persist.
    waitingForCanvas.current =
      dot && !instant && !ref.current?.hasAttribute("data-present");
    if (instant) shape.jump(next);
    else if (!waitingForCanvas.current) shape.set(next);
  }, [shape, dot, system]);
  useLayoutEffect(() => {
    const pointer = ref.current;
    const inverse = inverseRef.current;
    if (!pointer || !inverse) {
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
      // Only the silhouette animates. Screen coordinates never go through
      // React state, a camera transform, or a spring chasing the pointer.
      const at = `translate3d(${x}px,${y}px,0)`;
      pointer.style.transform = at;
      inverse.style.transform = at;
      if (waitingForCanvas.current) {
        waitingForCanvas.current = false;
        shape.set(1);
      }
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
  }, [shape, system, pointing, planning, paused]);
  const viewport = {
    viewBox: "-12 -12 34 34",
    "aria-hidden": true,
    visibility: "hidden",
  } as const;
  return (
    <>
      <div className="strand-ink" aria-hidden>
        {children}
        {!system && (
          <svg {...viewport} ref={inverseRef} className="pointer-inverse">
            <motion.use
              href={"#" + pathId}
              fill="white"
              style={{ opacity: white }}
            />
          </svg>
        )}
      </div>
      {!system && (
        <svg
          {...viewport}
          ref={ref}
          className="canvas-pointer"
          data-shape={dot ? "circle" : "arrow"}
          data-paused={paused || undefined}
          fill="black"
        >
          <motion.g style={{ opacity: black }}>
            <motion.path id={pathId} d={d} />
          </motion.g>
        </svg>
      )}
    </>
  );
}
