import { Ear, Eraser, Hand, Mic, Repeat } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { InstallButton } from '@/components/capability-status';
import { DeviceLight, LevelMeter, SessionButtons } from '@/components/controls';
import { TypeForm } from '@/components/type-form';
import { Button, Empty, Icon, PageTitle, ProblemNotice, Select } from '@/components/ui';
import { UtteranceView } from '@/components/utterance';
import { type DemoLine, demoScript } from '@/demo/script';
import { SignOutputView } from '@/rendering/sign-output-view';
import { useSignOutput } from '@/rendering/use-sign-output';
import type { FinalTranscript, SpeechSource } from '@/sessions/speech-session';
import { useStore } from '@/sessions/store';
import { type Utterance, useTranscript } from '@/sessions/transcript';
import { useApp, useSignLanguage, useSpokenLanguage } from '@/state/app-state';
import { useSaveHistory } from '@/state/use-save-history';
import { useDemoSession, useSpeechSession } from '@/state/use-sessions';
import { useSessionShortcuts } from '@/state/use-shortcuts';
import { useSpeaker } from '@/state/use-speaker';
import { useRoute } from '../live/use-route';

/** Two people, one screen: one speaks, the other reads, watches and types. */
export function ConversationPage() {
  const { api, settings, updateSettings, languages, demo } = useApp();
  const language = settings.spokenTarget;
  const spoken = useSpokenLanguage(language);
  const sign = useSignLanguage(settings.signTarget);
  const { stage: listenStage } = useRoute('speech_to_sign', language, settings.signTarget);
  const { stage: speakStage } = useRoute('sign_to_speech', language, settings.signTarget);
  const recognition = listenStage('speech_recognition');
  const voice = speakStage('speech_synthesis');
  const hasVoice = voice?.readiness === 'ready';

  const { output, show, clear: clearOutput } = useSignOutput();
  const { speaking, speak } = useSpeaker();
  const save = useSaveHistory();

  const transcript = useTranscript((utterance: Utterance) => {
    save(utterance, utterance.channel === 'speech' ? settings.signTarget : null);
    if (utterance.channel === 'speech') void show(utterance);
    else if (hasVoice && !utterance.demo) void speak(utterance.key, utterance.text, language);
  });

  const onFinal = (final: FinalTranscript) => {
    // The app's own voice must not come back as if the other person had said it.
    if (speaking) return;
    transcript.add({
      channel: 'speech',
      text: final.text,
      language: final.language ?? language,
      confidence: final.confidence,
      reasons: final.uncertain_reasons,
      demo: false,
    });
  };
  const script = useMemo(() => demoScript(language), [language]);
  const onDemoLine = (line: DemoLine) =>
    transcript.add({
      channel: line.side === 'speaker' ? 'speech' : 'typed',
      text: line.text,
      language: script.language,
      confidence: null,
      reasons: line.uncertain ? ['low_confidence'] : [],
      demo: true,
    });

  const live = useSpeechSession(onFinal);
  const sample = useDemoSession(script.lines, onDemoLine);
  const session: SpeechSource = demo ? sample : live;
  const state = useStore(session);
  const start = () =>
    void session.start({
      language,
      model: settings.recognitionModel,
      microphoneId: settings.microphoneId,
    });
  useSessionShortcuts(state.status, session, start);

  const { clear: clearTranscript } = transcript;
  const reset = useCallback(() => {
    clearTranscript();
    clearOutput();
  }, [clearTranscript, clearOutput]);
  const previousDemo = useRef(demo);
  useEffect(() => {
    if (previousDemo.current === demo) return;
    previousDemo.current = demo;
    void (demo ? live : sample).stop();
    reset();
  }, [demo, live, sample, reset]);

  const end = useRef<HTMLDivElement>(null);
  const count = transcript.utterances.length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: keep the newest message in view
  useEffect(() => void end.current?.scrollIntoView({ block: 'end' }), [count, state.interim]);

  const say = (text: string) =>
    transcript.add({ channel: 'typed', text, language, confidence: null, reasons: [], demo });
  const askRepeat = spoken && (() => void say(spoken.prompts.please_repeat));
  const running = state.status !== 'idle';
  const listening = !demo && state.status === 'running';

  return (
    <>
      <header className="page-head">
        <PageTitle>Conversation</PageTitle>
        {count > 0 && (
          <Button compact icon={Eraser} onClick={reset}>
            Clear
          </Button>
        )}
      </header>
      {state.problem && (
        <ProblemNotice problem={state.problem} onDismiss={() => session.dismissProblem()} />
      )}

      <div className="conversation">
        <div className="thread">
          {count === 0 && !state.interim && (
            <Empty title={state.speaking ? 'Someone is speaking' : 'Talk to each other here'}>
              <p>
                One person speaks and the words appear as text. The other person types, and Gestura
                says it aloud.
              </p>
            </Empty>
          )}
          <div className="transcript" role="log" aria-label="Conversation">
            {transcript.utterances.map((utterance) => {
              const side = utterance.channel === 'speech' ? 'speech' : 'sign';
              return (
                <div key={utterance.key} className={`bubble ${side}`}>
                  <p className="who">
                    <Icon of={side === 'speech' ? Mic : Hand} />
                    {side === 'speech' ? 'Speaking person' : 'Signing person'}
                  </p>
                  <UtteranceView
                    utterance={utterance}
                    transcript={transcript}
                    onAskRepeat={utterance.demo ? undefined : askRepeat}
                    speaking={speaking === utterance.key}
                    onSpeak={
                      side === 'sign' && hasVoice && !utterance.demo
                        ? () => void speak(utterance.key, utterance.text, utterance.language)
                        : undefined
                    }
                  />
                </div>
              );
            })}
            {state.interim && (
              <div className="bubble speech utterance interim" aria-hidden>
                <p className="utterance-text" lang={spoken?.locale}>
                  {state.interim}
                </p>
              </div>
            )}
          </div>
          <div ref={end} />
        </div>
        <section className="side pane sign" aria-label="Signed output">
          <div className="pane-head">
            <div className="pane-title">
              <Icon of={Hand} />
              <h2>{`Shown in ${sign?.abbreviation ?? 'signing'}`}</h2>
            </div>
          </div>
          <div className="pane-body" aria-live="polite">
            <SignOutputView
              output={output}
              language={sign}
              onChoose={(source, text) => void show({ ...source, text })}
            />
          </div>
        </section>
      </div>

      <div className="desks">
        <section className="desk speech" aria-label="Speaking person">
          <div className="desk-head">
            <div className="pane-title" style={{ color: 'var(--speech)' }}>
              <Icon of={Mic} />
              <h2>Speaking person</h2>
            </div>
            <Select
              label="Spoken language"
              hideLabel
              value={language}
              disabled={running}
              onChange={(event) =>
                updateSettings({
                  spokenTarget: event.target.value,
                  spokenInput: event.target.value,
                })
              }
            >
              {languages.spoken.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="row">
            <SessionButtons
              status={state.status}
              startLabel={demo ? 'Play sample' : 'Start listening'}
              disabled={!demo && (!api || recognition?.readiness !== 'ready')}
              onStart={start}
              onPause={() => session.pause()}
              onResume={() => void session.resume()}
              onStop={() => void session.stop()}
            />
            <DeviceLight on={listening} label={listening ? 'Microphone on' : 'Microphone off'} />
            {listening && <LevelMeter level={state.level} />}
          </div>
          {listening && state.speaking && (
            <p className="row small">
              <Icon of={Ear} /> Someone is speaking
            </p>
          )}
          {!demo && recognition?.readiness === 'needs_model' && recognition.models[0] && (
            <InstallButton modelId={recognition.models[0]} />
          )}
        </section>

        <section className="desk sign" aria-label="Signing person">
          <div className="desk-head">
            <div className="pane-title" style={{ color: 'var(--sign)' }}>
              <Icon of={Hand} />
              <h2>Signing person</h2>
            </div>
            <Select
              label="Sign language"
              hideLabel
              value={settings.signTarget}
              disabled={running}
              onChange={(event) => {
                updateSettings({ signTarget: event.target.value, signSource: event.target.value });
                clearOutput();
              }}
            >
              {languages.sign.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.abbreviation}
                </option>
              ))}
            </Select>
          </div>
          <TypeForm
            label="Type a reply"
            placeholder="Type a reply"
            action={hasVoice && !demo ? 'Say it' : 'Send'}
            lang={spoken?.locale}
            onSubmit={say}
          />
          <div className="row small">
            {askRepeat && (
              <Button compact icon={Repeat} onClick={askRepeat}>
                Ask to repeat
              </Button>
            )}
            {!demo && voice?.readiness === 'needs_model' && voice.models[0] ? (
              <InstallButton modelId={voice.models[0]} />
            ) : (
              <span>{`Gestura cannot translate ${sign?.abbreviation ?? 'signing'} from the camera yet.`}</span>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
