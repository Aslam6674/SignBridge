'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

const LOCALES = ['en', 'hi', 'te'];

/** Maps sign_id to the word in the given language, e.g. HELP -> "मदद". */
export function useSignTexts(locale: string) {
  const [texts, setTexts] = useState<Record<string, string>>({});

  useEffect(() => {
    const col = LOCALES.includes(locale) ? locale : 'en';
    createClient()
      .from('signs')
      .select(`sign_id, text_${col}`)
      .then(({ data }) => {
        const map: Record<string, string> = {};
        (data ?? []).forEach((r) => {
          const row = r as unknown as Record<string, string>;
          map[row.sign_id] = row[`text_${col}`];
        });
        setTexts(map);
      });
  }, [locale]);

  return texts;
}