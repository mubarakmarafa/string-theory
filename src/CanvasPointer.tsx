import { memo, useLayoutEffect, useRef } from "react";
import { motion } from "motion/react";
import "./pointer.css";

// The first point of the arrow and the centre of the ring share (0, 0).
// Four matching Bézier segments keep the turn continuous in both directions.
const arrow =
  "M0 0 C6.6 5 13.2 10 19.8 15 C17 15.3 14 15.7 10.6 16 C8.8 18.8 7 21.5 4.9 24.6 C3.2 16.4 1.6 8.2 0 0 Z";
const ring =
  "M-8.49 -8.49 C-3.8 -13.17 3.8 -13.17 8.49 -8.49 C13.17 -3.8 13.17 3.8 8.49 8.49 C3.8 13.17 -3.8 13.17 -8.49 8.49 C-13.17 3.8 -13.17 -3.8 -8.49 -8.49 Z";

const controls =
  "button:not([data-id]), input, select, textarea, a, [contenteditable], [data-handle], .popover, [role=slider]";

type Props = { pointing: boolean; paused: boolean; system: boolean };

export const CanvasPointer = memo(function CanvasPointer({
  pointing,
  paused,
  system,
}: Props) {
  const ref = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const pointer = ref.current;
    if (!pointer) return;
    const events = new AbortController();
    const { signal } = events;
    const hide = () => pointer.removeAttribute("data-present");
    const follow = (e: PointerEvent) => {
      const target = e.target;
      if (
        e.pointerType !== "mouse" ||
        !(target instanceof Element) ||
        !document.hasFocus()
      )
        return hide();
      // A captured pointer follows the hand even outside its original target.
      const hit = target.hasPointerCapture(e.pointerId)
        ? document.elementFromPoint(e.clientX, e.clientY)
        : target;
      if (!hit?.closest(".surface,.paper.plan") || hit.closest(controls))
        return hide();
      // Only the silhouette animates. Screen coordinates never go through
      // React state, a camera transform, or a spring chasing the pointer.
      pointer.style.transform = `translate3d(${e.clientX}px,${e.clientY}px,0)`;
      pointer.toggleAttribute("data-present", true);
    };
    const options = { capture: true, passive: true, signal };
    window.addEventListener("pointerover", follow, options);
    window.addEventListener("pointerdown", follow, options);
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
  }, [system]);
  if (system) return null;

  const d = pointing ? ring : arrow;
  const transition = {
    duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 0.15,
    ease: "easeOut" as const,
  };
  return (
    <svg
      ref={ref}
      className="canvas-pointer"
      viewBox="-17 -17 44 48"
      aria-hidden="true"
      visibility="hidden"
      data-shape={pointing ? "ring" : "arrow"}
      data-paused={paused || undefined}
      strokeLinejoin="round"
    >
      <motion.path
        initial={false}
        animate={{ d }}
        transition={transition}
        stroke="white"
        strokeWidth="4"
        fill="none"
      />
      <motion.path
        initial={false}
        animate={{
          d,
          fillOpacity: pointing ? 0 : 1,
          stroke: pointing ? "#6146e8" : "#171619",
          strokeWidth: pointing ? 2 : 0.6,
        }}
        transition={transition}
        fill="#171619"
      />
      <motion.circle
        initial={false}
        animate={{ opacity: pointing ? 1 : 0 }}
        transition={transition}
        r="2.5"
        stroke="white"
        strokeWidth="0.8"
        fill="#6146e8"
      />
    </svg>
  );
});
