// The card lives inside the canvas transform and the player in the top
// layer. Measure both in viewport pixels, including the selection lift.
function travel(
  source: HTMLElement | null | undefined,
  target: HTMLElement,
  wave: boolean,
  closing: boolean,
): Keyframe[] {
  const from = source?.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  if (
    !source ||
    !from?.width ||
    !from.height ||
    !to.width ||
    !to.height ||
    from.right <= 0 ||
    from.bottom <= 0 ||
    from.left >= innerWidth ||
    from.top >= innerHeight
  ) {
    const fade = [
      { opacity: 0, transform: "scale(.97)" },
      { opacity: 1, transform: "scale(1)" },
    ];
    return closing ? fade.reverse() : fade;
  }

  const x = from.x + from.width / 2 - (to.x + to.width / 2);
  const y = from.y + from.height / 2 - (to.y + to.height / 2);
  const shift = `translate(${x}px, ${y}px)`;
  const sx = from.width / to.width;
  const sy = from.height / to.height;
  if (wave) {
    // Keep the strokes legible as they cross the light board into the dark.
    const frames = [
      { transform: `${shift} scale(${sx}, ${sy})`, color: "#98989f" },
      { color: "#fff" },
      {
        transform: "translate(0, 0) scale(1, 1)",
        color: getComputedStyle(target).color,
      },
    ];
    return closing ? frames.reverse() : frames;
  }

  // Match the thumbnail's cover crop. Uncover the hidden edges as the
  // picture grows, preserving its proportions even for a tall photo.
  const scale = Math.max(sx, sy);
  const insetX = Math.max(0, (to.width - from.width / scale) / 2);
  const insetY = Math.max(0, (to.height - from.height / scale) / 2);
  const frame =
    source.closest<HTMLElement>(".art-card, .reel-screen") ?? source;
  const radius =
    (parseFloat(getComputedStyle(frame).borderTopLeftRadius) * from.width) /
    frame.offsetWidth;
  const card = {
    transform: `${shift} scale(${scale})`,
    clipPath: `inset(${insetY}px ${insetX}px round ${radius / scale}px)`,
  };
  const player = {
    transform: "translate(0, 0) scale(1)",
    clipPath: `inset(0px 0px round ${getComputedStyle(target).borderTopLeftRadius})`,
  };
  // The paused frame may be different from the cover. Give it back only
  // over the last few pixels, when the two pictures are nearly aligned.
  return closing
    ? [player, { opacity: 1, offset: 0.975 }, { ...card, opacity: 0 }]
    : [card, player];
}

export function previewMotion(
  dialog: HTMLDialogElement,
  trigger: HTMLButtonElement,
  opening?: Animation,
) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // Escape during the lift follows the portion of the path already seen.
  if (opening?.playState === "running") {
    if (!opening.currentTime) return;
    opening.updatePlaybackRate(-1.4);
    return opening;
  }

  // Measure again on the way back. The window may have resized, or an
  // edit may have moved or removed the original card.
  const screen = dialog.querySelector<HTMLElement>(".preview-screen")!;
  const wave = screen.querySelector<HTMLElement>(".preview-wave");
  const target = wave ?? screen;
  const source = trigger.parentElement?.querySelector<HTMLElement>(
    wave
      ? ".wave, .library-wave"
      : ".shot, .reel-picture, .art-mat, .script-card",
  );
  return target.animate(travel(source, target, !!wave, !!opening), {
    duration: opening ? 270 : 400,
    easing: opening
      ? "cubic-bezier(.36,0,.22,1)"
      : "cubic-bezier(.24,.08,.16,1)",
    fill: opening ? "forwards" : "backwards",
  });
}
