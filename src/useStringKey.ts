import { useEffect, useEffectEvent, useRef } from "react";
import { keys } from "./model";

// Pick up on key-down. Only putting the string away needs to wait to
// distinguish a tap from someone adding speech to the current plan.
const holdMs = 230;
type Press = {
  timer: number;
  putAway: boolean;
  stop?: () => void;
};

export function useStringKey(
  listen: () => (() => void) | undefined,
  dismiss: () => void,
) {
  const held = useRef<Press | null>(null);
  const beginSpeech = useEffectEvent(listen);
  const putAway = useEffectEvent(dismiss);

  function release(tapped = false) {
    const press = held.current;
    if (!press) return;
    held.current = null;
    clearTimeout(press.timer);
    press.stop?.();
    if (tapped && press.putAway) putAway();
  }

  useEffect(() => {
    const up = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === keys.pull) release(true);
    };
    const cancel = () => release();
    const hidden = () => {
      if (document.hidden) cancel();
    };
    // Keep ownership even if a dialog or a permission prompt moves focus.
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", cancel);
    window.addEventListener("pagehide", cancel);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      cancel();
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("pagehide", cancel);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);

  function down(alreadyOut: boolean) {
    if (held.current) return;
    const press: Press = { timer: 0, putAway: alreadyOut };
    held.current = press;
    press.timer = window.setTimeout(() => {
      press.putAway = false;
      press.stop = beginSpeech();
    }, holdMs);
  }
  return { down, cancel: () => release() };
}
