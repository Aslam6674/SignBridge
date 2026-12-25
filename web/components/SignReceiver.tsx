'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRoomContext } from '@livekit/components-react';
import { RoomEvent, type RemoteParticipant } from 'livekit-client';
import { useSignTexts } from '@/lib/useSignTexts';

const SPEECH: Record<string, string> = { en: 'en-IN', hi: 'hi-IN', te: 'te-IN' };
const VISIBLE_MS = 8000;

type Item = {
  id: number;
  name: string;
  text: string;
  at: number;
  ev: number | null; // the sender's event number, used for reports
  who: string; // the sender's identity
  reported: boolean;
};

export default function SignReceiver() {
  const t = useTranslations('call');
  const locale = useLocale();
  const room = useRoomContext();
  const texts = useSignTexts(
    locale,
    process.env.NEXT_PUBLIC_ONLY_VERIFIED === 'true'
  );

  const textsRef = useRef(texts);
  const [speak, setSpeak] = useState(true);
  const speakRef = useRef(true);
  useEffect(() => {
    textsRef.current = texts;
    speakRef.current = speak;
  }, [texts, speak]);

  const [items, setItems] = useState<Item[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [notice, setNotice] = useState<string | null>(null);
  const lastFrom = useRef<Record<string, number>>({});
  const nextId = useRef(0);

  useEffect(() => {
    // Device voice, used only when the recording is missing or blocked
    const speakWithVoice = (text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const voices = window.speechSynthesis.getVoices();
      const hasVoice =
        voices.length === 0 ||
        voices.some((v) =>
          v.lang.replace('_', '-').toLowerCase().startsWith(locale)
        );
      if (!hasVoice) setNotice(t('noVoice'));
      const u = new SpeechSynthesisUtterance(text);
      u.lang = SPEECH[locale] ?? 'en-IN';
      window.speechSynthesis.speak(u);
    };

    // Prefer the pre-made recording; fall back to the device voice
    const say = (signId: string, text: string) => {
      const audio = new Audio(`/audio/${locale}/${signId}.mp3`);
      audio.play().catch(() => speakWithVoice(text));
    };

    const onData = (
      payload: Uint8Array,
      participant?: RemoteParticipant,
      _kind?: unknown,
      topic?: string
    ) => {
      if (topic !== 'sb') return;
      try {
        const msg = JSON.parse(new TextDecoder().decode(payload));
        if (msg.type !== 'sign' || typeof msg.signId !== 'string') return;
        // Only known, well-formed sign IDs are accepted, and the words come
        // from our own table, never from the sender
        if (!/^[A-Z0-9_]{1,40}$/.test(msg.signId) || msg.signId === 'NOTHING')
          return;
        const text = textsRef.current[msg.signId];
        if (!text) return;

        const who = participant?.identity ?? 'remote';
        const ts = Date.now();
        if (ts - (lastFrom.current[who] ?? 0) < 800) return; // basic flood guard
        lastFrom.current[who] = ts;

        const name = participant?.name || '';
        const ev = Number.isInteger(msg.id) ? (msg.id as number) : null;
        setItems((c) => [
          ...c.slice(-4),
          { id: nextId.current++, name, text, at: ts, ev, who, reported: false },
        ]);
        if (speakRef.current) say(msg.signId, text);
      } catch {
        // ignore anything that isn't our JSON
      }
    };

    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      window.speechSynthesis?.cancel();
    };
  }, [room, locale, t]);

  useEffect(() => {
    if (items.length === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [items]);

  function report(item: Item) {
    if (item.ev === null || item.reported) return;
    room.localParticipant
      .publishData(
        new TextEncoder().encode(JSON.stringify({ type: 'report', id: item.ev })),
        { reliable: true, topic: 'sb', destinationIdentities: [item.who] }
      )
      .catch((e) => console.error(e));
    setItems((c) =>
      c.map((i) => (i.id === item.id ? { ...i, reported: true } : i))
    );
  }

  const visible = items.filter((i) => now - i.at < VISIBLE_MS);

  return (
    <>
      <button
        type="button"
        onClick={() => setSpeak((v) => !v)}
        aria-pressed={speak}
        className={`fixed right-2 top-24 z-40 min-h-12 rounded-lg border-2 border-white px-3 text-lg font-medium text-white sm:top-20 ${
          speak ? 'bg-blue-700' : 'bg-gray-900'
        }`}
      >
        {speak ? t('speakOn') : t('speakOff')}
      </button>

      {notice && (
        <p
          role="alert"
          className="fixed right-2 top-40 z-40 max-w-xs rounded-lg bg-yellow-300 p-2 text-base font-semibold text-gray-900 sm:top-36"
        >
          {notice}
        </p>
      )}

      <div
        aria-live="assertive"
        className="pointer-events-none fixed inset-x-0 bottom-44 z-40 flex flex-col items-center gap-2 px-3"
      >
        {visible.map((i) => (
          <div
            key={i.id}
            className="max-w-3xl rounded-xl bg-blue-700 px-6 py-3 text-center text-white"
          >
            <span className="mb-1 block text-lg font-medium text-blue-100">
              {t('signSaid', { name: i.name })}
            </span>
            <span className="text-4xl font-bold">{i.text}</span>
            {i.ev !== null && (
              <button
                type="button"
                onClick={() => report(i)}
                disabled={i.reported}
                className="pointer-events-auto mt-2 block min-h-11 w-full rounded-lg border-2 border-white px-4 text-lg font-semibold disabled:opacity-70"
              >
                {i.reported ? t('reportSent') : t('reportWrong')}
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}