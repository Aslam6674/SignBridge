'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useLocalParticipant, useRoomContext } from '@livekit/components-react';
import { RoomEvent, type RemoteParticipant } from 'livekit-client';
import {
  detectFast,
  loadTrackers,
  toFrame,
  type FastState,
  type Trackers,
} from '@/lib/landmarks';
import { classify, loadClassifier } from '@/lib/classifier';
import { useSignTexts } from '@/lib/useSignTexts';
import { createClient } from '@/lib/supabase/client';

const POSE_EVERY = 1; // set to 2 if your phone struggles
const FPS = 15;
const WINDOW = 30; // 2 seconds, like the training clips
const THRESHOLD = 0.8;
const COOLDOWN_MS = 2500;
const KEEP_SNAPSHOTS = 5;
const LIVE_CONSENT_VERSION = 'v1-live';

type Snapshot = { frames: number[][]; handsShare: number; label: string };
type Report = { id: number; name: string; word: string };

export default function SignSender() {
  const t = useTranslations('call');
  const locale = useLocale();
  const room = useRoomContext();
  const supabase = useMemo(() => createClient(), []);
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

  // Recent announcements, kept in memory only, so a report can be matched
  const snaps = useRef<Map<number, Snapshot>>(new Map());
  const eventId = useRef(0);

  // Correction prompt state
  const [queue, setQueue] = useState<Report[]>([]);
  const [actual, setActual] = useState('');
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // LiveKit already has the camera open, so reuse its track
  const mediaTrack = cameraTrack?.track?.mediaStreamTrack ?? null;

  // Listen for "wrong guess" reports from the other person
  useEffect(() => {
    const onData = (
      payload: Uint8Array,
      participant?: RemoteParticipant,
      _kind?: unknown,
      topic?: string
    ) => {
      if (topic !== 'sb') return;
      try {
        const msg = JSON.parse(new TextDecoder().decode(payload));
        if (msg.type !== 'report' || !Number.isInteger(msg.id)) return;
        const snap = snaps.current.get(msg.id);
        if (!snap) return;
        setQueue((q) =>
          q.some((r) => r.id === msg.id)
            ? q
            : [
                ...q,
                {
                  id: msg.id,
                  name: participant?.name || '',
                  word: textsRef.current[snap.label] ?? snap.label,
                },
              ]
        );
      } catch {
        // ignore anything that isn't our JSON
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room]);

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

              // Remember this window so a report can be matched to it
              const id = ++eventId.current;
              snaps.current.set(id, { frames: frames.slice(), handsShare, label });
              while (snaps.current.size > KEEP_SNAPSHOTS) {
                const oldest = snaps.current.keys().next().value;
                if (oldest === undefined) break;
                snaps.current.delete(oldest);
              }

              room.localParticipant
                .publishData(
                  new TextEncoder().encode(
                    JSON.stringify({
                      type: 'sign',
                      signId: label,
                      id,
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

  const current = queue[0];
  const choices = Object.keys(texts).sort((a, b) =>
    (texts[a] ?? a).localeCompare(texts[b] ?? b, locale)
  );

  function next() {
    setQueue((q) => q.slice(1));
    setActual('');
    setConsent(false);
  }

  async function saveCorrection() {
    if (!current || !actual || !consent) return;
    const snap = snaps.current.get(current.id);
    if (!snap) {
      next();
      return;
    }
    // Same quality gate as the recording page
    if (actual !== 'NOTHING' && snap.handsShare < 0.6) {
      setFeedback({ ok: false, text: t('reportHands') });
      next();
      return;
    }
    setSaving(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setSaving(false);
      setFeedback({ ok: false, text: t('reportFailed') });
      return;
    }
    const { error } = await supabase.from('training_samples').insert({
      contributor: user.id,
      performer: `F-${user.id.slice(0, 8)}`,
      sign_id: actual,
      frames: snap.frames,
      frame_count: snap.frames.length,
      fps: FPS,
      consent_version: LIVE_CONSENT_VERSION,
    });
    setSaving(false);
    if (error) {
      console.error(error.message);
      setFeedback({ ok: false, text: t('reportFailed') });
    } else {
      setFeedback({ ok: true, text: t('reportSaved') });
    }
    next();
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
        {feedback && (
          <p
            role="status"
            className={`rounded-lg p-2 text-base font-semibold text-white ${
              feedback.ok ? 'bg-green-800' : 'bg-red-800'
            }`}
          >
            {feedback.text}
          </p>
        )}
      </div>

      {/* "Wrong guess" prompt */}
      {current && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-title"
          className="fixed inset-0 z-70 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 text-gray-900 shadow-xl">
            <p id="report-title" className="mb-4 text-2xl font-bold">
              {t('reportAsk', { name: current.name, word: current.word })}
            </p>

            <label htmlFor="actual-sign" className="sr-only">
              {t('reportAsk', { name: current.name, word: current.word })}
            </label>
            <select
              id="actual-sign"
              value={actual}
              onChange={(e) => setActual(e.target.value)}
              className="mb-4 block min-h-12 w-full rounded-lg border-2 border-gray-500 px-3 text-lg"
            >
              <option value="" />
              {choices.map((id) => (
                <option key={id} value={id}>
                  {texts[id] ?? id}
                </option>
              ))}
            </select>

            <label className="mb-4 flex items-start gap-3 text-base">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-1 h-6 w-6 shrink-0"
              />
              <span>{t('reportConsent')}</span>
            </label>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={saveCorrection}
                disabled={!actual || !consent || saving}
                className="min-h-12 rounded-lg bg-blue-700 px-5 text-lg font-semibold text-white disabled:opacity-50"
              >
                {t('reportSave')}
              </button>
              <button
                type="button"
                onClick={next}
                className="min-h-12 rounded-lg border-2 border-gray-800 px-5 text-lg font-semibold"
              >
                {t('reportSkip')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}