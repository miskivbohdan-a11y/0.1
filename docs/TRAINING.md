# Training a model

Under **Train**, Gestura learns to recognise a fixed list of messages, for example 60 sentences for a hospital reception. It does not learn a language: anything outside the list gets no translation.

## What you need

| | Minimum | Better |
|---|---|---|
| Messages | 2 | A complete list for one situation |
| Clips for each message | 4 | 10 to 30 |
| People | 2, with 20 clips in total for a test | 10 or more, of different ages and regions, some left-handed |
| Clips outside the list | none | As many as for several messages: other signing and ordinary movement |

These numbers are what the app requires and a starting point, not a promise of quality.

## Where clips come from

**Your own films.** Film consenting signers under Record phrases, then press **Prepare films** under Train.

**Videos and lessons from others.** Public does not mean free to use.

1. Find out whether you may use the video: you made it, the creator gave permission, it is in the public domain, or it has a licence that allows adapted works (CC BY, CC BY-SA, CC BY-NC). Licences with "ND" and the standard YouTube licence do not; ask the creator. The people in the video matter too.
2. Get the file from the creator or from a site that offers a download. Gestura has no YouTube downloader: YouTube's terms forbid downloading without its button or permission.
3. Under **Videos → Add video**, enter title, creator, link and the reason. The app has a letter to creators in Ukrainian, German and English.
4. Choose the file. Mark the start and end of each clip, or add an SRT or VTT file and use its lines. "Add all" is only right when every line shows exactly one word or sentence. In interpreted broadcasts the subtitles follow the speech, not the signing.
5. Give every signer a code, the same one in all videos. Otherwise the test counts people as unknown who were in training, and its result looks too good.

Measuring takes longer than the video plays: about three times as long on a computer with four processor cores and no graphics card.

One CC BY-NC source makes the whole model non-commercial. Gestura keeps the list of sources with the model.

This is not legal advice. The law differs between countries, and the owner of a project should have the sources checked.

## Known sources for the main languages

Checked on 27 December 2026, partly from search results only. Read the licence yourself before use.

| Source | Language | State |
|---|---|---|
| [YouTube-SL-25](https://arxiv.org/abs/2407.11144) | DGS: 1,024 videos, International Sign: 1,634, **USL: none** | A list of links. Each video belongs to its creator; ask them |
| [Public DGS Corpus](https://www.sign-lang.uni-hamburg.de/meinedgs/ling/license_en.html) | DGS | For linguistic research. Ask for any other use |
| [UkrSL](https://aclanthology.org/2026.unlp-1.6/) | USL, about 2 hours of broadcasts | Licence not confirmed; ask the authors |
| [KIT media portal](https://medienportal.bibliothek.kit.edu/details/DIVA-2021-247) | DGS, one video | CC BY 4.0 |

For USL, own films and lessons whose creators agree are the realistic way.

## Reading the result

Gestura trains up to five times. Each time it leaves some people out and tests on them.

- **Best guess right**: how often the first guess was correct.
- **Sure enough to answer**: how often it would have said anything.
- **Answers that were right**: must reach 90%, otherwise the model cannot be switched on.
- **Answers to signing outside the list**: should be close to zero.

A message that was never tested on another person is not shown in live translation. Before anyone relies on a model, native signers must judge it; see [EVALUATION.md](EVALUATION.md).

## How it works

MediaPipe measures hands, upper body and 52 facial expression values. A clip becomes 32 moments relative to the signer's shoulders. A small convolutional network, written in NumPy (`engine/gestura/training/`), learns from varied copies: tilted, faster, slower, mirrored, with a hand missing. Several networks vote. Below the confidence limit found in the test, the app asks to sign again.
