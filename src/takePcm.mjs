// One mono PCM16 take fits the studio's JSON body limit, even after base64.
export const takeRate = 44_100;
export const takeLimit = 30;
export const takeSamples = takeRate * takeLimit;
export const takeFrame = takeRate / 50;

/** @param {Int16Array} frame */
export function energy(frame) {
  let sum = 0,
    power = 0;
  for (const s of frame) {
    sum += s;
    power += s * s;
  }
  // A stationary offset in a silent input is not a performance.
  return Math.sqrt(
    Math.max(0, power / frame.length - (sum / frame.length) ** 2),
  );
}

// Use the actual recording to estimate quiet. Preserve the intake before a
// whisper and a little space after it. Never shorten a pause inside the line.
/** @param {Int16Array} pcm */
export function takeBounds(pcm) {
  const minimum = takeRate / 10;
  if (pcm.length < minimum || pcm.length > takeSamples) return;
  const levels = [];
  for (let i = 0; i < pcm.length; i += takeFrame)
    levels.push(energy(pcm.subarray(i, i + takeFrame)));
  // One isolated click is not a read. Once there is a sustained sound,
  // use a lower threshold for its soft edges than for detecting it.
  if (!levels.some((v, i) => v >= 12 && levels[i + 1] >= 12)) return;
  const floor = levels.toSorted((a, b) => a - b)[Math.floor(levels.length / 8)];
  const gate = Math.max(
    2,
    Math.min(128, Math.max(12, floor * 2), Math.max(...levels) * 0.018),
  );
  const first = levels.findIndex((v, i) => v >= gate && levels[i + 1] >= gate);
  if (first < 0) return;
  const last = levels.findLastIndex(
    (v, i) => v >= gate && levels[i - 1] >= gate,
  );
  // Leave 60 ms of lead-in and 80 ms of decay around the outer edges.
  return {
    from: Math.max(0, Math.min(pcm.length - minimum, (first - 3) * takeFrame)),
    to: Math.min(pcm.length, (last + 1 + 4) * takeFrame),
  };
}
