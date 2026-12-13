// The wire carries 24 kHz mono PCM. Playing it faster on an audio buffer
// would also raise the speaker's pitch. Overlap adjacent 20 ms pieces,
// choosing a nearby join whose waveform matches the previous piece.
const empty = new Float32Array();

function match(
  input: Float32Array,
  previous: number,
  at: number,
  hop: number,
  radius: number,
) {
  let best = at,
    score = -Infinity;
  for (let p = Math.max(0, at - radius); p <= at + radius; p += 2) {
    let dot = 0,
      power = 0;
    for (let i = 0; i < hop; i += 4) {
      const x = input[p + i];
      dot += x * input[previous + i];
      power += x * x;
    }
    const value = dot / Math.sqrt(power + 1e-9);
    if (
      value > score ||
      (value === score && Math.abs(p - at) < Math.abs(best - at))
    ) {
      best = p;
      score = value;
    }
  }
  return best;
}

export class SpeechPace {
  private buffer: Float32Array = empty;
  private position = 0;
  private overlap = -1;
  private readonly hop: number;
  private readonly radius: number;
  private readonly fade: Float32Array;

  constructor(sampleRate = 24000) {
    this.hop = Math.round(sampleRate * 0.02);
    this.radius = Math.round(sampleRate * 0.0075);
    this.fade = Float32Array.from(
      { length: this.hop },
      (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / this.hop),
    );
  }

  push(input: Float32Array, pace: number) {
    // The ordinary speaking rate needs neither processing nor extra latency.
    if (pace === 1 && !this.buffer.length) return input;
    const { hop, radius, fade } = this;
    const data = new Float32Array(this.buffer.length + input.length);
    data.set(this.buffer);
    data.set(input, this.buffer.length);
    const output = new Float32Array(Math.ceil(data.length / pace) + hop);
    let written = 0;
    while (Math.round(this.position) + radius + 2 * hop <= data.length) {
      const target = Math.round(this.position);
      const from =
        this.overlap < 0
          ? target
          : match(data, this.overlap, target, hop, radius);
      for (let i = 0; i < hop; i++) {
        const sample = data[from + i];
        output[written++] =
          this.overlap < 0
            ? sample
            : data[this.overlap + i] * (1 - fade[i]) + sample * fade[i];
      }
      this.overlap = from + hop;
      this.position += hop * pace;
    }
    const used = Math.max(
      0,
      Math.min(this.overlap, Math.floor(this.position) - radius),
    );
    this.buffer = data.slice(used);
    this.position -= used;
    this.overlap -= used;
    return output.subarray(0, written);
  }

  finish() {
    const tail = this.buffer.subarray(Math.max(0, this.overlap));
    this.buffer = empty;
    this.position = 0;
    this.overlap = -1;
    return tail;
  }
}
