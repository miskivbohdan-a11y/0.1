import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { UtteranceView } from '@/components/utterance';
import { type NewUtterance, type Utterance, useTranscript } from '@/sessions/transcript';

vi.mock('@/state/app-state', () => ({
  useApp: () => ({ languages: { spoken: [], sign: [], problems: [] } }),
  useSpokenLanguage: () => undefined,
}));

const spoken = (over: Partial<NewUtterance> = {}): NewUtterance => ({
  channel: 'speech',
  text: 'Please weight here',
  language: 'en',
  confidence: 0.55,
  reasons: ['low_confidence'],
  demo: false,
  ...over,
});

describe('uncertain text', () => {
  it('is used only after a person confirms it', () => {
    const onSettled = vi.fn();
    const { result } = renderHook(() => useTranscript(onSettled));
    let utterance = {} as Utterance;
    act(() => {
      utterance = result.current.add(spoken());
    });
    expect(utterance.state).toBe('unconfirmed');
    expect(onSettled).not.toHaveBeenCalled();
    act(() => result.current.confirm(utterance, '  Please wait here '));
    expect(onSettled).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Please wait here', edited: true, state: 'settled' }),
    );
  });

  it('is used at once when nothing is unclear', () => {
    const onSettled = vi.fn();
    const { result } = renderHook(() => useTranscript(onSettled));
    act(() => void result.current.add(spoken({ reasons: [], confidence: 0.98 })));
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('offers to confirm, correct, repeat or remove', async () => {
    const onSettled = vi.fn();
    const onAskRepeat = vi.fn();
    // biome-ignore lint/correctness/noComponentHookFactories: a small test component
    function Harness() {
      const transcript = useTranscript(onSettled);
      return (
        <>
          <button type="button" onClick={() => transcript.add(spoken())}>
            add
          </button>
          {transcript.utterances.map((u) => (
            <UtteranceView
              key={u.key}
              utterance={u}
              transcript={transcript}
              onAskRepeat={onAskRepeat}
            />
          ))}
        </>
      );
    }
    const user = userEvent.setup();
    render(<Harness />);
    const add = screen.getByRole('button', { name: 'add' });

    await user.click(add);
    expect(screen.getByText(/Confidence 55%/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Correct it' }));
    const field = screen.getByRole('textbox', { name: 'Corrected text' });
    await user.clear(field);
    await user.type(field, 'Please wait here');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Corrected by hand')).toBeVisible();
    expect(onSettled).toHaveBeenCalledTimes(1);

    await user.click(add);
    await user.click(screen.getByRole('button', { name: 'Ask to repeat' }));
    expect(onAskRepeat).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Is this right?')).toBeNull();
    expect(onSettled).toHaveBeenCalledTimes(1);
  });
});
