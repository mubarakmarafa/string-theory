import type { Bed } from "./composition";

// All source sound and music share one clock. A cut's outer envelope
// multiplies the crossfade, including when the two ramps overlap.
function schedule(
  clock: AudioContext,
  origin: number,
  bed: Bed,
  buffer: AudioBuffer,
) {
  const { start, end, offset, volume, cross, envelope } = bed;
  const source = clock.createBufferSource();
  source.buffer = buffer;
  const level = clock.createGain();
  source.connect(level);
  level.gain.value = volume;
  if (cross) {
    const { from, to, incoming } = cross;
    const first = Math.max(start, from);
    const last = Math.min(end, to);
    // A very short trim can start in the middle of a J-cut crossfade.
    if (last > first) {
      const mix = (t: number) =>
        (volume * (incoming ? t - from : to - t)) / (to - from);
      level.gain.setValueAtTime(mix(first), origin + first);
      level.gain.linearRampToValueAtTime(mix(last), origin + last);
    }
  }
  if (envelope && (envelope.attack || envelope.release)) {
    const output = clock.createGain();
    const { attack, release } = envelope;
    if (attack) {
      output.gain.setValueAtTime(0, origin + envelope.start);
      output.gain.linearRampToValueAtTime(1, origin + envelope.start + attack);
    }
    if (release) {
      output.gain.setValueAtTime(1, origin + envelope.end - release);
      output.gain.linearRampToValueAtTime(0, origin + envelope.end);
    }
    level.connect(output).connect(clock.destination);
  } else level.connect(clock.destination);
  source.start(origin + start, offset);
  source.stop(origin + end);
}

export async function prepareScore(
  beds: Bed[],
  signal: AbortSignal,
  clips: Map<string, string>,
) {
  if (!beds.length)
    return () => {
      const origin = performance.now();
      return () => (performance.now() - origin) / 1000;
    };
  const clock = new AudioContext();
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
  return (
    reads: { start: number; end: number; sound?: { volume?: number } }[],
  ) => {
    signal.throwIfAborted();
    const origin = clock.currentTime;
    for (const bed of beds) {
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
      schedule(clock, origin, audible, buffers.get(bed.file)!);
    }
    return () => clock.currentTime - origin;
  };
}
