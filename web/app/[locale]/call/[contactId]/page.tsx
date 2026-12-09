import { setRequestLocale } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/server';
import CallRoom from '@/components/CallRoom';

export default async function CallPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; contactId: string }>;
  searchParams: Promise<{ callId?: string }>;
}) {
  const { locale, contactId } = await params;
  const { callId } = await searchParams;
  setRequestLocale(locale);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect({ href: '/login', locale });

  const validCallId =
    callId && /^[0-9a-f-]{36}$/i.test(callId) ? callId : undefined;

  return <CallRoom contactId={contactId} callId={validCallId} />;
}