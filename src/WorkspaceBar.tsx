import { useState } from "react";
import {
  ArrowLeft,
  AudioLines,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  FileText,
  ImagePlus,
  Music2,
  Layers,
  PanelLeft,
  Plus,
  StickyNote,
  Type,
  Pencil,
  RotateCcw,
} from "lucide-react";
import type { useWorkspace } from "./useWorkspace";
import { names, track } from "./sections";
import type { SectionKind, NoteCard } from "./model";

export type Creator = {
  kind: NoteCard["kind"] | "line" | "asset";
  id?: string;
  include?: boolean;
};
type Props = {
  workspace: ReturnType<typeof useWorkspace>;
  idle: boolean;
  selected: string;
  select: (v: string) => void;
  open: boolean;
  toggle: () => void;
  back: (i: number) => void;
  edit: () => void;
  restore: () => void;
};
export function Location({
  workspace,
  selected,
  select,
  idle,
  open,
  toggle,
  back,
  edit,
  restore,
}: Props) {
  const { page, path, pages } = workspace;
  const [armed, confirm] = useState(false);
  const root = page.board.workspace;
  return (
    <>
      <button
        className="library-toggle"
        id="library-toggle"
        aria-label="Assets"
        title="Assets"
        aria-expanded={open}
        aria-controls="asset-library"
        disabled={!idle}
        onClick={toggle}
      >
        <PanelLeft />
        Assets
      </button>
      <i className="divider" />
      <nav className="trail" aria-label="Board location">
        {!root && (
          <>
            <button
              className="icon back"
              aria-label="Back to parent board"
              title="Back (Esc)"
              disabled={!idle}
              onClick={() => back(path.length - 2)}
            >
              <ArrowLeft />
            </button>
            {path.slice(0, -1).map((id, i) =>
              i === 0 || i === path.length - 2 ? (
                <div key={id} className="crumb">
                  <button
                    disabled={!idle}
                    onClick={() => back(i)}
                    title={pages[id].board.title}
                  >
                    {pages[id].board.title}
                  </button>
                  <ChevronRight />
                </div>
              ) : null,
            )}
          </>
        )}
        <div className="current-level">
          <button
            className="title"
            title={page.board.title}
            disabled={!idle}
            aria-expanded={selected === "project"}
            onClick={() => {
              confirm(false);
              select(selected === "project" ? "" : "project");
            }}
          >
            <span>{page.board.title}</span>
            <ChevronDown />
          </button>
          {selected === "project" && (
            <div className="popover project">
              <button onClick={edit}>
                <Pencil />
                {root ? "Rename workspace" : "Edit asset details"}
              </button>
              {!root && (
                <button
                  onClick={() => {
                    if (workspace.current === "a1" || armed) restore();
                    else confirm(true);
                  }}
                >
                  <RotateCcw />
                  {armed ? "Clear this board" : "Reset board"}
                </button>
              )}
            </div>
          )}
        </div>
      </nav>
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
        Add
        <ChevronDown />
      </button>
      {show && (
        <div className="popover add-items">
          {!board.workspace && (
            <button onClick={() => create({ kind: "asset" })}>
              <Clapperboard />
              New asset
            </button>
          )}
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
                music: Music2,
              }[kind];
              return (
                <button
                  className="add-section"
                  key={kind}
                  onClick={() => section(kind)}
                >
                  <Icon />
                  {names[kind]} section
                </button>
              );
            })}
        </div>
      )}
    </div>
  );
}
