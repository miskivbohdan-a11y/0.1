import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button, Dialog } from '@/components/ui';
import { useApp } from '@/state/app-state';

export function ClearHistoryButton({ onCleared }: { onCleared?: () => void }) {
  const { notify } = useApp();
  const [asking, setAsking] = useState(false);
  const clear = async () => {
    await window.gestura.history.clear();
    setAsking(false);
    notify('success', 'History was deleted.');
    onCleared?.();
  };
  return (
    <>
      <Button compact tone="danger" icon={Trash2} onClick={() => setAsking(true)}>
        Delete all history
      </Button>
      {asking && (
        <Dialog title="Delete all history?" onClose={() => setAsking(false)}>
          <p>Every saved sentence is removed from this computer. This cannot be undone.</p>
          <div className="row" style={{ marginTop: '1.25rem' }}>
            <Button tone="danger" onClick={() => void clear()}>
              Delete all history
            </Button>
            <Button onClick={() => setAsking(false)}>Keep it</Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
