# Privacy and security

## What happens to data

| Data | Where it goes |
|---|---|
| Microphone audio | Local engine, in memory, then dropped |
| Camera video | Stays in the window. Only body positions go to the local engine |
| Films made under Record phrases | Encrypted files on this computer, only after consent |
| Movement for training | Encrypted in the database. Never leaves the computer |
| Trained models | Plain files on this computer. They hold no video, but come from people's movement |
| Text | On screen. Saved only when the user turns history on |
| History | SQLite on this computer, encrypted |
| Measurements | In memory until the app closes |

No online AI service is used. The app connects to the internet only when the user installs a model (from GitHub, as listed in `catalog.json`) or opens a link. There is no telemetry. The spell checker is off, because it would download dictionaries from Google. Nothing from conversations is used for training.

If an online provider is ever added, the app must say so before the first use and per session.

## Permissions and indicators

Gestura asks before the first use of the microphone and of the camera, on top of the system's own question. Permission can be withdrawn in Settings. While a device is on, the app shows it in words, colour and a light. Pause turns the device off, not only the processing.

## History

Off by default. Each entry is encrypted with AES-256-GCM. The key is protected by macOS Keychain, Windows DPAPI or a Linux secret service. Without one, history is not available: nothing is stored unprotected. Entries are deleted after 30 days unless changed. Settings are stored in plain text; they hold no conversation content.

## Films for training

Record phrases is the one place where Gestura keeps video, because its purpose is a training set. A person can only be filmed after an adult's signed consent was entered, with separate choices for training, showing and sharing. Nothing is stored until someone presses Keep.

- Films and details are encrypted like history. Without a key store, filming is not available. If the key cannot be read, nothing is deleted.
- Gestura asks for no name. A code links the films to the paper form, which should be kept elsewhere.
- Deleting a person deletes all their films. Only the bare code and the date stay, so that exported copies can be found (`withdrawn.csv`).
- Exported copies are not encrypted. The app says so first; protecting and deleting them is up to the team.

Under Train, films and video files are measured on this computer. Gestura keeps the positions of hands and body and 52 numbers for facial expression, encrypted. It keeps neither the video file nor the 478 face points, because those could identify a person. Movement can still give someone away, so treat it as personal data.

- For every video, people must state why they may use it. Gestura cannot check this.
- Clips disappear with their film, video or person. A model that was already trained does not forget; train it again or delete it.

The consent form in `recording/consent.uk.md` is a draft that a lawyer has not checked.

## Security measures

- `contextIsolation` and `sandbox` on, `nodeIntegration` off, strict content security policy without remote sources.
- IPC checks the sender and validates every argument. The page never receives file paths.
- Navigation, new windows and all permissions except approved media are refused.
- The engine listens on 127.0.0.1 only and needs a random token per launch. Calls with file paths need a second token that the page does not have.
- Models have fixed versions and SHA-256 checksums. Archives are unpacked with path checks.
- Release builds have Node.js debugging and `RunAsNode` disabled and check the integrity of the app archive where the system supports it.

End-to-end tests cover isolation, permissions, refusal without a key store and encryption on disk.

## Not covered

Other programs running under the same user account can read memory and files of that user. No outside security audit has taken place.
