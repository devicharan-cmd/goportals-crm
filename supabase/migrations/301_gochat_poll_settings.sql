-- Poll settings are private to the RPCs and enforced when voting.
begin;
create table public.chat_poll_settings (
  message_id uuid primary key references public.chat_messages(id) on delete cascade,
  multiple_answers boolean not null default true,
  hide_voter_names boolean not null default false,
  ends_at timestamptz
);
alter table public.chat_poll_settings enable row level security;
revoke all on public.chat_poll_settings from anon, authenticated;

create function public.chat_create_poll(p_conversation_id uuid, p_question text, p_options text[],
  p_multiple_answers boolean, p_hide_voter_names boolean, p_ends_at timestamptz)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
  if p_ends_at is not null and p_ends_at <= now() then raise exception 'End time must be in the future'; end if;
  if (select count(distinct lower(trim(x))) from unnest(p_options) x) <> coalesce(array_length(p_options,1),0) then
    raise exception 'Poll options must be different';
  end if;
  v_id := public.chat_create_poll(p_conversation_id,p_question,p_options);
  insert into public.chat_poll_settings(message_id,multiple_answers,hide_voter_names,ends_at)
    values(v_id,coalesce(p_multiple_answers,true),coalesce(p_hide_voter_names,false),p_ends_at);
  return v_id;
end $$;

create or replace function public.chat_vote(p_option_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_message uuid; v_multiple boolean; v_ends timestamptz;
begin
  select o.message_id into v_message from public.chat_poll_options o
    join public.chat_messages m on m.id=o.message_id
    where o.id=p_option_id and m.deleted_at is null and public.chat_can_read(m.conversation_id);
  if v_message is null then raise exception 'Poll unavailable'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_message::text,0));
  select multiple_answers,ends_at into v_multiple,v_ends from public.chat_poll_settings where message_id=v_message;
  if v_ends is not null and v_ends <= now() then raise exception 'Poll has ended'; end if;
  if exists(select 1 from public.chat_poll_votes where option_id=p_option_id and profile_id=auth.uid()) then
    delete from public.chat_poll_votes where option_id=p_option_id and profile_id=auth.uid();
  else
    if v_multiple is false then
      delete from public.chat_poll_votes v using public.chat_poll_options o
        where v.option_id=o.id and o.message_id=v_message and v.profile_id=auth.uid();
    end if;
    insert into public.chat_poll_votes(option_id,profile_id) values(p_option_id,auth.uid());
  end if;
end $$;

-- Hide voter identities from direct table reads for anonymous polls.
create function public.chat_poll_vote_visible(p_option_id uuid, p_profile_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.chat_poll_options o
    join public.chat_messages m on m.id=o.message_id
    left join public.chat_poll_settings s on s.message_id=m.id
    where o.id=p_option_id and public.chat_can_read(m.conversation_id)
      and (not coalesce(s.hide_voter_names,false) or p_profile_id=auth.uid()));
$$;
drop policy chat_poll_votes_read on public.chat_poll_votes;
create policy chat_poll_votes_read on public.chat_poll_votes for select to authenticated
  using (public.chat_poll_vote_visible(option_id,profile_id));
revoke all on function public.chat_create_poll(uuid,text,text[],boolean,boolean,timestamptz),
  public.chat_poll_vote_visible(uuid,uuid) from public,anon;
grant execute on function public.chat_create_poll(uuid,text,text[],boolean,boolean,timestamptz),
  public.chat_poll_vote_visible(uuid,uuid) to authenticated;
commit;
