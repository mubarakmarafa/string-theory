export const modifier = /Mac|iPhone|iPad/.test(navigator.platform)
  ? "⌘"
  : "Ctrl";
export const inspectKey = modifier === "⌘" ? "⌘I" : "Ctrl+I";
export const inspectKeys = "Meta+I Control+I";

export function togglesInspector(
  event: Pick<
    KeyboardEvent,
    "key" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey"
  >,
) {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "i"
  );
}
