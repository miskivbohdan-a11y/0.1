# Architecture

```text
┌ Electron ────────────────────────────────────────────┐      ┌ Python engine ─────────────┐
│ Main process               Window (sandboxed)        │      │ FastAPI on 127.0.0.1       │
│  settings, history    IPC   React interface          │ HTTP │  language registry         │
│  permissions       ◄──────► microphone ─ PCM ────────┼─────►│  speech recognition        │
│  engine supervisor  zod     camera ► MediaPipe       │  WS  │  speech synthesis          │
│        │                      worker ─ landmarks ────┼─────►│  sign segmentation, routing│
└────────┼─────────────────────────────────────────────┘      │  phrase library, models    │
         └── starts, watches, restarts, two access tokens ───►└────────────────────────────┘
```

## Processes

- **Main process** (`desktop/src/main`) owns everything with system access. It starts the engine on a free port with two random tokens per launch. The page gets one; the other, needed for calls that take file paths, stays in the main process.
- **Window** (`desktop/src/renderer`) has no Node.js access. `desktop/src/shared` holds the whole contract; the main process checks the sender and every argument.
- **Engine** (`engine/gestura`) does the AI work. It ends when the desktop app ends and is restarted after a crash.

## Data flow

**Speech to signing.** Microphone → 16 kHz audio over WebSocket → voice detection (Silero) cuts sentences → recogniser → uncertainty checks → transcript. Unclear text waits for the user. Settled text goes to the text-to-sign translator, which returns a sign plan; a generator turns the plan into something to show, today a human recording.

**Signing to text.** Camera → MediaPipe Holistic in a worker → 1746 numbers per frame (both hands, 33 body points, 478 face points, 52 face movements, time) → WebSocket → the engine cuts continuous movement into utterances and measures head, brow and mouth movement → the model trained on this computer, if one is switched on, otherwise recogniser → sign-to-text translator. The last two have no provider yet, so without an own model the result is `unavailable` with a reason. Video never leaves the window.

**Training.** Film or video file → the same MediaPipe worker → movement without face points, encrypted in the main process → sent to the engine for one training run → model files in the engine's folder. The engine keeps no clips.

**Conversation** uses both directions with one language pair. **Captions** use speech recognition alone.

## Modules

| Module | Interface | Provider today |
|---|---|---|
| Speech recognition | `speech_recognition/base.py` | sherpa-onnx with Parakeet or Whisper |
| Speech synthesis | `speech_synthesis/base.py` | sherpa-onnx with Piper voices |
| Sign recognition | `sign_recognition/base.py` | none |
| Sign to text | `sign_to_text/base.py` | none |
| Fixed messages | `training/` | small network in NumPy, trained by the user |
| Text to sign | `text_to_sign/base.py` | phrase library: whole phrases only |
| Sign generation | `sign_generation/base.py` | human recordings |
| Rendering | `renderer/src/rendering` | video player |
| Languages | `languages/` | packs from `language-packs/` and the user's own |
| Models | `models/` | catalogue with fixed versions and checksums |

`pipeline/router.py` combines them per language pair and reports what is ready and why something is not.

## Honesty rules in code

- Every result is `ok`, `uncertain` or `unavailable` with a reason. The engine has no demo result; sample data exists only in `renderer/src/demo`.
- A pack cannot call a sign capability production ready without an evaluation by at least three native signers. Automatic scores and isolated-sign accuracy do not count.
- Similar phrases are offered, never played by themselves. Recordings are never joined into sentences.
- Text that nobody confirmed is not translated, spoken or saved.
- Automatic sign-language identification can only be switched on for a validated model.

## Decisions

| Decision | Why |
|---|---|
| ONNX models, no PyTorch in the app | PyTorch adds gigabytes. Train with PyTorch, then export to ONNX |
| Own network code in NumPy for training | Works in the installed app without PyTorch. Enough for fixed messages; free translation needs more |
| Tracking in the window, not in Python | Video stays in one process and only positions are sent |
| Parakeet before Whisper | Better on all five languages here and reports its confidence. Whisper has no usable confidence |
| Bundled Python, not PyInstaller | Plain files are easier to sign, check and debug |
| SQLite from Node.js | No native module to rebuild for every Electron version |
