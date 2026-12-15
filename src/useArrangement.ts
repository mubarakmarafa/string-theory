import { useEffectEvent, useLayoutEffect, useState } from "react";
import type { Direction } from "./turnProgress";
import type { Work } from "./workPlan";

// Layout is one undoable change. Let each row arrive together, with the
// checklist driven by the actual card animations. No pause before saving.
export function useArrangement(
  item: Direction | undefined,
  measure: () => void,
) {
  const [arrival, set] = useState<{ id: number; at: number }>();
  const read = useEffectEvent(measure);
  const job = item?.outcome?.transaction ? item : undefined;
  useLayoutEffect(() => {
    if (!job || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const jobId = job.id,
      work = job.work;
    // A single move has no checklist, but its tile still travels after
    // commit. Keep measuring until the string reaches the same destination.
    const tasks = work?.tasks ?? [{ targets: job.targets }];
    const gap = Math.min(142, 640 / Math.max(1, tasks.length - 1));
    const seen = new Set<string>();
    const groups = tasks.map((task, index) =>
      (task.targets ?? []).flatMap((id) => {
        if (seen.has(id)) return [];
        seen.add(id);
        const tile = document.querySelector(
          '.surface .tile[data-card="' + CSS.escape(id) + '"]',
        );
        if (!tile) return [];
        // These tiles already translate on moves and animate their left
        // and top on folds. Retiming those transitions avoids a second
        // transform carrying a tile past its start position.
        const motions = tile
          .getAnimations()
          .filter(
            (a) =>
              a instanceof CSSTransition &&
              ["left", "top", "transform"].includes(a.transitionProperty),
          );
        if (!work) return motions;
        for (const motion of motions) {
          motion.id = "arrange-group";
          motion.effect?.updateTiming({
            duration: 355,
            delay: index * gap,
            fill: "backwards",
            easing: "cubic-bezier(0.22, 0.76, 0.23, 1)",
          });
        }
        return motions;
      }),
    );
    if (!groups.some((g) => g.length)) return;
    let showing = -1,
      frame = 0;
    function follow() {
      read();
      const at = groups.findIndex((group) =>
        group.some(
          (motion) => motion.playState === "running" || motion.pending,
        ),
      );
      if (work && at !== showing) {
        showing = at;
        set(at < 0 ? undefined : { id: jobId, at });
      }
      if (at >= 0) frame = requestAnimationFrame(follow);
    }
    follow();
    return () => {
      cancelAnimationFrame(frame);
      if (work) for (const motion of groups.flat()) motion.cancel();
    };
  }, [job]);
  if (!arrival || !job?.work || job.id !== arrival.id) return;
  const work: Work = {
    ...job.work,
    tasks: job.work.tasks.map((t, i) =>
      i < arrival.at ? t : { label: t.label },
    ),
  };
  return { work, targets: job.work.tasks[arrival.at]?.targets };
}
