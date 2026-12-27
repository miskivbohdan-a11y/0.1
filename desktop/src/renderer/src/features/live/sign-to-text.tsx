import { Hand, MessageSquareText } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CapabilityStatus } from '@/components/capability-status';
import { DeviceLight, Readouts, SessionButtons } from '@/components/controls';
import { SignSelect, SpokenSelect } from '@/components/language-select';
import { Button, Empty, Icon, Notice, ProblemNotice } from '@/components/ui';
import { UtteranceView } from '@/components/utterance';
import { type DemoLine, demoScript } from '@/demo/script';
import type { MovementCues } from '@/lib/engine-types';
import { formatDuration, reasonText } from '@/lib/labels';
import type { SignUtterance } from '@/sessions/camera-session';
import { useStore } from '@/sessions/store';
import { useTranscript } from '@/sessions/transcript';
import { useApp, useSignLanguage, useSpokenLanguage } from '@/state/app-state';
import { useNavigate } from '@/state/navigation';
import { useSaveHistory } from '@/state/use-save-history';
import { useCameraSession, useDemoSession } from '@/state/use-sessions';
import { useSessionShortcuts } from '@/state/use-shortcuts';
import { useSpeaker } from '@/state/use-speaker';
import { CameraView, useTrackingOverlay } from './camera-view';
import { useRoute } from './use-route';

export function SignToText() {
  const { settings, updateSettings, demo } = useApp();
  const { signSource, spokenTarget } = settings;
  const sign = useSignLanguage(signSource);
  const spoken = useSpokenLanguage(spokenTarget);
  const navigate = useNavigate();
  const { stage } = useRoute('sign_to_speech', spokenTarget, signSource);
  const { speaking, speak } = useSpeaker();
  const save = useSaveHistory();
  const [last, setLast] = useState<SignUtterance | null>(null);

  const transcript = useTranscript((utterance) => {
    save(utterance, null);
    if (settings.speakAutomatically && !utterance.demo) {
      void speak(utterance.key, utterance.text, utterance.language);
    }
  });

  const onUtterance = (utterance: SignUtterance) => {
    setLast(utterance);
    const { outcome } = utterance;
    if (outcome.text) {
      transcript.add({
        channel: 'sign',
        text: outcome.text,
        language: spokenTarget,
        confidence: outcome.confidence,
        reasons: outcome.reason ? [outcome.reason] : [],
        demo: false,
      });
    }
  };
  const script = useMemo(() => {
    const { language, lines } = demoScript(spokenTarget);
    return { language, lines: lines.filter((line) => line.side === 'signer') };
  }, [spokenTarget]);

  const video = useRef<HTMLVideoElement>(null);
  const { canvas, draw } = useTrackingOverlay();
  const camera = useCameraSession({ onUtterance, onFrame: draw });
  const sample = useDemoSession(script.lines, (line: DemoLine) =>
    transcript.add({
      channel: 'sign',
      text: line.text,
      language: script.language,
      confidence: null,
      reasons: [],
      demo: true,
    }),
  );
  const cameraState = useStore(camera);
  const sampleState = useStore(sample);
  const status = demo ? sampleState.status : cameraState.status;

  const start = () => {
    if (demo) void sample.start();
    else if (video.current) {
      setLast(null);
      void camera.start(video.current, {
        cameraId: settings.cameraId,
        signLanguage: signSource,
        writtenLanguage: spokenTarget,
        variant: settings.variants[signSource] ?? null,
      });
    }
  };
  const session = demo ? sample : camera;
  useSessionShortcuts(status, session, start);

  const previousDemo = useRef(demo);
  const { clear } = transcript;
  useEffect(() => {
    if (previousDemo.current === demo) return;
    previousDemo.current = demo;
    camera.stop();
    void sample.stop();
    clear();
    setLast(null);
  }, [demo, camera, sample, clear]);

  const recognition = stage('sign_recognition');
  const synthesis = stage('speech_synthesis');
  const ownModel = !demo && recognition?.provider === 'phrase-model';
  const cannotTranslate = !demo && recognition?.readiness === 'no_provider';

  return (
    <>
      {cameraState.problem && (
        <ProblemNotice problem={cameraState.problem} onDismiss={() => camera.dismissProblem()} />
      )}
      <div className="workspace">
        <section className="pane sign" aria-label="Signing">
          <div className="pane-head">
            <div className="pane-title">
              <Icon of={Hand} />
              <h2>Signing</h2>
            </div>
            <SignSelect
              label="Sign language to recognise"
              value={signSource}
              disabled={status !== 'idle'}
              onChange={(id) => updateSettings({ signSource: id })}
            />
            {recognition && <CapabilityStatus view={recognition} />}
          </div>
          <div className="pane-body">
            {demo ? (
              <div className="stage demo-card">
                <div className="stage-message">
                  <strong>A signer would be seen here</strong>
                  <span>The camera stays off in the demo.</span>
                </div>
              </div>
            ) : (
              <CameraView state={cameraState} video={video} canvas={canvas} />
            )}
          </div>
        </section>

        <section className="pane speech" aria-label="Translation">
          <div className="pane-head">
            <div className="pane-title">
              <Icon of={MessageSquareText} />
              <h2>Text and speech</h2>
            </div>
            <SpokenSelect
              label="Language to translate into"
              value={spokenTarget}
              disabled={status !== 'idle'}
              onChange={(id) => updateSettings({ spokenTarget: id })}
            />
            {synthesis && <CapabilityStatus view={synthesis} />}
          </div>
          <div className="pane-body">
            {cannotTranslate && (
              <Notice title={`Gestura cannot translate ${sign?.abbreviation} yet`}>
                <p>
                  The camera follows hands, face and body, but no trained {sign?.abbreviation} model
                  is available to turn this into text. You can check how well you are in view.
                </p>
                <div className="row">
                  <Button compact onClick={() => navigate('conversation')}>
                    Type in a conversation instead
                  </Button>
                  <Button compact onClick={() => navigate('training')}>
                    Train a model
                  </Button>
                </div>
              </Notice>
            )}
            {ownModel && (
              <Notice title="Your own model, experimental">
                <p>{recognition.notes}</p>
              </Notice>
            )}
            {last && !last.outcome.text && (
              <div className="small" role="status">
                <strong>{`Movement seen for ${formatDuration(last.outcome.duration_ms)}`}</strong>
                <p>{describeCues(last.outcome.cues)}</p>
                {last.outcome.reason && reasonText[last.outcome.reason] && (
                  <p>{reasonText[last.outcome.reason]}</p>
                )}
              </div>
            )}
            {!cannotTranslate && transcript.utterances.length === 0 && (
              <Empty title="The translation appears here" />
            )}
            <div className="transcript" role="log" aria-label="Translation">
              {transcript.utterances.map((utterance) => (
                <UtteranceView
                  key={utterance.key}
                  utterance={utterance}
                  transcript={transcript}
                  speaking={speaking === utterance.key}
                  onSpeak={
                    synthesis?.readiness === 'ready' && !utterance.demo
                      ? () => void speak(utterance.key, utterance.text, utterance.language)
                      : undefined
                  }
                />
              ))}
            </div>
            {demo && sampleState.interim && (
              <div className="utterance interim" aria-hidden>
                <p className="utterance-text" lang={spoken?.locale}>
                  {sampleState.interim}
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="controls">
        <SessionButtons
          status={status}
          startLabel={demo ? 'Play sample' : 'Start camera'}
          onStart={start}
          onPause={() => session.pause()}
          onResume={() => void session.resume()}
          onStop={() => void session.stop()}
        />
        <DeviceLight
          on={cameraState.status === 'running'}
          label={cameraState.status === 'running' ? 'Camera on' : 'Camera off'}
        />
        <Readouts
          items={[
            ['Languages', `${sign?.abbreviation ?? '–'} to ${spoken?.name ?? '–'}`],
            ['Camera', rate(cameraState.cameraFps)],
            ['Tracking', rate(cameraState.trackingFps)],
            [
              'Delay',
              cameraState.trackingMs === null ? '–' : formatDuration(cameraState.trackingMs),
            ],
          ]}
        />
      </div>
    </>
  );
}

const rate = (fps: number) => (fps > 0 ? `${Math.round(fps)} fps` : '–');

/** Plain description of measured movement. Deliberately not phrased as meaning. */
export function describeCues(cues: MovementCues): string {
  const parts = [
    cues.hands_used === 2 ? 'both hands' : cues.hands_used === 1 ? 'one hand' : null,
    cues.head_shake && 'head moving side to side',
    cues.head_nod && 'head moving up and down',
    cues.brows_raised && 'raised eyebrows',
    cues.mouth_movement && 'mouth movement',
  ].filter(Boolean);
  return parts.length > 0
    ? `Measured: ${parts.join(', ')}. This is not a translation.`
    : 'Nothing could be measured clearly.';
}
