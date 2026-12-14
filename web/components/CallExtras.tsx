'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useLocalParticipant, useRoomContext } from '@livekit/components-react';
import { RoomEvent, type RemoteParticipant } from 'livekit-client';
import { translateText } from '@/lib/translate-client';

// Minimal types for the browser speech API (TypeScript doesn't ship them)
type SREvent = {
  resultIndex: number;
  results: {
    length: number;
    [i: number]: { isFinal: boolean; [j: number]: { transcript: string } };
  };
};
type SR = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function getSpeechRecognition(): (new () => SR) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SR;
    webkitSpeechRecognition?: new () => SR;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const SPEECH_LANGS: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  te: 'te-IN',
};

const LANGS = ['en', 'hi', 'te'];

type Caption = { name: string; text: string; original?: string; at: number };
type ChatMsg = {
  id: number;
  mine: boolean;
  name: string;
  text: string;
  translated?: string;
};

const CAPTION_VISIBLE_MS = 6000;

export default function CallExtras() {
  const t = useTranslations('call');
  const l = useTranslations('language');
  const locale = useLocale();
  const room = useRoomContext();
  const { isMicrophoneEnabled } = useLocalParticipant();

  const [supported] = useState(() => getSpeechRecognition() !== null);
  const [capsOn, setCapsOn] = useState(false);
  const [speechLang, setSpeechLang] = useState(SPEECH_LANGS[locale] ?? 'en-IN');
  const [notice, setNotice] = useState<string | null>(null);
  const [caps, setCaps] = useState<Record<string, Caption>>({});
  const [now, setNow] = useState(() => Date.now());

  const [translateOn, setTranslateOn] = useState(true);
  const translateOnRef = useRef(true);
  const localeRef = useRef(locale);

  const [chatOpen, setChatOpen] = useState(false);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [unread, setUnread] = useState(0);
  const [draft, setDraft] = useState('');
  const chatOpenRef = useRef(false);
  const msgId = useRef(0);
  const listEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
  }, [chatOpen]);

  useEffect(() => {
    translateOnRef.current = translateOn;
    localeRef.current = locale;
  }, [translateOn, locale]);

  const publish = useCallback(
    (msg: object, reliable: boolean) => {
      room.localParticipant
        .publishData(new TextEncoder().encode(JSON.stringify(msg)), {
          reliable,
          topic: 'sb',
        })
        .catch((e) => console.error(e));
    },
    [room]
  );

  // Receive captions and chat from the other person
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
        const name = participant?.name || participant?.identity || '';

        const from =
          typeof msg.lang === 'string' && LANGS.includes(msg.lang)
            ? msg.lang
            : localeRef.current;
        const shouldTranslate = () =>
          translateOnRef.current && from !== localeRef.current;

        if (msg.type === 'caption' && typeof msg.text === 'string') {
          const id = participant?.identity ?? 'remote';
          const text: string = msg.text.slice(0, 500);
          setCaps((c) => ({ ...c, [id]: { name, text, at: Date.now() } }));

          // Only finished sentences are translated
          if (msg.final && shouldTranslate()) {
            translateText(text, from, localeRef.current).then((tr) => {
              if (!tr) return;
              // Skip if a newer caption has already replaced this one
              setCaps((c) =>
                c[id]?.text === text
                  ? {
                      ...c,
                      [id]: { name, text: tr, original: text, at: Date.now() },
                    }
                  : c
              );
            });
          }
        } else if (msg.type === 'chat' && typeof msg.text === 'string') {
          const id = msgId.current++;
          const text: string = msg.text.slice(0, 1000);
          setChat((c) => [...c.slice(-99), { id, mine: false, name, text }]);
          if (!chatOpenRef.current) setUnread((u) => u + 1);

          if (shouldTranslate()) {
            translateText(text, from, localeRef.current).then((tr) => {
              if (!tr) return;
              setChat((c) =>
                c.map((m) => (m.id === id ? { ...m, translated: tr } : m))
              );
            });
          }
        }
      } catch {
        // ignore anything that isn't our JSON
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room]);

  // Speech to text: only while captions are on AND the mic is unmuted
  useEffect(() => {
    if (!capsOn || !isMicrophoneEnabled) return;
    const Ctor = getSpeechRecognition();
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = speechLang;
    rec.continuous = true;
    rec.interimResults = true;

    let stopped = false;
    let lastSent = 0;

    rec.onresult = (e) => {
      let text = '';
      let final = false;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        text += e.results[i][0].transcript;
        if (e.results[i].isFinal) final = true;
      }
      text = text.trim();
      if (!text) return;

      const ts = Date.now();
      // Interim text is throttled and may be dropped; final text is reliable
      if (final || ts - lastSent > 400) {
        lastSent = ts;
        publish(
          { type: 'caption', text, final, lang: speechLang.slice(0, 2) },
          final
        );
      }
      setCaps((c) => ({ ...c, me: { name: t('you'), text, at: ts } }));
    };

    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        stopped = true;
        setNotice(t('captionsDenied'));
        setCapsOn(false);
      }
      // 'no-speech' and 'network' are normal; onend restarts recognition
    };

    // The browser ends recognition after silence, so start it again
    rec.onend = () => {
      if (stopped) return;
      setTimeout(() => {
        if (stopped) return;
        try {
          rec.start();
        } catch {
          // already running
        }
      }, 300);
    };

    try {
      rec.start();
    } catch {
      // already running
    }

    return () => {
      stopped = true;
      rec.onend = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.stop();
    };
  }, [capsOn, isMicrophoneEnabled, speechLang, publish, t]);

  // Tick so old captions fade out
  useEffect(() => {
    if (Object.keys(caps).length === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [caps]);

  useEffect(() => {
    listEnd.current?.scrollIntoView({ block: 'end' });
  }, [chat, chatOpen]);

  function toggleCaptions() {
    setNotice(null);
    if (!supported) {
      setNotice(t('captionsUnsupported'));
      return;
    }
    setCapsOn((v) => !v);
  }

  function openChat() {
    setChatOpen(true);
    setUnread(0);
  }

  function sendChat(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim().slice(0, 1000);
    if (!text) return;
    publish({ type: 'chat', text, lang: locale }, true);
    setChat((c) => [
      ...c.slice(-99),
      { id: msgId.current++, mine: true, name: t('you'), text },
    ]);
    setDraft('');
  }

  const visibleCaps = Object.entries(caps).filter(
    ([, c]) => now - c.at < CAPTION_VISIBLE_MS
  );

  const bar =
    'min-h-12 rounded-lg border-2 border-white bg-gray-900 px-3 text-lg font-medium text-white';

  return (
    <>
      {/* Toolbar */}
      <div className="fixed left-2 top-2 z-40 flex max-w-[calc(100vw-1rem)] flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={toggleCaptions}
          aria-pressed={capsOn}
          className={`${bar} ${capsOn ? 'bg-blue-700!' : ''}`}
        >
          {capsOn ? t('captionsOn') : t('captionsOff')}
        </button>

        <label className="flex items-center gap-2 rounded-lg border-2 border-white bg-gray-900 px-2 text-white">
          <span className="text-base">{t('captionLang')}</span>
          <select
            value={speechLang}
            onChange={(e) => setSpeechLang(e.target.value)}
            className="min-h-11 rounded bg-white px-2 text-lg text-gray-900"
          >
            {Object.entries(SPEECH_LANGS).map(([code, tag]) => (
              <option key={tag} value={tag} lang={code}>
                {l(code)}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={() => setTranslateOn((v) => !v)}
          aria-pressed={translateOn}
          className={`${bar} ${translateOn ? 'bg-blue-700!' : ''}`}
        >
          {translateOn ? t('translateOn') : t('translateOff')}
        </button>

        <button type="button" onClick={openChat} className={`${bar} relative`}>
          {t('chat')}
          {unread > 0 && (
            <span
              aria-label={String(unread)}
              className="ml-2 rounded-full bg-yellow-400 px-2 text-base font-bold text-gray-900"
            >
              {unread}
            </span>
          )}
        </button>
      </div>

      {(notice || capsOn) && (
        <p
          role={notice ? 'alert' : 'note'}
          className="fixed left-2 top-20 z-40 max-w-md rounded-lg bg-gray-900 p-3 text-base text-white sm:top-16"
        >
          {notice ?? t('captionsPrivacy')}
        </p>
      )}

      {/* Live captions */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-24 z-40 flex flex-col items-center gap-2 px-3"
      >
        {visibleCaps.map(([id, c]) => (
          <p
            key={id}
            className="max-w-3xl rounded-lg bg-black/85 px-4 py-2 text-center text-2xl font-semibold text-white"
          >
            <span className="mr-2 text-yellow-300">{c.name}:</span>
            {c.text}
            {c.original && (
              <span className="mt-1 block text-base font-normal text-gray-300">
                {t('original')}: {c.original}
              </span>
            )}
          </p>
        ))}
      </div>

      {/* Chat panel */}
      {chatOpen && (
        <section
          aria-label={t('chat')}
          className="fixed inset-0 z-50 flex flex-col bg-white text-gray-900 sm:inset-y-0 sm:left-auto sm:right-0 sm:w-96 sm:border-l-2 sm:border-gray-400"
        >
          <header className="flex items-center justify-between border-b-2 border-gray-300 p-3">
            <h2 className="text-2xl font-bold">{t('chat')}</h2>
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              className="min-h-12 rounded-lg border-2 border-gray-800 px-4 text-lg font-medium"
            >
              {t('closeChat')}
            </button>
          </header>

          <ul className="flex-1 space-y-3 overflow-y-auto p-3" aria-live="polite">
            {chat.map((m) => (
              <li
                key={m.id}
                className={`max-w-[85%] rounded-xl p-3 text-xl ${
                  m.mine
                    ? 'ml-auto bg-blue-700 text-white'
                    : 'bg-gray-200 text-gray-900'
                }`}
              >
                <span className="block text-base font-semibold opacity-80">
                  {m.name}
                </span>
                {m.translated ?? m.text}
                {m.translated && (
                  <span className="mt-1 block text-base opacity-80">
                    {t('original')}: {m.text}
                  </span>
                )}
              </li>
            ))}
            <div ref={listEnd} />
          </ul>

          <form
            onSubmit={sendChat}
            className="flex gap-2 border-t-2 border-gray-300 p-3"
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={t('chatPlaceholder')}
              aria-label={t('chatPlaceholder')}
              maxLength={1000}
              className="min-h-12 flex-1 rounded-lg border-2 border-gray-500 px-3 text-lg"
            />
            <button
              type="submit"
              className="min-h-12 rounded-lg bg-blue-700 px-4 text-lg font-semibold text-white"
            >
              {t('send')}
            </button>
          </form>
        </section>
      )}
    </>
  );
}