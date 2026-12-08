'use client';

import { useState } from 'react';
import { createClient as createPlain } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';

export default function DevSecurity() {
  const [target, setTarget] = useState('');
  const [log, setLog] = useState<string[]>([]);

  async function run() {
    const out: string[] = [];
    const check = (name: string, pass: boolean, detail = '') =>
      out.push(`${pass ? 'PASS' : 'FAIL'} - ${name}${detail ? ` (${detail})` : ''}`);

    const s = createClient();
    const { data: { user } } = await s.auth.getUser();
    if (!user) { setLog(['Log in first']); return; }
    const me = user.id;

    // Contacts: I should only see rows that involve me
    const { data: contacts } = await s.from('contacts').select('id, requester, addressee, status');
    check('I only see contact rows involving me',
      (contacts ?? []).every((c) => c.requester === me || c.addressee === me));

    // Profiles: only me and my contacts
    const related = new Set([me]);
    (contacts ?? []).forEach((c) => { related.add(c.requester); related.add(c.addressee); });
    const { data: profiles } = await s.from('profiles').select('id');
    check('I only see profiles of myself and my contacts',
      (profiles ?? []).every((p) => related.has(p.id)));

    // Column lock: changing "requester" on my own row must fail
    const mine = (contacts ?? [])[0];
    if (mine) {
      const r = await s.from('contacts').update({ requester: crypto.randomUUID() }).eq('id', mine.id);
      check('Cannot change who a request is between', !!r.error, r.error?.message);
    }

    // Self-accept: I must not be able to accept a request I sent
    const sentRow = (contacts ?? []).find((c) => c.requester === me && c.status === 'pending');
    if (sentRow) {
      const { data: d } = await s.from('contacts').update({ status: 'accepted' }).eq('id', sentRow.id).select();
      check('Cannot accept my own request', (d ?? []).length === 0);
    }

    // Stranger tests
    if (target) {
      const { data: p } = await s.from('profiles').select('id').eq('id', target);
      check("Cannot read a stranger's profile", (p ?? []).length === 0);

      const { data: u } = await s.from('profiles').update({ display_name: 'HACKED' }).eq('id', target).select();
      check("Cannot edit a stranger's profile", (u ?? []).length === 0);

      const r1 = await s.from('contacts').insert({ requester: me, addressee: target, status: 'accepted' });
      check('Cannot create an already-accepted contact', !!r1.error, r1.error?.message);

      const r2 = await s.from('contacts').insert({ requester: target, addressee: me });
      check('Cannot send a request as someone else', !!r2.error, r2.error?.message);
    } else {
      out.push('Paste a stranger ID above to run the stranger tests');
    }

    // Signed-out visitor (plain client, no session)
    const anon = createPlain(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );
    const a1 = await anon.rpc('find_user_by_email', { search_email: 'test@example.com' });
    check('Signed-out visitors cannot search users', !!a1.error, a1.error?.message);
    const a2 = await anon.from('profiles').select('id');
    check('Signed-out visitors see no profiles', !!a2.error || (a2.data ?? []).length === 0);
    const a3 = await anon.from('contacts').select('id');
    check('Signed-out visitors see no contacts', !!a3.error || (a3.data ?? []).length === 0);

    setLog(out);
  }

  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="mb-4 text-2xl font-bold">Security test (temporary)</h1>
      <input
        placeholder="Stranger user ID (account C)"
        value={target}
        onChange={(e) => setTarget(e.target.value.trim())}
        className="mb-3 block min-h-12 w-full rounded-lg border-2 border-gray-500 px-3"
      />
      <button onClick={run} className="min-h-12 rounded-lg bg-blue-700 px-4 text-white">Run tests</button>
      <pre className="mt-6 whitespace-pre-wrap text-sm">{log.join('\n')}</pre>
    </main>
  );
}