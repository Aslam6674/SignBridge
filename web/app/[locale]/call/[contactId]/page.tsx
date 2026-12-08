import { setRequestLocale } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/server';
import CallRoom from '@/components/CallRoom';

export default async function CallPage({
  params,
}: {
  params: Promise<{ locale: string; contactId: string }>;
}) {
  const { locale, contactId } = await params;
  setRequestLocale(locale);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect({ href: '/login', locale });

  return <CallRoom contactId={contactId} />;
}