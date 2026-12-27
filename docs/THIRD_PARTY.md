# Third-party software and models

This list is a working aid, not legal advice. Check it before a release.

## Needs a decision

- **eSpeak NG** (GPL-3.0) is bundled through `espeakng-loader` and prepares text for the English, German, French and Italian voices. Distributing an installer that contains it brings GPL duties, such as offering the source code, and can affect which licence Gestura itself may use. Decide before publishing: use a GPL-compatible licence, move eSpeak NG into a separate download, or use the voices of the operating system. The Ukrainian voice does not need it.
- **Piper voices** Alba, Thorsten, Siwis and Paola were fine-tuned from a voice whose training data has restrictive terms. The app marks them "Check the licence before commercial use". Ukrainian and the US English voice LJ are not affected.

## In the installer

| Component | Licence |
|---|---|
| Electron, React, Vite, zod | MIT |
| Lucide icons | ISC |
| Golos Text font | OFL-1.1 |
| MediaPipe Tasks and the Holistic model | Apache-2.0 |
| sherpa-onnx | Apache-2.0 |
| ONNX Runtime, Silero VAD | MIT |
| Python | PSF-2.0 |
| FastAPI, Pydantic | MIT |
| Uvicorn, HTTPX, NumPy, psutil, websockets | BSD-3-Clause |
| num2words | LGPL-2.1 |
| eSpeak NG | GPL-3.0 |

`npm run dist` also puts `REQUIREMENTS.txt` with every Python package and version next to the engine.

## Downloaded by the user

| Model | Licence |
|---|---|
| NVIDIA Parakeet TDT 0.6B v3 | CC BY 4.0, attribution required |
| OpenAI Whisper base, small | MIT |
| Piper voices | Differs by voice; shown in the app |

## Test data

FLEURS (CC BY 4.0) is used to measure accuracy and is not included. `desktop/tests/fixtures/speech-en.wav` was made with the LJ voice.
