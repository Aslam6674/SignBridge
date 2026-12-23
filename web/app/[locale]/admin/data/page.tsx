import { notFound } from 'next/navigation';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { setRequestLocale } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const MIN_CLIPS = 20;
const MIN_PEOPLE = 3;

type Sample = { sign_id: string; performer: string; contributor: string };
type SignRow = { sign_id: string; text_en: string; verified: boolean; category: string };

export default async function AdminData({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  // Only allowlisted emails may see this page
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const allowed = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!user?.email || !allowed.includes(user.email.toLowerCase())) notFound();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) notFound();
  const admin = createAdmin(url, key, { auth: { persistSession: false } });

  // Only counts are needed, never the landmark numbers
  const samples: Sample[] = [];
  for (let page = 0; page < 50; page++) {
    const { data, error } = await admin
      .from('training_samples')
      .select('sign_id, performer, contributor')
      .order('created_at', { ascending: true })
      .range(page * 1000, page * 1000 + 999);
    if (error) throw new Error(error.message);
    samples.push(...(data as Sample[]));
    if ((data?.length ?? 0) < 1000) break;
  }
  const { data: signRows } = await admin
    .from('signs')
    .select('sign_id, text_en, verified, category')
    .order('category')
    .order('sign_id');
  const signs = (signRows ?? []) as SignRow[];

  const person = (s: Sample) => `${s.contributor.slice(0, 8)}-${s.performer}`;

  const bySign = new Map<string, { n: number; people: Set<string> }>();
  const byPerson = new Map<string, number>();
  for (const s of samples) {
    const e = bySign.get(s.sign_id) ?? { n: 0, people: new Set<string>() };
    e.n++;
    e.people.add(person(s));
    bySign.set(s.sign_id, e);
    byPerson.set(person(s), (byPerson.get(person(s)) ?? 0) + 1);
  }

  return (
    <main className="mx-auto max-w-4xl p-6">
      <h1 className="mb-2 text-3xl font-bold">Training data</h1>
      <p className="mb-6 text-lg text-gray-700">
        {samples.length} clips from {byPerson.size} people. Targets: {MIN_CLIPS}+ clips
        and {MIN_PEOPLE}+ people per sign.
      </p>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-lg">
          <thead>
            <tr className="border-b-2 border-gray-400">
              <th className="p-2">Sign</th>
              <th className="p-2">Clips</th>
              <th className="p-2">People</th>
              <th className="p-2">Verified</th>
              <th className="p-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {signs.map((s) => {
              const e = bySign.get(s.sign_id);
              const n = e?.n ?? 0;
              const people = e?.people.size ?? 0;
              const ok = n >= MIN_CLIPS && people >= MIN_PEOPLE;
              return (
                <tr key={s.sign_id} className="border-b border-gray-300">
                  <td className="p-2">
                    {s.text_en} <span className="text-gray-600">({s.sign_id})</span>
                  </td>
                  <td className="p-2">{n}</td>
                  <td className="p-2">{people}</td>
                  <td className="p-2">{s.verified ? 'Yes' : 'No'}</td>
                  <td className="p-2 font-semibold">
                    {ok ? '✓ enough' : n === 0 ? '✗ none' : '! needs more'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h2 className="mb-2 mt-10 text-2xl font-bold">Clips per person</h2>
      <ul className="space-y-1 text-lg">
        {[...byPerson.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([who, n]) => (
            <li key={who}>
              {who}: {n}
            </li>
          ))}
      </ul>
    </main>
  );
}