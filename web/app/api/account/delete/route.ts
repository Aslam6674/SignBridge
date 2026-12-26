import { NextResponse } from 'next/server';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

export async function POST(req: Request) {
  // Only accept JSON sent by our own page
  if (!req.headers.get('content-type')?.includes('application/json')) {
    return NextResponse.json({ error: 'bad request' }, { status: 415 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !user.email) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  // The person must type their own email address to confirm
  const body = await req.json().catch(() => null);
  const typed = typeof body?.confirm === 'string' ? body.confirm.trim().toLowerCase() : '';
  if (typed !== user.email.toLowerCase()) {
    return NextResponse.json({ error: 'confirmation mismatch' }, { status: 400 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return NextResponse.json({ error: 'server misconfigured' }, { status: 500 });
  }

  const admin = createAdmin(url, key, { auth: { persistSession: false } });
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    console.error('Account deletion failed:', error.message);
    return NextResponse.json({ error: 'failed' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}