import { safeStorage } from 'electron';

/** Protects the history key with the operating system's credential store. */
export interface KeyVault {
  available(): Promise<boolean>;
  wrap(secret: string): Promise<Buffer>;
  unwrap(wrapped: Buffer): Promise<string>;
}

/** macOS Keychain, Windows DPAPI, or a Linux secret service such as GNOME Keyring or KWallet. */
export const systemKeyVault: KeyVault = {
  async available() {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) return false;
    // Without a keyring, Linux falls back to a hard-coded password. That is not protection.
    return process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text';
  },
  wrap: (secret) => safeStorage.encryptStringAsync(secret),
  unwrap: async (wrapped) => (await safeStorage.decryptStringAsync(wrapped)).result,
};
