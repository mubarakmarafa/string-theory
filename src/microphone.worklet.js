// The device clock may run at 44.1 or 48 kHz. Integrate over each wire
// sample, carrying fractional boundaries through the render blocks.
class Microphone extends AudioWorkletProcessor {
  constructor({ processorOptions: { rate, frameSize } }) {
    super();
    this.ratio = sampleRate / rate;
    this.remaining = this.ratio;
    this.sum = 0;
    this.frame = new DataView(new ArrayBuffer(frameSize * 2));
    this.offset = 0;
    this.port.onmessage = () => {
      // A stop can land between full frames. Acknowledge even an empty tail.
      if (this.offset) {
        this.port.postMessage(this.frame.buffer.slice(0, this.offset));
        this.offset = 0;
      }
      this.port.postMessage(null);
    };
  }

  process(inputs) {
    const mono = inputs[0][0];
    if (!mono) return true;
    for (const sample of mono) {
      let weight = 1;
      while (weight > 1e-9) {
        const part = Math.min(weight, this.remaining);
        this.sum += sample * part;
        weight -= part;
        this.remaining -= part;
        if (this.remaining > 1e-9) break;
        const pcm = Math.round((this.sum / this.ratio) * 32768);
        this.frame.setInt16(
          this.offset,
          Math.max(-32768, Math.min(32767, pcm)),
          true,
        );
        this.offset += 2;
        this.remaining = this.ratio;
        this.sum = 0;
        if (this.offset === this.frame.byteLength) {
          const bytes = this.frame.buffer;
          this.frame = new DataView(new ArrayBuffer(this.offset));
          this.offset = 0;
          this.port.postMessage(bytes, [bytes]);
        }
      }
    }
    return true;
  }
}

registerProcessor("microphone", Microphone);
