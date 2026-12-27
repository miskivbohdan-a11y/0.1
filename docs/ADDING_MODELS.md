# Adding AI models

## Speech

Add the model to `engine/gestura/models/catalog.json` with fixed URLs, sizes, SHA-256 checksums and licence, then name it in the packs of its languages, best first. Another engine needs a class that implements `SpeechRecognizer` or `SpeechSynthesizer`.

## Sign recognition

For a fixed list of messages no code is needed: see [TRAINING.md](TRAINING.md). A model trained that way is used before the providers described here.

For everything else, check before writing code:

- **Data rights.** The licence of the training data allows this use, and the signers agreed to it.
- **The right language.** The model was trained on this sign language, with its regional variation.
- **Continuous signing.** It reads whole sentences, including face, head and body.
- **Confidence.** It can report when it is unsure.

Then:

1. Implement `SignRecognizer`. It gets a `LandmarkSequence`: positions of hands, face and upper body with times. `sign_recognition/landmarks.py` describes the layout.
2. Implement `SignToTextTranslator`. A model that goes straight from signing to text can pass its result through `representation`.
3. Register both in `engine/gestura/providers.py`.
4. Name the providers in the language pack with status `experimental`.
5. Evaluate it with native signers as described in [EVALUATION.md](EVALUATION.md) and record the results in the pack.

The interface needs no change: the router, the app and the uncertainty handling already use these results.

Train with PyTorch and export to ONNX, so the app does not have to include PyTorch. Models that need raw video instead of positions would change what the privacy text promises; discuss that first.

## Text to signing and avatars

Implement `TextToSignTranslator`. It returns a `SignPlan` for the whole message. Extend the plan with what the grammar needs, such as spatial references and facial grammar, and implement a `SignGenerator` that understands it. The app chooses how to show a result by its `kind`; add the new kind in `renderer/src/rendering/sign-output-view.tsx`.

Looking up words and joining their clips is not translation and must not be added, not even as a fallback.
