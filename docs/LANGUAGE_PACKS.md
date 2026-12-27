# Language packs and recordings

Each language is a folder with a `pack.json`. The app finds packs at start, so a new language needs no code. Users can add one under **Languages → Add language pack**.

```text
language-packs/spoken/uk/pack.json
language-packs/sign/ukl/pack.json
language-packs/sign/ukl/phrases/phrases.json
```

The formats are described in `schemas/`. Copy an existing pack, change it, then run:

```bash
npm run validate-packs
```

A pack holds the language code, regional variants, dictionary and dataset references with their licences, a configuration for each capability, evaluation results and a version. Sign language packs also hold the written languages of the community, linguistic facts that any provider must respect, and a phrase library. Codes for sign languages follow ISO 639-3: `ukl` USL, `sgg` DSGS, `gsg` DGS, `ase` ASL, `bfi` BSL, `fsl` LSF, `ise` LIS, `ils` International Sign.

`priority` sets the place in menus. Languages below 100 stand under "Main languages".

## Lists of phrases to film

`recording_lists` names files with messages that signers film for training (Record phrases in the app). See `language-packs/sign/ukl/recording/hospital-reception.json` and `schemas/recording-list.schema.json`. Each message has its text in several written languages; `written_language` must be among them. Each text is a meaning, not words to copy. Keep the items `other_signing` and `no_signing`: without them a model cannot learn to say that it does not know. Set `review` to approved only after native signers checked the list.

## Support status

| Status | Meaning |
|---|---|
| `production_ready` | Evidence is in the pack. For signing: judged by at least three native signers |
| `experimental` | It works, with known limits |
| `planned` | The interface exists, something is missing |
| `unavailable` | It does not work. The pack must not name a provider |

The app shows the status together with what is installed. When approved recordings are added, text to signing changes from planned to experimental by itself.

## Recordings

One recording shows one complete message as a signer would say it. Never cut single signs and put them together.

Each recording needs:

1. **Consent** from the signer in writing: where it is shown, for how long, how to withdraw it. Pay signers for their work.
2. **Credit** as the signer wants it.
3. **Approval** by a native signer other than the one in the video. Without it the recording stays a draft and is never shown.
4. **All wordings** that mean exactly this. The app matches a sentence only when it is the same apart from capitals, spaces and punctuation.
5. **Region and context**, for example "at a reception desk", when they matter.

Film the whole upper body with some space around it, a plain background, even light on face and hands, and 50 frames per second if the camera can do it. Use MP4 (H.264) or WebM.

Add single recordings in the app under **Languages**, or many through `phrases.json` in a pack.
