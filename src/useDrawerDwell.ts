import { useEffect, useEffectEvent, useState, type PointerEvent } from "react";

// Holding a point lends the same context as a click, even when the mic is
// quiet. A pass through a drawer, a scroll or a drag shouldn't choose a row.
export function useDrawerDwell(
  active: boolean,
  selector: string,
  pick: (button: HTMLElement) => void,
) {
  const [hover, point] = useState<HTMLElement | null>(null);
  const choose = useEffectEvent((button: HTMLElement) => {
    if (
      active &&
      button.isConnected &&
      button.matches(":hover") &&
      document.hasFocus() &&
      !document.hidden
    )
      pick(button);
  });
  const cancel = () => point(null);
  useEffect(() => {
    if (!active || !hover) return;
    const timer = window.setTimeout(() => choose(hover), 420);
    window.addEventListener("blur", cancel);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("blur", cancel);
    };
  }, [active, hover]);

  return {
    onPointerMove(e: PointerEvent) {
      if (!e.buttons && e.pointerType !== "touch")
        point((e.target as Element).closest(selector));
    },
    onPointerLeave: cancel,
    onPointerDown: cancel,
    onPointerCancel: cancel,
    onScroll: cancel,
  };
}
