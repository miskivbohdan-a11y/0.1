// Runs on the audio thread: groups samples into 100 ms blocks of 16-bit PCM.
const BLOCK = 1600;

class PcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Int16Array(BLOCK);
    this.used = 0;
    this.energy = 0;
  }

  process([input]) {
    const samples = input[0];
    if (!samples) return true;
    for (const sample of samples) {
      const clipped = Math.max(-1, Math.min(1, sample));
      this.block[this.used++] = clipped * 32767;
      this.energy += clipped * clipped;
      if (this.used === BLOCK) {
        const level = Math.sqrt(this.energy / BLOCK);
        this.port.postMessage({ pcm: this.block, level }, [this.block.buffer]);
        this.block = new Int16Array(BLOCK);
        this.used = 0;
        this.energy = 0;
      }
    }
    return true;
  }
}

registerProcessor('gestura-pcm', PcmProcessor);
