'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/client';
import IncomingCallListener from '@/components/IncomingCallListener';

export default function GlobalIncomingCall() {
  const supabase = useMemo(() => createClient(), []);
  const pathname = usePathname();
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user?.id ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, [supabase]);

  // Logged out, or already in a call: don't show the ring screen
  if (!userId || pathname.startsWith('/call')) return null;
  return <IncomingCallListener userId={userId} />;
}