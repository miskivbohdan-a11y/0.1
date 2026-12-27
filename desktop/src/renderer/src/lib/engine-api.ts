import type {
  EngineMetrics,
  Languages,
  Mode,
  ModelCard,
  ModelStatus,
  PhraseView,
  RecordingList,
  Route,
  SourceCredit,
  SynthesisResult,
  TextToSignOutcome,
  TrainingJob,
} from './engine-types';

export class EngineApiError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/** Typed client for the local engine. */
export class EngineApi {
  readonly #baseUrl: string;
  readonly token: string;

  constructor(baseUrl: string, token: string) {
    this.#baseUrl = baseUrl;
    this.token = token;
  }

  async #request(method: string, path: string, body?: unknown): Promise<Response> {
    const bytes = body instanceof Uint8Array;
    let response: Response;
    try {
      response = await fetch(this.#baseUrl + path, {
        method,
        headers: {
          authorization: `Bearer ${this.token}`,
          ...(body !== undefined && {
            'content-type': bytes ? 'application/octet-stream' : 'application/json',
          }),
        },
        ...(body !== undefined && {
          body: bytes ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body),
        }),
      });
    } catch {
      throw new EngineApiError('engine_unreachable', 'The engine is not responding.');
    }
    if (!response.ok) {
      const error = (await response.json().catch(() => null)) as {
        code?: string;
        message?: string;
      } | null;
      throw new EngineApiError(
        error?.code ?? 'engine_error',
        error?.message ?? 'The engine could not do that.',
      );
    }
    return response;
  }

  async #json<T>(method: string, path: string, body?: unknown): Promise<T> {
    return (await this.#request(method, path, body)).json() as Promise<T>;
  }

  languages = () => this.#json<Languages>('GET', '/v1/languages');
  models = () => this.#json<ModelStatus[]>('GET', '/v1/models');
  metrics = () => this.#json<EngineMetrics>('GET', '/v1/metrics');

  route(mode: Mode, spoken: string, sign: string | null): Promise<Route> {
    const query = new URLSearchParams({ mode, spoken, ...(sign && { sign }) });
    return this.#json('GET', `/v1/route?${query}`);
  }

  installModel = (id: string) => this.#json<ModelStatus>('POST', `/v1/models/${id}/install`);
  cancelModel = (id: string) => this.#json<ModelStatus>('POST', `/v1/models/${id}/cancel`);
  removeModel = (id: string) => this.#json<ModelStatus>('DELETE', `/v1/models/${id}`);

  synthesize = (body: { text: string; language: string; voice: string | null; speed: number }) =>
    this.#json<SynthesisResult>('POST', '/v1/speech/synthesize', body);

  textToSign = (body: {
    text: string;
    written_language: string;
    sign_language: string;
    variant: string | null;
    source_confirmed: boolean;
  }) => this.#json<TextToSignOutcome>('POST', '/v1/translate/text-to-sign', body);

  phrases = (language: string) => this.#json<PhraseView[]>('GET', `/v1/sign/${language}/phrases`);

  recordingLists = (language: string) =>
    this.#json<RecordingList[]>('GET', `/v1/sign/${language}/recording-lists`);

  async removePhrase(language: string, id: string): Promise<void> {
    await this.#request('DELETE', `/v1/sign/${language}/phrases/${id}`);
  }

  async removePack(kind: 'spoken' | 'sign', id: string): Promise<void> {
    await this.#request('DELETE', `/v1/packs/${kind}/${id}`);
  }

  phraseModel = (language: string) =>
    this.#json<ModelCard | null>('GET', `/v1/sign/${language}/model`);
  enablePhraseModel = (language: string, enabled: boolean) =>
    this.#json<ModelCard>('POST', `/v1/sign/${language}/model`, { enabled });
  async removePhraseModel(language: string): Promise<void> {
    await this.#request('DELETE', `/v1/sign/${language}/model`);
  }

  training = () => this.#json<TrainingJob | null>('GET', '/v1/training');
  createTraining = (body: {
    sign_language: string;
    messages: { id: string; texts: Record<string, string> }[];
    sources: SourceCredit[];
  }) => this.#json<TrainingJob>('POST', '/v1/training', body);
  /** `message` null: signing outside the list, or movement without signing. */
  async addTrainingClip(
    job: string,
    clip: { signer: string; message: string | null },
    frames: Uint8Array<ArrayBuffer>,
  ): Promise<void> {
    const query = new URLSearchParams({
      signer: clip.signer,
      ...(clip.message && { message: clip.message }),
    });
    await this.#request('POST', `/v1/training/${job}/clips?${query}`, frames);
  }
  startTraining = (job: string) => this.#json<TrainingJob>('POST', `/v1/training/${job}/start`);
  async cancelTraining(job: string): Promise<void> {
    await this.#request('DELETE', `/v1/training/${job}`);
  }

  async video(path: string): Promise<Blob> {
    return (await this.#request('GET', path)).blob();
  }

  socket(path: '/v1/speech/stream' | '/v1/sign/stream'): WebSocket {
    const socket = new WebSocket(this.#baseUrl.replace(/^http/, 'ws') + path);
    socket.binaryType = 'arraybuffer';
    return socket;
  }
}
