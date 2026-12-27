import { Download } from 'lucide-react';
import type { CapabilityView } from '@/lib/engine-types';
import { formatBytes, readinessLabel } from '@/lib/labels';
import { useApp } from '@/state/app-state';
import { Button, StatusBadge } from './ui';

/** Says what one step can really do now, and offers the missing download. */
export function CapabilityStatus({ view }: { view: CapabilityView }) {
  const { models, demo } = useApp();
  if (demo) return <p className="small">Demo mode. No model is running.</p>;
  const installed = models.find((m) => m.entry.id === view.installed_models[0]);
  const wanted = models.find((m) => m.entry.id === view.models[0]);
  return (
    <div className="pane-status">
      <div className="row small">
        <StatusBadge status={view.status} />
        <span>{installed ? installed.entry.name : readinessLabel[view.readiness]}</span>
      </div>
      {view.readiness === 'needs_model' && wanted && <InstallButton modelId={wanted.entry.id} />}
      {view.readiness !== 'ready' && view.readiness !== 'needs_model' && (
        <p className="small">{view.notes}</p>
      )}
    </div>
  );
}

export function InstallButton({ modelId, primary }: { modelId: string; primary?: boolean }) {
  const { api, models, refresh, notify } = useApp();
  const model = models.find((m) => m.entry.id === modelId);
  if (!model || !api) return null;
  const act = (action: () => Promise<unknown>) =>
    action()
      .then(refresh)
      .catch((error: Error) => notify('problem', error.message));

  if (model.state === 'downloading') {
    const percent = Math.floor((model.received_bytes / model.entry.download_bytes) * 100);
    return (
      <div className="row small">
        <progress
          className="progress"
          max={100}
          value={percent}
          aria-label={`Downloading ${model.entry.name}`}
        />
        <span>{`Downloading ${model.entry.name}: ${percent}%`}</span>
        <Button compact onClick={() => act(() => api.cancelModel(modelId))}>
          Cancel
        </Button>
      </div>
    );
  }
  if (model.state === 'installing') {
    return (
      <div className="row small" role="status">
        <progress className="progress" aria-label={`Unpacking ${model.entry.name}`} />
        <span>{`Unpacking ${model.entry.name}. This can take a minute.`}</span>
      </div>
    );
  }
  if (model.state === 'installed') return null;
  return (
    <div className="row">
      <Button
        compact
        tone={primary ? 'primary' : undefined}
        icon={Download}
        onClick={() => act(() => api.installModel(modelId))}
      >
        {`Install ${model.entry.name} (${formatBytes(model.entry.download_bytes)})`}
      </Button>
    </div>
  );
}
