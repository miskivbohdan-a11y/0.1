import type { SourceBasis } from '@shared/training';
import type { PageLanguage } from '@/features/recording/words';

const en = {
  title: 'Train a model',
  intro:
    'Teach Gestura to recognise fixed messages from your own films and from videos you may use. It learns these messages only, not the whole language.',
  leaveDemo: 'Leave demo mode to train a model.',
  tabs: { material: 'Videos', messages: 'Messages', train: 'Training' },

  // Videos
  rulesTitle: 'Public does not mean free to use',
  rules:
    'Gestura does not download from YouTube: its terms forbid that without permission. Ask the creator for the file and for permission, or use videos under a free licence from sites that offer a download. Then add the file here.',
  letter: 'Letter to a creator',
  letterHint: 'Copy the text and fill in the gaps.',
  close: 'Close',
  filmsTitle: 'Your films from Record phrases',
  films: (done: number, all: number) => `${done} of ${all} films are ready for training`,
  noFilms: 'There are no films for this sign language yet.',
  prepare: (n: number) => `Prepare ${n} films`,
  preparing: (done: number, all: number) => `Measuring movement: ${done} of ${all}`,
  stop: 'Stop',
  failedFilms: (n: number) => `${n} films could not be measured.`,
  videosTitle: 'Videos and lessons',
  addVideo: 'Add video',
  noVideos: 'No videos yet',
  noVideosText: 'Add a lesson or another video in which a signer shows words or sentences.',
  clips: (n: number) => (n === 1 ? '1 clip' : `${n} clips`),
  cut: 'Cut clips',
  delete: 'Delete',
  deleteSourceTitle: (title: string) => `Delete “${title}” and its clips?`,
  deleteText: 'This cannot be undone. A trained model keeps what it learned until you train again.',
  cancel: 'Cancel',
  save: 'Save',

  // Source form
  sourceTitle: 'Title',
  creator: 'Creator or channel',
  link: 'Link to the video (optional)',
  basis: 'Why may you use it?',
  bases: {
    own: 'I made this video',
    permission: 'The creator gave me permission',
    'cc-by': 'Licence CC BY',
    'cc-by-sa': 'Licence CC BY-SA',
    'cc-by-nc': 'Licence CC BY-NC (not for commercial use)',
    public_domain: 'Public domain or CC0',
  } satisfies Record<SourceBasis, string>,
  evidence: 'Where is this written?',
  evidenceHint: 'For example “Email of 3 March 2027”. Needed when you have permission.',
  rightsChecked: 'I checked that this video may be used to train a model',
  rightsDetail: 'This also covers the people who can be seen in it.',
  rightsMissing: 'Please confirm that you checked this.',

  // Cutting
  back: 'Back to the list',
  chooseFile: 'Choose the video file',
  chooseFileHint: 'MP4 or WebM. The file stays where it is: only measured movement is saved.',
  subtitles: 'Subtitles (optional)',
  subtitlesHint: 'SRT or VTT. They give you the start, end and text of each clip.',
  noCues: 'No subtitles were found in this file.',
  badVideo: 'This video cannot be played. Convert it to MP4 (H.264).',
  start: 'Start',
  end: 'End',
  markStart: 'Clip starts here',
  markEnd: 'Clip ends here',
  replay: 'Play clip',
  meaning: 'What does it mean?',
  meaningHint: 'Choose a message from the list or type a new word or sentence.',
  outside: 'Not a message: other signing or ordinary movement',
  signer: 'Code of the signer',
  signerHint: 'No name. The same person needs the same code in every video, for example L1.',
  addClip: 'Add clip',
  measuring: 'Measuring movement',
  range: 'Mark a start and an end first. A clip lasts between 0.3 and 15 seconds.',
  needMeaning: 'Write what the clip means.',
  needSigner: 'Enter a code for the signer.',
  noHands: 'No hands were visible for most of this clip. It was not saved.',
  clipSaved: 'Clip added',
  clipFailed: 'The movement could not be measured. Try again.',
  cues: 'From the subtitles',
  addAll: (n: number) => `Add all ${n} as clips`,
  addAllHint: 'Only do this when each subtitle shows exactly one word or sentence.',
  addedAll: (n: number, skipped: number) => `${n} clips added, ${skipped} skipped`,
  clipsHere: 'Clips from this video',
  deleteClip: (text: string) => `Delete clip “${text}”`,

  // Messages
  messagesIntro: (n: number) =>
    `A message needs at least ${n} clips. Better are 10 or more, from several people.`,
  message: 'Message',
  clipCount: 'Clips',
  peopleCount: 'People',
  noMessages: 'No clips yet',
  noMessagesText: 'Prepare your films or cut clips from a video first.',
  edit: 'Edit',
  editTitle: 'Texts for this message',
  editText: 'Gestura shows the text in the language of the conversation partner.',
  languages: { uk: 'Ukrainian', de: 'German', en: 'English' },
  deleteMessage: (text: string) => `Delete “${text}” and its clips?`,

  // Training
  now: 'What you have',
  have: (messages: number, clips: number, people: number) =>
    `${messages} messages with enough clips, ${clips} clips in total, ${people} people`,
  tooFew: (n: number) => `${n} messages have too few clips and will be left out.`,
  needMessages: 'At least two messages need enough clips.',
  needPeople:
    'Clips from at least two people are needed for a test. You can train without them, but not use the model.',
  needMore: (n: number) => `The test needs at least ${n} clips.`,
  needOutside:
    'Add some clips that are not in the list. Without them the model tends to take any movement for a message.',
  train: 'Train model',
  again: 'Train again',
  collecting: 'Loading clips',
  training: 'Training. This can take several minutes.',
  trainingFailed: 'The training did not finish. The old model, if there was one, is unchanged.',
  model: 'Your model',
  noModel: 'There is no trained model for this sign language yet.',
  trainedOn: (date: string, clips: number, people: number) =>
    `Trained on ${date} with ${clips} clips from ${people} people`,
  resultRight: 'Best guess right',
  resultAnswers: 'Sure enough to answer',
  resultPrecise: 'Answers that were right',
  resultFalse: 'Answers to signing outside the list',
  resultNote: (tested: number) =>
    `Measured on ${tested} clips from people who were not in training. This is a technical test. Only signers can judge whether the texts fit.`,
  usable: 'Use in live translation',
  usableDetail: 'Experimental. Gestura stays silent when it is not sure.',
  notUsable: 'This model cannot be used yet',
  notTested: 'It was not tested with enough clips from people it did not know.',
  notReliable: 'In the test too many answers were wrong. Add clips from more people.',
  weak: 'Results for each message',
  found: (found: number, tested: number) => `${found} of ${tested} right`,
  untested: 'not tested, so not shown',
  credits: 'Sources',
  nonCommercial: 'One source forbids commercial use, so this model may not be used commercially.',
  deleteModel: 'Delete model',
  oldModel: 'Clips were added or deleted since then. Train again to include the change.',

  unavailable: 'Training is not possible on this computer',
  unavailableText:
    'Measured movement must be stored encrypted, and this computer offers no safe place for the key. On Linux, set up GNOME Keyring or KWallet.',
  locked: 'The clips cannot be opened',
  lockedText:
    'Their key is locked or belongs to another user account. Unlock the key store and restart Gestura. Nothing was deleted.',
};
export type Words = typeof en;

const uk: Words = {
  title: 'Навчання моделі',
  intro:
    'Навчіть Gestura розпізнавати окремі фрази на ваших записах і відео, які вам дозволено використовувати. Програма знатиме лише ці фрази, а не всю мову.',
  leaveDemo: 'Вийдіть із демо-режиму, щоб навчати модель.',
  tabs: { material: 'Відео', messages: 'Фрази', train: 'Навчання' },

  rulesTitle: 'Відкрите відео не завжди можна використовувати',
  rules:
    'Gestura не завантажує відео з YouTube: правила сервісу забороняють це без дозволу. Попросіть в автора файл і дозвіл або візьміть відео з вільною ліцензією там, де його можна завантажити. Потім додайте файл сюди.',
  letter: 'Лист до автора',
  letterHint: 'Скопіюйте текст і заповніть пропуски.',
  close: 'Закрити',
  filmsTitle: 'Ваші записи з «Record phrases»',
  films: (done, all) => `Готово до навчання: ${done} з ${all}`,
  noFilms: 'Для цієї жестової мови записів ще немає.',
  prepare: (n) => `Підготувати записи (${n})`,
  preparing: (done, all) => `Вимірюю рухи: ${done} з ${all}`,
  stop: 'Зупинити',
  failedFilms: (n) => `Не вдалося обробити записів: ${n}.`,
  videosTitle: 'Відео та уроки',
  addVideo: 'Додати відео',
  noVideos: 'Відео ще немає',
  noVideosText: 'Додайте урок або інше відео, де людина показує слова чи фрази жестовою мовою.',
  clips: (n) => `Фрагментів: ${n}`,
  cut: 'Вирізати фрагменти',
  delete: 'Видалити',
  deleteSourceTitle: (title) => `Видалити «${title}» і всі його фрагменти?`,
  deleteText:
    'Відновити їх буде неможливо. Уже навчена модель не забуде їх, доки ви не навчите її знову.',
  cancel: 'Скасувати',
  save: 'Зберегти',

  sourceTitle: 'Назва',
  creator: 'Автор або канал',
  link: 'Посилання на відео (необов’язково)',
  basis: 'Чому вам можна його використовувати?',
  bases: {
    own: 'Це моє відео',
    permission: 'Автор дав мені дозвіл',
    'cc-by': 'Ліцензія CC BY',
    'cc-by-sa': 'Ліцензія CC BY-SA',
    'cc-by-nc': 'Ліцензія CC BY-NC (не для комерції)',
    public_domain: 'Суспільне надбання або CC0',
  },
  evidence: 'Де це зазначено?',
  evidenceHint: 'Наприклад, «Лист від 3 березня 2027 року». Обов’язково, якщо дозвіл дав автор.',
  rightsChecked: 'Перевірено: це відео можна використовувати для навчання моделі',
  rightsDetail: 'Це стосується й людей, яких видно на відео.',
  rightsMissing: 'Підтвердьте, що ви це перевірили.',

  back: 'До списку',
  chooseFile: 'Виберіть файл відео',
  chooseFileHint: 'MP4 або WebM. Файл лишається на місці: зберігаються тільки виміряні рухи.',
  subtitles: 'Субтитри (необов’язково)',
  subtitlesHint: 'SRT або VTT. З них програма візьме початок, кінець і текст кожного фрагмента.',
  noCues: 'У цьому файлі немає субтитрів.',
  badVideo: 'Це відео не відтворюється. Перетворіть його на MP4 (H.264).',
  start: 'Початок',
  end: 'Кінець',
  markStart: 'Фрагмент починається тут',
  markEnd: 'Фрагмент закінчується тут',
  replay: 'Переглянути фрагмент',
  meaning: 'Що це означає?',
  meaningHint: 'Виберіть фразу зі списку або впишіть нове слово чи фразу.',
  outside: 'Це не фраза: інші жести або звичайні рухи',
  signer: 'Код людини на відео',
  signerHint: 'Без імені. Та сама людина в усіх відео має той самий код, наприклад L1.',
  addClip: 'Додати фрагмент',
  measuring: 'Вимірюю рухи',
  range: 'Спершу позначте початок і кінець. Фрагмент триває від 0,3 до 15 секунд.',
  needMeaning: 'Напишіть, що означає фрагмент.',
  needSigner: 'Впишіть код людини.',
  noHands: 'Майже весь фрагмент рук не видно. Його не збережено.',
  clipSaved: 'Фрагмент додано',
  clipFailed: 'Не вдалося виміряти рухи. Спробуйте ще раз.',
  cues: 'Із субтитрів',
  addAll: (n) => `Додати всі як фрагменти (${n})`,
  addAllHint: 'Лише якщо кожен субтитр відповідає рівно одному слову або фразі.',
  addedAll: (n, skipped) => `Додано фрагментів: ${n}, пропущено: ${skipped}`,
  clipsHere: 'Фрагменти з цього відео',
  deleteClip: (text) => `Видалити фрагмент «${text}»`,

  messagesIntro: (n) =>
    `Для кожної фрази треба щонайменше ${n} фрагменти. Краще 10 або більше, від кількох людей.`,
  message: 'Фраза',
  clipCount: 'Фрагменти',
  peopleCount: 'Люди',
  noMessages: 'Фрагментів ще немає',
  noMessagesText: 'Спершу підготуйте записи або виріжте фрагменти з відео.',
  edit: 'Змінити',
  editTitle: 'Тексти цієї фрази',
  editText: 'Gestura показує текст мовою співрозмовника.',
  languages: { uk: 'Українська', de: 'Німецька', en: 'Англійська' },
  deleteMessage: (text) => `Видалити «${text}» і всі її фрагменти?`,

  now: 'Що вже є',
  have: (messages, clips, people) =>
    `Фраз із достатньою кількістю фрагментів: ${messages}. Усього фрагментів: ${clips}. Людей: ${people}.`,
  tooFew: (n) => `Фраз, де фрагментів замало: ${n}. У навчання вони не потраплять.`,
  needMessages: 'Потрібні щонайменше дві фрази з достатньою кількістю фрагментів.',
  needPeople:
    'Для перевірки потрібні фрагменти щонайменше двох людей. Навчити модель можна й без них, але використовувати її не вийде.',
  needMore: (n) => `Для перевірки потрібно щонайменше ${n} фрагментів.`,
  needOutside:
    'Додайте фрагменти, яких немає у списку. Без них модель може прийняти за фразу будь-який рух.',
  train: 'Навчити модель',
  again: 'Навчити знову',
  collecting: 'Завантажую фрагменти',
  training: 'Триває навчання. Воно може зайняти кілька хвилин.',
  trainingFailed: 'Навчання не завершилося. Попередня модель, якщо вона була, не змінилася.',
  model: 'Ваша модель',
  noModel: 'Для цієї жестової мови ще немає навченої моделі.',
  trainedOn: (date, clips, people) => `Навчено ${date}, фрагментів: ${clips}, людей: ${people}`,
  resultRight: 'Перше припущення правильне',
  resultAnswers: 'Модель досить упевнена, щоб відповісти',
  resultPrecise: 'Правильні відповіді',
  resultFalse: 'Відповіді на жести поза списком',
  resultNote: (tested) =>
    `Перевірено на людях, яких не було в навчанні. Фрагментів: ${tested}. Це технічна перевірка: чи відповідають тексти змісту, можуть сказати лише носії жестової мови.`,
  usable: 'Використовувати в живому перекладі',
  usableDetail: 'Експериментально. Якщо Gestura не впевнена, вона нічого не перекладає.',
  notUsable: 'Цю модель ще не можна використовувати',
  notTested: 'Її не перевірено на достатній кількості фрагментів із новими для неї людьми.',
  notReliable: 'Під час перевірки було забагато помилок. Додайте фрагменти від інших людей.',
  weak: 'Результати для кожної фрази',
  found: (found, tested) => `правильно ${found} з ${tested}`,
  untested: 'не перевірено, тому не показується',
  credits: 'Джерела',
  nonCommercial:
    'Одне з джерел забороняє комерційне використання, тому цю модель не можна використовувати комерційно.',
  deleteModel: 'Видалити модель',
  oldModel: 'Відтоді фрагменти змінилися. Щоб це врахувати, навчіть модель знову.',

  unavailable: 'На цьому комп’ютері навчання неможливе',
  unavailableText:
    'Виміряні рухи треба зберігати зашифрованими, а на цьому комп’ютері немає безпечного місця для ключа. У Linux налаштуйте GNOME Keyring або KWallet.',
  locked: 'Не вдалося відкрити фрагменти',
  lockedText:
    'Ключ заблоковано, або він належить іншому користувачу. Розблокуйте сховище ключів і перезапустіть Gestura. Нічого не видалено.',
};

const de: Words = {
  title: 'Modell trainieren',
  intro:
    'Bringen Sie Gestura bei, feste Aussagen zu erkennen: mit eigenen Filmen und mit Videos, die Sie nutzen dürfen. Es lernt nur diese Aussagen, nicht die ganze Sprache.',
  leaveDemo: 'Verlassen Sie den Demo-Modus, um ein Modell zu trainieren.',
  tabs: { material: 'Videos', messages: 'Aussagen', train: 'Training' },

  rulesTitle: 'Öffentlich heißt nicht frei verwendbar',
  rules:
    'Gestura lädt nichts von YouTube herunter: Die Nutzungsbedingungen verbieten das ohne Erlaubnis. Bitten Sie die Urheber um die Datei und um Erlaubnis, oder nehmen Sie Videos mit freier Lizenz von Seiten, die einen Download anbieten. Fügen Sie die Datei dann hier hinzu.',
  letter: 'Brief an die Urheber',
  letterHint: 'Kopieren Sie den Text und füllen Sie die Lücken aus.',
  close: 'Schließen',
  filmsTitle: 'Ihre Filme aus „Record phrases“',
  films: (done, all) => `${done} von ${all} Filmen sind bereit für das Training`,
  noFilms: 'Für diese Gebärdensprache gibt es noch keine Filme.',
  prepare: (n) => `${n} Filme vorbereiten`,
  preparing: (done, all) => `Bewegung wird gemessen: ${done} von ${all}`,
  stop: 'Anhalten',
  failedFilms: (n) => `${n} Filme konnten nicht gemessen werden.`,
  videosTitle: 'Videos und Lektionen',
  addVideo: 'Video hinzufügen',
  noVideos: 'Noch keine Videos',
  noVideosText:
    'Fügen Sie eine Lektion oder ein anderes Video hinzu, in dem jemand Wörter oder Sätze gebärdet.',
  clips: (n) => (n === 1 ? '1 Ausschnitt' : `${n} Ausschnitte`),
  cut: 'Ausschnitte wählen',
  delete: 'Löschen',
  deleteSourceTitle: (title) => `„${title}“ und alle Ausschnitte daraus löschen?`,
  deleteText:
    'Das lässt sich nicht rückgängig machen. Ein trainiertes Modell behält das Gelernte, bis Sie neu trainieren.',
  cancel: 'Abbrechen',
  save: 'Speichern',

  sourceTitle: 'Titel',
  creator: 'Urheber oder Kanal',
  link: 'Link zum Video (freiwillig)',
  basis: 'Warum dürfen Sie es nutzen?',
  bases: {
    own: 'Das Video ist von mir',
    permission: 'Der Urheber hat es mir erlaubt',
    'cc-by': 'Lizenz CC BY',
    'cc-by-sa': 'Lizenz CC BY-SA',
    'cc-by-nc': 'Lizenz CC BY-NC (nicht kommerziell)',
    public_domain: 'Gemeinfrei oder CC0',
  },
  evidence: 'Wo steht das?',
  evidenceHint: 'Zum Beispiel „E-Mail vom 3. März 2027“. Nötig, wenn Sie eine Erlaubnis haben.',
  rightsChecked: 'Ich habe geprüft, dass mit diesem Video ein Modell trainiert werden darf',
  rightsDetail: 'Das gilt auch für die Menschen, die darin zu sehen sind.',
  rightsMissing: 'Bitte bestätigen Sie, dass Sie das geprüft haben.',

  back: 'Zur Liste',
  chooseFile: 'Videodatei wählen',
  chooseFileHint: 'MP4 oder WebM. Die Datei bleibt, wo sie ist: Gespeichert wird nur Bewegung.',
  subtitles: 'Untertitel (freiwillig)',
  subtitlesHint: 'SRT oder VTT. Daraus kommen Anfang, Ende und Text der Ausschnitte.',
  noCues: 'In dieser Datei wurden keine Untertitel gefunden.',
  badVideo: 'Dieses Video lässt sich nicht abspielen. Wandeln Sie es in MP4 (H.264) um.',
  start: 'Anfang',
  end: 'Ende',
  markStart: 'Ausschnitt beginnt hier',
  markEnd: 'Ausschnitt endet hier',
  replay: 'Ausschnitt abspielen',
  meaning: 'Was bedeutet es?',
  meaningHint: 'Wählen Sie eine Aussage aus der Liste oder schreiben Sie eine neue.',
  outside: 'Keine Aussage: anderes Gebärden oder gewöhnliche Bewegung',
  signer: 'Code der gebärdenden Person',
  signerHint: 'Kein Name. Dieselbe Person braucht in jedem Video denselben Code, zum Beispiel L1.',
  addClip: 'Ausschnitt hinzufügen',
  measuring: 'Bewegung wird gemessen',
  range: 'Markieren Sie zuerst Anfang und Ende. Ein Ausschnitt dauert 0,3 bis 15 Sekunden.',
  needMeaning: 'Schreiben Sie, was der Ausschnitt bedeutet.',
  needSigner: 'Geben Sie einen Code für die Person ein.',
  noHands: 'In diesem Ausschnitt waren kaum Hände zu sehen. Er wurde nicht gespeichert.',
  clipSaved: 'Ausschnitt hinzugefügt',
  clipFailed: 'Die Bewegung konnte nicht gemessen werden. Versuchen Sie es noch einmal.',
  cues: 'Aus den Untertiteln',
  addAll: (n) => `Alle ${n} als Ausschnitte hinzufügen`,
  addAllHint: 'Nur wenn jeder Untertitel genau ein Wort oder einen Satz zeigt.',
  addedAll: (n, skipped) => `${n} Ausschnitte hinzugefügt, ${skipped} übersprungen`,
  clipsHere: 'Ausschnitte aus diesem Video',
  deleteClip: (text) => `Ausschnitt „${text}“ löschen`,

  messagesIntro: (n) =>
    `Eine Aussage braucht mindestens ${n} Ausschnitte. Besser sind 10 oder mehr, von mehreren Personen.`,
  message: 'Aussage',
  clipCount: 'Ausschnitte',
  peopleCount: 'Personen',
  noMessages: 'Noch keine Ausschnitte',
  noMessagesText: 'Bereiten Sie zuerst Ihre Filme vor oder wählen Sie Ausschnitte aus einem Video.',
  edit: 'Ändern',
  editTitle: 'Texte für diese Aussage',
  editText: 'Gestura zeigt den Text in der Sprache des Gegenübers.',
  languages: { uk: 'Ukrainisch', de: 'Deutsch', en: 'Englisch' },
  deleteMessage: (text) => `„${text}“ und alle Ausschnitte dazu löschen?`,

  now: 'Was Sie haben',
  have: (messages, clips, people) =>
    `${messages} Aussagen mit genug Ausschnitten, insgesamt ${clips} Ausschnitte, ${people} Personen`,
  tooFew: (n) => `${n} Aussagen haben zu wenige Ausschnitte und werden weggelassen.`,
  needMessages: 'Mindestens zwei Aussagen brauchen genug Ausschnitte.',
  needPeople:
    'Für einen Test braucht es Ausschnitte von mindestens zwei Personen. Trainieren geht auch ohne, benutzen lässt sich das Modell dann nicht.',
  needMore: (n) => `Der Test braucht mindestens ${n} Ausschnitte.`,
  needOutside:
    'Fügen Sie Ausschnitte hinzu, die nicht in der Liste stehen. Sonst hält das Modell leicht jede Bewegung für eine Aussage.',
  train: 'Modell trainieren',
  again: 'Neu trainieren',
  collecting: 'Ausschnitte werden geladen',
  training: 'Das Training läuft. Das kann einige Minuten dauern.',
  trainingFailed: 'Das Training wurde nicht fertig. Ein früheres Modell ist unverändert geblieben.',
  model: 'Ihr Modell',
  noModel: 'Für diese Gebärdensprache gibt es noch kein trainiertes Modell.',
  trainedOn: (date, clips, people) =>
    `Trainiert am ${date} mit ${clips} Ausschnitten von ${people} Personen`,
  resultRight: 'Erste Vermutung richtig',
  resultAnswers: 'Sicher genug für eine Antwort',
  resultPrecise: 'Richtige Antworten',
  resultFalse: 'Antworten auf Gebärden außerhalb der Liste',
  resultNote: (tested) =>
    `Gemessen an ${tested} Ausschnitten von Personen, die nicht im Training waren. Das ist ein technischer Test. Ob die Texte passen, können nur Gebärdende beurteilen.`,
  usable: 'In der Live-Übersetzung benutzen',
  usableDetail: 'Experimentell. Ist Gestura nicht sicher, bleibt es still.',
  notUsable: 'Dieses Modell lässt sich noch nicht benutzen',
  notTested: 'Es wurde nicht an genug Ausschnitten von unbekannten Personen getestet.',
  notReliable:
    'Im Test waren zu viele Antworten falsch. Fügen Sie Ausschnitte von mehr Personen hinzu.',
  weak: 'Ergebnisse je Aussage',
  found: (found, tested) => `${found} von ${tested} richtig`,
  untested: 'nicht getestet, wird daher nicht angezeigt',
  credits: 'Quellen',
  nonCommercial:
    'Eine Quelle verbietet kommerzielle Nutzung, daher darf dieses Modell nicht kommerziell genutzt werden.',
  deleteModel: 'Modell löschen',
  oldModel: 'Seitdem haben sich die Ausschnitte geändert. Trainieren Sie neu, damit das zählt.',

  unavailable: 'Auf diesem Computer ist kein Training möglich',
  unavailableText:
    'Gemessene Bewegung muss verschlüsselt gespeichert werden, und dieser Computer bietet keinen sicheren Ort für den Schlüssel. Richten Sie unter Linux GNOME Keyring oder KWallet ein.',
  locked: 'Die Ausschnitte lassen sich nicht öffnen',
  lockedText:
    'Der Schlüssel ist gesperrt oder gehört zu einem anderen Benutzerkonto. Entsperren Sie den Schlüsselspeicher und starten Sie Gestura neu. Es wurde nichts gelöscht.',
};

export const trainingWords: Record<PageLanguage, Words> = { en, uk, de };

export const letters: Record<PageLanguage, string> = {
  uk: `Вітаю!

Мене звати ________. Я працюю над Gestura – програмою, яка має допомогти глухим і чутним людям розуміти одне одного. Вона вчиться розпізнавати окремі фрази жестовою мовою.

Мені дуже допомогло б ваше відео: ________ (посилання).

Чи дозволите ви:
1. використати його, щоб навчити модель розпізнавати жести;
2. надіслати мені файл або дозволити завантажити його?

Програма вимірює на відео рухи рук, обличчя й тіла та зберігає лише ці виміри, зашифровано, на моєму комп’ютері. Саме відео в програмі не зберігається й нікому не показується. Навчену модель планую використовувати так: ________ (некомерційно / комерційно). Вас буде зазначено як джерело, якщо ви не проти.

Якщо на відео є інші люди, чи погоджуються вони теж?

Дозвіл можна відкликати будь-коли. Тоді я видалю виміри з вашого відео й навчу модель без них.

Дякую!
________`,
  de: `Guten Tag,

mein Name ist ________. Ich arbeite an Gestura, einem Programm, das gehörlosen und hörenden Menschen helfen soll, einander zu verstehen. Es lernt, einzelne Aussagen in Gebärdensprache zu erkennen.

Ihr Video würde mir dabei sehr helfen: ________ (Link).

Ich habe zwei Fragen:
1. Darf ich damit ein Modell trainieren, das Gebärden erkennt?
2. Schicken Sie mir die Datei, oder darf ich sie herunterladen?

Das Programm misst im Video die Bewegung von Händen, Gesicht und Körper. Es speichert nur diese Messwerte, verschlüsselt, auf meinem Computer. Das Video selbst wird im Programm nicht gespeichert und niemandem gezeigt. Das trainierte Modell möchte ich so nutzen: ________ (nicht kommerziell / kommerziell). Ich nenne Sie als Quelle, wenn Sie möchten.

Falls andere Personen im Video zu sehen sind: Sind sie auch einverstanden?

Sie können die Erlaubnis jederzeit widerrufen. Dann lösche ich die Messwerte aus Ihrem Video und trainiere das Modell ohne sie neu.

Vielen Dank!
________`,
  en: `Hello,

my name is ________. I work on Gestura, a program meant to help Deaf and hearing people understand each other. It learns to recognise single messages in sign language.

Your video would help me a lot: ________ (link).

May I
1. use it to train a model that recognises signing, and
2. get the file from you, or download it?

The program measures the movement of hands, face and body in the video. It stores only these measurements, encrypted, on my computer. The video itself is not stored in the program and not shown to anyone. I plan to use the trained model like this: ________ (non-commercially / commercially). I will name you as a source if you like.

If other people appear in the video, do they agree as well?

You can withdraw your permission at any time. I will then delete the measurements from your video and train the model again without them.

Thank you!
________`,
};
