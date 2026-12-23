'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { createClient } from '@/lib/supabase/client';
import { detect, draw, loadTrackers, toFrame, type Trackers } from '@/lib/landmarks';
import { classify, loadClassifier, type Classifier } from '@/lib/classifier';

const FPS = 15;
const WINDOW = 30; // 2 seconds of frames, like the training clips
const THRESHOLD = 0.8;
const COOLDOWN_MS = 2500;

type Top = { label: string; p: number };

export default function RecognizeClient() {
  const locale = useLocale();
  const supabase = useMemo(() => createClient(), []);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [top, setTop] = useState<Top[]>([]);
  const [log, setLog] = useState<{ id: number; text: string }[]>([]);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [ms, setMs] = useState(0);

  const trackersRef = useRef<Trackers | null>(null);
  const clfRef = useRef<Classifier | null>(null);
  const frames = useRef<number[][]>([]);
  const seen = useRef<boolean[]>([]);
  const lastFrameAt = useRef(0);
  const busy = useRef(false);
  const recent = useRef<string[]>([]);
  const lastSaid = useRef<Record<string, number>>({});
  const logId = useRef(0);
  const textsRef = useRef(texts);
  useEffect(() => {
    textsRef.current = texts;
  }, [texts]);

  // Camera, hand tracker, model and sign names
  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;

    supabase
      .from('signs')
      .select(`sign_id, text_${locale}`)
      .then(({ data }) => {
        const map: Record<string, string> = {};
        (data ?? []).forEach((r) => {
          const row = r as unknown as Record<string, string>;
          map[row.sign_id] = row[`text_${locale}`];
        });
        setTexts(map);
      });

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
        const [trackers, clf] = await Promise.all([
          loadTrackers(),
          loadClassifier(),
        ]);
        if (cancelled) {
          trackers.hands.close();
          trackers.pose.close();
          return;
        }
        trackersRef.current = trackers;
        clfRef.current = clf;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        if (!cancelled) setReady(true);
      } catch (e) {
        console.error(e);
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
      trackersRef.current?.hands.close();
      trackersRef.current?.pose.close();
      trackersRef.current = null;
    };
  }, [supabase, locale]);

  // Tracking loop: runs the tracker only when a frame is due (15 per second)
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
      if (ts - lastFrameAt.current < 1000 / FPS) return;
      lastFrameAt.current = ts;
      if (ts <= lastTs) return;
      lastTs = ts;

      if (canvas.width !== video.videoWidth) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      const t0 = performance.now();
      const d = detect(trackers, video, ts);
      setMs(Math.round(performance.now() - t0));
      draw(ctx, canvas.width, canvas.height, d);

      const { frame, handsSeen } = toFrame(d);
      frames.current.push(frame);
      seen.current.push(handsSeen > 0);
      if (frames.current.length > WINDOW) {
        frames.current.shift();
        seen.current.shift();
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ready]);

  // Classify twice a second
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(async () => {
      const clf = clfRef.current;
      if (!clf || busy.current || frames.current.length < 20) return;
      busy.current = true;
      try {
        const snapshot = frames.current.slice();
        const handsShare =
          seen.current.filter(Boolean).length / seen.current.length;

        let ranked: Top[] = [{ label: 'NOTHING', p: 1 }];
        if (handsShare >= 0.3) {
          const r = await classify(clf, snapshot);
          if (r) {
            ranked = r.probs
              .map((p, i) => ({ label: clf.labels[i], p }))
              .sort((a, b) => b.p - a.p);
          }
        }
        setTop(ranked.slice(0, 3));

        // Announce only after 3 agreeing, confident results in a row
        const best = ranked[0];
        recent.current.push(best.p >= THRESHOLD ? best.label : '?');
        if (recent.current.length > 3) recent.current.shift();
        const stable =
          recent.current.length === 3 &&
          recent.current.every((l) => l === best.label);
        const now = Date.now();
        if (
          stable &&
          best.label !== 'NOTHING' &&
          now - (lastSaid.current[best.label] ?? 0) > COOLDOWN_MS
        ) {
          lastSaid.current[best.label] = now;
          const text = textsRef.current[best.label] ?? best.label;
          setLog((l) => [{ id: logId.current++, text }, ...l].slice(0, 8));
        }
      } finally {
        busy.current = false;
      }
    }, 500);
    return () => clearInterval(timer);
  }, [ready]);

  return (
    <div>
      <div className="relative mx-auto max-w-2xl overflow-hidden rounded-xl bg-black">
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
        {!ready && !failed && (
          <p
            role="status"
            className="absolute inset-0 flex items-center justify-center text-xl text-white"
          >
            Loading…
          </p>
        )}
      </div>

      {failed && (
        <p
          role="alert"
          className="mt-4 rounded-lg border-2 border-red-700 bg-red-50 p-3 text-lg text-red-900"
        >
          Could not start. Use localhost or https, allow the camera, and check
          the model files.
        </p>
      )}

      <p className="mt-2 text-gray-700">Tracking time per frame: {ms} ms</p>

      <ul className="mt-4 text-lg" aria-label="Live guesses">
        {top.map((t) => (
          <li key={t.label}>
            {texts[t.label] ?? t.label}: {Math.round(t.p * 100)}%
          </li>
        ))}
      </ul>

      <h2 className="mt-6 text-2xl font-bold">Detected</h2>
      <ul aria-live="polite" className="mt-2 space-y-2">
        {log.map((l) => (
          <li
            key={l.id}
            className="rounded-lg bg-blue-700 p-3 text-2xl font-semibold text-white"
          >
            {l.text}
          </li>
        ))}
      </ul>
    </div>
  );
}