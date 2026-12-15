import { useLayoutEffect, useRef, type RefObject } from "react";
import type { BoardCanvas } from "./useCanvas";
import type { Insertion } from "./timelineDrop";

// One picture changes shape at the boundary. Keep pointer capture on the
// original face and measure only when the destination slot changes.
export function useTimelinePickup(
  board: RefObject<HTMLDivElement | null>,
  { lift, layout, view }: BoardCanvas,
  insertion?: Insertion,
) {
  const previous = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const last = previous.current;
    if (!insertion?.cards && !last.size) return;
    const next = new Map<string, DOMRect>();
    previous.current = next;
    if (
      !lift ||
      !board.current ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;

    const z = view.zoom;
    const timing = {
      duration: 185,
      easing: "cubic-bezier(0.2, 0.76, 0.25, 1)",
    };
    for (const id of lift.ids) {
      const tile = board.current.querySelector<HTMLElement>(
        `[data-card="${CSS.escape(id)}"]`,
      );
      const face = tile?.querySelector<HTMLElement>(
        ":scope > [data-id], :scope > .reel",
      );
      if (!face || !tile || !layout[id]) continue;
      const start = face.getBoundingClientRect();
      const index = insertion?.cards?.indexOf(id) ?? -1;
      const strip =
        insertion &&
        index >= 0 &&
        board.current.querySelector<HTMLElement>(
          `[data-incoming="${CSS.escape(insertion.ids[index])}"]`,
        );
      const from = last.get(id);
      if (strip) {
        const end = strip.getBoundingClientRect();
        next.set(id, end);
        if (from) continue;
        const dx = (start.x - end.x) / z + lift.layout[id].x - layout[id].x;
        const dy = (start.y - end.y) / z + lift.layout[id].y - layout[id].y;
        // Resize the crop so the picture keeps its proportions.
        strip.animate(
          [
            {
              translate: `${dx}px ${dy}px`,
              width: start.width / z + "px",
              height: start.height / z + "px",
              borderRadius: "15px",
            },
            {
              translate: "0px 0px",
              width: end.width / z + "px",
              height: end.height / z + "px",
            },
          ],
          { ...timing, id: "into-track" },
        );
      } else if (from) {
        const dx = (from.x - start.x + (from.width - start.width) / 2) / z;
        const dy = (from.y - start.y + (from.height - start.height) / 2) / z;
        // Only the face travels back. The tile is already at the grip
        // and can be dropped on the board at any point during the return.
        face.animate(
          [
            {
              translate: `${dx}px ${dy}px`,
              scale: Math.min(1, from.width / start.width),
              transformOrigin: "center",
              opacity: 0.6,
            },
            {
              translate: "0px 0px",
              scale: 1,
              transformOrigin: "center",
              opacity: 1,
            },
          ],
          { ...timing, duration: 145, id: "back-to-hand" },
        );
      }
    }
  }, [insertion, lift?.ids, board]);
}
