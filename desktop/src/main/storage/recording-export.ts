/** CSV that spreadsheet programs open with Cyrillic letters intact and without running formulas. */
export function toCsv(
  rows: Record<string, unknown>[],
  columns = Object.keys(rows[0] ?? {}),
): string {
  const cell = (value: unknown) => {
    const text = value === null || value === undefined ? '' : String(value);
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  const lines = [columns, ...rows.map((row) => columns.map((name) => row[name]))];
  return `\uFEFF${lines.map((line) => line.map(cell).join(',')).join('\r\n')}\r\n`;
}

export const exportReadme = `GESTURA: ЗАПИСИ ДЛЯ НАВЧАННЯ МОДЕЛІ

У цій папці відео реальних людей. Файли НЕ зашифровані.
- Зберігайте папку на зашифрованому диску й не викладайте в інтернет.
- Використовуйте записи лише так, як дозволила людина (people.csv).
- Якщо людина відкликала згоду, видаліть її папку з усіх копій. Коди таких людей: withdrawn.csv.
- Попросіть іншого носія жестової мови переглянути записи й заповнити в takes.csv
  колонки reviewer, meaning_is_clear та remarks. Без перевірки не навчайте на них модель.
- Для перевірки моделі відкладіть УСІ записи кількох людей. Якщо та сама людина є і в навчанні,
  і в перевірці, результат буде оманливо добрим.

GESTURA: RECORDINGS FOR TRAINING A MODEL

This folder holds films of real people. The files are NOT encrypted.
- Keep the folder on an encrypted disk and off the internet.
- Use the films only as each person allowed (people.csv).
- When someone withdraws, delete their folder from every copy. Their codes: withdrawn.csv.
- Ask another native signer to watch the films and fill in reviewer, meaning_is_clear and remarks
  in takes.csv. Do not train on films nobody has checked.
- Set aside ALL films of several people for testing. If a person appears in both training and
  testing, the result looks better than it is.
`;
