import { Pause, Play, Square } from 'lucide-react';
import type { ReactNode } from 'react';
import type { SessionStatus } from '@/sessions/speech-session';
import { Button } from './ui';

type Props = {
  status: SessionStatus;
  startLabel: string;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  disabled?: boolean;
};

export function SessionButtons(props: Props) {
  const { status } = props;
  return (
    <div className="controls-main">
      {status === 'idle' && (
        <Button tone="primary" icon={Play} onClick={props.onStart} disabled={props.disabled}>
          {props.startLabel}
        </Button>
      )}
      {status === 'starting' && (
        <Button tone="primary" disabled>
          Starting
        </Button>
      )}
      {status === 'stopping' && (
        <Button tone="primary" disabled>
          Finishing
        </Button>
      )}
      {status === 'running' && (
        <Button tone="primary" icon={Pause} onClick={props.onPause}>
          Pause
        </Button>
      )}
      {status === 'paused' && (
        <Button tone="primary" icon={Play} onClick={props.onResume}>
          Resume
        </Button>
      )}
      {status !== 'idle' && status !== 'stopping' && (
        <Button icon={Square} onClick={props.onStop}>
          Stop
        </Button>
      )}
    </div>
  );
}

/** Always says in words whether a device is on. The colour and the light only support that. */
export function DeviceLight({ on, label }: { on: boolean; label: string }) {
  return (
    <div className={`device ${on ? 'on' : ''}`} role="status">
      <span className="live-light" aria-hidden />
      {label}
    </div>
  );
}

const BARS = 12;

export function LevelMeter({ level }: { level: number }) {
  // Speech spans a wide range, so the scale is logarithmic: -50 dB to -10 dB.
  const decibels = 20 * Math.log10(Math.max(level, 1e-5));
  const lit = Math.round(Math.max(0, Math.min(1, (decibels + 50) / 40)) * BARS);
  return (
    <div className="level" aria-hidden>
      {Array.from({ length: BARS }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: bars never move
        <span key={index} className={index < lit ? 'on' : ''} />
      ))}
    </div>
  );
}

export function Readouts({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <dl className="readouts">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
