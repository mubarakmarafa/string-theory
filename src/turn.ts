// The board keeps the real card's layout. A temporary, inert copy can travel
// above the dialog's backdrop without becoming another selection target.
function frontFace(source: HTMLElement, panel: HTMLElement, box: DOMRect) {
  const copy = source.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("input,select,textarea").forEach((el) => el.remove());
  for (const el of [copy, ...copy.querySelectorAll("*")]) {
    for (const attr of [
      "id",
      "data-id",
      "name",
      "autofocus",
      "tabindex",
      "aria-label",
    ])
      el.removeAttribute(attr);
  }
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  // Use the unscaled width for line wrapping, then restore the canvas zoom.
  const style = getComputedStyle(source);
  const width = parseFloat(style.width),
    height = parseFloat(style.height);
  Object.assign(copy.style, {
    position: "fixed",
    left: box.left + (box.width - width) / 2 + "px",
    top: box.top + (box.height - height) / 2 + "px",
    width: style.width,
    height: style.height,
    borderRadius: style.borderRadius,
    visibility: "visible",
    pointerEvents: "none",
    transition: "none",
    zIndex: "1",
  });
  panel.closest("dialog")!.append(copy);
  return { copy, height };
}

type Run = {
  finished: Promise<void>;
  cancel(): void;
  reverse?: () => void;
};
const active = new WeakMap<HTMLElement, Run>();

export function turn(
  source: HTMLElement,
  panel: HTMLElement,
  preview: HTMLElement,
  backdrop: HTMLElement,
  closing: boolean,
): Run {
  const prior = active.get(panel);
  if (closing && prior?.reverse) {
    prior.reverse();
    return prior;
  }
  prior?.cancel();

  const card = source.getBoundingClientRect();
  const frame = panel.getBoundingClientRect();
  const asset = preview.getBoundingClientRect();
  const fade =
    matchMedia("(prefers-reduced-motion: reduce)").matches ||
    !card.height ||
    !asset.height;
  const duration = fade ? 140 : 480;
  const speed = fade ? 1 : 1.6;
  const animations: Animation[] = [];
  let front: HTMLElement | undefined;
  function play(target: HTMLElement, frames: Keyframe[], easing: string) {
    animations.push(
      target.animate(frames, {
        duration,
        easing,
        fill: "both",
        direction: closing ? "reverse" : "normal",
      }),
    );
  }
  play(
    backdrop,
    [{ opacity: 0 }, { opacity: 1, offset: 0.75 }, { opacity: 1 }],
    closing ? "ease-in" : "ease-out",
  );
  if (fade) {
    play(panel, [{ opacity: 0 }, { opacity: 1 }], "ease-out");
  } else {
    const { copy, height } = frontFace(source, panel, card);
    front = copy;
    const x = asset.left + asset.width / 2,
      y = asset.top + asset.height / 2;
    const dx = x - card.left - card.width / 2,
      dy = y - card.top - card.height / 2;
    const origin = `${x - frame.left}px ${y - frame.top}px`;
    // Rotate about the asset instead of the inspector's center. Both faces
    // meet edge-on at the same height, just past halfway along the flight.
    const edge = (0.4 * card.height + 0.6 * asset.height) * 1.04;
    const pose = (offset: number, angle: number, scale: number) =>
      `translate(${dx * offset}px,${dy * offset}px) perspective(2000px) rotateY(${dx < 0 ? angle : -angle}deg) scale(${scale})`;
    // A fresh close also decelerates on landing, even as it plays backward.
    const easing = closing
      ? "cubic-bezier(.78,0,.68,.79)"
      : "cubic-bezier(.32,.21,.22,1)";
    const start = pose(0, 0, card.height / height);
    const end = pose(0.6, 90, edge / height);
    play(
      copy,
      [
        { transform: start, opacity: 1 },
        { transform: end, opacity: 1, offset: 0.5 },
        { transform: end, opacity: 0, offset: 0.5 },
        { transform: end, opacity: 0 },
      ],
      easing,
    );
    const reveal = {
      transform: pose(-0.4, -90, edge / asset.height),
      transformOrigin: origin,
      clipPath: `inset(${asset.top - frame.top}px ${frame.right - asset.right}px ${frame.bottom - asset.bottom}px ${asset.left - frame.left}px round 14px)`,
    };
    play(
      panel,
      [
        { ...reveal, opacity: 0 },
        { ...reveal, opacity: 0, offset: 0.5 },
        { ...reveal, opacity: 1, offset: 0.5 },
        {
          transform: pose(0, 0, 1),
          transformOrigin: origin,
          clipPath: "inset(-96px round 14px)",
          opacity: 1,
        },
      ],
      easing,
    );
  }

  const visibility = source.style.visibility;
  source.style.visibility = "hidden";
  if (closing) for (const effect of animations) effect.playbackRate = speed;
  function clear() {
    front?.remove();
    front = undefined;
    for (const effect of animations.splice(0)) effect.cancel();
  }
  function cancel() {
    if (active.get(panel) !== run) return;
    active.delete(panel);
    source.style.visibility = visibility;
    clear();
  }
  const run: Run = {
    cancel,
    reverse: closing
      ? undefined
      : () => {
          // A second shortcut during pickup returns from the current pose.
          closing = true;
          run.reverse = undefined;
          for (const effect of animations) effect.updatePlaybackRate(-speed);
        },
    finished: Promise.allSettled(animations.map((a) => a.finished)).then(() => {
      run.reverse = undefined;
      if (closing) cancel();
      else clear();
    }),
  };
  active.set(panel, run);
  return run;
}
