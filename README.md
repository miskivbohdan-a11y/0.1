# Gestura

A desktop app that helps Deaf and hard-of-hearing people and people who do not sign talk to each other. Speech, camera tracking and translation run on the user's own computer.

**Gestura does not translate sign language freely.** It turns speech into text, speaks typed text, plays human-recorded signed phrases once you add them, and follows signing with the camera. You can train it to recognise a **fixed list of messages** from your own films and from videos you may use. No trained model is included, and the app says so wherever it matters. [docs/ROADMAP.md](docs/ROADMAP.md) explains the way ahead.

The main languages are Ukrainian Sign Language with Ukrainian, German Sign Language with German, and International Sign, for which English is the default written language. The others stay available.

## What works

| Feature | State |
|---|---|
| Speech to text: Ukrainian, English, German, French, Italian | Works offline after one download. Experimental. [Measured accuracy](docs/EVALUATION.md) |
| Swiss German speech | Experimental and not measured. Whisper treats it as German and writes Standard German. No voice |
| Text to speech in the same five languages | Works offline. Experimental |
| Captions, conversation mode, typed input | Works |
| Text to signing (USL, DGS, International Sign, DSGS, ASL, BSL, LSF, LIS) | Plays approved human recordings of complete phrases. **None are included** |
| Signing to text | Camera tracking of hands, face and upper body works. Messages are recognised only after you [train a model](docs/TRAINING.md); until then translation is unavailable |
| Record phrases | Films consenting signers: encrypted, guided, in Ukrainian, German or English, with a draft list of 60 phrases each for USL, DGS and International Sign |
| Train | Turns films and permitted video files into clips and trains a model on this computer. Tested on people it has not seen. **Experimental; tried with test material only, not with real signers** |
| Avatar | Does not exist. The interface for it does |
| Demo mode | Sample text, labelled on every screen, never mixed with real results |

Uncertain speech is never passed on by itself: the app shows it and asks the user to confirm, correct or repeat it.

## Install

Build the installers with the commands below. They are not signed yet, so Windows and macOS will warn; see [docs/RELEASING.md](docs/RELEASING.md).

On first start, open **Dashboard → Set-up** and install a speech model (488 MB) and a voice (about 65 MB). After that Gestura works without internet.

## Develop

You need [Node.js](https://nodejs.org) 22.12 or newer and [uv](https://docs.astral.sh/uv/), which also fetches Python 3.12.

```bash
npm ci
```

```bash
npm run setup
```

```bash
npm run dev
```

| Command | What it does |
|---|---|
| `npm start` | Builds and runs the app |
| `npm test` | Desktop unit tests |
| `npm run test:engine` | Engine tests. Set `GESTURA_TEST_MODELS` to include real speech models |
| `npm run test:e2e` | Runs the real app with a simulated microphone and camera |
| `npm run lint` | Style and accessibility rules |
| `npm run validate-packs` | Checks every language pack |
| `npm run schemas` | Regenerates `schemas/` |
| `npm run dist` | Installer for the current system, in `dist/` |
| `npm run test:packaged -- PATH` | Checks an installed or unpacked build |

On Linux, tests without a screen need `xvfb-run -a` in front. Electron refuses to run as root.

## Project structure

```text
desktop/src/main        Electron main process: window, permissions, storage, engine supervisor
desktop/src/preload     The only bridge between the page and the system
desktop/src/renderer    React interface, microphone, camera tracking
desktop/src/shared      Validated contract between the two
desktop/tests           Unit and end-to-end tests
engine/gestura          Python engine (FastAPI): speech, translation routing, packs, models
engine/evaluation       Accuracy measurements
language-packs          One folder per spoken and signed language
schemas                 JSON schemas of the packs
packaging               Icon and macOS entitlements
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Language packs and recordings](docs/LANGUAGE_PACKS.md)
- [Training a model](docs/TRAINING.md)
- [Adding AI models](docs/ADDING_MODELS.md)
- [Evaluation](docs/EVALUATION.md)
- [Privacy and security](docs/PRIVACY_AND_SECURITY.md)
- [Releasing, signing and notarization](docs/RELEASING.md)
- [Roadmap](docs/ROADMAP.md)
- [Third-party licences](docs/THIRD_PARTY.md)

Gestura does not replace a qualified interpreter, above all in medical, legal and emergency situations.

The project has no licence yet. Its owner needs to choose one before others can use the code; read the note on eSpeak NG in [docs/THIRD_PARTY.md](docs/THIRD_PARTY.md) first.
