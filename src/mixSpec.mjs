import { isEffect, maxCueStart } from "./tracks.mjs";

export const initialDuck = { depth: 9, attack: 0.14, release: 0.48, floor: 0 };

export const levels = {
  volume: [0, 1, "Music or cue gain. 1 is full level."],
  at: [
    0,
    maxCueStart,
    "Sound cues only. Seconds from the start of the composition. Setting this also places a loose cue in Music.",
  ],
  depth: [
    0,
    24,
    "Positive reduction in dB while speaking, 9 for a natural dip. Zero removes ducking.",
  ],
  attack: [0.01, 1, "Seconds to lower the music ahead of the voice."],
  release: [0.01, 3, "Seconds to bring music back after speech."],
  floor: [0, 1, "Minimum absolute music gain during a dip."],
  fadeIn: [0, 5, "Seconds to fade in the music."],
  fadeOut: [0, 5, "Seconds to fade out the music."],
};
export function inRange(field, value) {
  const range = Object.hasOwn(levels, field) && levels[field];
  return (
    range && Number.isFinite(value) && value >= range[0] && value <= range[1]
  );
}
export function validTargets(lines, ids) {
  return (
    Array.isArray(lines) &&
    lines.length <= 32 &&
    new Set(lines).size === lines.length &&
    lines.every((id) => ids.has(id))
  );
}
export function validMix(song, ids) {
  const { duck, volume, fadeIn, fadeOut, at } = song;
  if (!inRange("volume", volume)) return false;
  if (isEffect(song.track))
    return (
      (at === undefined || inRange("at", at)) &&
      duck === undefined &&
      fadeIn === undefined &&
      fadeOut === undefined
    );
  return (
    at === undefined &&
    (fadeIn === undefined || inRange("fadeIn", fadeIn)) &&
    (fadeOut === undefined || inRange("fadeOut", fadeOut)) &&
    (duck === undefined ||
      (duck &&
        ["depth", "attack", "release", "floor"].every((k) =>
          inRange(k, duck[k]),
        ) &&
        (duck.lines === undefined || validTargets(duck.lines, ids))))
  );
}
