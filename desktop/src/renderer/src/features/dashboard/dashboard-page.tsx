import type { MediaStatus } from '@shared/ipc';
import {
  ArrowRight,
  Captions,
  CircleCheck,
  CircleDashed,
  Hand,
  type LucideIcon,
  Mic,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { InstallButton } from '@/components/capability-status';
import { Button, Icon, PageTitle, StatusBadge } from '@/components/ui';
import type { SupportStatus } from '@/lib/engine-types';
import { useApp, useSignLanguage, useSpokenLanguage } from '@/state/app-state';
import { useNavigate } from '@/state/navigation';

type Channel = 'sign' | 'speech';

function Flow({
  from,
  to,
  icons,
}: {
  from: Channel;
  to: Channel;
  icons: [LucideIcon, LucideIcon];
}) {
  return (
    <div className="flow" aria-hidden>
      <span className={from}>
        <Icon of={icons[0]} />
      </span>
      <ArrowRight className="icon" />
      <span className={to}>
        <Icon of={icons[1]} />
      </span>
    </div>
  );
}

function Start({
  title,
  text,
  status,
  flow,
  lead,
  onClick,
}: {
  title: string;
  text: string;
  status: SupportStatus | undefined;
  flow: ReactNode;
  lead?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className={`start ${lead ? 'lead' : ''}`} onClick={onClick}>
      {flow}
      <h2>{title}</h2>
      <p className="muted">{text}</p>
      <div>{status && <StatusBadge status={status} />}</div>
    </button>
  );
}

export function DashboardPage() {
  const { settings, demo, setDemo } = useApp();
  const navigate = useNavigate();
  const spoken = useSpokenLanguage(settings.spokenTarget);
  const sign = useSignLanguage(settings.signTarget);
  const speech = spoken?.capabilities.speech_recognition;
  const abbreviation = sign?.abbreviation ?? 'signing';

  return (
    <>
      <header className="page-head">
        <PageTitle>Who would you like to talk to?</PageTitle>
        {!demo && <Button onClick={() => setDemo(true)}>Try with sample data</Button>}
      </header>

      <div className="starts">
        <Start
          lead
          title="Have a conversation"
          text="One person speaks and the words appear as text. The other types a reply, and Gestura says it aloud."
          status={speech?.status}
          flow={<Flow from="speech" to="sign" icons={[Mic, Hand]} />}
          onClick={() => navigate('conversation')}
        />
        <Start
          title="Show captions"
          text="Speech becomes large text while someone talks."
          status={speech?.status}
          flow={<Flow from="speech" to="speech" icons={[Mic, Captions]} />}
          onClick={() => navigate('live', { liveMode: 'captions' })}
        />
        <Start
          title={`Speech to ${abbreviation}`}
          text={
            (sign?.playable_phrases ?? 0) > 0
              ? `Plays recorded phrases. ${sign?.playable_phrases} available.`
              : 'Plays recorded phrases by human signers. None are added yet.'
          }
          status={sign?.capabilities.text_to_sign.status}
          flow={<Flow from="speech" to="sign" icons={[Mic, Hand]} />}
          onClick={() => navigate('live', { liveMode: 'speech' })}
        />
        <Start
          title={`${abbreviation} to text`}
          text="Follows hands, face and body with the camera. It cannot translate yet: that needs a trained model."
          status={sign?.capabilities.sign_to_text.status}
          flow={<Flow from="sign" to="speech" icons={[Hand, Captions]} />}
          onClick={() => navigate('live', { liveMode: 'sign' })}
        />
      </div>

      <SetUp />
    </>
  );
}

function SetUp() {
  const { engine, settings } = useApp();
  const navigate = useNavigate();
  const spoken = useSpokenLanguage(settings.spokenTarget);
  const sign = useSignLanguage(settings.signTarget);
  const [media, setMedia] = useState<MediaStatus | null>(null);
  useEffect(() => void window.gestura.media.status().then(setMedia), []);
  if (engine.status !== 'ready' || !spoken || !sign || !media) return null;

  const { speech_recognition: listening, speech_synthesis: voice } = spoken.capabilities;
  const change = (
    <Button compact onClick={() => navigate('languages')}>
      Open languages
    </Button>
  );
  return (
    <section className="section">
      <h2>{`Set-up for ${spoken.name} and ${sign.abbreviation}`}</h2>
      <ul className="list">
        <Step
          done={listening.readiness === 'ready'}
          title="Understand speech"
          text={
            listening.readiness === 'ready'
              ? 'A speech model is installed. It works without internet.'
              : 'Needs a one-time download. After that it works without internet.'
          }
        >
          {listening.readiness === 'needs_model' && listening.models[0] && (
            <InstallButton modelId={listening.models[0]} primary />
          )}
        </Step>
        <Step
          done={voice.readiness === 'ready'}
          title="Speak typed text aloud"
          text={
            voice.readiness === 'ready'
              ? 'A voice is installed.'
              : voice.readiness === 'needs_model'
                ? 'Needs a voice.'
                : voice.notes
          }
        >
          {voice.readiness === 'needs_model' && voice.models[0] && (
            <InstallButton modelId={voice.models[0]} />
          )}
        </Step>
        <Step
          done={media.microphone === 'granted'}
          title="Use the microphone"
          text={
            media.microphone === 'granted'
              ? 'Allowed. It is on only while a session runs.'
              : media.microphone === 'blocked'
                ? "Blocked in your computer's privacy settings."
                : 'Gestura asks when you start listening for the first time.'
          }
        >
          {(media.microphone === 'ask' || media.microphone === 'denied') && (
            <Button
              compact
              onClick={() => void window.gestura.media.request('microphone').then(setMedia)}
            >
              Allow now
            </Button>
          )}
        </Step>
        <Step
          done={sign.playable_phrases > 0}
          title={`Show ${sign.abbreviation} recordings`}
          text={
            sign.playable_phrases > 0
              ? `${sign.playable_phrases} approved ${sign.playable_phrases === 1 ? 'recording' : 'recordings'}.`
              : 'Add phrases recorded by human signers and approved by a native signer.'
          }
        >
          {change}
        </Step>
      </ul>
    </section>
  );
}

function Step({
  done,
  title,
  text,
  children,
}: {
  done: boolean;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <li className={`setup-item ${done ? 'done' : ''}`}>
      <Icon of={done ? CircleCheck : CircleDashed} />
      <div>
        <h3>
          {title}
          <span className="visually-hidden">{done ? ' (done)' : ' (to do)'}</span>
        </h3>
        <p className="muted small">{text}</p>
      </div>
      <div>{children}</div>
    </li>
  );
}
