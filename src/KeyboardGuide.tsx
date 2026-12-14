import { useLayoutEffect, useRef } from "react";
import { X } from "./icons";
import { keys } from "./model";

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
const sections = [
  {
    title: "On the board",
    rows: [
      ["Expand or collapse", "Space"],
      ["Open selected card", "Enter", mod + " I"],
      ["Pan", "Scroll", "Space + drag"],
      ["Zoom", "Pinch", mod + " + scroll"],
      ["Fit to view", "F"],
      ["Move focus", "Tab"],
      ["Extend selection", "Shift + click", "Shift + Enter"],
      ["Select all", mod + " A"],
      ["Delete selection", "Delete"],
      ["Reorder or retime", "Alt + ← / →"],
      ["Remove from composition", "Alt + Backspace"],
    ],
    note: "Drag on empty canvas to select several cards. Space opens a card’s controls or a composition’s tracks. Drag a clip between open cuts to copy it. To perform a voice line, choose Retake. Enter sends the take. Esc discards it.",
  },
  {
    title: "With the string",
    rows: [
      ["Listen and draw", keys.pull],
      ["Send and keep listening", "Enter"],
      ["Send and finish", keys.pull],
      ["Talk and send on release", "Hold " + keys.pull],
      ["Write at the cursor", "Type"],
      ["New line", "Shift + Enter"],
      ["Remove last mark", "Backspace"],
      ["Undo a mark or edit", mod + " Z"],
      ["Redo an edit", mod + " Shift Z"],
      ["Cancel unsent direction", "Esc"],
    ],
    note: "Pauses never send. Edits run in order. Typing pauses the mic. Point into Assets or the Convo log for context. Start a call for spoken replies. To record, point at a voice line and say “Let me do this one.” Read when Recording appears.",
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
