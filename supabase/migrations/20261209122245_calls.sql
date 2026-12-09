create table public.calls (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts(id) on delete cascade,
  caller uuid not null references public.profiles(id) on delete cascade,
  callee uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'ringing'
    check (status in ('ringing', 'accepted', 'declined', 'missed', 'cancelled')),
  created_at timestamptz not null default now(),
  check (caller <> callee)
);

-- Only one ringing call per contact pair at a time
create unique index calls_one_ringing_per_contact
  on public.calls (contact_id) where status = 'ringing';

create index calls_callee_idx on public.calls (callee);
create index calls_caller_idx on public.calls (caller);

alter table public.calls enable row level security;

create policy "see own calls"
  on public.calls for select to authenticated
  using (auth.uid() in (caller, callee));

-- The person being called may only answer or decline a ringing call
create policy "callee answers"
  on public.calls for update to authenticated
  using (auth.uid() = callee and status = 'ringing')
  with check (auth.uid() = callee and status in ('accepted', 'declined'));

-- The caller may only cancel or time out their own ringing call
create policy "caller cancels"
  on public.calls for update to authenticated
  using (auth.uid() = caller and status = 'ringing')
  with check (auth.uid() = caller and status in ('cancelled', 'missed'));

-- No direct inserts or deletes; the only writable column is status
revoke all on public.calls from anon;
revoke insert, update, delete on public.calls from authenticated;
grant update (status) on public.calls to authenticated;

-- Start a call: validates the contact, expires stale rings, creates the ring
create function public.start_call(p_contact_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_contact public.contacts;
  v_callee uuid;
  v_id uuid;
begin
  select * into v_contact
  from public.contacts
  where id = p_contact_id
    and status = 'accepted'
    and auth.uid() in (requester, addressee);

  if not found then
    raise exception 'not allowed';
  end if;

  v_callee := case when v_contact.requester = auth.uid()
                   then v_contact.addressee else v_contact.requester end;

  -- A ring older than 45 seconds is dead (e.g. the caller closed the tab)
  update public.calls set status = 'missed'
  where contact_id = p_contact_id
    and status = 'ringing'
    and created_at < now() - interval '45 seconds';

  insert into public.calls (contact_id, caller, callee)
  values (p_contact_id, auth.uid(), v_callee)
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.start_call(uuid) from public, anon;
grant execute on function public.start_call(uuid) to authenticated;

alter publication supabase_realtime add table public.calls;