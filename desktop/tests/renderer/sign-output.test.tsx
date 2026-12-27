import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { SignLanguage } from '@/lib/engine-types';
import { SignOutputView } from '@/rendering/sign-output-view';
import type { SignOutput } from '@/rendering/use-sign-output';

vi.mock('@/state/app-state', () => ({ useApp: () => ({}), useSpokenLanguage: () => undefined }));

const source = { text: 'Where is the exit?', language: 'en' } as never;
const language = { abbreviation: 'BSL' } as SignLanguage;
const done = (outcome: object): SignOutput =>
  ({ state: 'done', source, outcome: { output: null, suggestions: [], ...outcome } }) as never;

it.each([
  ['no_recordings', 'No BSL recordings yet'],
  ['no_phrase_match', 'No recording says this'],
])('shows the text and an honest reason for %s', (reason, title) => {
  const { container } = render(
    <SignOutputView
      output={done({ status: 'unavailable', reason })}
      language={language}
      onChoose={() => {}}
    />,
  );
  expect(screen.getByText('Where is the exit?')).toBeVisible();
  expect(screen.getByText(title)).toBeVisible();
  expect(container.querySelector('video')).toBeNull();
});

it('offers similar phrases but never plays one by itself', async () => {
  const onChoose = vi.fn();
  const suggestions = [{ phrase_id: 'p', meaning: 'Where is the entrance?' }];
  const { container } = render(
    <SignOutputView
      output={done({ status: 'uncertain', reason: 'no_phrase_match', suggestions })}
      language={language}
      onChoose={onChoose}
    />,
  );
  expect(container.querySelector('video')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Where is the entrance?' }));
  expect(onChoose).toHaveBeenCalledWith(source, 'Where is the entrance?');
});

it('shows a labelled placeholder in demo mode', () => {
  render(
    <SignOutputView output={{ state: 'demo', source }} language={language} onChoose={() => {}} />,
  );
  expect(screen.getByText(/No signing is shown in the demo/)).toBeVisible();
});
