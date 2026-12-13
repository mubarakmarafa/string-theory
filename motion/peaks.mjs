// Run after replacing prepared audio. Derive the take IDs from the same
// files the player requests so a new cast cannot erase an earlier one.
import { execFileSync } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import { trackLength, trackNames } from "../src/tracks.mjs";

const rate = 8000;
function decode(file) {
  const bytes = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      "public/" + file,
      "-ac",
      "1",
      "-ar",
      String(rate),
      "-f",
      "f32le",
      "-",
    ],
    { maxBuffer: 16 * 1024 * 1024 },
  );
  return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
}

const takes = {};
const seconds = {};
for (const name of readdirSync("public").sort((a, b) =>
  a.localeCompare(b, "en", { numeric: true }),
)) {
  const match = /^take-(\d+-\d+)\.mp3$/.exec(name);
  if (!match) continue;
  const samples = decode(name);
  seconds[match[1]] = +(samples.length / rate).toFixed(4);
  const peaks = Array.from({ length: 62 }, (_, i) => {
    const part = samples.subarray(
      (i * samples.length) / 62,
      ((i + 1) * samples.length) / 62,
    );
    return Math.sqrt(part.reduce((sum, s) => sum + s * s, 0) / part.length);
  });
  const max = Math.max(...peaks) || 1;
  takes[match[1]] = peaks.map((p) => Math.round(3 + 16 * Math.sqrt(p / max)));
}

// A score or a cue can be moved against the cut, so use a real clock
// here. The last bar can contain less than 50 ms.
const tracks = trackNames.map((name, i) => {
  const samples = decode("music-" + i + ".mp3");
  const count = Math.ceil(trackLength(i) * 20);
  if (Math.abs(samples.length / rate - trackLength(i)) > 0.03)
    throw Error("Check the length of " + name);
  const step = rate / 20;
  const peaks = Array.from({ length: count }, (_, k) =>
    samples
      .subarray(k * step, (k + 1) * step)
      .reduce((max, v) => Math.max(max, Math.abs(v)), 0),
  );
  const max = Math.max(...peaks) || 1;
  return peaks.map((p) => Math.round((100 * p) / max));
});
writeFileSync("src/take-seconds.json", JSON.stringify(seconds) + "\n");
writeFileSync("src/peaks.json", JSON.stringify(takes) + "\n");
writeFileSync("src/music-peaks.json", JSON.stringify(tracks) + "\n");
