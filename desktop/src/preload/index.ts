import { channels, events } from '@shared/channels';
import type { GesturaBridge } from '@shared/ipc';
import { contextBridge, type IpcRendererEvent, ipcRenderer } from 'electron';

const call = (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args);

function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.off(channel, handler);
}

// Only these named functions reach the page. It never sees ipcRenderer itself.
const bridge: GesturaBridge = {
  engine: {
    state: () => call(channels.engineState),
    restart: () => call(channels.engineRestart),
    onState: (listener) => subscribe(events.engineState, listener),
  },
  settings: {
    get: () => call(channels.settingsGet),
    update: (patch) => call(channels.settingsUpdate, patch),
    onChange: (listener) => subscribe(events.settings, listener),
  },
  media: {
    status: () => call(channels.mediaStatus),
    request: (kind) => call(channels.mediaRequest, kind),
    revoke: (kind) => call(channels.mediaRevoke, kind),
  },
  history: {
    status: () => call(channels.historyStatus),
    list: (query) => call(channels.historyList, query),
    add: (entry) => call(channels.historyAdd, entry),
    remove: (id) => call(channels.historyRemove, id),
    clear: () => call(channels.historyClear),
  },
  packs: { importFolder: () => call(channels.packImport) },
  phrases: {
    chooseVideo: () => call(channels.phraseChooseVideo),
    add: (phrase) => call(channels.phraseAdd, phrase),
  },
  recordings: {
    state: () => call(channels.recordingState),
    addPerson: (person) => call(channels.recordingAddPerson, person),
    removePerson: (id) => call(channels.recordingRemovePerson, id),
    addTake: (take, video) => call(channels.recordingAddTake, take, video),
    readTake: (id) => call(channels.recordingReadTake, id),
    removeTake: (id) => call(channels.recordingRemoveTake, id),
    export: () => call(channels.recordingExport),
  },
  training: {
    state: () => call(channels.trainingState),
    addSource: (source) => call(channels.trainingAddSource, source),
    removeSource: (id) => call(channels.trainingRemoveSource, id),
    addMessage: (language, texts) => call(channels.trainingAddMessage, language, texts),
    changeMessage: (id, texts) => call(channels.trainingChangeMessage, id, texts),
    removeMessage: (id) => call(channels.trainingRemoveMessage, id),
    addClip: (clip, frames) => call(channels.trainingAddClip, clip, frames),
    readClip: (id) => call(channels.trainingReadClip, id),
    removeClip: (id) => call(channels.trainingRemoveClip, id),
  },
  app: {
    info: () => call(channels.appInfo),
    metrics: () => call(channels.appMetrics),
    openExternal: (url) => call(channels.openExternal, url),
  },
};

contextBridge.exposeInMainWorld('gestura', bridge);
