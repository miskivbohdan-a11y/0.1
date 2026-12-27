import type { NewTake, Take } from '@shared/recording';
import type { RecordingItem, RecordingList } from '@/lib/engine-types';
import type { Words } from './words';

export const wantedTakes = (list: RecordingList, item: RecordingItem) =>
  item.takes ?? list.takes_per_person;

export function countTakes(takes: Take[], list: RecordingList, personId: number) {
  const counts = new Map<string, number>();
  for (const take of takes) {
    if (take.personId !== personId || take.listId !== list.id) continue;
    if (take.signLanguage !== list.sign_language) continue;
    counts.set(take.itemId, (counts.get(take.itemId) ?? 0) + 1);
  }
  return counts;
}

/**
 * The whole list is filmed once before anything repeats. Repeating a phrase at once gives copies
 * of one movement; coming back later shows how it naturally varies.
 */
export function nextItem(
  list: RecordingList,
  counts: ReadonlyMap<string, number>,
  after: string | null = null,
): RecordingItem | null {
  const start = list.items.findIndex((item) => item.id === after) + 1;
  const order = [...list.items.slice(start), ...list.items.slice(0, start)];
  let best: RecordingItem | null = null;
  let fewest = Number.POSITIVE_INFINITY;
  for (const item of order) {
    const count = counts.get(item.id) ?? 0;
    if (count < wantedTakes(list, item) && count < fewest) {
      best = item;
      fewest = count;
    }
  }
  return best;
}

export function progress(list: RecordingList, counts: ReadonlyMap<string, number>) {
  let done = 0;
  let all = 0;
  for (const item of list.items) {
    const wanted = wantedTakes(list, item);
    all += wanted;
    done += Math.min(wanted, counts.get(item.id) ?? 0);
  }
  return { done, all };
}

/** Problems a model would suffer from. The person decides; nothing is thrown away on its own. */
export function qualityWarnings(take: NewTake, words: Words): string[] {
  const warnings: string[] = [];
  if (take.durationMs < 700) warnings.push(words.warnShort);
  if (take.fps < 24) warnings.push(words.warnSlow(Math.round(take.fps)));
  if (take.hands === null || take.face === null || take.body === null) {
    warnings.push(words.warnUnchecked);
  } else {
    if (take.kind !== 'no_signing' && take.hands < 0.5) warnings.push(words.warnHands);
    if (take.face < 0.8) warnings.push(words.warnFace);
    if (take.body < 0.8) warnings.push(words.warnBody);
  }
  return warnings;
}
