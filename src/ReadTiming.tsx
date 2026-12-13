import type { Board } from "./model";
import {
  program,
  voiceWindows,
  preparedSeconds,
  readProblem,
} from "./timing.mjs";
import { maxVoiceDelay, placeRead } from "./narration.mjs";
import { Photo } from "./Photo";

export function ReadTiming({
  board,
  id,
  change,
}: {
  board: Board;
  id: string;
  change: (next: Board) => void;
}) {
  const { cues } = program(board);
  const clips = [...board.shots, ...board.cuts];
  const pictures = cues.map((c) => clips.find((s) => s.id === c.id));
  const windows = voiceWindows(board, cues).filter(
    (w) => w.line === id && pictures[w.index],
  );
  const active = windows[0];
  const anchor = active && pictures[active.index];
  const available = (i: number) =>
    pictures[i] && (!cues[i].line || cues[i].line === id);
  const items = cues.map((c, i) => ({
    id: c.id,
    name: i + 1 + ". " + pictures[i]?.name,
    disabled: !available(i),
  }));
  function set(first: string, through: string | null, delay?: number) {
    const next = placeRead(board, id, first, through, delay);
    if ("board" in next) change(next.board);
  }
  if (
    !pictures.some(Boolean) ||
    windows.length > 1 ||
    !board.sections?.some((s) => s.kind === "voice")
  ) {
    return (
      <div className="line-shots">
        <strong>
          {windows.length > 1 ? "Plays separately on" : "Used in"}
        </strong>
        {clips
          .filter((s) => s.line === id && !("hidden" in s && s.hidden))
          .map((s) => {
            const shot =
              "image" in s ? s : board.shots.find((p) => p.id === s.first);
            return (
              <div key={s.id}>
                {shot && (
                  <span className="related">
                    <Photo image={shot.image} look={shot.look} />
                  </span>
                )}
                {s.name}
              </div>
            );
          })}
        {!clips.some((s) => s.line === id) && (
          <p className="quote">
            {cues.some((c) => c.id === id)
              ? "Plays in voiceover order."
              : "No shots use this line yet."}
          </p>
        )}
      </div>
    );
  }
  const line = board.lines.find((l) => l.id === id);
  const length = preparedSeconds(line);
  const problem = active && readProblem({ ...active, line }, length);
  const options = items.filter((_, i) => pictures[i]);
  const end = active && anchor?.voiceEnd ? cues[active.stop].id : "";
  const limit = active
    ? Math.min(
        maxVoiceDelay,
        Math.max(0, +(active.end - cues[active.index].start - 0.01).toFixed(2)),
      )
    : 0;
  return (
    <div className="line-shots read-timing">
      <strong>Timing</strong>
      <label>
        Start on
        <select
          value={anchor?.id ?? ""}
          onChange={(e) => set(e.target.value, null)}
        >
          {!anchor && (
            <option disabled value="">
              Choose a shot
            </option>
          )}
          {options.map((item) => (
            <option disabled={item.disabled} key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      {active && anchor && (
        <>
          <label className="cue-start">
            Delay (seconds)
            <input
              type="number"
              min={0}
              max={limit}
              step={0.01}
              value={anchor.voiceDelay ?? 0}
              onChange={(e) =>
                set(
                  anchor.id,
                  end || null,
                  Math.max(0, Math.min(limit, e.target.valueAsNumber || 0)),
                )
              }
            />
          </label>
          <label>
            Finish by
            <select
              value={end}
              onChange={(e) => set(anchor.id, e.target.value || null)}
            >
              <option value="">Automatic</option>
              {items.slice(active.index, active.last + 1).map((item, i) => (
                <option
                  key={item.id}
                  value={item.id}
                  disabled={
                    cues[active.index + i].end <=
                    cues[active.index].start + (anchor.voiceDelay ?? 0)
                  }
                >
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <div className="read-strip" aria-hidden>
            {pictures.map((p, i) => {
              const s =
                p &&
                ("image" in p
                  ? p
                  : board.shots.find((shot) => shot.id === p.first));
              return (
                <span
                  key={cues[i].id}
                  style={{ flex: cues[i].end - cues[i].start }}
                  data-in={i >= active.index && i <= active.stop}
                >
                  {s && <Photo image={s.image} look={s.look} />}
                </span>
              );
            })}
          </div>
          <p className="quote" aria-live="polite">
            {problem ? (
              <strong>{problem}</strong>
            ) : (
              <>
                {!!anchor.voiceDelay &&
                  "Starts at " + +active.start.toFixed(3) + "s. "}
                {+(active.end - active.start).toFixed(3)}s available
                {active.stop > active.index
                  ? " across " + (active.stop - active.index + 1) + " shots"
                  : ""}
                .{" "}
                {length !== undefined
                  ? "The recording takes " + +length.toFixed(3) + "s."
                  : end
                    ? "The read must finish within this range."
                    : "The voice can continue until the next read or the end of this sequence."}
              </>
            )}
          </p>
        </>
      )}
      {!active && (
        <p className="quote">
          Choosing a free shot brings this line into the edit.
        </p>
      )}
    </div>
  );
}
