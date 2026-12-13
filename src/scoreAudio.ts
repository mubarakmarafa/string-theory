import type { Bed } from "./composition";
import type { MusicCard } from "./model";
import {
  musicCurve,
  musicLevel,
  type ReadInterval,
  type Level,
} from "./music.ts";

function automate(
  clock: AudioContext,
  level: AudioParam,
  origin: number,
  points: Level[],
  from: number,
  live = false,
) {
  // Replace the remaining ramp without pausing the preview or seeking.
  const elapsed = clock.currentTime - origin;
  // A future cue can start at its new level even on its first transient.
  const ramp = live && elapsed >= from;
  const start = Math.max(from, elapsed) + (ramp ? 0.012 : 0);
  if (live) level.cancelScheduledValues(clock.currentTime);
  if (ramp) {
    level.setValueAtTime(level.value, clock.currentTime);
    level.linearRampToValueAtTime(musicLevel(points, start), origin + start);
  } else
    level.setValueAtTime(
      musicLevel(points, start),
      Math.max(0, origin + start),
    );
  for (const p of points)
    if (p.time > start) level.linearRampToValueAtTime(p.gain, origin + p.time);
}

// A crossfade and a fade at the edge of a clip multiply. Evaluate both
// envelopes at the chosen in-point, including previews started mid-cut.
function schedule(
  clock: AudioContext,
  origin: number,
  bed: Bed,
  buffer: AudioBuffer,
  reads: ReadInterval[],
  from: number,
  destination: AudioNode = clock.destination,
) {
  const { start, end, offset, volume, cross, envelope } = bed;
  const source = clock.createBufferSource(),
    level = clock.createGain();
  source.buffer = buffer;
  source.connect(level);
  const at = Math.max(start, from);
  const update = (music: MusicCard, live = true) =>
    automate(
      clock,
      level.gain,
      origin,
      musicCurve(music, bed, reads),
      at,
      live,
    );
  if (bed.music) update(bed.music, false);
  else if (cross)
    automate(
      clock,
      level.gain,
      origin,
      [
        { time: cross.from, gain: cross.incoming ? 0 : volume },
        { time: cross.to, gain: cross.incoming ? volume : 0 },
      ],
      at,
    );
  else level.gain.value = volume;
  if (!bed.music && envelope && (envelope.attack || envelope.release)) {
    const output = clock.createGain();
    const { attack, release } = envelope;
    automate(
      clock,
      output.gain,
      origin,
      [
        ...(attack ? [{ time: envelope.start, gain: 0 }] : []),
        { time: envelope.start + attack, gain: 1 },
        { time: envelope.end - release, gain: 1 },
        ...(release ? [{ time: envelope.end, gain: 0 }] : []),
      ],
      at,
    );
    level.connect(output).connect(destination);
  } else level.connect(destination);
  source.start(Math.max(0, origin + at), offset + at - start);
  source.stop(Math.max(0, origin + end));
  return update;
}

export async function prepareScore(
  beds: Bed[],
  signal: AbortSignal,
  clips: Map<string, string>,
  output?: { clock: AudioContext; destination: AudioNode },
) {
  if (!beds.length && !output)
    return (_reads: ReadInterval[], from: number) => {
      const origin = performance.now();
      return {
        time: () => from + (performance.now() - origin) / 1000,
        update: (_music: MusicCard) => {},
      };
    };
  // A recording supplies its own clock and routes the mix away from the speakers.
  const clock = output?.clock ?? new AudioContext();
  if (!output)
    signal.addEventListener("abort", () => void clock.close(), { once: true });
  const buffers = new Map<string, AudioBuffer>();
  const loading = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
  const files = new Set(beds.map((b) => b.file));
  await Promise.all([
    clock.resume(),
    ...Array.from(files, async (file) => {
      const response = await fetch(file, { signal: loading });
      if (!response.ok) throw Error("Couldn’t load the soundtrack. Try again.");
      const blob = await response.blob();
      buffers.set(file, await clock.decodeAudioData(await blob.arrayBuffer()));
      // Reuse the source download for the picture decoder. A cancelled
      // preparation cannot publish URLs into the next edit.
      signal.throwIfAborted();
      if (file.endsWith(".webm")) clips.set(file, URL.createObjectURL(blob));
    }),
  ]).catch(() => {
    signal.throwIfAborted();
    throw Error(
      "Couldn’t play the soundtrack. Check your audio and try again.",
    );
  });
  return (reads: ReadInterval[], from: number) => {
    signal.throwIfAborted();
    const origin = clock.currentTime - from;
    const mixers: ((m: MusicCard) => void)[] = [];
    for (const bed of beds) {
      if (bed.end <= from) continue;
      // Let a read finish over the next shot. Resume camera sound at its
      // matching position instead of playing the start of the file late.
      const spill =
        bed.file.endsWith(".webm") &&
        reads.find(
          (r) =>
            r.start < bed.start && r.end > bed.start && r.sound?.volume !== 0,
        );
      if (spill && spill.end >= bed.end) continue;
      const audible = spill
        ? {
            ...bed,
            start: spill.end,
            offset: bed.offset + spill.end - bed.start,
            envelope: {
              start: spill.end,
              end: bed.end,
              attack: Math.min(0.025, (bed.end - spill.end) / 2),
              release: Math.min(
                bed.envelope?.release ?? 0,
                (bed.end - spill.end) / 2,
              ),
            },
          }
        : bed;
      const update = schedule(
        clock,
        origin,
        audible,
        buffers.get(bed.file)!,
        reads,
        from,
        output?.destination,
      );
      if (bed.music && !bed.scope)
        mixers.push((song) => {
          if (song.id === bed.music?.id && clock.currentTime < origin + bed.end)
            update(song);
        });
    }
    return {
      time: () => clock.currentTime - origin,
      update: (song: MusicCard) => mixers.forEach((update) => update(song)),
    };
  };
}
