import { useEffect, useMemo, useState, type RefObject } from "react";
import {
  AudioLines,
  Play,
  Square,
  LoaderCircle,
  RotateCcw,
} from "lucide-react";
import { composition, type Resolve } from "./composition";
import { program, soundtrack } from "./timing.mjs";
import { cueStart, isEffect, maxCueStart, trackLength } from "./tracks.mjs";
import { knownReads, type usePlayer } from "./audio";
import { type Board, type MusicCard, type Ducking, preciseTime } from "./model";
import {
  initialDuck,
  musicCurve,
  speakTimes,
  type ReadInterval,
} from "./music";
import { Dial } from "./Dial";
import waves from "./music-peaks.json";
import "./music.css";

type Props = {
  board: Board;
  song: MusicCard;
  player: ReturnType<typeof usePlayer>;
  resolve?: Resolve;
  preview: RefObject<HTMLDivElement | null>;
  edit: (next: MusicCard) => void;
};

export function MusicEdit(props: Props) {
  return isEffect(props.song.track) ? (
    <CueEdit {...props} />
  ) : (
    <BedEdit {...props} />
  );
}

function MixPlay({
  player,
  target,
  from,
}: {
  player: Props["player"];
  target: string;
  from: number;
}) {
  return (
    <button
      type="button"
      className="mix-play"
      data-preview-toggle
      onClick={() =>
        player.playing ? player.stop() : player.play(target, from)
      }
    >
      {player.preparing ? (
        <LoaderCircle className="spin" />
      ) : player.playing ? (
        <Square fill="currentColor" />
      ) : (
        <Play fill="currentColor" />
      )}
      {player.playing ? "Stop" : target === "board" ? "Play mix" : "Preview"}
    </button>
  );
}

function CueEdit({ board, song, resolve, player, preview, edit }: Props) {
  const start = cueStart(song.at);
  const length = trackLength(song.track);
  const samples = waves[song.track];
  const placed = soundtrack(board).some((m) => m.id === song.id);
  const duration = useMemo(
    () => program(board, resolve).duration,
    [board, resolve],
  );
  const inMix = placed && start < duration;
  const mixing = player.playing === "board";
  const playing = mixing || player.playing === song.id;
  const elapsed = player.elapsed - (mixing ? start : 0);
  // A new start needs a new schedule. Volume still changes live.
  useEffect(() => {
    if (mixing) player.stop();
  }, [start]);
  return (
    <div className="inspect-body music-body">
      <div className="visual">
        <div className="music-score" ref={preview}>
          <div className="score-meta">
            <strong>Sound cue</strong>
            <span>{length} s</span>
          </div>
          <div className="cue-wave">
            <svg
              viewBox={`0 -105 ${samples.length} 210`}
              preserveAspectRatio="none"
              className="level-chart"
              aria-label="Cue waveform"
            >
              <path
                d={samples
                  .map((h, i) => `M${i + 0.5} -${h}v${2 * h}`)
                  .join(" ")}
              />
            </svg>
            {playing &&
              !player.preparing &&
              elapsed >= 0 &&
              elapsed < length && (
                <span
                  className="mix-now"
                  style={{ left: (100 * elapsed) / length + "%" }}
                />
              )}
          </div>
        </div>
        <div className="asset-foot">
          <MixPlay
            player={player}
            target={inMix ? "board" : song.id}
            from={inMix ? Math.max(0, start - 1) : 0}
          />
          {inMix && !playing && (
            <button type="button" onClick={() => player.play(song.id)}>
              Play cue alone
            </button>
          )}
          {placed && !inMix && <span>Outside this edit</span>}
          {!placed && !board.workspace && (
            <span>Add to Music to hear it in the edit</span>
          )}
        </div>
      </div>
      <div className="parameters">
        <div className="section-title">
          <AudioLines />
          <strong>Mix</strong>
        </div>
        <label className="cue-start">
          Start at (seconds)
          <input
            type="number"
            min={0}
            max={maxCueStart}
            step={0.01}
            value={start}
            onChange={(e) =>
              edit({ ...song, at: cueStart(e.target.valueAsNumber) })
            }
          />
        </label>
        <Dial
          label="Cue volume"
          min={0}
          max={1}
          step={0.01}
          value={song.volume}
          reset={1}
          display={Math.round(song.volume * 100) + "%"}
          change={(volume) => edit({ ...song, volume })}
        />
      </div>
    </div>
  );
}

function BedEdit({ board, song, resolve, player, preview, edit }: Props) {
  const { duck, volume } = song;
  const plan = useMemo(() => composition(board, resolve), [board, resolve]);
  const slots = plan.beds.filter((b) => !b.scope && b.music?.id === song.id);
  const placed = slots.length > 0;
  const span = placed ? plan.duration : trackLength(song.track);
  const portions = placed ? slots : [{ start: 0, end: span }];
  const [prior, setPrior] = useState<Ducking>(duck ?? initialDuck);
  const [from, setFrom] = useState(portions[0].start);
  const [known, setKnown] = useState<{
    reads: ReadInterval[];
    pending: boolean;
  }>({ reads: [], pending: false });
  // The same set of recordings survives changes to volume and ducking.
  const [takes] = useState(() => (placed ? plan.voices : []));
  useEffect(() => {
    let alive = true;
    void knownReads(takes).then((data) => {
      if (alive) setKnown(data);
    });
    return () => {
      alive = false;
    };
  }, [takes]);
  useEffect(() => {
    if (player.reads.length) setKnown({ reads: player.reads, pending: false });
  }, [player.reads]);
  const playing = player.playing === "board" || player.playing === song.id;
  const at = playing && !player.preparing ? player.elapsed : from;

  const change = (patch: Partial<MusicCard>) => edit({ ...song, ...patch });
  const adjust = (patch: Partial<Ducking>) =>
    change({ duck: { ...initialDuck, ...duck, ...patch } });
  const x = (t: number) => (t / span) * 1000;
  const y = (v: number) => 97 - (v / Math.max(volume, 0.01)) * 82;
  const selected = duck?.lines;
  const choices = board.lines.filter((l) =>
    takes.some((c) => !c.scope && c.line.id === l.id),
  );
  const reads = known.reads;
  const samples = waves[song.track];
  const phrase = reads
    .filter((r) => !selected || (!r.scope && selected.includes(r.line)))
    .flatMap(speakTimes)
    .find((p) => portions.some((b) => b.start <= p.start && b.end >= p.end));
  const under = duck
    ? Math.max(duck.floor, volume * 10 ** (-duck.depth / 20))
    : volume;
  const active = !!duck && volume > 0;
  const percent = (n: number) => Math.round(100 * n) + "%";
  return (
    <div className="inspect-body music-body">
      <div className="visual">
        <div className="music-score" ref={preview}>
          <div className="score-meta">
            <strong>{placed ? "In the mix" : "Music preview"}</strong>
            <span>
              {preciseTime(Math.floor(at * 10) / 10)} <i>/</i>{" "}
              {preciseTime(span)}
            </span>
          </div>
          <div className="score-chart">
            <div className="read-bands">
              {reads.flatMap((read, i) =>
                speakTimes(read).map((p, j) => (
                  <span
                    key={i + "-" + j}
                    title={
                      board.lines.find((l) => !read.scope && l.id === read.line)
                        ?.name ?? "Voiceover"
                    }
                    data-muted={
                      selected &&
                      (!!read.scope || !selected.includes(read.line))
                    }
                    style={{
                      left: x(p.start) / 10 + "%",
                      width: x(p.end - p.start) / 10 + "%",
                    }}
                  />
                )),
              )}
              {!reads.length && (
                <small>
                  {known.pending
                    ? "Play the mix to measure the new take"
                    : !placed
                      ? "Add to Music to hear it with the edit"
                      : takes.length
                        ? "Measuring voice…"
                        : "No voiceover in this edit"}
                </small>
              )}
            </div>
            <svg
              viewBox="0 0 1000 106"
              preserveAspectRatio="none"
              className="level-chart"
              aria-label="Music gain over time"
            >
              {portions.map((slot) => {
                const curve = musicCurve(song, slot, reads);
                const line = curve
                  .map((p, i) => (i ? "L" : "M") + x(p.time) + " " + y(p.gain))
                  .join(" ");
                return (
                  <g key={slot.start}>
                    <path
                      className="under-curve"
                      d={line + " V103 H" + x(slot.start) + " Z"}
                    />
                    <path
                      className="music-waves"
                      d={Array.from({ length: 180 }, (_, i) => {
                        const t = (span * (i + 0.5)) / 180;
                        if (t < slot.start || t >= slot.end) return "";
                        const h =
                          0.28 *
                          (samples[Math.floor((t - slot.start) * 20)] ?? 0);
                        return "M" + x(t) + " " + (62 - h) + " v" + h * 2;
                      }).join(" ")}
                    />
                    <path
                      className="level-curve"
                      strokeWidth="2"
                      vectorEffect="non-scaling-stroke"
                      d={line}
                    />
                  </g>
                );
              })}
            </svg>
            <span className="mix-now" style={{ left: x(at) / 10 + "%" }} />
            {active && phrase && (
              <button
                type="button"
                role="slider"
                aria-label="Music dip"
                className="mix-handle"
                aria-orientation="vertical"
                aria-valuemin={-24}
                aria-valuemax={0}
                aria-valuenow={-duck.depth}
                title="Drag to adjust the dip"
                style={{
                  left: x((phrase.start + phrase.end) / 2) / 10 + "%",
                  top: (y(Math.min(volume, under)) / 106) * 100 + "%",
                }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  const rect =
                    e.currentTarget.parentElement!.getBoundingClientRect();
                  const level = Math.min(
                    1,
                    Math.max(
                      0.0631,
                      (97 - (106 * (e.clientY - rect.top)) / rect.height) / 82,
                    ),
                  );
                  adjust({ depth: Math.round(-40 * Math.log10(level)) / 2 });
                }}
                onKeyDown={(e) => {
                  const delta =
                    e.key === "ArrowUp" || e.key === "ArrowRight"
                      ? -0.5
                      : e.key === "ArrowDown" || e.key === "ArrowLeft"
                        ? 0.5
                        : 0;
                  if (delta) {
                    e.preventDefault();
                    adjust({
                      depth: Math.min(24, Math.max(0, duck.depth + delta)),
                    });
                  }
                }}
              />
            )}
          </div>
          <input
            type="range"
            className="mix-scrub"
            min={0}
            max={Math.max(0.01, span - 0.01)}
            step={0.01}
            aria-label="Mix position"
            aria-valuetext={preciseTime(at)}
            value={at}
            onChange={(e) => {
              player.stop();
              setFrom(+e.target.value);
            }}
          />
          <div className="score-key">
            <span>Voice</span>
            <span>Music</span>
          </div>
        </div>
        <div className="asset-foot">
          <MixPlay
            player={player}
            target={placed ? "board" : song.id}
            from={from}
          />
          <button
            type="button"
            aria-label="Return to the start of this track"
            title="Return to start"
            className="icon"
            onClick={() => {
              player.stop();
              setFrom(portions[0].start);
            }}
          >
            <RotateCcw />
          </button>
          <span className="spacer" />
          {active && (
            <span>
              Under voice ·{" "}
              {percent(
                Math.min(
                  volume,
                  Math.max(duck.floor, volume * 10 ** (-duck.depth / 20)),
                ),
              )}
            </span>
          )}
        </div>
      </div>
      <div className="parameters">
        <div className="section-title">
          <AudioLines />
          <strong>Mix</strong>
        </div>
        <Dial
          label="Music volume"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          reset={0.28}
          display={percent(volume)}
          change={(v) => change({ volume: v })}
        />
        <button
          type="button"
          role="switch"
          aria-checked={!!duck}
          className="wording-switch"
          onClick={() => {
            if (duck) setPrior(duck);
            change({ duck: duck ? undefined : prior });
          }}
        >
          Duck under voice
          <span />
        </button>
        {duck && (
          <>
            {(choices.length > 1 || selected) && (
              <select
                className="mix-follow"
                aria-label="Follow voice"
                value={
                  !selected
                    ? "all"
                    : selected.length === 1
                      ? selected[0]
                      : "group"
                }
                onChange={(e) =>
                  adjust({
                    lines:
                      e.target.value === "all" ? undefined : [e.target.value],
                  })
                }
              >
                <option value="all">All voiceover</option>
                {selected && selected.length !== 1 && (
                  <option value="group" disabled>
                    {selected.length} selected lines
                  </option>
                )}
                {choices.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            )}
            <Dial
              label="Reduction"
              min={0}
              max={24}
              step={0.5}
              reset={9}
              value={duck.depth}
              display={"−" + duck.depth + " dB"}
              change={(depth) => adjust({ depth })}
            />
            {(["attack", "release"] as const).map((k) => (
              <Dial
                key={k}
                label={k === "attack" ? "Attack" : "Release"}
                min={0.01}
                max={k === "attack" ? 1 : 3}
                step={0.01}
                reset={initialDuck[k]}
                value={duck[k]}
                display={duck[k].toFixed(2) + " s"}
                change={(n) => adjust({ [k]: n })}
              />
            ))}
            <Dial
              label="Minimum"
              min={0}
              max={Math.max(volume, duck.floor)}
              step={0.01}
              value={duck.floor}
              display={percent(duck.floor)}
              change={(floor) => adjust({ floor })}
            />
          </>
        )}
        <details className="mix-fades">
          <summary>Fades</summary>
          {(["fadeIn", "fadeOut"] as const).map((k) => (
            <Dial
              key={k}
              label={k === "fadeIn" ? "Fade in" : "Fade out"}
              min={0}
              max={Math.min(5, span)}
              step={0.05}
              value={song[k] ?? 0}
              display={(song[k] ?? 0).toFixed(2) + " s"}
              change={(n) => change({ [k]: n })}
            />
          ))}
        </details>
      </div>
    </div>
  );
}
