import type { GesturaBridge } from '@shared/ipc';

declare global {
  interface Window {
    readonly gestura: GesturaBridge;
  }
}
