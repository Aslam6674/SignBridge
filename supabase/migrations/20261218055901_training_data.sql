create table public.signs (
  sign_id text primary key check (sign_id ~ '^[A-Z0-9_]{1,40}$'),
  text_en text not null,
  text_hi text not null,
  text_te text not null,
  category text not null default 'general',
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.signs enable row level security;
create policy "signed-in users read signs"
  on public.signs for select to authenticated using (true);
revoke all on public.signs from anon;
revoke insert, update, delete on public.signs from authenticated;

create table public.training_samples (
  id uuid primary key default gen_random_uuid(),
  contributor uuid not null references public.profiles(id) on delete cascade,
  performer text not null check (performer ~ '^[A-Za-z0-9_-]{1,20}$'),
  sign_id text not null references public.signs(sign_id),
  frames jsonb not null,
  frame_count int not null check (frame_count between 10 and 90),
  fps int not null default 15,
  consent_version text not null,
  created_at timestamptz not null default now(),
  check (jsonb_typeof(frames) = 'array'),
  check (octet_length(frames::text) < 300000)
);

create index training_samples_contributor_idx on public.training_samples (contributor);
create index training_samples_sign_idx on public.training_samples (sign_id);

alter table public.training_samples enable row level security;

create policy "read own samples"
  on public.training_samples for select to authenticated
  using (contributor = auth.uid());
create policy "insert own samples"
  on public.training_samples for insert to authenticated
  with check (contributor = auth.uid());
create policy "delete own samples"
  on public.training_samples for delete to authenticated
  using (contributor = auth.uid());

revoke all on public.training_samples from anon;
revoke update on public.training_samples from authenticated;

insert into public.signs (sign_id, text_en, text_hi, text_te, category) values
  ('NOTHING', 'Nothing (hands resting or moving randomly)', 'कुछ नहीं (हाथ आराम में या यूँ ही हिलाना)', 'ఏమీ లేదు (చేతులు విశ్రాంతిలో లేదా యాదృచ్ఛిక కదలిక)', '0-control'),
  ('HELLO', 'Hello', 'नमस्ते', 'నమస్తే', 'greetings'),
  ('THANK_YOU', 'Thank you', 'धन्यवाद', 'ధన్యవాదాలు', 'greetings'),
  ('PLEASE', 'Please', 'कृपया', 'దయచేసి', 'greetings'),
  ('SORRY', 'Sorry', 'माफ़ कीजिए', 'క్షమించండి', 'greetings'),
  ('YES', 'Yes', 'हाँ', 'అవును', 'answers'),
  ('NO', 'No', 'नहीं', 'కాదు', 'answers'),
  ('UNDERSTAND', 'I understand', 'समझ गया', 'అర్థమైంది', 'answers'),
  ('DONT_UNDERSTAND', 'I do not understand', 'समझ नहीं आया', 'అర్థం కాలేదు', 'answers'),
  ('REPEAT', 'Again', 'फिर से', 'మళ్లీ', 'answers'),
  ('WAIT', 'Wait', 'रुकिए', 'ఆగండి', 'answers'),
  ('HELP', 'Help', 'मदद', 'సహాయం', 'emergency'),
  ('EMERGENCY', 'Emergency', 'आपातकाल', 'అత్యవసరం', 'emergency'),
  ('DOCTOR', 'Doctor', 'डॉक्टर', 'డాక్టర్', 'emergency'),
  ('MEDICINE', 'Medicine', 'दवा', 'మందు', 'emergency'),
  ('PAIN', 'Pain', 'दर्द', 'నొప్పి', 'emergency'),
  ('WATER', 'Water', 'पानी', 'నీళ్లు', 'needs'),
  ('FOOD', 'Food', 'खाना', 'ఆహారం', 'needs'),
  ('TOILET', 'Toilet', 'शौचालय', 'మరుగుదొడ్డి', 'needs'),
  ('MONEY', 'Money', 'पैसा', 'డబ్బు', 'needs'),
  ('WANT', 'Want', 'चाहिए', 'కావాలి', 'needs'),
  ('HOME', 'Home', 'घर', 'ఇల్లు', 'people-places'),
  ('MOTHER', 'Mother', 'माँ', 'అమ్మ', 'people-places'),
  ('FATHER', 'Father', 'पिता', 'నాన్న', 'people-places'),
  ('FRIEND', 'Friend', 'दोस्त', 'స్నేహితుడు', 'people-places'),
  ('NAME', 'Name', 'नाम', 'పేరు', 'people-places'),
  ('GOOD', 'Good', 'अच्छा', 'మంచి', 'describing'),
  ('BAD', 'Bad', 'बुरा', 'చెడు', 'describing'),
  ('TIME', 'Time', 'समय', 'సమయం', 'describing'),
  ('COME', 'Come', 'आइए', 'రండి', 'actions'),
  ('GO', 'Go', 'जाइए', 'వెళ్లండి', 'actions'),
  ('NUM_1', 'One', 'एक', 'ఒకటి', 'numbers'),
  ('NUM_2', 'Two', 'दो', 'రెండు', 'numbers'),
  ('NUM_3', 'Three', 'तीन', 'మూడు', 'numbers'),
  ('NUM_4', 'Four', 'चार', 'నాలుగు', 'numbers'),
  ('NUM_5', 'Five', 'पाँच', 'ఐదు', 'numbers')
on conflict (sign_id) do nothing;