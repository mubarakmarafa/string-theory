import { useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";
import { keys } from "./model";

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
const sections = [
  {
    title: "On the board",
    rows: [
      ["Inspect one card", "Space", mod + " I"],
      ["Enter board or inspect item", "Enter"],
      ["Pan", "Space + drag"],
      ["Fit to view", "F"],
      ["Move focus", "Tab"],
      ["Extend selection", "Shift + click", "Shift + Enter"],
      ["Select all", mod + " A"],
      ["Delete selection", "Delete"],
    ],
    note: "Enter or double-click goes inside an asset. On other cards it inspects. Press Space in the inspector to preview media.",
  },
  {
    title: "With the string",
    rows: [
      ["Pick up or put away", keys.pull.toUpperCase()],
      ["Speak while holding", "Hold " + keys.pull.toUpperCase()],
      ["Toggle voice", keys.voice.toUpperCase()],
      ["Toggle drawing", keys.annotate.toUpperCase()],
      ["Send the plan", "Enter"],
      ["Undo a mark or edit", mod + " Z"],
      ["Redo an edit", mod + " Shift Z"],
      ["Step back", "Esc"],
    ],
    note: "Point and type for a written reply. Space starts a blank line of writing. Shift + Enter adds a line. Drag to link cards. Click empty space to free the string. Pick a moment in History to refer back.",
  },
];

export function KeyboardGuide({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    return () => panel.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="popover guide"
      aria-labelledby="keys-title"
      onCancel={close}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (!e.repeat && e.key === "?") close();
      }}
      onPointerDown={(e) => {
        if (e.target !== e.currentTarget) return;
        const bounds = e.currentTarget.getBoundingClientRect();
        if (
          e.clientX < bounds.left ||
          e.clientX > bounds.right ||
          e.clientY < bounds.top ||
          e.clientY > bounds.bottom
        )
          close();
      }}
    >
      <div className="pop-head">
        <span id="keys-title">Keyboard shortcuts</span>
        <button className="icon" aria-label="Close shortcuts" onClick={close}>
          <X />
        </button>
      </div>
      <div
        className="guide-columns"
        role="region"
        aria-label="Shortcuts"
        tabIndex={0}
      >
        {sections.map(({ title, rows, note }) => (
          <section key={title}>
            <h3>{title}</h3>
            <dl>
              {rows.map(([action, ...shortcuts]) => (
                <div className="key" key={action}>
                  <dt>{action}</dt>
                  <dd>
                    {shortcuts.map((shortcut, i) => (
                      <span key={shortcut}>
                        {i > 0 && " or "}
                        <kbd>{shortcut}</kbd>
                      </span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
            <p>{note}</p>
          </section>
        ))}
      </div>
    </dialog>
  );
}
