'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { createClient } from '@/lib/supabase/client';
import {
  detect,
  draw,
  loadTrackers,
  toFrame,
  type Trackers,
} from '@/lib/landmarks';

type Sign = {
  sign_id: string;
  text_en: string;
  text_hi: string;
  text_te: string;
  category: string;
};
type Phase = 'idle' | 'countdown' | 'recording' | 'review';

const CONSENT_VERSION = 'v1';
const FPS = 15;
const FRAME_MS = 1000 / FPS;
const DURATION_MS = 2000;
const MIN_FRAMES = 15;
const MIN_HAND_PERCENT = 60;
const PERFORMER_RE = /^[A-Za-z0-9_-]{1,20}$/;

export default function CollectClient({ userId }: { userId: string }) {
  const t = useTranslations('collect');
  const locale = useLocale();
  const supabase = useMemo(() => createClient(), []);

  const [agree, setAgree] = useState(false);
  const [consented, setConsented] = useState(false);
  const [signs, setSigns] = useState<Sign[]>([]);
  const [signId, setSignId] = useState('');
  const [performer, setPerformer] = useState('P1');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [ready, setReady] = useState(false);
  const [cameraFailed, setCameraFailed] = useState(false);
  const [phase, setPhaseState] = useState<Phase>('idle');
  const [countdown, setCountdown] = useState(3);
  const [clip, setClip] = useState<{ frames: number[][]; percent: number } | null>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trackersRef = useRef<Trackers | null>(null);
  const phaseRef = useRef<Phase>('idle');
  const framesRef = useRef<number[][]>([]);
  const seenRef = useRef(0);
  const lastFrameAt = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  function setPhase(p: Phase) {
    phaseRef.current = p;
    setPhaseState(p);
  }

  // Supabase returns at most 1000 rows per query, which is plenty for counts today
  const loadCounts = useCallback(async () => {
    const { data } = await supabase
      .from('training_samples')
      .select('sign_id')
      .eq('contributor', userId);
    const c: Record<string, number> = {};
    (data ?? []).forEach((r) => {
      c[r.sign_id] = (c[r.sign_id] ?? 0) + 1;
    });
    return c;
  }, [supabase, userId]);

  // After consent: load the sign list and my counts
  useEffect(() => {
    if (!consented) return;
    supabase
      .from('signs')
      .select('sign_id, text_en, text_hi, text_te, category')
      .order('category')
      .order('sign_id')
      .then(({ data }) => {
        const rows = (data ?? []) as Sign[];
        setSigns(rows);
        setSignId((cur) => cur || rows[0]?.sign_id || '');
      });
    loadCounts().then(setCounts);
  }, [consented, supabase, loadCounts]);

  // After consent: open the camera and load the hand tracker
  useEffect(() => {
    if (!consented) return;
    let cancelled = false;
    let stream: MediaStream | null = null;

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 },
            facingMode: 'user',
          },
          audio: false,
        });
        if (cancelled) return;
        const trackers = await loadTrackers();
        if (cancelled) {
          trackers.hands.close();
          trackers.pose.close();
          return;
        }
        trackersRef.current = trackers;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        if (!cancelled) setReady(true);
      } catch (e) {
        console.error(e);
        if (!cancelled) setCameraFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      trackersRef.current?.hands.close();
      trackersRef.current?.pose.close();
      trackersRef.current = null;
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
  }, [consented]);

  // Tracking loop: draws the landmarks, and stores frames while recording
  useEffect(() => {
    if (!ready) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!video || !canvas || !ctx) return;

    let raf = 0;
    let lastTs = -1;

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const trackers = trackersRef.current;
      if (!trackers || video.readyState < 2) return;
      const ts = performance.now();
      if (ts <= lastTs) return;
      lastTs = ts;

      if (canvas.width !== video.videoWidth) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      const d = detect(trackers, video, ts);
      draw(ctx, canvas.width, canvas.height, d);

      if (phaseRef.current === 'recording' && ts - lastFrameAt.current >= FRAME_MS) {
        lastFrameAt.current = ts;
        const { frame, handsSeen } = toFrame(d);
        framesRef.current.push(frame);
        if (handsSeen > 0) seenRef.current++;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ready]);

  const performerOk = PERFORMER_RE.test(performer);
  const isControl = signId === 'NOTHING';

  function record() {
    setMessage(null);
    setClip(null);
    setPhase('countdown');
    setCountdown(3);
    let n = 3;
    const iv = setInterval(() => {
      n -= 1;
      if (n > 0) {
        setCountdown(n);
        return;
      }
      clearInterval(iv);
      framesRef.current = [];
      seenRef.current = 0;
      lastFrameAt.current = 0;
      setPhase('recording');
      timers.current.push(setTimeout(finish, DURATION_MS));
    }, 1000);
    timers.current.push(iv);
  }

  function finish() {
    const frames = framesRef.current;
    const percent = frames.length
      ? Math.round((100 * seenRef.current) / frames.length)
      : 0;
    setClip({ frames, percent });
    setPhase('review');
  }

  const tooSlow = !!clip && clip.frames.length < MIN_FRAMES;
  const tooFewHands = !!clip && !isControl && clip.percent < MIN_HAND_PERCENT;
  const canSave = !!clip && !tooSlow && !tooFewHands;

  async function save() {
    if (!clip || !canSave || !signId) return;
    setSaving(true);
    const { error } = await supabase.from('training_samples').insert({
      contributor: userId,
      performer,
      sign_id: signId,
      frames: clip.frames,
      frame_count: clip.frames.length,
      fps: FPS,
      consent_version: CONSENT_VERSION,
    });
    setSaving(false);
    if (error) {
      console.error(error.message);
      setMessage({ type: 'error', text: t('saveFailed') });
      return;
    }
    setMessage({ type: 'ok', text: t('saved') });
    setClip(null);
    setPhase('idle');
    setCounts(await loadCounts());
  }

  function discard() {
    setClip(null);
    setPhase('idle');
  }

  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  async function deleteAll() {
    if (!window.confirm(t('deleteConfirm', { count: total }))) return;
    const { error } = await supabase
      .from('training_samples')
      .delete()
      .eq('contributor', userId);
    if (error) {
      console.error(error.message);
      setMessage({ type: 'error', text: t('saveFailed') });
      return;
    }
    setMessage({ type: 'ok', text: t('deleted') });
    setCounts(await loadCounts());
  }

  const label = (s: Sign) =>
    (s as unknown as Record<string, string>)[`text_${locale}`] ?? s.text_en;

  const btn = 'min-h-12 rounded-lg border-2 px-5 text-lg font-semibold';
  const primary = `${btn} border-blue-700 bg-blue-700 text-white disabled:opacity-50`;
  const secondary = `${btn} border-gray-800 bg-white text-gray-900`;

  if (!consented) {
    return (
      <section aria-labelledby="consent-title">
        <h2 id="consent-title" className="mb-4 text-2xl font-bold">
          {t('consentTitle')}
        </h2>
        <ul className="mb-6 list-disc space-y-3 pl-6 text-xl">
          <li>{t('consent1')}</li>
          <li>{t('consent2')}</li>
          <li>{t('consent3')}</li>
        </ul>
        <label className="mb-6 flex items-center gap-3 text-xl font-medium">
          <input
            type="checkbox"
            checked={agree}
            onChange={(e) => setAgree(e.target.checked)}
            className="h-7 w-7"
          />
          {t('consentCheck')}
        </label>
        <button
          onClick={() => setConsented(true)}
          disabled={!agree}
          className={primary}
        >
          {t('begin')}
        </button>
      </section>
    );
  }

  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="sign" className="block text-lg font-medium">
            {t('signLabel')}
          </label>
          <select
            id="sign"
            value={signId}
            onChange={(e) => setSignId(e.target.value)}
            disabled={phase !== 'idle'}
            className="mt-1 block min-h-12 w-full rounded-lg border-2 border-gray-500 px-3 text-lg"
          >
            {signs.map((s) => (
              <option key={s.sign_id} value={s.sign_id}>
                {label(s)} ({counts[s.sign_id] ?? 0})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="performer" className="block text-lg font-medium">
            {t('performerLabel')}
          </label>
          <input
            id="performer"
            value={performer}
            onChange={(e) => setPerformer(e.target.value.trim())}
            maxLength={20}
            disabled={phase !== 'idle'}
            aria-describedby="performer-hint"
            className="mt-1 block min-h-12 w-full rounded-lg border-2 border-gray-500 px-3 text-lg"
          />
          <p id="performer-hint" className="mt-1 text-gray-700">
            {t('performerHint')}
          </p>
        </div>
      </div>

      <p className="mt-4 text-lg">
        {t('recordedCount', { count: counts[signId] ?? 0 })}
      </p>

      <div className="relative mx-auto mt-4 max-w-2xl overflow-hidden rounded-xl bg-black">
        <video
          ref={videoRef}
          playsInline
          muted
          className="block w-full -scale-x-100"
        />
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full -scale-x-100"
        />
        {!ready && !cameraFailed && (
          <p role="status" className="absolute inset-0 flex items-center justify-center text-xl text-white">
            {t('loadingModel')}
          </p>
        )}
        {phase === 'countdown' && (
          <p
            role="status"
            className="absolute inset-0 flex items-center justify-center bg-black/40 text-9xl font-bold text-white"
          >
            {countdown}
          </p>
        )}
        {phase === 'recording' && (
          <p
            role="status"
            className="absolute left-3 top-3 flex items-center gap-2 rounded-lg bg-red-700 px-3 py-2 text-xl font-bold text-white"
          >
            <span aria-hidden="true">●</span> {t('recordingNow')}
          </p>
        )}
      </div>

      {cameraFailed && (
        <p role="alert" className="mt-4 rounded-lg border-2 border-red-700 bg-red-50 p-3 text-lg text-red-900">
          {t('cameraError')}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-3">
        {phase === 'idle' && (
          <button
            onClick={record}
            disabled={!ready || !performerOk || !signId}
            className={primary}
          >
            {t('record')}
          </button>
        )}
        {phase === 'countdown' && <p className="text-xl font-semibold">{t('getReady')}</p>}
      </div>

      {phase === 'review' && clip && (
        <div className="mt-4 rounded-lg border-2 border-gray-300 p-4">
          <p className="mb-3 text-lg">
            {t('summary', { frames: clip.frames.length, percent: clip.percent })}
          </p>
          {(tooFewHands || tooSlow) && (
            <p role="alert" className="mb-3 rounded-lg border-2 border-red-700 bg-red-50 p-3 text-lg text-red-900">
              {tooSlow ? t('tooSlow') : t('tooFewHands')}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button onClick={save} disabled={!canSave || saving} className={primary}>
              {t('save')}
            </button>
            <button onClick={discard} className={secondary}>
              {t('discard')}
            </button>
          </div>
        </div>
      )}

      {message && (
        <p
          role={message.type === 'error' ? 'alert' : 'status'}
          className={`mt-4 rounded-lg border-2 p-3 text-lg ${
            message.type === 'error'
              ? 'border-red-700 bg-red-50 text-red-900'
              : 'border-green-700 bg-green-50 text-green-900'
          }`}
        >
          {message.text}
        </p>
      )}

      <p className="mt-6 text-lg text-gray-700">{t('tips')}</p>

      <div className="mt-8 border-t-2 border-gray-300 pt-4">
        <p className="mb-3 text-lg">{t('total', { count: total })}</p>
        <button onClick={deleteAll} disabled={total === 0} className={`${secondary} disabled:opacity-50`}>
          {t('deleteAll')}
        </button>
      </div>
    </div>
  );
}