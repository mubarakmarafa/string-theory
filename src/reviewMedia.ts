import { composition, type Resolve } from "./composition.ts";
import { centre } from "./frames.mjs";
import type { Board, Crop, Framing, MediaPiece } from "./model";
import { speechIntervals } from "./music.ts";
import { SpeechPace } from "./speechPace.ts";
import { prepareScore } from "./scoreAudio.ts";
import { activePerformance, takeFile } from "./sources.mjs";
import { performanceAudio } from "./performanceAudio.ts";
import { measuredRead, recordingSeconds } from "./timing.mjs";

export function reviewPlan(board: Board, resolve?: Resolve, frame?: Framing) {
  const plan = composition(
    board,
    (ref) => {
      const child = resolve?.(ref);
      if (!child) throw Error("A linked composition is unavailable.");
      return child;
    },
    frame,
  );
  if (!plan.pictures.length)
    throw Error("Add a shot to this composition to download a video.");
  const { pictures, duration } = plan;
  if (
    pictures.some((p, i) => p.start > (pictures[i - 1]?.end ?? 0) + 1e-6) ||
    pictures.at(-1)!.end + 1e-6 < duration
  )
    throw Error("Part of this composition has no picture.");
  const [w, h] = (frame?.format ?? "16:9").split(":").map(Number);
  const unit = 720 / Math.min(w, h);
  return {
    ...plan,
    width: w * unit,
    height: h * unit,
    beds: plan.beds.filter((bed) => bed.volume > 0),
    voices: plan.voices.filter((cue) => cue.line.sound?.volume !== 0),
  };
}

export type ReviewSource = MediaPiece & { name: string };

// Repeated spans of the same layer can rewind one decoder. Two uses of
// a take at the same time share the download but need independent clocks.
export function reviewSources(plan: ReturnType<typeof reviewPlan>) {
  const pictures: ReviewSource[] = plan.pictures.map(
    ({ shot, trim, start, end }) => ({
      image: shot.image,
      name: shot.name,
      look: shot.look,
      trim,
      duration: end - start,
    }),
  );
  const layers = new Map<string, ReviewSource[]>();
  for (const { key, graphic, start, end } of plan.layers) {
    if (graphic.style !== "media" || !graphic.opacity) continue;
    if (!graphic.media?.length)
      throw Error("The source for “" + graphic.name + "” is missing.");
    const sources = layers.get(key) ?? [];
    let elapsed = 0;
    for (const [i, piece] of graphic.media.entries()) {
      if (elapsed >= end - start) break;
      sources[i] ??= { ...piece, name: graphic.name };
      elapsed += piece.duration;
    }
    layers.set(key, sources);
  }
  return { pictures, layers, all: pictures.concat(...layers.values()) };
}

// Cover the frame, then zoom about the same anchor as the preview.
export function pictureBox(
  width: number,
  height: number,
  ratio: number,
  crop: Crop = centre,
) {
  const w = (Math.max(width, height * ratio) * crop.zoom) / 100;
  const h = w / ratio;
  return [
    ((width - w) * crop.x) / 100,
    ((height - h) * crop.y) / 100,
    w,
    h,
  ] as const;
}

type Lookup = (
  text: string,
  voice: number,
) => Promise<Blob | string | undefined>;

// A buffer rate change transposes the speaker. Use the same overlapping
// speech windows as the live call so speed changes preserve the voice.
function pacedRead(
  clock: AudioContext,
  buffer: AudioBuffer,
  trim: number,
  rate: number,
) {
  if (rate === 1) return { buffer, offset: trim };
  const start = Math.round(trim * buffer.sampleRate);
  const length = Math.max(1, Math.round((buffer.length - start) / rate));
  const output = clock.createBuffer(
    buffer.numberOfChannels,
    length,
    buffer.sampleRate,
  );
  for (let i = 0; i < buffer.numberOfChannels; i++) {
    const pace = new SpeechPace(buffer.sampleRate);
    const speech = pace.push(buffer.getChannelData(i).subarray(start), rate);
    const track = output.getChannelData(i);
    track.set(speech.subarray(0, length));
    if (speech.length < length)
      track.set(
        pace.finish().subarray(0, length - speech.length),
        speech.length,
      );
  }
  return { buffer: output, offset: 0 };
}

export async function prepareReviewMix(
  { beds, voices }: ReturnType<typeof reviewPlan>,
  signal: AbortSignal,
  clips: Map<string, string>,
  lookup: Lookup,
  output?: { clock: AudioContext; destination: AudioNode },
) {
  signal.throwIfAborted();
  if (!output) {
    if (beds.length || voices.length)
      throw Error("This browser can’t include the audio in a video.");
    const play = await prepareScore([], signal, clips);
    return () => play([], 0).time;
  }
  const { clock, destination } = output;
  const [play, reads] = await Promise.all([
    prepareScore(beds, signal, clips, output),
    Promise.all(
      voices.map(async (cue) => {
        const { line, start, scope } = cue;
        const { text, voice, name, sound } = line;
        const performance = activePerformance(line);
        const source = performance
          ? (await performanceAudio(performance)).source
          : (takeFile(text, voice) ??
            (await lookup(text, voice).catch(() => undefined)));
        signal.throwIfAborted();
        if (!source)
          throw Error(
            "Preview “" + name + "” first to make its voice available.",
          );
        let buffer: AudioBuffer;
        try {
          const audio =
            typeof source === "string"
              ? await fetch(source, { signal })
              : source;
          if (audio instanceof Response && !audio.ok) throw Error();
          buffer = await clock.decodeAudioData(await audio.arrayBuffer());
        } catch {
          signal.throwIfAborted();
          throw Error("Couldn’t read the audio for “" + name + "”.");
        }
        const { end } = measuredRead(
          cue,
          recordingSeconds(line) ?? buffer.duration,
        );
        const trim = sound?.start ?? 0,
          rate = sound?.rate ?? 1;
        const phrases = beds.some((bed) => bed.music?.duck)
          ? speechIntervals(buffer.getChannelData(0), buffer.sampleRate)
              .filter((p) => p.end > trim)
              .map((p) => ({
                start: start + Math.max(0, p.start - trim) / rate,
                end: Math.min(end, start + (p.end - trim) / rate),
              }))
          : undefined;
        return {
          line: line.id,
          scope,
          start,
          end,
          sound,
          phrases,
          ...pacedRead(clock, buffer, trim, rate),
        };
      }),
    ),
  ]);
  return () => {
    signal.throwIfAborted();
    const origin = clock.currentTime;
    const { time } = play(reads, 0);
    for (const read of reads) {
      const source = clock.createBufferSource();
      const gain = clock.createGain();
      source.buffer = read.buffer;
      gain.gain.value = read.sound?.volume ?? 1;
      source.connect(gain).connect(destination);
      source.start(origin + read.start, read.offset);
      source.stop(origin + read.end);
    }
    return time;
  };
}
