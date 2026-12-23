begin;

create table public.chat_message_pins (
  message_id uuid primary key references public.chat_messages(id) on delete cascade,
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  pinned_by uuid not null references public.profiles(id),
  pinned_at timestamptz not null default now(),
  expires_at timestamptz
);
create index chat_message_pins_conversation_idx on public.chat_message_pins(conversation_id, pinned_at desc);
alter table public.chat_message_pins enable row level security;
revoke all on public.chat_message_pins from anon, authenticated;

-- All reads and writes go through the conversation access check.
create function public.chat_pinned_messages(p_conversation_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select case when public.chat_can_read(p_conversation_id) then coalesce((
    select jsonb_agg(jsonb_build_object('message',public.chat_message_detail(p_conversation_id,p.message_id),
      'pinnedAt',p.pinned_at,'expiresAt',p.expires_at) order by p.pinned_at desc,p.message_id desc)
    from public.chat_message_pins p join public.chat_messages m on m.id=p.message_id
    join public.chat_members mine on mine.conversation_id=p.conversation_id and mine.profile_id=auth.uid()
    where p.conversation_id=p_conversation_id and m.deleted_at is null
      and m.created_at>=coalesce(mine.cleared_at,'-infinity'::timestamptz)
      and (p.expires_at is null or p.expires_at>now())
  ),'[]'::jsonb) else '[]'::jsonb end;
$$;

create function public.chat_set_message_pin(p_message_id uuid,p_duration text)
returns void language plpgsql security definer set search_path=public as $$
declare v_chat uuid; v_kind text; v_deleted timestamptz; v_expiry timestamptz;
begin
  select conversation_id,kind,deleted_at into v_chat,v_kind,v_deleted from public.chat_messages where id=p_message_id;
  if v_chat is null or not public.chat_can_read(v_chat) or v_deleted is not null or v_kind='system'
    or not exists(select 1 from public.chat_message_detail(v_chat,p_message_id) d where d is not null)
    then raise exception 'Message unavailable'; end if;
  -- Serialize changes so concurrent pins cannot exceed the limit.
  perform 1 from public.chat_conversations where id=v_chat for update;
  if p_duration='unpin' then
    delete from public.chat_message_pins where message_id=p_message_id;
    if not found then return; end if;
  else
    v_expiry:=case p_duration when '24h' then now()+interval '24 hours'
      when '7d' then now()+interval '7 days' when 'always' then null else null end;
    if p_duration not in ('24h','7d','always') or p_duration is null then raise exception 'Invalid pin duration'; end if;
    delete from public.chat_message_pins where conversation_id=v_chat and expires_at<=now();
    insert into public.chat_message_pins(message_id,conversation_id,pinned_by,pinned_at,expires_at)
      values(p_message_id,v_chat,auth.uid(),now(),v_expiry)
      on conflict(message_id) do update set pinned_by=excluded.pinned_by,pinned_at=excluded.pinned_at,expires_at=excluded.expires_at;
    delete from public.chat_message_pins where message_id in (
      select message_id from public.chat_message_pins where conversation_id=v_chat
      order by pinned_at desc,message_id desc offset 4);
  end if;
  insert into public.chat_messages(conversation_id,sender_id,kind,body)
    values(v_chat,auth.uid(),'system',case when p_duration='unpin' then 'unpinned a message' else 'pinned a message' end);
  perform public.chat_signal(v_chat,'conversation',auth.uid());
end $$;

create function public.chat_remove_deleted_pin() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.deleted_at is not null then delete from public.chat_message_pins where message_id=new.id; end if;
  return null;
end $$;
create trigger chat_remove_deleted_pin after update of deleted_at on public.chat_messages
for each row execute function public.chat_remove_deleted_pin();

revoke all on function public.chat_pinned_messages(uuid),public.chat_set_message_pin(uuid,text),public.chat_remove_deleted_pin() from public,anon;
grant execute on function public.chat_pinned_messages(uuid),public.chat_set_message_pin(uuid,text) to authenticated;
notify pgrst,'reload schema';
commit;
