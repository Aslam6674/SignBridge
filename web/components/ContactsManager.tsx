'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { createClient } from '@/lib/supabase/client';

type Row = {
  id: string;
  requester: string;
  addressee: string;
  status: string;
  requester_profile: { display_name: string } | null;
  addressee_profile: { display_name: string } | null;
};

function ContactSection({ title, items, children, otherName, emptyText }: {
  title: string;
  items: Row[];
  children: (r: Row) => React.ReactNode;
  otherName: (r: Row) => string;
  emptyText: string;
}) {
  return (
    <section className="mt-10">
      <h2 className="mb-3 text-2xl font-bold">{title}</h2>
      {items.length === 0 ? (
        <p className="text-lg text-gray-700">{emptyText}</p>
      ) : (
        <ul className="space-y-3">
          {items.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-gray-300 p-4">
              <span className="text-xl font-medium">{otherName(r)}</span>
              <div className="flex gap-2">{children(r)}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function ContactsManager({ userId }: { userId: string }) {
  const t = useTranslations('contacts');
  const supabase = useMemo(() => createClient(), []);

  const [rows, setRows] = useState<Row[]>([]);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('contacts')
      .select(
        'id, requester, addressee, status, requester_profile:profiles!contacts_requester_fkey(display_name), addressee_profile:profiles!contacts_addressee_fkey(display_name)'
      )
      .neq('status', 'blocked')
      .order('created_at', { ascending: false });

    if (error) {
      console.error(error.message);
      return null;
    }
    return (data ?? []) as unknown as Row[];
  }, [supabase]);

  const refresh = useCallback(async () => {
    const nextRows = await load();
    if (nextRows) setRows(nextRows);
  }, [load]);

  // Load once, then reload whenever the contacts table changes
  useEffect(() => {
    let active = true;
    const refreshRows = async () => {
      const nextRows = await load();
      if (active && nextRows) setRows(nextRows);
    };

    void refreshRows();
    const channel = supabase
      .channel('contacts-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'contacts' }, () => void refreshRows())
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [supabase, load]);

  async function sendRequest(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setBusy(true);

    const { data, error } = await supabase.rpc('find_user_by_email', {
      search_email: email,
    });
    if (error) {
      console.error(error.message);
      setMessage({ type: 'error', text: t('genericError') });
      setBusy(false);
      return;
    }

    const found = data?.[0];
    if (!found) {
      setMessage({ type: 'error', text: t('notFound') });
      setBusy(false);
      return;
    }

    const { error: insertError } = await supabase
      .from('contacts')
      .insert({ requester: userId, addressee: found.id });

    if (insertError) {
      console.error(insertError.message);
      setMessage({
        type: 'error',
        text: insertError.code === '23505' ? t('alreadyExists') : t('genericError'),
      });
    } else {
      setMessage({ type: 'ok', text: t('requestSent', { name: found.display_name }) });
      setEmail('');
      refresh();
    }
    setBusy(false);
  }

  async function respond(id: string, status: 'accepted') {
    const { error } = await supabase.from('contacts').update({ status }).eq('id', id);
    if (error) console.error(error.message);
    refresh();
  }

  async function remove(id: string) {
    const { error } = await supabase.from('contacts').delete().eq('id', id);
    if (error) console.error(error.message);
    refresh();
  }

  const otherName = (r: Row) =>
    (r.requester === userId ? r.addressee_profile : r.requester_profile)?.display_name ?? '—';

  const incoming = rows.filter((r) => r.status === 'pending' && r.addressee === userId);
  const sent = rows.filter((r) => r.status === 'pending' && r.requester === userId);
  const accepted = rows.filter((r) => r.status === 'accepted');

  const btn = 'min-h-12 rounded-lg border-2 px-4 text-lg font-medium';
  const primary = `${btn} border-blue-700 bg-blue-700 text-white`;
  const secondary = `${btn} border-gray-700 bg-white text-gray-900`;

  return (
    <div>
      <form onSubmit={sendRequest} className="space-y-3">
        <h2 className="text-2xl font-bold">{t('addContact')}</h2>
        <label htmlFor="contact-email" className="block text-lg font-medium">
          {t('emailLabel')}
        </label>
        <input
          id="contact-email" type="email" required value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="block min-h-12 w-full rounded-lg border-2 border-gray-500 px-3 text-lg"
        />
        <button type="submit" disabled={busy} className={`${primary} disabled:opacity-60`}>
          {t('sendRequest')}
        </button>
        {message && (
          <p
            role={message.type === 'error' ? 'alert' : 'status'}
            className={`rounded-lg border-2 p-3 text-lg ${
              message.type === 'error'
                ? 'border-red-700 bg-red-50 text-red-900'
                : 'border-green-700 bg-green-50 text-green-900'
            }`}
          >
            {message.text}
          </p>
        )}
      </form>

      <ContactSection title={t('incoming')} items={incoming} otherName={otherName} emptyText={t('none')}>
        {(r) => (
          <>
            <button onClick={() => respond(r.id, 'accepted')} className={primary}>{t('accept')}</button>
            <button onClick={() => remove(r.id)} className={secondary}>{t('decline')}</button>
          </>
        )}
      </ContactSection>

      <ContactSection title={t('sent')} items={sent} otherName={otherName} emptyText={t('none')}>
        {(r) => <button onClick={() => remove(r.id)} className={secondary}>{t('cancelRequest')}</button>}
      </ContactSection>

      <ContactSection title={t('myContacts')} items={accepted} otherName={otherName} emptyText={t('none')}>
        {(r) => <button onClick={() => remove(r.id)} className={secondary}>{t('remove')}</button>}
      </ContactSection>
    </div>
  );
}