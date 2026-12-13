import {
  AudioLines,
  Clapperboard,
  FileText,
  ImagePlus,
  MusicNote,
  Layers,
  PanelLeft,
  Plus,
  StickyNote,
  Type,
} from "./icons";
import type { useWorkspace } from "./useWorkspace";
import { names, track } from "./sections";
import type { SectionKind, NoteCard } from "./model";

export type Creator = {
  kind: NoteCard["kind"] | "line" | "asset";
  id?: string;
  include?: boolean;
};
export function Location({
  workspace,
  open,
  toggle,
  edit,
  idle,
}: {
  workspace: ReturnType<typeof useWorkspace>;
  open: boolean;
  toggle: () => void;
  edit: () => void;
  idle: boolean;
}) {
  return (
    <>
      <button
        className="library-toggle"
        id="library-toggle"
        aria-label="Assets"
        title="Assets"
        aria-expanded={open}
        aria-controls="asset-library"
        onClick={toggle}
      >
        <PanelLeft />
        Assets
      </button>
      <button
        type="button"
        className="project-title"
        title="Rename project"
        disabled={!idle}
        onClick={edit}
      >
        {workspace.title}
      </button>
    </>
  );
}
const cards = [
  ["note", "Note", StickyNote],
  ["text", "Text", Type],
  ["document", "Document", FileText],
  ["line", "Voice line", AudioLines],
] as const;
export function AddMenu({
  workspace,
  show,
  toggle,
  idle,
  create,
  graphic,
  photo,
  section,
}: {
  workspace: ReturnType<typeof useWorkspace>;
  show: boolean;
  toggle: () => void;
  idle: boolean;
  create: (creator: Creator) => void;
  section: (kind: SectionKind) => void;
  graphic: () => void;
  photo: () => void;
}) {
  const board = workspace.page.board;
  return (
    <div className="add-menu">
      <button
        className="add-item"
        aria-label="Add to board"
        title="Add to board"
        aria-expanded={show}
        disabled={!idle}
        onClick={toggle}
      >
        <Plus />
      </button>
      {show && (
        <div className="popover add-items">
          <button onClick={() => create({ kind: "asset" })}>
            <Clapperboard />
            Composition
          </button>
          <button onClick={photo}>
            <ImagePlus />
            Image
          </button>
          <button onClick={graphic}>
            <Layers />
            Graphic
          </button>
          {cards.map(([kind, label, Icon]) => (
            <button key={kind} onClick={() => create({ kind })}>
              <Icon />
              {label}
            </button>
          ))}
          {!board.workspace &&
            (["shots", "voice", "music"] as const).map((kind) => {
              if (track(board, kind)) return null;
              const Icon = {
                shots: Clapperboard,
                voice: AudioLines,
                music: MusicNote,
              }[kind];
              return (
                <button
                  className="add-section"
                  key={kind}
                  onClick={() => section(kind)}
                >
                  <Icon />
                  {names[kind]} track
                </button>
              );
            })}
        </div>
      )}
    </div>
  );
}
