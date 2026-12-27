# Releasing

`npm run dist` builds an installer for the system it runs on. Build each one on its own system, or use `.github/workflows/build.yml`.

The Windows installer can also be built on Linux with `npm run dist:windows`. This needs Wine with 32-bit support, and the result still has to be checked on Windows.

| System | Result | Tested |
|---|---|---|
| Linux x64 | `.AppImage`, `.deb` | Built, installed and run |
| Windows x64 | `.exe` (NSIS) | Built on Linux; installer and engine checked under Wine, not yet on real Windows |
| macOS | `.dmg` for the chip of the build machine | Configuration only |

## Before the first release

1. Replace the placeholders: `appId` and `maintainer` in `electron-builder.yml`, `homepage` in `package.json`.
2. Choose a licence. See [THIRD_PARTY.md](THIRD_PARTY.md).
3. Raise `version` in `package.json` and `engine/pyproject.toml`.
4. Run all tests on each system, with a real microphone and camera.

## Windows signing

Without a signature, SmartScreen warns users. You need a code-signing certificate from a public authority or Azure Artifact Signing. The private key has to be in a hardware token or cloud service, so a plain file is no longer issued. Configure it under `win` in `electron-builder.yml`: [electron-builder guide](https://www.electron.build/code-signing-win).

## macOS signing and notarization

Unsigned apps are blocked by Gatekeeper. You need:

- An Apple Developer Program membership and a **Developer ID Application** certificate, given as `CSC_LINK` and `CSC_KEY_PASSWORD`.
- An App Store Connect API key for notarization: `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`. Set `notarize: true` under `mac`.
- Hardened runtime, which is already on, with `packaging/entitlements.mac.plist`.

The bundled Python and its libraries must be signed too. electron-builder signs binaries inside the app; check the result:

```bash
codesign --verify --deep --strict dist/mac*/Gestura.app
```

```bash
spctl --assess --type execute --verbose dist/mac*/Gestura.app
```

## Linux

Ubuntu 23.10 and newer restrict user namespaces, which Electron's sandbox needs. The `.deb` handles this; the AppImage may refuse to start there. Prefer the `.deb` on Ubuntu, and never work around it with `--no-sandbox`.

Keep signing secrets in the CI secret store, never in the repository.
