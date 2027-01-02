-- Keep each meeting bound to the organizer that created it.
alter table public.chat_google_meet_spaces
  add column organizer text not null default 'primary'
  check (organizer in ('primary', 'secondary'));
notify pgrst, 'reload schema';
