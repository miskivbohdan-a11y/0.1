import { randomUUID } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { basename } from 'node:path';
import { channels, events } from '@shared/channels';
import {
  type AppInfo,
  type AppMetrics,
  historyEntrySchema,
  historyQuerySchema,
  type MediaKind,
  mediaKindSchema,
  newPhraseSchema,
  type Result,
} from '@shared/ipc';
import { newPersonSchema, newTakeSchema, takeVideoSchema } from '@shared/recording';
import { settingsPatchSchema } from '@shared/settings';
import {
  clipFramesSchema,
  languageIdSchema,
  messageIdSchema,
  messageTextsSchema,
  newClipSchema,
  newSourceSchema,
} from '@shared/training';
import { app, type BrowserWindow, dialog, ipcMain, systemPreferences } from 'electron';
import { z } from 'zod';
import { EngineRequestError, type EngineSupervisor } from './engine/supervisor';
import { mediaAccess, mediaStatus, openExternal, sameOrigin } from './security';
import type { HistoryStore } from './storage/history-store';
import type { RecordingStore } from './storage/recording-store';
import type { SettingsStore } from './storage/settings-store';
import type { TrainingStore } from './storage/training-store';

type Context = {
  origin: string;
  window: () => BrowserWindow | null;
  engine: EngineSupervisor;
  settings: SettingsStore;
  history: HistoryStore;
  recordings: RecordingStore;
  training: TrainingStore;
};

const consentText: Record<MediaKind, { message: string; detail: string }> = {
  microphone: {
    message: 'Allow Gestura to use the microphone?',
    detail:
      'Speech is turned into text on this computer. Audio is not saved and is not sent over the internet. The microphone is on only while a session is running.\n\nYou can change this in Settings → Privacy.',
  },
  camera: {
    message: 'Allow Gestura to use the camera?',
    detail:
      'Hand, face and body positions are measured on this computer. Video is not sent over the internet. It is saved only under Record phrases, when you press Record and then Keep. The camera is on only while you see its preview.\n\nYou can change this in Settings → Privacy.',
  },
};

export function registerIpc(context: Context): void {
  const { engine, settings, history, recordings, training } = context;
  /** Chosen files stay here; the page only gets a random handle for each. */
  const chosenVideos = new Map<string, string>();

  const handle = <A extends z.ZodType[]>(
    channel: string,
    schemas: [...A],
    run: (...args: { [I in keyof A]: z.infer<A[I]> }) => unknown,
  ) => {
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      const frame = event.senderFrame;
      const trusted =
        frame !== null &&
        frame === event.sender.mainFrame &&
        event.sender === context.window()?.webContents &&
        sameOrigin(frame.url, context.origin);
      if (!trusted) throw new Error(`${channel}: refused`);
      if (args.length !== schemas.length) throw new Error(`${channel}: wrong arguments`);
      const parsed = schemas.map((schema, index) => {
        const result = schema.safeParse(args[index]);
        // Name the field, never the value: it may be private.
        if (!result.success) {
          const field = result.error.issues[0]?.path.join('.') || 'value';
          throw new Error(`${channel}: invalid ${field}`);
        }
        return result.data;
      });
      return run(...(parsed as { [I in keyof A]: z.infer<A[I]> }));
    });
  };

  const guarded = async <T>(action: () => Promise<T>): Promise<Result<T>> => {
    try {
      return { ok: true, value: await action() };
    } catch (error) {
      if (error instanceof EngineRequestError) {
        return { ok: false, code: error.code, message: error.message };
      }
      throw error;
    }
  };

  handle(channels.engineState, [], () => engine.state);
  handle(channels.engineRestart, [], () => engine.restart());

  handle(channels.settingsGet, [], () => settings.get());
  handle(channels.settingsUpdate, [settingsPatchSchema], (patch) => {
    const updated = settings.update(patch);
    if (patch.historyRetentionDays !== undefined) history.prune(updated.historyRetentionDays);
    context.window()?.webContents.send(events.settings, updated);
    return updated;
  });

  handle(channels.mediaStatus, [], () => mediaStatus(settings));
  handle(channels.mediaRequest, [mediaKindSchema], async (kind) => {
    const window = context.window();
    if (window && ['ask', 'denied'].includes(mediaAccess(settings, kind))) {
      const { response } = await dialog.showMessageBox(window, {
        type: 'question',
        ...consentText[kind],
        buttons: ['Allow', "Don't allow"],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
      });
      settings.setConsent(kind, response === 0 ? 'granted' : 'denied');
      if (response === 0 && process.platform === 'darwin') {
        await systemPreferences.askForMediaAccess(kind);
      }
    }
    return mediaStatus(settings);
  });
  handle(channels.mediaRevoke, [mediaKindSchema], (kind) => {
    settings.setConsent(kind, 'ask');
    return mediaStatus(settings);
  });

  handle(channels.historyStatus, [], async () => ({
    enabled: settings.get().historyEnabled,
    encryptionAvailable: await history.encryptionAvailable(),
    count: history.count(),
  }));
  handle(channels.historyList, [historyQuerySchema], (query) => history.list(query));
  handle(channels.historyAdd, [historyEntrySchema], (entry) =>
    // Checked here as well as in the page: the setting is a promise to the user.
    settings.get().historyEnabled ? history.add(entry) : false,
  );
  handle(channels.historyRemove, [z.number().int().positive()], (id) => history.remove(id));
  handle(channels.historyClear, [], () => history.clear());

  handle(channels.packImport, [], async () => {
    const window = context.window();
    if (!window) return { ok: true, value: null };
    const { filePaths } = await dialog.showOpenDialog(window, {
      title: 'Choose a language pack folder',
      message: 'Choose the folder that contains pack.json',
      properties: ['openDirectory'],
    });
    const path = filePaths[0];
    if (!path) return { ok: true, value: null };
    return guarded(() => engine.adminPost<{ name: string }>('/v1/packs/import', { path }));
  });

  handle(channels.phraseChooseVideo, [], async () => {
    const window = context.window();
    if (!window) return null;
    const { filePaths } = await dialog.showOpenDialog(window, {
      title: 'Choose a recording',
      filters: [{ name: 'Video', extensions: ['mp4', 'webm'] }],
      properties: ['openFile'],
    });
    const path = filePaths[0];
    if (!path) return null;
    const id = randomUUID();
    chosenVideos.clear();
    chosenVideos.set(id, path);
    return { handle: id, fileName: basename(path) };
  });
  handle(channels.phraseAdd, [newPhraseSchema], (input) =>
    guarded(async () => {
      const videoPath = chosenVideos.get(input.videoHandle);
      if (!videoPath) throw new EngineRequestError('no_video', 'Choose the video file again.');
      const added = await engine.adminPost<{ playable: boolean }>(
        `/v1/sign/${input.signLanguage}/phrases`,
        {
          video_path: videoPath,
          phrase: {
            id: input.id,
            meanings: { [input.writtenLanguage]: input.meanings },
            video: `${input.id}.mp4`,
            variant: input.variant,
            context: input.context,
            signer: {
              credit: input.signerCredit,
              consent_confirmed: input.consentConfirmed,
              consent_reference: input.consentReference,
            },
            review: input.reviewer
              ? {
                  status: 'approved',
                  reviewer: input.reviewer,
                  reviewer_is_native_signer: true,
                  reviewed_on: new Date().toISOString().slice(0, 10),
                }
              : { status: 'draft' },
            licence: input.licence,
          },
        },
      );
      chosenVideos.delete(input.videoHandle);
      return { playable: added.playable };
    }),
  );

  handle(channels.recordingState, [], () => recordings.state());
  handle(channels.recordingAddPerson, [newPersonSchema], (person) => recordings.addPerson(person));
  handle(channels.recordingRemovePerson, [z.number().int().positive()], (id) =>
    recordings.removePerson(id),
  );
  handle(channels.recordingAddTake, [newTakeSchema, takeVideoSchema], (take, video) =>
    recordings.addTake(take, video),
  );
  // Ids become file names, so only real UUIDs pass.
  handle(channels.recordingReadTake, [z.uuid()], (id) => recordings.readTake(id));
  handle(channels.recordingRemoveTake, [z.uuid()], (id) => recordings.removeTake(id));
  handle(channels.recordingExport, [], async () => {
    const window = context.window();
    if (!window) return null;
    const { filePaths } = await dialog.showOpenDialog(window, {
      title: 'Choose a folder on an encrypted disk',
      properties: ['openDirectory', 'createDirectory'],
    });
    return filePaths[0] ? recordings.export(filePaths[0]) : null;
  });

  handle(channels.trainingState, [], () => training.state());
  handle(channels.trainingAddSource, [newSourceSchema], (source) => training.addSource(source));
  handle(channels.trainingRemoveSource, [z.number().int().positive()], (id) =>
    training.removeSource(id),
  );
  handle(channels.trainingAddMessage, [languageIdSchema, messageTextsSchema], (language, texts) =>
    training.addMessage(language, texts),
  );
  handle(channels.trainingChangeMessage, [messageIdSchema, messageTextsSchema], (id, texts) =>
    training.changeMessage(id, texts),
  );
  handle(channels.trainingRemoveMessage, [messageIdSchema], (id) => training.removeMessage(id));
  handle(channels.trainingAddClip, [newClipSchema, clipFramesSchema], (clip, frames) =>
    training.addClip(clip, frames),
  );
  handle(channels.trainingReadClip, [z.uuid()], (id) => training.readClip(id));
  handle(channels.trainingRemoveClip, [z.uuid()], (id) => training.removeClip(id));

  handle(
    channels.appInfo,
    [],
    (): AppInfo => ({
      version: app.getVersion(),
      platform: `${process.platform} ${process.arch}`,
      electron: process.versions.electron ?? '',
      packaged: app.isPackaged,
    }),
  );
  handle(channels.appMetrics, [], (): AppMetrics => {
    const processes = app.getAppMetrics();
    return {
      // Electron reports a share of all cores; the engine reports a share of one.
      cpuPercent:
        availableParallelism() * processes.reduce((sum, p) => sum + p.cpu.percentCPUUsage, 0),
      memoryBytes: processes.reduce((sum, p) => sum + p.memory.workingSetSize * 1024, 0),
    };
  });
  handle(channels.openExternal, [z.string()], (url) => openExternal(url));
}
