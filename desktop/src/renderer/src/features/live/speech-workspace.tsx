import { Eraser, Hand, Mic } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { CapabilityStatus } from '@/components/capability-status';
import { DeviceLight, LevelMeter, Readouts, SessionButtons } from '@/components/controls';
import { SignSelect, SpokenSelect } from '@/components/language-select';
import { TypeForm } from '@/components/type-form';
import { Button, Empty, Icon, Notice, ProblemNotice } from '@/components/ui';
import { UtteranceView } from '@/components/utterance';
import { type DemoLine, demoScript } from '@/demo/script';
import { formatDuration } from '@/lib/labels';
import { AUTO } from '@/lib/languages';
import { SignOutputView } from '@/rendering/sign-output-view';
import { useSignOutput } from '@/rendering/use-sign-output';
import type { FinalTranscript, SpeechSource } from '@/sessions/speech-session';
import { useStore } from '@/sessions/store';
import { type Utterance, useTranscript } from '@/sessions/transcript';
import { useApp, useSignLanguage, useSpokenLanguage } from '@/state/app-state';
import { useSaveHistory } from '@/state/use-save-history';
import { useDemoSession, useSpeechSession } from '@/state/use-sessions';
import { useSessionShortcuts } from '@/state/use-shortcuts';
import { useRoute } from './use-route';

/** Speech or typed text on the left; signed video on the right unless only captions are wanted. */
export function SpeechWorkspace({ captionsOnly }: { captionsOnly: boolean }) {
  const { api, settings, updateSettings, demo } = useApp();
  const { spokenInput, signTarget } = settings;
  const spoken = useSpokenLanguage(spokenInput);
  const sign = useSignLanguage(signTarget);
  const { route, stage } = useRoute(
    captionsOnly ? 'captions' : 'speech_to_sign',
    spokenInput,
    captionsOnly ? null : signTarget,
  );
  const { output, show, clear } = useSignOutput();
  const save = useSaveHistory();

  const transcript = useTranscript((utterance: Utterance) => {
    if (!captionsOnly) void show(utterance);
    save(utterance, captionsOnly ? null : signTarget);
  });

  const onFinal = (final: FinalTranscript) =>
    transcript.add({
      channel: 'speech',
      text: final.text,
      language: final.language ?? spokenInput,
      confidence: final.confidence,
      reasons: final.uncertain_reasons,
      demo: false,
    });
  const script = useMemo(() => {
    const { language, lines } = demoScript(spokenInput);
    return { language, lines: lines.filter((line) => line.side === 'speaker') };
  }, [spokenInput]);
  const onDemoLine = (line: DemoLine) =>
    transcript.add({
      channel: 'speech',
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
  const running = state.status !== 'idle';

  const start = () =>
    void session.start({
      language: spokenInput,
      model: settings.recognitionModel,
      microphoneId: settings.microphoneId,
    });
  useSessionShortcuts(state.status, session, start);

  // Switching demo mode ends the running session and removes what it wrote.
  const reset = useCallback(() => {
    transcript.clear();
    clear();
  }, [transcript.clear, clear]);
  const previousDemo = useRef(demo);
  useEffect(() => {
    if (previousDemo.current === demo) return;
    previousDemo.current = demo;
    void (demo ? live : sample).stop();
    reset();
  }, [demo, live, sample, reset]);

  const end = useRef<HTMLDivElement>(null);
  const count = transcript.utterances.length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: keep the newest words in view
  useEffect(() => void end.current?.scrollIntoView({ block: 'end' }), [count, state.interim]);

  const recognition = stage('speech_recognition');
  const lastDetected = spokenInput === AUTO ? transcript.utterances.at(-1)?.language : undefined;
  const detected = useSpokenLanguage(lastDetected ?? '');
  const canListen = demo || (api !== null && recognition?.readiness === 'ready');

  return (
    <>
      {state.problem && (
        <ProblemNotice problem={state.problem} onDismiss={() => session.dismissProblem()} />
      )}
      <div className={`workspace ${captionsOnly ? 'single captions' : ''}`}>
        <section className="pane speech" aria-label="Transcript">
          <div className="pane-head">
            <div className="pane-title">
              <Icon of={Mic} />
              <h2>{captionsOnly ? 'Captions' : 'Speech or text'}</h2>
            </div>
            <SpokenSelect
              label="Spoken language"
              allowAuto
              value={spokenInput}
              disabled={running}
              onChange={(id) => updateSettings({ spokenInput: id })}
            />
            {recognition && <CapabilityStatus view={recognition} />}
            {detected && !running && (
              <div className="row small">
                <span>{`Last detected: ${detected.name}.`}</span>
                <Button compact onClick={() => updateSettings({ spokenInput: detected.id })}>
                  {`Always use ${detected.name}`}
                </Button>
              </div>
            )}
          </div>
          <div className="pane-body">
            {count === 0 && !state.interim && (
              <Empty title={state.speaking ? 'Someone is speaking' : 'What is said appears here'}>
                <p>
                  {running
                    ? 'Listening. Speak normally.'
                    : canListen
                      ? `Press ${demo ? 'Play sample' : 'Start listening'}${captionsOnly ? '.' : ', or type below.'}`
                      : 'Install a speech model above to use the microphone.'}
                </p>
              </Empty>
            )}
            <div className="transcript" role="log" aria-label="Transcript">
              {transcript.utterances.map((utterance) => (
                <UtteranceView
                  key={utterance.key}
                  utterance={utterance}
                  transcript={transcript}
                  showLanguage={spokenInput === AUTO}
                />
              ))}
            </div>
            {state.interim && (
              <div className="utterance interim" aria-hidden>
                <p className="utterance-text" lang={spoken?.locale}>
                  {state.interim}
                </p>
              </div>
            )}
            <div ref={end} />
          </div>
          {!captionsOnly && (
            <div className="pane-foot">
              <TypeForm
                label="Type a sentence to sign"
                placeholder="Or type a sentence"
                action="Sign it"
                lang={spoken?.locale}
                onSubmit={(text) =>
                  transcript.add({
                    channel: 'typed',
                    text,
                    language: spokenInput === AUTO ? settings.spokenTarget : spokenInput,
                    confidence: null,
                    reasons: [],
                    demo,
                  })
                }
              />
            </div>
          )}
        </section>

        {!captionsOnly && (
          <section className="pane sign" aria-label="Signed output">
            <div className="pane-head">
              <div className="pane-title">
                <Icon of={Hand} />
                <h2>Signing</h2>
              </div>
              <SignSelect
                label="Sign language to show"
                value={signTarget}
                disabled={running}
                onChange={(id) => {
                  updateSettings({ signTarget: id });
                  clear();
                }}
              />
              {stage('text_to_sign') && (
                <CapabilityStatus view={stage('text_to_sign') as NonNullable<typeof recognition>} />
              )}
            </div>
            <div className="pane-body" aria-live="polite">
              {route && !route.common_pair && !demo && (
                <Notice title={`${sign?.abbreviation} signers may not read ${spoken?.name}`}>
                  <p>Many people in this signing community use another written language.</p>
                </Notice>
              )}
              <SignOutputView
                output={output}
                language={sign}
                onChoose={(source, text) => void show({ ...source, text })}
              />
            </div>
          </section>
        )}
      </div>

      <div className="controls">
        <SessionButtons
          status={state.status}
          startLabel={demo ? 'Play sample' : 'Start listening'}
          disabled={!canListen}
          onStart={start}
          onPause={() => session.pause()}
          onResume={() => void session.resume()}
          onStop={() => void session.stop()}
        />
        <DeviceLight
          on={!demo && state.status === 'running'}
          label={!demo && state.status === 'running' ? 'Microphone on' : 'Microphone off'}
        />
        {!demo && state.status === 'running' && <LevelMeter level={state.level} />}
        {count > 0 && (
          <Button compact icon={Eraser} onClick={reset}>
            Clear
          </Button>
        )}
        <Readouts
          items={[
            [
              'Languages',
              `${spokenInput === AUTO ? 'Automatic' : (spoken?.name ?? '–')}${captionsOnly ? '' : ` to ${sign?.abbreviation ?? '–'}`}`,
            ],
            ['Delay', !demo && state.latencyMs !== null ? formatDuration(state.latencyMs) : '–'],
          ]}
        />
      </div>
    </>
  );
}
