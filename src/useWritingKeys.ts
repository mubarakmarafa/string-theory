import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { keys } from "./model";

// After pickup, the first letter might still be a shortcut. A second
// printable key joins it to the first word. A gesture commits the tool
// before the canvas handles pointerdown. The native field owns the rest.
type First = { key: string; timer?: number; run?: () => void };
export function useWritingKeys() {
  const first = useRef<First | null>(null);
  function cancel() {
    const key = first.current;
    first.current = null;
    if (key) clearTimeout(key.timer);
    return key;
  }
  // Measure the gap between letters, not the time a key spends down.
  // A slow frame (or a long press) must not turn a word into a tool.
  function released(entry: First) {
    if (!entry.run || entry.timer !== undefined) return;
    entry.timer = window.setTimeout(() => {
      if (entry === first.current) cancel()?.run?.();
    }, 260);
  }
  function queue(key: string, run?: () => void) {
    cancel();
    const entry: First = { key, run };
    first.current = entry;
    // The hold-to-talk handler supplies S's tap action on release.
    if (key === keys.pull) released(entry);
  }
  useEffect(() => {
    const up = (event: KeyboardEvent) => {
      const entry = first.current;
      if (
        entry &&
        entry.key !== keys.pull &&
        event.key.toLowerCase() === entry.key
      )
        released(entry);
    };
    const pointer = () => {
      const run = first.current?.run;
      if (run) {
        cancel();
        flushSync(run);
      }
    };
    const hide = () => {
      if (document.hidden) cancel();
    };
    window.addEventListener("keyup", up, true);
    window.addEventListener("pointerdown", pointer, true);
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", hide);
    return () => {
      cancel();
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  return {
    cancel,
    queue,
    awaitingTap: () => first.current?.key === keys.pull,
  };
}
