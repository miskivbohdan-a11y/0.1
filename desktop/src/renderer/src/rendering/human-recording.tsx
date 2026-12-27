import { useEffect, useRef, useState } from 'react';
import { Segmented } from '@/components/ui';
import type { HumanRecording } from '@/lib/engine-types';
import { useApp } from '@/state/app-state';

const speeds = [
  { value: '0.5', label: 'Half speed' },
  { value: '0.75', label: 'Slower' },
  { value: '1', label: 'Normal' },
] as const;
type Speed = (typeof speeds)[number]['value'];

/** Plays one complete recording of a human signer, unchanged except for playback speed. */
export function HumanRecordingPlayer({ recording }: { recording: HumanRecording }) {
  const { api } = useApp();
  const video = useRef<HTMLVideoElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [speed, setSpeed] = useState<Speed>('1');

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    setFailed(false);
    setUrl(null);
    api
      ?.video(recording.video_path)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [api, recording.video_path]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new video resets the speed
  useEffect(() => {
    if (video.current) video.current.playbackRate = Number(speed);
  }, [speed, url]);

  return (
    <>
      <div className="stage">
        {failed ? (
          <p className="stage-message" role="alert">
            This recording could not be opened.
          </p>
        ) : (
          url && (
            <video
              ref={video}
              src={url}
              controls
              autoPlay
              muted
              playsInline
              aria-label={`Signed recording: ${recording.meaning}`}
              onError={() => setFailed(true)}
            />
          )
        )}
      </div>
      <Segmented label="Playback speed" value={speed} options={speeds} onChange={setSpeed} />
      <div className="small muted">
        <p>{`Signed by ${recording.signer_credit}. Approved by ${recording.reviewer}.`}</p>
        {recording.context && <p>{recording.context}</p>}
      </div>
    </>
  );
}
