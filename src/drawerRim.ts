// An address in a drawer is a reference, never a new board object. Keep
// the element itself so the line can follow it when the list scrolls.
export function referenceButton(target: Element | null) {
  return (
    target?.closest<HTMLButtonElement>(
      "button[data-library-key],button[data-history-entry]",
    ) ?? null
  );
}

export function drawerRim() {
  let current: HTMLButtonElement | null = null;
  let list: HTMLElement | null = null;
  let entered = 0;
  let visit = 0;
  let key = "";
  return (
    button: HTMLButtonElement | null,
    now: number,
    delay: number,
    inset: number,
  ) => {
    if (current !== button) {
      current?.removeAttribute("data-wrapped");
      current = button;
      list =
        button?.closest<HTMLElement>(
          ".library-list,.history-list,.turn-cards.turn-summary",
        ) ?? null;
      entered = now;
      if (button) {
        const { libraryKey, historyPart, historyAction } = button.dataset;
        const part = libraryKey
          ? "asset"
          : historyAction !== undefined
            ? "action"
            : historyPart;
        key = "drawer-" + part + "-" + ++visit;
      }
    }
    if (!button || !list) return;
    const picked = button.getAttribute("aria-pressed") === "true";
    if (!picked && now - entered < delay) return;
    const grid = !!button.closest('.library[data-view="grid"]');
    const gap = Math.min(inset, grid ? 4 : 1.5);
    const clip = list.getBoundingClientRect();
    const rect = button.getBoundingClientRect();
    const left = Math.max(clip.left + gap + 1, rect.left);
    const top = Math.max(clip.top + gap + 1, rect.top);
    const right = Math.min(clip.right - gap - 1, rect.right);
    const bottom = Math.min(clip.bottom - gap - 1, rect.bottom);
    // Don't run a line through the search field or over a neighbouring row.
    const visible = bottom - top >= 16 && right - left >= 20;
    button.toggleAttribute("data-wrapped", visible);
    if (!visible) return;
    return {
      key,
      picked,
      gap,
      radius: grid ? 14 : 10,
      rect: new DOMRect(left, top, right - left, bottom - top),
    };
  };
}
