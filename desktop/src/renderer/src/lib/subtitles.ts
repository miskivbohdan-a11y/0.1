export type Cue = { startMs: number; endMs: number; text: string };

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
const LINE = new RegExp(`${TIME.source}\\s*-->\\s*${TIME.source}`);

const toMs = (parts: (string | undefined)[]) =>
  (Number(parts[0] ?? 0) * 3600 + Number(parts[1]) * 60 + Number(parts[2])) * 1000 +
  Number((parts[3] ?? '0').padEnd(3, '0'));

/** Reads SRT and WebVTT. Lines without a usable time are skipped. */
export function parseSubtitles(source: string): Cue[] {
  const cues: Cue[] = [];
  for (const block of source.replaceAll('\r', '').split(/\n\s*\n/)) {
    const lines = block.split('\n');
    const at = lines.findIndex((line) => LINE.test(line));
    const match = lines[at]?.match(LINE);
    if (!match) continue;
    const text = lines
      .slice(at + 1)
      .join(' ')
      .replace(/<[^>]*>|\{[^}]*\}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const [startMs, endMs] = [toMs(match.slice(1, 5)), toMs(match.slice(5, 9))];
    if (text && endMs > startMs) cues.push({ startMs, endMs, text });
  }
  return cues;
}
