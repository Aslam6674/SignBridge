-- =========================
-- PROFILES
-- =========================
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  preferred_lang text not null default 'en'
    check (preferred_lang in ('en', 'hi', 'te')),
  created_at timestamptz not null default now()
);

-- Auto-create a profile when someone signs up
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, preferred_lang)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), 'User'),
    case
      when new.raw_user_meta_data->>'preferred_lang' in ('en', 'hi', 'te')
        then new.raw_user_meta_data->>'preferred_lang'
      else 'en'
    end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =========================
-- CONTACTS
-- =========================
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references public.profiles(id) on delete cascade,
  addressee uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'blocked')),
  created_at timestamptz not null default now(),
  check (requester <> addressee)
);

-- Only one relationship per pair of people, in either direction
create unique index contacts_pair_unique
  on public.contacts (least(requester, addressee), greatest(requester, addressee));

create index contacts_requester_idx on public.contacts (requester);
create index contacts_addressee_idx on public.contacts (addressee);

-- =========================
-- ROW LEVEL SECURITY
-- =========================
alter table public.profiles enable row level security;
alter table public.contacts enable row level security;

-- Profiles: see yourself, or anyone you share a contact row with
create policy "read own or related profiles"
  on public.profiles for select to authenticated
  using (
    auth.uid() = id
    or exists (
      select 1 from public.contacts c
      where (c.requester = auth.uid() and c.addressee = profiles.id)
         or (c.addressee = auth.uid() and c.requester = profiles.id)
    )
  );

create policy "update own profile"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Contacts
create policy "see own contacts"
  on public.contacts for select to authenticated
  using (auth.uid() in (requester, addressee));

create policy "send requests"
  on public.contacts for insert to authenticated
  with check (auth.uid() = requester and status = 'pending');

create policy "addressee responds"
  on public.contacts for update to authenticated
  using (auth.uid() = addressee)
  with check (auth.uid() = addressee and status in ('accepted', 'blocked'));

create policy "either side removes"
  on public.contacts for delete to authenticated
  using (auth.uid() in (requester, addressee));

-- Column-level lock: the only column a user may update on contacts is "status"
revoke update on public.contacts from authenticated;
grant update (status) on public.contacts to authenticated;

-- Same idea for profiles: users may change only these two columns
revoke update on public.profiles from authenticated;
grant update (display_name, preferred_lang) on public.profiles to authenticated;

-- =========================
-- FIND A USER BY EXACT EMAIL
-- =========================
create function public.find_user_by_email(search_email text)
returns table (id uuid, display_name text)
language sql
security definer
set search_path = public, auth
as $$
  select p.id, p.display_name
  from public.profiles p
  join auth.users u on u.id = p.id
  where lower(u.email) = lower(trim(search_email))
    and p.id <> auth.uid()
  limit 1;
$$;

revoke all on function public.find_user_by_email(text) from public, anon;
grant execute on function public.find_user_by_email(text) to authenticated;

-- =========================
-- REALTIME (used on Day 6)
-- =========================
alter publication supabase_realtime add table public.contacts;