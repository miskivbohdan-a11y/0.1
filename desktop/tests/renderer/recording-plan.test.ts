import type { NewTake, Take } from '@shared/recording';
import { describe, expect, it } from 'vitest';
import { countTakes, nextItem, progress, qualityWarnings } from '@/features/recording/plan';
import { pageWords } from '@/features/recording/words';
import type { RecordingItem, RecordingList } from '@/lib/engine-types';

const item = (id: string, takes: number | null = null): RecordingItem => ({
  id,
  kind: 'phrase',
  group: 'Group',
  texts: { uk: id },
  hint: null,
  takes,
});
const list: RecordingList = {
  id: 'list',
  sign_language: 'ukl',
  written_language: 'uk',
  title: { uk: 'List' },
  situation: { uk: 'Test' },
  review: { status: 'draft', reviewer: null },
  takes_per_person: 2,
  groups: {},
  items: [item('a'), item('b'), item('c', 3)],
};
const good: NewTake = {
  personId: 1,
  signLanguage: 'ukl',
  listId: 'list',
  itemId: 'a',
  kind: 'phrase',
  text: 'a',
  writtenLanguage: 'uk',
  durationMs: 2000,
  width: 1280,
  height: 720,
  fps: 30,
  hands: 0.9,
  face: 1,
  body: 1,
};

describe('recording plan', () => {
  it('goes through the whole list before repeating, then stops', () => {
    const counts = new Map<string, number>();
    const order: string[] = [];
    for (let next = nextItem(list, counts); next; next = nextItem(list, counts, next.id)) {
      order.push(next.id);
      counts.set(next.id, (counts.get(next.id) ?? 0) + 1);
    }
    expect(order).toEqual(['a', 'b', 'c', 'a', 'b', 'c', 'c']);
    expect(progress(list, counts)).toEqual({ done: 7, all: 7 });
  });

  it('counts only this person and this list', () => {
    const take = (changes: Partial<Take>): Take => ({ ...good, id: 'x', createdAt: 0, ...changes });
    const takes = [take({}), take({ personId: 2 }), take({ listId: 'other' })];
    expect([...countTakes(takes, list, 1)]).toEqual([['a', 1]]);
  });

  it('warns about what a model could not learn from', () => {
    const warn = (changes: Partial<NewTake>) =>
      qualityWarnings({ ...good, ...changes }, pageWords.en);
    expect(warn({})).toEqual([]);
    expect(warn({ hands: 0.2 })).toEqual([pageWords.en.warnHands]);
    expect(warn({ hands: 0.2, kind: 'no_signing' })).toEqual([]);
    expect(warn({ fps: 12.4 })[0]).toContain('12');
    expect(warn({ hands: null })).toEqual([pageWords.en.warnUnchecked]);
  });
});
