-- GoChat delivery and read receipts.
-- Historical receipts are not inferred.
begin;

create table public.chat_message_receipts (
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  delivered_at timestamptz not null default now(),
  read_at timestamptz,
  primary key (message_id, profile_id)
);
create index chat_receipts_profile_idx on public.chat_message_receipts(profile_id);
alter table public.chat_message_receipts enable row level security;
revoke all on public.chat_message_receipts from public, anon, authenticated;

-- Acknowledge only messages actually fetched by this member.
create function public.chat_ack_messages(p_conversation_id uuid, p_message_ids uuid[], p_read boolean)
returns void language plpgsql security definer set search_path=public as $$
declare v_sender uuid; v_changed uuid[]; v_message uuid;
begin
  if not public.chat_can_read(p_conversation_id) then raise exception 'Conversation unavailable'; end if;
  if coalesce(array_length(p_message_ids,1),0)>200 then raise exception 'Too many messages'; end if;
  with changed as (
    insert into public.chat_message_receipts(message_id,profile_id,read_at)
    select m.id,auth.uid(),case when p_read then now() end
    from public.chat_messages m join public.chat_members cm on cm.conversation_id=m.conversation_id and cm.profile_id=auth.uid()
    where m.conversation_id=p_conversation_id and m.id=any(p_message_ids)
      and m.sender_id is not null and m.sender_id<>auth.uid() and m.kind<>'system'
      and m.created_at>=greatest(cm.joined_at,coalesce(cm.cleared_at,'-infinity'::timestamptz))
    on conflict(message_id,profile_id) do update set read_at=coalesce(chat_message_receipts.read_at,excluded.read_at)
      where chat_message_receipts.read_at is null and excluded.read_at is not null
    returning message_id
  ) select array_agg(message_id) into v_changed from changed;
  if v_changed is null then return; end if;
  -- One signal per sender, even when a page contains many messages.
  for v_sender,v_message in
    select distinct on (sender_id) sender_id,id from public.chat_messages
    where id=any(v_changed) order by sender_id,created_at desc,id desc
  loop
    insert into public.chat_events(profile_id,conversation_id,event_kind,actor_id,message_id)
      values(v_sender,p_conversation_id,'receipts',auth.uid(),v_message)
    on conflict(profile_id) do update set conversation_id=excluded.conversation_id,
      event_kind='receipts',actor_id=excluded.actor_id,message_id=excluded.message_id,is_typing=null,
      version=chat_events.version+1,updated_at=now();
  end loop;
  if p_read then
    update public.chat_members set last_read_at=greatest(coalesce(last_read_at,'-infinity'::timestamptz),
      (select max(created_at) from public.chat_messages where id=any(p_message_ids) and conversation_id=p_conversation_id))
    where conversation_id=p_conversation_id and profile_id=auth.uid();
  end if;
end $$;

create function public.chat_receipt_summary(p_conversation_id uuid,p_message_ids uuid[])
returns table(message_id uuid, recipients bigint, delivered bigint, read_count bigint)
language sql stable security definer set search_path=public as $$
  select m.id,count(cm.profile_id),count(r.delivered_at),count(r.read_at)
  from public.chat_messages m
  left join public.chat_members cm on cm.conversation_id=m.conversation_id and cm.profile_id<>m.sender_id
    and cm.joined_at<=m.created_at
  left join public.chat_message_receipts r on r.message_id=m.id and r.profile_id=cm.profile_id
  where m.conversation_id=p_conversation_id and m.id=any(p_message_ids)
    and m.sender_id=auth.uid() and public.chat_can_read(p_conversation_id)
  group by m.id;
$$;
revoke all on function public.chat_ack_messages(uuid,uuid[],boolean),public.chat_receipt_summary(uuid,uuid[]) from public,anon;
grant execute on function public.chat_ack_messages(uuid,uuid[],boolean),public.chat_receipt_summary(uuid,uuid[]) to authenticated;

-- Reconcile delivery after reconnect, including conversations that are not open.
create function public.chat_delivery_backlog(p_limit integer default 100)
returns table(conversation_id uuid,message_id uuid,body text)
language sql stable security definer set search_path=public as $$
  select m.conversation_id,m.id,case when m.deleted_at is null then m.body else '' end
  from public.chat_members cm join public.chat_messages m on m.conversation_id=cm.conversation_id
  where cm.profile_id=auth.uid() and public.chat_can_read(cm.conversation_id)
    and m.sender_id<>auth.uid() and m.kind<>'system'
    and m.created_at>=greatest(cm.joined_at,coalesce(cm.cleared_at,'-infinity'::timestamptz))
    and not exists(select 1 from public.chat_message_receipts r where r.message_id=m.id and r.profile_id=auth.uid())
  order by m.created_at,m.id limit least(greatest(p_limit,1),200);
$$;
revoke all on function public.chat_delivery_backlog(integer) from public,anon;
grant execute on function public.chat_delivery_backlog(integer) to authenticated;

notify pgrst,'reload schema';
commit;
