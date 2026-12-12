import {
  AudioLines,
  Check,
  ChevronDown,
  Clapperboard,
  Clock3,
  Ellipsis,
  Pause,
  Play,
  X,
} from "lucide-react";
import { useState } from "react";
import { type Board as Scene, timings, voices, lines, time } from "./model";
import peaks from "./peaks.json";
import { type usePlayer } from "./audio";

const envelopes: Record<string, number[]> = peaks;
function assignment(board: Scene, id: string, index: number) {
  const shots = board.shots.flatMap((s, i) => (s.line === id ? [i] : []));
  if (shots.length === 1 && shots[0] === index) return time(timings[index]);
  return shots.length ? "Shot " + shots.map((i) => i + 1).join(", ") : "Unused";
}

export function Photo({ image }: { image: number }) {
  return (
    <span
      className="photo"
      style={{
        backgroundPosition:
          (image % 2 ? "100%" : "0") + " " + (image > 1 ? "100%" : "0"),
      }}
    />
  );
}
export function Board({
  board,
  change,
  selected,
  select,
  player,
  focus,
  zoom,
  changed,
}: {
  board: Scene;
  change: (b: Scene) => void;
  selected: string;
  select: (id: string) => void;
  player: ReturnType<typeof usePlayer>;
  focus: string;
  zoom: number;
  changed: string[];
}) {
  const [draft, setDraft] = useState("");
  const active =
    player.playing === "board"
      ? timings.findLastIndex((t) => t <= player.elapsed)
      : -1;
  function edit(id: string) {
    setDraft(board.lines.find((l) => l.id === id)?.text ?? "");
    select(selected === id ? "" : id);
  }
  function apply(b: Scene) {
    change(b);
    select("");
  }
  function style(id: string, i: number) {
    return [
      selected === id ? "selected" : "",
      focus === id ? "focus" : "",
      changed.includes(id) ? "changed" : "",
      active >= 0 && active === i ? "current" : "",
    ].join(" ");
  }
  const play = (id: string) => (
    <button
      className="mini-play"
      aria-label={(player.playing === id ? "Stop " : "Play ") + id}
      onClick={(e) => {
        e.stopPropagation();
        player.play(id);
      }}
    >
      {player.playing === id ? (
        <Pause size={12} fill="currentColor" />
      ) : (
        <Play size={12} fill="currentColor" />
      )}
    </button>
  );
  const close = (
    <button
      className="icon tiny"
      aria-label="Close menu"
      onClick={() => select("")}
    >
      <X />
    </button>
  );
  return (
    <div className="board" style={{ transform: "scale(" + zoom + ")" }}>
      <div className="row-label">
        <Clapperboard />
        Shots<span className="count">4</span>
        <span className="spacer" />
        <span className="duration">
          <Clock3 />
          30 sec
        </span>
      </div>
      <div className="grid shots">
        {board.shots.map((shot, i) => (
          <div className={"tile " + style(shot.id, i)} key={shot.id}>
            <button
              className="shot"
              data-id={shot.id}
              onClick={() => edit(shot.id)}
              aria-label={"Shot " + (i + 1) + " · " + shot.name}
            >
              <Photo image={shot.image} />
              <span className="stamp">{timings[i + 1] - timings[i]}s</span>
            </button>
            <div className="caption">
              <span>0{i + 1}</span>
              {shot.name}
              {shot.line !== board.lines[i].id && (
                <button
                  className="assigned"
                  onClick={() => player.play(shot.id)}
                  title="Hear the assigned line"
                >
                  {player.playing === shot.id ? <Pause /> : <AudioLines />}
                  {board.lines.find((l) => l.id === shot.line)?.name}
                </button>
              )}
              <span className="spacer" />
              <button
                className="icon tiny"
                onClick={() => edit(shot.id)}
                aria-label={"Edit " + shot.name}
              >
                <Ellipsis />
              </button>
            </div>
            {selected === shot.id && (
              <div className="popover object">
                <div className="pop-head">
                  {shot.name}
                  {close}
                </div>
                <div className="option">
                  {play(shot.id)}
                  <label>
                    Voiceover
                    <select
                      value={shot.line}
                      onChange={(e) =>
                        apply({
                          ...board,
                          shots: board.shots.map((s) =>
                            s === shot ? { ...s, line: e.target.value } : s,
                          ),
                        })
                      }
                    >
                      {board.lines.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {shot.line !== board.lines[i].id && (
                  <button
                    className="restore"
                    onClick={() =>
                      apply({
                        ...board,
                        shots: board.shots.map((s) =>
                          s === shot ? { ...s, line: board.lines[i].id } : s,
                        ),
                      })
                    }
                  >
                    Restore {board.lines[i].name}
                  </button>
                )}
                <small>Swap shot with</small>
                <div className="choices">
                  {board.shots.map((s) => (
                    <button
                      disabled={s === shot}
                      title={s.name}
                      key={s.id}
                      onClick={() =>
                        apply({
                          ...board,
                          shots: board.shots.map((obj) =>
                            obj === shot
                              ? { ...obj, name: s.name, image: s.image }
                              : obj === s
                                ? { ...s, name: shot.name, image: shot.image }
                                : obj,
                          ),
                        })
                      }
                    >
                      <Photo image={s.image} />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="row-label script">
        <AudioLines />
        Voiceover<span className="count">4</span>
        <span className="spacer" />
        <button className="voice-picker" onClick={() => edit("cast")}>
          <i className="swatch" />
          {board.lines.every((l) => l.voice === board.lines[0].voice)
            ? voices[board.lines[0].voice]
            : "Mixed voices"}
          <ChevronDown />
        </button>
        {selected === "cast" && (
          <div className="popover cast">
            {voices.map((voice, i) => (
              <button
                key={voice}
                onClick={() =>
                  apply({
                    ...board,
                    lines: board.lines.map((l) => ({ ...l, voice: i })),
                  })
                }
              >
                <i className={"swatch v" + i} />
                {voice}
                <small>{i ? "Deep" : "Warm"}</small>
                {board.lines.every((l) => l.voice === i) && <Check />}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="grid lines">
        {board.lines.map((line, i) => (
          <div
            className={
              "tile " +
              style(
                line.id,
                board.shots.findIndex(
                  (s, j) => j === active && s.line === line.id,
                ),
              )
            }
            key={line.id}
          >
            <div
              className="script-card"
              data-id={line.id}
              tabIndex={0}
              role="button"
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.target === e.currentTarget)
                  edit(line.id);
              }}
              onClick={() => edit(line.id)}
            >
              <div className="meta">
                {play(line.id)}
                {line.name}
                <span className="spacer" />
                <span className="assignment">
                  {assignment(board, line.id, i)}
                </span>
              </div>
              <p>{line.text}</p>
              <span
                className={
                  "wave " + (player.playing === line.id ? "playing" : "")
                }
              >
                {envelopes[line.voice + "-" + lines.indexOf(line.text)]?.map(
                  (height, j) => (
                    <i
                      key={j}
                      style={{ height, animationDelay: -j * 0.034 + "s" }}
                    />
                  ),
                ) ?? <small>Edited · Play to hear</small>}
              </span>
            </div>
            {selected === line.id && (
              <div className="popover object line-edit">
                <div className="pop-head">
                  {line.name}
                  {play(line.id)}
                  {close}
                </div>
                <textarea
                  value={draft}
                  maxLength={120}
                  onChange={(e) => setDraft(e.target.value)}
                  aria-label="Script wording"
                />
                {line.text !== lines[i] && (
                  <button
                    className="restore"
                    onClick={() => setDraft(lines[i])}
                  >
                    Restore original wording
                  </button>
                )}
                <div className="option">
                  <select
                    aria-label="Voice"
                    value={line.voice}
                    onChange={(e) =>
                      change({
                        ...board,
                        lines: board.lines.map((l) =>
                          l === line ? { ...l, voice: +e.target.value } : l,
                        ),
                      })
                    }
                  >
                    {voices.map((v, j) => (
                      <option key={v} value={j}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <button
                    className="dark"
                    disabled={!draft.trim()}
                    onClick={() =>
                      apply({
                        ...board,
                        lines: board.lines.map((l) =>
                          l === line ? { ...l, text: draft.trim() } : l,
                        ),
                      })
                    }
                  >
                    Apply
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
