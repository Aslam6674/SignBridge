import { AccessToken } from 'livekit-server-sdk';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const contactId = body?.contactId;
  if (typeof contactId !== 'string') {
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  }

  // RLS means this only returns rows involving the signed-in user
  const { data: contact } = await supabase
    .from('contacts')
    .select('id')
    .eq('id', contactId)
    .eq('status', 'accepted')
    .maybeSingle();
  if (!contact) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name')
    .eq('id', user.id)
    .single();

  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  if (!apiKey || !apiSecret) {
    return NextResponse.json({ error: 'server misconfigured' }, { status: 500 });
  }

  const at = new AccessToken(apiKey, apiSecret, {
    identity: user.id,
    name: profile?.display_name ?? 'User',
    ttl: '1h',
  });
  at.addGrant({
    roomJoin: true,
    room: `contact-${contact.id}`,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  return NextResponse.json({ token: await at.toJwt() });
}