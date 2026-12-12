// Reduce each take to its envelope for the overview. Run after replacing audio.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
const takes = {};
for (let voice = 0; voice < 2; voice++)
  for (let line = 0; line < 4; line++) {
    const key = voice + "-" + line;
    const bytes = execFileSync("ffmpeg", [
      "-v",
      "error",
      "-i",
      "public/take-" + key + ".mp3",
      "-ac",
      "1",
      "-ar",
      "8000",
      "-f",
      "f32le",
      "-",
    ]);
    const samples = new Float32Array(
      bytes.buffer,
      bytes.byteOffset,
      bytes.length / 4,
    );
    const peaks = Array.from({ length: 62 }, (_, i) => {
      const part = samples.slice(
        (i * samples.length) / 62,
        ((i + 1) * samples.length) / 62,
      );
      return Math.sqrt(part.reduce((sum, s) => sum + s * s, 0) / part.length);
    });
    const max = Math.max(...peaks);
    takes[key] = peaks.map((p) => Math.round(3 + 16 * Math.sqrt(p / max)));
  }
writeFileSync("src/peaks.json", JSON.stringify(takes) + "\n");
