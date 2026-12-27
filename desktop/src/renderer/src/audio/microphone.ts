import workletUrl from './pcm-worklet.js?url';

export const SAMPLE_RATE = 16_000;

export type MicrophoneBlock = { pcm: Int16Array<ArrayBuffer>; level: number };

/** An open microphone. Nothing is recorded: blocks go to one listener and are then dropped. */
export class Microphone {
  readonly #stream: MediaStream;
  readonly #context: AudioContext;

  private constructor(stream: MediaStream, context: AudioContext) {
    this.#stream = stream;
    this.#context = context;
  }

  static async open(
    deviceId: string | null,
    onBlock: (block: MicrophoneBlock) => void,
    onEnded: () => void,
  ): Promise<Microphone> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId && { deviceId: { exact: deviceId } }),
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    const context = new AudioContext({ sampleRate: SAMPLE_RATE });
    try {
      await context.audioWorklet.addModule(workletUrl);
      const node = new AudioWorkletNode(context, 'gestura-pcm', { numberOfOutputs: 0 });
      node.port.onmessage = (event: MessageEvent<MicrophoneBlock>) => onBlock(event.data);
      context.createMediaStreamSource(stream).connect(node);
      stream.getAudioTracks()[0]?.addEventListener('ended', onEnded);
      await context.resume();
      return new Microphone(stream, context);
    } catch (error) {
      for (const track of stream.getTracks()) track.stop();
      void context.close();
      throw error;
    }
  }

  /** Switches the device off, so the system's microphone light goes out too. */
  close(): void {
    for (const track of this.#stream.getTracks()) track.stop();
    void this.#context.close();
  }
}
