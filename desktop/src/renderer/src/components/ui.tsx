import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleOff,
  FlaskConical,
  Info,
  type LucideIcon,
} from 'lucide-react';
import {
  type ButtonHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  useEffect,
  useId,
  useRef,
} from 'react';
import type { SupportStatus } from '@/lib/engine-types';
import { statusLabel } from '@/lib/labels';
import type { Problem } from '@/lib/media-errors';

export function Icon({ of: Shape }: { of: LucideIcon }) {
  return <Shape className="icon" aria-hidden />;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'primary' | 'danger';
  compact?: boolean;
  icon?: LucideIcon;
};

export function Button({ tone, compact, icon, children, className, ...props }: ButtonProps) {
  const classes = ['button', tone, compact && 'compact', className].filter(Boolean).join(' ');
  return (
    <button type="button" className={classes} {...props}>
      {icon && <Icon of={icon} />}
      {children}
    </button>
  );
}

export function Select({
  label,
  hideLabel,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string; hideLabel?: boolean }) {
  const id = useId();
  if (hideLabel) {
    return (
      <select className="select" aria-label={label} {...props}>
        {children}
      </select>
    );
  }
  return (
    <div className="setting-line">
      <label htmlFor={id} className="switch-label">
        {label}
      </label>
      <select id={id} className="select" {...props}>
        {children}
      </select>
    </div>
  );
}

export function Switch({
  label,
  detail,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  detail?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <label className="switch">
      <span className="switch-label">{label}</span>
      {detail && (
        <span className="switch-detail small muted" id={id}>
          {detail}
        </span>
      )}
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        aria-describedby={detail ? id : undefined}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}

const statusIcon: Record<SupportStatus, LucideIcon> = {
  production_ready: CircleCheck,
  experimental: FlaskConical,
  planned: CircleDashed,
  unavailable: CircleOff,
};

export function StatusBadge({ status }: { status: SupportStatus }) {
  return (
    <span className={`badge ${status}`}>
      <Icon of={statusIcon[status]} />
      {statusLabel[status]}
    </span>
  );
}

export function DemoTag() {
  return <span className="demo-tag">Demo sample</span>;
}

export function Notice({
  title,
  tone = 'info',
  children,
}: {
  title: string;
  tone?: 'info' | 'problem';
  children?: ReactNode;
}) {
  return (
    <div className={`notice ${tone}`} role={tone === 'problem' ? 'alert' : undefined}>
      <Icon of={tone === 'problem' ? CircleAlert : Info} />
      <div>
        <p className="notice-title">{title}</p>
        {children}
      </div>
    </div>
  );
}

export function ProblemNotice({ problem, onDismiss }: { problem: Problem; onDismiss: () => void }) {
  return (
    <Notice tone="problem" title={problem.title}>
      <p>{problem.detail}</p>
      <Button compact onClick={onDismiss}>
        Close
      </Button>
    </Notice>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children}
    </div>
  );
}

/** Page title that receives focus on navigation, so screen readers announce the new page. */
export function PageTitle({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => void ref.current?.focus(), []);
  return (
    <h1 ref={ref} tabIndex={-1}>
      {children}
    </h1>
  );
}

export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => void ref.current?.showModal(), []);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose}>
      <h2 id={id}>{title}</h2>
      {children}
    </dialog>
  );
}
