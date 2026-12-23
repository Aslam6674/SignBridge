'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useLocalParticipant, useRoomContext } from '@livekit/components-react';
import {
  detectFast,
  loadTrackers,
  toFrame,
  type FastState,
  type Trackers,
} from '@/lib/landmarks';
import { classify, loadClassifier } from '@/lib/classifier';
import { useSignTexts } from '@/lib/useSignTexts';

const POSE_EVERY = 1; // set to 2 if your phone struggles
const FPS = 15;
const WINDOW = 30; // 2 seconds, like the training clips
const THRESHOLD = 0.8;
const COOLDOWN_MS = 2500;

export default function SignSender() {
  const t = useTranslations('call');
  const locale = useLocale();
  const room = useRoomContext();
  const { cameraTrack, isCameraEnabled } = useLocalParticipant();
  const texts = useSignTexts(locale);

  const textsRef = useRef(texts);
  useEffect(() => {
    textsRef.current = texts;
  }, [texts]);

  const [on, setOn] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [last, setLast] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);

  // LiveKit already has the camera open, so reuse its track
  const mediaTrack = cameraTrack?.track?.mediaStreamTrack ?? null;

  useEffect(() => {
    const video = videoRef.current;
    if (!on || !isCameraEnabled || !mediaTrack || !video) return;

    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    let trackers: Trackers | null = null;

    (async () => {
      try {
        const [tr, clf] = await Promise.all([loadTrackers(), loadClassifier()]);
        trackers = tr;
        if (cancelled) return;

        video.srcObject = new MediaStream([mediaTrack]);
        await video.play();
        if (cancelled) return;
        setReady(true);

        const frames: number[][] = [];
        const seen: boolean[] = [];
        const recent: string[] = [];
        const lastSaid: Record<string, number> = {};
        const fast: FastState = { n: 0, pose: null };
        let busy = false;
        let count = 0;

        timer = setInterval(async () => {
          if (busy || document.hidden || video.readyState < 2) return;
          busy = true;
          try {
            const d = detectFast(tr, fast, video, performance.now(), POSE_EVERY);
            const { frame, handsSeen } = toFrame(d);
            frames.push(frame);
            seen.push(handsSeen > 0);
            if (frames.length > WINDOW) {
              frames.shift();
              seen.shift();
            }
            count++;

            // Classify about twice a second
            if (count % 8 !== 0 || frames.length < 20) return;

            const handsShare = seen.filter(Boolean).length / seen.length;
            let label = 'NOTHING';
            let p = 1;
            if (handsShare >= 0.3) {
              const r = await classify(clf, frames.slice());
              if (r) {
                const i = r.probs.indexOf(Math.max(...r.probs));
                label = clf.labels[i];
                p = r.probs[i];
              }
            }

            // Announce only after 3 agreeing, confident results in a row
            recent.push(p >= THRESHOLD ? label : '?');
            if (recent.length > 3) recent.shift();
            const stable = recent.length === 3 && recent.every((l) => l === label);
            const now = Date.now();
            if (
              stable &&
              label !== 'NOTHING' &&
              now - (lastSaid[label] ?? 0) > COOLDOWN_MS
            ) {
              lastSaid[label] = now;
              room.localParticipant
                .publishData(
                  new TextEncoder().encode(
                    JSON.stringify({
                      type: 'sign',
                      signId: label,
                      p: Math.round(p * 100),
                    })
                  ),
                  { reliable: true, topic: 'sb' }
                )
                .catch((e) => console.error(e));
              setLast(textsRef.current[label] ?? label);
            }
          } finally {
            busy = false;
          }
        }, 1000 / FPS);
      } catch (e) {
        console.error(e);
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      trackers?.hands.close();
      trackers?.pose.close();
      video.srcObject = null;
    };
  }, [on, isCameraEnabled, mediaTrack, room]);

  function toggle() {
    setReady(false);
    setFailed(false);
    setLast('');
    setOn((v) => !v);
  }

  return (
    <>
      {/* Hidden video: only feeds the hand tracker */}
      <video
        ref={videoRef}
        playsInline
        muted
        aria-hidden="true"
        style={{
          position: 'fixed',
          width: 2,
          height: 2,
          opacity: 0,
          pointerEvents: 'none',
        }}
      />

      <div className="fixed right-2 top-2 z-40 flex max-w-xs flex-col items-end gap-2">
        <button
          type="button"
          onClick={toggle}
          aria-pressed={on}
          className={`min-h-12 rounded-lg border-2 border-white px-3 text-lg font-medium text-white ${
            on ? 'bg-blue-700' : 'bg-gray-900'
          }`}
        >
          {on ? t('signOn') : t('signOff')}
        </button>

        {on && !ready && !failed && (
          <p role="status" className="rounded-lg bg-gray-900 p-2 text-base text-white">
            {t('signLoading')}
          </p>
        )}
        {failed && (
          <p role="alert" className="rounded-lg bg-red-800 p-2 text-base text-white">
            {t('signFailed')}
          </p>
        )}
        {on && ready && (
          <p className="rounded-lg bg-gray-900 p-2 text-base text-white">
            {t('signPrivacy')}
          </p>
        )}
        {last && (
          <p
            aria-live="polite"
            className="rounded-lg bg-blue-700 p-2 text-xl font-semibold text-white"
          >
            {t('youSigned')} {last}
          </p>
        )}
      </div>
    </>
  );
}