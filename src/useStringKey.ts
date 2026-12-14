import { useEffect, useEffectEvent, useRef } from "react";
import { keys } from "./model";

// A tap latches the tool. A press held from rest is push-to-talk. Losing
// the key-up (for example to a permission prompt) must never send a plan.
const holdMs = 320;
export function useStringKey(send: () => void, suspend: () => void) {
  const since = useRef<number | undefined>(undefined);
  const release = useEffectEvent(send);
  const pause = useEffectEvent(suspend);
  function cancel() {
    since.current = undefined;
  }
  useEffect(() => {
    const up = (event: KeyboardEvent) => {
      if (event.key !== keys.pull && event.code !== "Slash") return;
      const start = since.current;
      cancel();
      if (start !== undefined && event.timeStamp - start >= holdMs) release();
    };
    const leave = () => {
      cancel();
      pause();
    };
    const hidden = () => {
      if (document.hidden) leave();
    };
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", cancel);
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
  return {
    held: () => since.current !== undefined,
    down: (time: number) => {
      since.current = time;
    },
    cancel,
  };
}
