-- Persist raised hands for the duration of a GoChat call.
begin;

alter table public.chat_call_participants add column raised_hand_at timestamptz;

create function public.chat_clear_raised_hand()
returns trigger language plpgsql set search_path=public as $$
begin
  if new.status <> 'joined' then new.raised_hand_at := null; end if;
  return new;
end $$;
create trigger chat_clear_raised_hand before update of status on public.chat_call_participants
for each row execute function public.chat_clear_raised_hand();

create function public.chat_call_raised_hands(p_call_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
  if not public.chat_call_access(p_call_id) then raise exception 'Call unavailable'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',profile_id,'raisedAt',raised_hand_at)
    order by raised_hand_at,profile_id),'[]'::jsonb)
    from public.chat_call_participants where call_id=p_call_id and status='joined' and raised_hand_at is not null);
end $$;

create function public.chat_call_set_hand(p_call_id uuid, p_raised boolean)
returns void language plpgsql security definer set search_path=public as $$
declare v_changed integer;
begin
  if p_raised is null or not public.chat_call_access(p_call_id) then raise exception 'Call unavailable'; end if;
  update public.chat_call_participants
    set raised_hand_at=case when p_raised then now() else null end
    where call_id=p_call_id and profile_id=auth.uid() and status='joined'
      and (raised_hand_at is not null) is distinct from p_raised;
  get diagnostics v_changed = row_count;
  if v_changed > 0 then
    insert into public.chat_call_signals(call_id,sender_id,recipient_id,payload)
      select p_call_id,auth.uid(),profile_id,jsonb_build_object('type','hand')
      from public.chat_call_participants where call_id=p_call_id and status='joined' and profile_id<>auth.uid();
  end if;
end $$;

revoke all on function public.chat_clear_raised_hand() from public,anon,authenticated;
revoke all on function public.chat_call_raised_hands(uuid) from public,anon;
revoke all on function public.chat_call_set_hand(uuid,boolean) from public,anon;
grant execute on function public.chat_call_raised_hands(uuid),public.chat_call_set_hand(uuid,boolean) to authenticated;
commit;
