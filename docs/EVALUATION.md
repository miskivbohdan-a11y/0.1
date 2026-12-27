# Evaluation

## Speech recognition

Measured on 27 December 2026 with the dev part of [FLEURS](https://arxiv.org/abs/2205.12446): sentences read aloud by native speakers. WER is the share of wrong, missing or added words after removing capitals and punctuation. "Noise" is white noise added at the given ratio.

| Language | Model | Audio | Clips | WER | 95% interval | CER |
|---|---|---|---|---|---|---|
| de | Parakeet TDT 0.6B v3 | clean | 100 | 6.2% | 4.8–7.6% | 2.2% |
| de | Parakeet TDT 0.6B v3 | noise, SNR 0 dB | 40 | 49.1% | 41.2–57.9% | 26.5% |
| de | Parakeet TDT 0.6B v3 | noise, SNR 5 dB | 40 | 24.9% | 19.3–32.6% | 11.4% |
| de | Whisper base | clean | 100 | 22.8% | 19.4–26.6% | 7.5% |
| de | Whisper small | clean | 100 | 10.6% | 8.7–12.6% | 3.7% |
| en | Parakeet TDT 0.6B v3 | clean | 100 | 7.2% | 5.4–8.9% | 3.4% |
| en | Parakeet TDT 0.6B v3 | noise, SNR 0 dB | 40 | 24.7% | 19.3–30.0% | 13.9% |
| en | Parakeet TDT 0.6B v3 | noise, SNR 5 dB | 40 | 15.2% | 11.7–19.6% | 7.2% |
| en | Whisper base | clean | 100 | 12.2% | 10.0–14.5% | 5.2% |
| en | Whisper small | clean | 100 | 7.4% | 5.6–9.1% | 3.1% |
| fr | Parakeet TDT 0.6B v3 | clean | 100 | 5.3% | 4.0–6.9% | 2.1% |
| fr | Parakeet TDT 0.6B v3 | noise, SNR 0 dB | 40 | 42.1% | 35.6–48.3% | 25.5% |
| fr | Parakeet TDT 0.6B v3 | noise, SNR 5 dB | 40 | 26.8% | 20.4–33.3% | 14.6% |
| fr | Whisper base | clean | 100 | 31.3% | 27.0–36.0% | 13.3% |
| fr | Whisper small | clean | 100 | 14.4% | 12.3–16.7% | 5.7% |
| it | Parakeet TDT 0.6B v3 | clean | 100 | 3.3% | 2.4–4.2% | 1.3% |
| it | Parakeet TDT 0.6B v3 | noise, SNR 0 dB | 40 | 11.3% | 8.7–13.7% | 4.7% |
| it | Parakeet TDT 0.6B v3 | noise, SNR 5 dB | 40 | 4.7% | 3.1–6.4% | 1.8% |
| it | Whisper base | clean | 100 | 19.1% | 16.8–21.5% | 5.0% |
| it | Whisper small | clean | 100 | 8.7% | 6.9–10.5% | 2.3% |
| uk | Parakeet TDT 0.6B v3 | clean | 100 | 8.1% | 6.6–9.8% | 2.1% |
| uk | Parakeet TDT 0.6B v3 | noise, SNR 0 dB | 40 | 48.5% | 40.4–57.9% | 23.4% |
| uk | Parakeet TDT 0.6B v3 | noise, SNR 5 dB | 40 | 27.8% | 22.2–34.5% | 10.6% |
| uk | Whisper base | clean | 100 | 48.8% | 45.6–51.8% | 14.9% |
| uk | Whisper small | clean | 100 | 25.0% | 21.9–27.8% | 7.4% |

What this means:

- Parakeet is the default because it is better or equal in every language here and reports its confidence. Whisper is the smaller download or for Swiss German.
- These are read sentences in clear recordings. Conversations, dialects, several speakers, distant microphones and names will give more errors.
- Swiss German has not been measured.
- Whisper sometimes repeats itself without end or invents text in silence. Voice detection, a length limit and a repetition check catch most of this, not all.

### When the app asks "Is this right?"

Parakeet gives a probability for each word part. The app asks below an average of 0.92. "Good" sentences have at most 10% wrong words, "bad" ones more than 30%.

| Ask below | Good sentences asked about | Bad sentences asked about |
|---|---|---|
| 0.8 | 0.0% of 505 | 53.1% of 143 |
| 0.85 | 0.0% of 505 | 69.2% of 143 |
| 0.9 | 0.2% of 505 | 87.4% of 143 |
| 0.92 | 0.8% of 505 | 91.6% of 143 |
| 0.95 | 2.6% of 505 | 95.8% of 143 |

The limit was chosen on the same recordings that this table shows, so real use may differ. About one in twelve bad sentences still passes without a question. That is why the text always stays visible and can be checked by both people.

### Repeat it

```bash
cd engine
```

```bash
uv run python -m evaluation.fetch_fleurs ../build/fleurs
```

```bash
uv run python -m evaluation.evaluate_speech --model parakeet-tdt-0.6b-v3 --language uk --models-dir MODELS --fleurs-dir ../build/fleurs --output uk.jsonl
```

```bash
uv run python evaluation/summarize.py uk.jsonl
```

`MODELS` is the `engine/models` folder in Gestura's data folder. `--packs` writes the results into the language packs, where the app shows them.

## Performance

Measured on a virtual server with 4 processor cores and **no graphics card**, using a simulated microphone and camera. One run; use it as a rough guide.

| Situation | App | Engine | |
|---|---|---|---|
| Idle | 1% of one core, 0.5 GB | below 1%, 0.1 GB | |
| Listening with Parakeet | 9%, 0.7 GB | 65%, 0.85 GB | Text 0.7 s after the last word |
| Camera tracking | 109%, 1.2 GB | 1%, 0.85 GB | Camera 30 fps, tracking 8 fps, 0.11 s per frame |

App memory adds up all Electron processes and counts shared parts more than once. Eight frames per second are too few for recognising signing; a graphics card is needed for that and has not been tested yet. **Settings → Performance** shows live numbers.

```bash
GESTURA_MEASURE=1 GESTURA_TEST_MODELS=MODELS GESTURA_TEST_PERSON_VIDEO=person.mjpeg npm run test:e2e -- performance
```

## Sign language

### Training of fixed messages

No sign language model is included, so there is no accuracy for USL, DGS or International Sign. The training itself was compared with a published method, using the same published body positions of 100 ASL signs (WLASL100, from the [SPOTER release](https://github.com/matyasbohacek/spoter)):

| Method | First guess right, 258 test clips |
|---|---|
| [SPOTER, 2022](https://openaccess.thecvf.com/content/WACV2022W/HADCV/html/Bohacek_Sign_Pose-Based_Transformer_for_Word-Level_Sign_Language_Recognition_WACVW_2022_paper.html) | 63.2% |
| Gestura, five networks as in the app | 62.8% |

Settings were chosen on the validation clips; the test clips were used once. The data allows no commercial use, so it is not part of Gestura and no model was kept. This shows that the training works about as well as a simple published method. It says nothing about sentences, about other sign languages or about signers in front of an everyday camera. Newer methods reach much higher values.

The app reports its own test on people who were not in training, and refuses to use a model with fewer than 20 such clips or with less than 90% right answers. The limit for answering is chosen on the same clips, so real use will be somewhat worse than the report.

### Judgement by people

For anything beyond that technical test, this is the minimum:

- **Judges are Deaf native signers** of that language and region, at least three, paid, and not involved in making the system.
- **Whole messages in context.** For signing to text, judges compare meaning, not wording. For text to signing, people who have not seen the source say what they understood.
- **Report meaning errors separately**, above all negation, questions, numbers, names, and who did what to whom.
- **Test people and topics that were not in the training data**, including left-handed signers and different ages, regions and skin tones.
- **Publish failures** and how often the system asks back.

Scores such as BLEU can help during development but never justify a status. High accuracy on isolated signs says little about sentences, because grammar uses space, face and movement between signs. The pack format enforces this.
