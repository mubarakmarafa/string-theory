import type { MusicCard } from "./model.ts";
import { cueStart, isEffect, trackLength } from "./tracks.mjs";

export type ReadInterval = {
  start: number;
  end: number;
  line: string;
  scope?: string;
  sound?: { volume?: number };
  phrases?: { start: number; end: number }[];
};
export type MusicSpan = { start: number; end: number; scope?: string };
export type Level = { time: number; gain: number };
export { initialDuck } from "./mixSpec.mjs";

export function musicSpans(tracks: MusicCard[], duration: number) {
  const spans: (MusicSpan & { music: MusicCard })[] = [];
  const songs = tracks.filter(
    (m) => !isEffect(m.track) && trackLength(m.track),
  );
  // Share short edits equally. When one recording runs out, divide the
  // remaining time among the longer ones before repeating the playlist.
  const lengths = songs.map((m) => trackLength(m.track)).sort((a, b) => a - b);
  let room = duration,
    share = 0;
  for (const [i, length] of lengths.entries()) {
    share = room / (lengths.length - i);
    if (share <= length) break;
    room -= length;
  }
  for (let i = 0, start = 0; songs.length && start < duration; i++) {
    const music = songs[i % songs.length];
    const end = start + Math.min(share, trackLength(music.track));
    const stop = end + 1e-9 >= duration ? duration : end;
    spans.push({ music, start, end: stop });
    start = stop;
  }
  for (const music of tracks) {
    if (!isEffect(music.track)) continue;
    const start = cueStart(music.at);
    if (start < duration)
      spans.push({
        music,
        start,
        end: Math.min(duration, start + trackLength(music.track)),
      });
  }
  return spans;
}

// Treat short gaps between syllables as speech. Let a long pause breathe.
// Audio is reduced to time ranges once, before playback, never per frame.
export function speechIntervals(samples: Float32Array, sampleRate: number) {
  const size = Math.max(1, Math.round(sampleRate * 0.02));
  const energy: number[] = [];
  let peak = 0;
  for (let at = 0; at < samples.length; at += size) {
    let sum = 0;
    for (let i = at; i < at + size && i < samples.length; i++)
      sum += samples[i] * samples[i];
    energy.push(sum / size);
    peak = Math.max(peak, sum / size);
  }
  const result: { start: number; end: number }[] = [];
  const threshold = Math.max(1e-7, peak * 0.0004);
  for (let i = 0; i < energy.length; i++) {
    if (energy[i] < threshold) continue;
    const start = (i * size) / sampleRate,
      end = Math.min(samples.length, (i + 1) * size) / sampleRate;
    const prior = result.at(-1);
    if (prior && start - prior.end < 0.35) prior.end = end;
    else result.push({ start, end });
  }
  return result;
}

export function speakTimes(read: ReadInterval) {
  return read.sound?.volume === 0
    ? []
    : (read.phrases ?? [{ start: read.start, end: read.end }]);
}

export function musicLevel(curve: Level[], time: number) {
  let left = curve[0];
  if (!left) return 0;
  if (time <= left.time) return left.gain;
  for (const point of curve.slice(1)) {
    if (time <= point.time)
      return (
        left.gain +
        ((point.gain - left.gain) * (time - left.time)) /
          (point.time - left.time)
      );
    left = point;
  }
  return left.gain;
}

// The inspector and Web Audio consume the same points. Intersect adjacent
// release and attack ramps so a small gap cannot jump back to full volume.
export function musicCurve(
  song: MusicCard,
  span: MusicSpan,
  reads: ReadInterval[],
): Level[] {
  const { start, end } = span,
    { volume, duck } = song;
  // Keep a cue's recorded attack. A tiny ramp softens a cut-off tail.
  if (isEffect(song.track))
    return [
      { time: start, gain: volume },
      { time: Math.max(start, end - 0.005), gain: volume },
      { time: end, gain: 0 },
    ];
  const fadeIn = Math.min(end - start, song.fadeIn || 0.015);
  const fadeOut = Math.min(end - start - fadeIn, song.fadeOut || 0.08);
  const attack = duck?.attack ?? 0,
    release = duck?.release ?? 0;
  const low = duck
    ? Math.min(volume, Math.max(duck.floor, volume * 10 ** (-duck.depth / 20)))
    : volume;
  const points = new Set([start, end, start + fadeIn, end - fadeOut]);
  const speech = duck
    ? reads
        .filter(
          (r) =>
            !duck.lines ||
            (r.scope === span.scope && duck.lines.includes(r.line)),
        )
        .flatMap(speakTimes)
        .filter(
          (r) =>
            r.start - attack < end &&
            r.end + release > start &&
            r.end > r.start,
        )
        .sort((a, b) => a.start - b.start)
    : [];
  for (let i = 0; i < speech.length; i++) {
    const s = speech[i],
      next = speech[i + 1];
    for (const t of [s.start - attack, s.start, s.end, s.end + release])
      points.add(t);
    const gap = next && next.start - s.end;
    if (gap > 0 && gap < attack + release)
      points.add(s.end + (gap * release) / (attack + release));
  }
  function sample(t: number) {
    let amount = 1;
    for (const s of speech) {
      const distance =
        t < s.start
          ? (s.start - t) / attack
          : t > s.end
            ? (t - s.end) / release
            : 0;
      amount = Math.min(amount, distance);
    }
    const fade = Math.max(
      0,
      Math.min(
        1,
        fadeIn ? (t - start) / fadeIn : 1,
        fadeOut ? (end - t) / fadeOut : 1,
      ),
    );
    return (low + (volume - low) * amount) * fade;
  }
  // During a fade, two linear changes multiply. Sample those short regions
  // more closely so the visible curve and the scheduled gain still agree.
  if (speech.length)
    for (const [a, b] of [
      [start, start + fadeIn],
      [end - fadeOut, end],
    ])
      for (let t = a + 0.025; t < b; t += 0.025) points.add(t);
  return [...points]
    .filter((t) => t >= start && t <= end)
    .sort((a, b) => a - b)
    .map((time) => ({ time, gain: sample(time) }));
}
