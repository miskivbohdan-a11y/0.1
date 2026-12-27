/**
 * Sample data for demo mode. Everything here was written by hand. Nothing was recognised or
 * translated, and the engine never sees it. No signing is imitated: the demo shows a placeholder
 * where a human signer's recording would play.
 */
export type DemoLine = { side: 'speaker' | 'signer'; text: string; uncertain?: boolean };

const en: DemoLine[] = [
  { side: 'speaker', text: 'Good morning. How can I help you?' },
  { side: 'signer', text: 'Hello. I have an appointment at ten.' },
  { side: 'speaker', text: 'May I have your name, please?' },
  { side: 'signer', text: 'My name is Olena Koval.' },
  { side: 'speaker', text: 'Please weight in room for.', uncertain: true },
  { side: 'signer', text: 'Thank you. Is there an interpreter?' },
  { side: 'speaker', text: 'Yes, she arrives in five minutes.' },
];

const uk: DemoLine[] = [
  { side: 'speaker', text: 'Доброго ранку. Чим я можу допомогти?' },
  { side: 'signer', text: 'Вітаю. У мене запис на десяту.' },
  { side: 'speaker', text: "Назвіть, будь ласка, ваше ім'я." },
  { side: 'signer', text: 'Мене звати Олена Коваль.' },
  { side: 'speaker', text: 'Зачекайте у кімнаті, чотири.', uncertain: true },
  { side: 'signer', text: 'Дякую. Чи буде перекладач?' },
  { side: 'speaker', text: "Так, вона прийде за п'ять хвилин." },
];

const de: DemoLine[] = [
  { side: 'speaker', text: 'Guten Morgen. Wie kann ich Ihnen helfen?' },
  { side: 'signer', text: 'Guten Tag. Ich habe um zehn einen Termin.' },
  { side: 'speaker', text: 'Wie ist Ihr Name, bitte?' },
  { side: 'signer', text: 'Ich heisse Olena Koval.' },
  { side: 'speaker', text: 'Bitte warten Sie in Zimmer vielen.', uncertain: true },
  { side: 'signer', text: 'Danke. Kommt eine Dolmetscherin?' },
  { side: 'speaker', text: 'Ja, sie kommt in fünf Minuten.' },
];

const scripts: Record<string, DemoLine[]> = { en, uk, de };

/** The sample conversation in the chosen language, or in English when there is none. */
export function demoScript(language: string): { language: string; lines: DemoLine[] } {
  const lines = scripts[language];
  return lines ? { language, lines } : { language: 'en', lines: en };
}
