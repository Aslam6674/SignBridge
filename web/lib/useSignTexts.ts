'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

const LOCALES = ['en', 'hi', 'te'];

/** Maps sign_id to the word in the given language, e.g. HELP -> "मदद". */
export function useSignTexts(locale: string, onlyVerified = false) {
  const [texts, setTexts] = useState<Record<string, string>>({});

  useEffect(() => {
    const col = LOCALES.includes(locale) ? locale : 'en';
    createClient()
      .from('signs')
      .select(`sign_id, verified, text_${col}`)
      .then(({ data }) => {
        const map: Record<string, string> = {};
        (data ?? []).forEach((r) => {
          const row = r as unknown as Record<string, string | boolean>;
          if (onlyVerified && row.verified !== true) return;
          map[row.sign_id as string] = row[`text_${col}`] as string;
        });
        setTexts(map);
      });
  }, [locale, onlyVerified]);

  return texts;
}