# Roadmap

The hard part of Gestura is not software. It is data that signers agreed to share, models trained separately for each sign language, and judgement by Deaf people. This order puts them first.

## 0. Foundation (this version)

Offline speech in both directions, captions, conversation mode, camera tracking, phrase recordings, language packs, honest status everywhere. [Training](TRAINING.md) of models for fixed messages, from own films and permitted videos. A recording mode with consent, 60 draft phrases for a hospital reception in USL, DGS and International Sign, a [filming guide](recording/guide.uk.md) and a [consent form](recording/consent.uk.md), both in Ukrainian.

## 1. Work with the Deaf community

- Find partner organisations for one language first. The focus is on USL, DGS and International Sign; which comes first depends on which community wants to take part.
- Pay Deaf advisers and signers. Give them a say over what is built and the right to stop a feature.
- Test the current app with Deaf and hearing pairs in one real setting, such as a reception desk.
- Translate the interface; it is English only today. Offer explanations in the sign languages themselves.

**Done when** an advisory group has agreed on goals, consent rules and the first setting.

## 2. Useful phrase recordings

- Choose 100 to 200 complete messages for that setting together with signers.
- Record, review and publish them with consent and credit.
- Test understanding with signers who did not take part.

**Done when** at least three native signers confirm the recordings in use.

## 3. Data for recognition

- Settle rights for existing data. Many research sets exclude commercial use, and broadcast sets often show interpreters instead of native signers. Each sign language pack lists known sets and what is unclear.
- Start small: film the reception phrases with about ten signers under Record phrases, let other signers check them, add lessons whose creators agreed, and train under Train. This can only lead to recognising listed phrases, not to free translation.
- Collect continuous conversation where data is missing, above all for USL. Include regions, ages, skin tones, left-handed signers and everyday cameras.
- Keep test signers and recordings separate from training from the first day.

**Done when** one language has documented, legally usable data with separate test signers.

## 4. First recognition model for free signing, one language, one setting

- Train on landmark sequences of whole sentences, including face and body. The training for fixed messages in this version is not enough for that. Compare with a published method on a public benchmark first.
- Report uncertainty and ask back when unsure.
- Let native signers judge meaning as described in [EVALUATION.md](EVALUATION.md). Release as experimental.

**Done when** the evaluation is published, including mistakes.

## 5. Translation into signing

- Start with templates that signers design, for example times and places inside recorded messages, only where this stays natural signing.
- Explore an avatar only with a grammar-aware model and facial grammar. Many Deaf people object to poor avatars; their judgement decides whether it ships.

## 6. More languages

Repeat steps 1 to 4 for each language. Experience and software carry over; data, models and evaluations do not.

## Smaller next steps

- Better Swiss German speech recognition, once a dialect model with a suitable licence is found and tested on dialect speakers.
- Real microphones, noisy rooms and several speakers. Today's accuracy tests use clear read sentences.
- Testing with screen readers and switch controls by the people who use them.
- Automatic updates, after the app is signed.
