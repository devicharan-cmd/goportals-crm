-- GoChat live delivery and indexed message queries.
-- Per-user signals contain no message bodies.
begin;

create index if not exists chat_poll_options_message_idx on public.chat_poll_options(message_id, sort_order);
create index if not exists chat_messages_attachment_idx on public.chat_messages(attachment_path) where attachment_path is not null;
create index if not exists chat_conversations_image_idx on public.chat_conversations(image_path) where image_path is not null;
create index if not exists chat_typing_updated_idx on public.chat_typing(updated_at);
create index if not exists chat_messages_reply_idx on public.chat_messages(reply_to) where reply_to is not null;
create index if not exists chat_messages_forward_idx on public.chat_messages(forwarded_from) where forwarded_from is not null;
create index if not exists chat_messages_cursor_idx on public.chat_messages(conversation_id,created_at desc,id desc);
drop index if exists public.chat_messages_order_idx;
create index if not exists client_handling_team_profile_client_idx on public.client_handling_team(profile_id, client_id);

-- Re-evaluate current roles and client assignments on every access.
create or replace function public.chat_can_message_client(p_client_id uuid,p_profile_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.clients c join public.profiles p on p.id=p_profile_id
    where c.id=p_client_id and c.status='active' and p.status='active' and (
      (p.role='client' and c.owner_id=p.id)
      or (p.role<>'client' and (p.role in ('super_admin','manager')
        or exists(select 1 from public.client_pocs x where x.client_id=c.id and x.profile_id=p.id)
        or exists(select 1 from public.client_handling_team x where x.client_id=c.id and x.profile_id=p.id)))));
$$;
create or replace function public.chat_can_read(p_conversation_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.chat_members m join public.profiles p on p.id=m.profile_id
    join public.chat_conversations c on c.id=m.conversation_id
    where m.conversation_id=p_conversation_id and m.profile_id=auth.uid() and p.status='active'
      and ((c.audience='staff' and p.role<>'client')
        or (c.audience='client' and public.chat_can_message_client(c.client_id,p.id))));
$$;

create or replace function public.chat_set_typing(p_conversation_id uuid,p_typing boolean)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.chat_can_read(p_conversation_id) then raise exception 'Conversation unavailable'; end if;
  if p_typing then
    insert into public.chat_typing(conversation_id,profile_id,updated_at) values(p_conversation_id,auth.uid(),now())
    on conflict(conversation_id,profile_id) do update set updated_at=now()
      where chat_typing.updated_at<now()-interval '1 second';
  else
    delete from public.chat_typing where conversation_id=p_conversation_id and profile_id=auth.uid();
  end if;
end $$;

create table public.chat_events (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  conversation_id uuid,
  event_kind text not null,
  actor_id uuid,
  is_typing boolean,
  message_id uuid,
  version bigint not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.chat_events enable row level security;
revoke all on public.chat_events from public, anon, authenticated;
grant select on public.chat_events to authenticated;
create policy chat_events_own on public.chat_events for select to authenticated using (profile_id=auth.uid());

create function public.chat_signal(p_conversation_id uuid, p_kind text, p_actor uuid, p_typing boolean default null, p_extra uuid default null, p_message uuid default null)
returns void language sql security definer set search_path=public as $$
  insert into public.chat_events(profile_id,conversation_id,event_kind,actor_id,is_typing,message_id)
  select id,p_conversation_id,p_kind,p_actor,p_typing,p_message from (
    select m.profile_id as id from public.chat_members m
    join public.profiles p on p.id=m.profile_id and p.status='active'
    join public.chat_conversations c on c.id=m.conversation_id
    where m.conversation_id=p_conversation_id and
      ((c.audience='staff' and p.role<>'client')
       or (c.audience='client' and public.chat_can_message_client(c.client_id,p.id)))
    union select p_extra where p_extra is not null
  ) recipients
  where p_kind <> 'typing' or id is distinct from p_actor
  order by id
  on conflict(profile_id) do update set conversation_id=excluded.conversation_id,
    event_kind=excluded.event_kind,actor_id=excluded.actor_id,is_typing=excluded.is_typing,message_id=excluded.message_id,
    version=chat_events.version+1,updated_at=now();
$$;

create function public.chat_signal_message_change()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_chat uuid;
begin
  if tg_op='DELETE' then v_chat:=old.conversation_id; else v_chat:=new.conversation_id; end if;
  if tg_op='DELETE' then
    perform public.chat_signal(v_chat,'message',auth.uid(),null,null,old.id);
  else
    perform public.chat_signal(v_chat,'message',auth.uid(),null,null,new.id);
  end if;
  return null;
end $$;
create trigger chat_message_signal after update or delete on public.chat_messages
for each row execute function public.chat_signal_message_change();

-- Batch group creation messages and memberships into one signal per conversation.
create function public.chat_signal_message_insert()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_chat record;
begin
  for v_chat in select conversation_id,max(created_at) as latest,
    case when count(*)=1 then (array_agg(id))[1] end as message_id
    from inserted_messages group by conversation_id order by conversation_id loop
    update public.chat_conversations set updated_at=greatest(updated_at,v_chat.latest) where id=v_chat.conversation_id;
    perform public.chat_signal(v_chat.conversation_id,'message',auth.uid(),null,null,v_chat.message_id);
  end loop;
  return null;
end $$;
create trigger chat_message_insert_signal after insert on public.chat_messages
referencing new table as inserted_messages for each statement execute function public.chat_signal_message_insert();

create function public.chat_signal_member_change()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op='DELETE' then
    perform public.chat_signal(old.conversation_id,'membership',auth.uid(),null,old.profile_id);
  elsif tg_op='INSERT' then
    perform public.chat_signal(new.conversation_id,'membership',auth.uid());
  elsif new.is_admin is distinct from old.is_admin then
    perform public.chat_signal(new.conversation_id,'membership',auth.uid());
  elsif new.last_read_at is distinct from old.last_read_at or new.pinned_at is distinct from old.pinned_at
    or new.muted_until is distinct from old.muted_until or new.cleared_at is distinct from old.cleared_at then
    insert into public.chat_events(profile_id,conversation_id,event_kind,actor_id)
    values(new.profile_id,new.conversation_id,'state',auth.uid())
    on conflict(profile_id) do update set conversation_id=excluded.conversation_id,event_kind='state',
      actor_id=excluded.actor_id,is_typing=null,message_id=null,version=chat_events.version+1,updated_at=now();
  end if;
  return null;
end $$;
create trigger chat_member_signal after update or delete on public.chat_members
for each row execute function public.chat_signal_member_change();
create function public.chat_signal_member_insert()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_chat uuid;
begin
  for v_chat in select distinct conversation_id from inserted_members order by conversation_id loop
    perform public.chat_signal(v_chat,'membership',auth.uid());
  end loop;
  return null;
end $$;
create trigger chat_member_insert_signal after insert on public.chat_members
referencing new table as inserted_members for each statement execute function public.chat_signal_member_insert();

create function public.chat_signal_conversation_change()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.title is distinct from old.title or new.image_path is distinct from old.image_path then
    perform public.chat_signal(new.id,'conversation',auth.uid());
  end if;
  return null;
end $$;
create trigger chat_conversation_signal after update on public.chat_conversations
for each row execute function public.chat_signal_conversation_change();

create function public.chat_signal_typing_change()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op='DELETE' then
    if old.updated_at<now()-interval '5 seconds' then return null; end if;
    perform public.chat_signal(old.conversation_id,'typing',old.profile_id,false);
  else
    perform public.chat_signal(new.conversation_id,'typing',new.profile_id,true);
  end if;
  return null;
end $$;
create trigger chat_typing_signal after insert or update or delete on public.chat_typing
for each row execute function public.chat_signal_typing_change();

create function public.chat_signal_reaction_change()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_message uuid; v_chat uuid;
begin
  if tg_table_name='chat_poll_votes' then
    if tg_op='DELETE' then
      select message_id into v_message from public.chat_poll_options where id=old.option_id;
    else
      select message_id into v_message from public.chat_poll_options where id=new.option_id;
    end if;
  elsif tg_op='DELETE' then v_message:=old.message_id;
  else v_message:=new.message_id;
  end if;
  select conversation_id into v_chat from public.chat_messages where id=v_message;
  if v_chat is not null then perform public.chat_signal(v_chat,'message',auth.uid(),null,null,v_message); end if;
  return null;
end $$;
create trigger chat_reaction_signal after insert or update or delete on public.chat_reactions
for each row execute function public.chat_signal_reaction_change();
create trigger chat_vote_signal after insert or update or delete on public.chat_poll_votes
for each row execute function public.chat_signal_reaction_change();

-- Internal trigger helpers must not be callable through PostgREST.
revoke all on function public.chat_signal(uuid,text,uuid,boolean,uuid,uuid),
  public.chat_signal_message_change(),public.chat_signal_message_insert(),public.chat_signal_member_change(),public.chat_signal_member_insert(),
  public.chat_signal_conversation_change(),public.chat_signal_typing_change(),
  public.chat_signal_reaction_change() from public,anon,authenticated;

do $$
begin
  if not exists(select 1 from pg_publication where pubname='supabase_realtime') then
    raise exception 'Supabase Realtime publication is missing';
  end if;
  if not exists(select 1 from pg_publication where pubname='supabase_realtime' and puballtables)
    and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='chat_events') then
    alter publication supabase_realtime add table public.chat_events;
  end if;
end $$;

create function public.chat_unread_count()
returns bigint language sql stable security definer set search_path=public as $$
  select count(*) from public.chat_members mine
  where mine.profile_id=auth.uid() and public.chat_can_read(mine.conversation_id)
    and exists(select 1 from public.chat_messages m where m.conversation_id=mine.conversation_id
      and m.sender_id is distinct from auth.uid() and m.kind<>'system'
      and m.created_at>greatest(coalesce(mine.last_read_at,mine.joined_at),coalesce(mine.cleared_at,'-infinity'::timestamptz)));
$$;
revoke all on function public.chat_unread_count() from public,anon;
grant execute on function public.chat_unread_count() to authenticated;

create function public.chat_inbox_item(p_conversation_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object(
    'id',c.id,'kind',c.kind,'audience',c.audience,'clientId',c.client_id,'title',c.title,
    'creatorId',c.created_by,'imagePath',c.image_path,'updatedAt',c.updated_at,
    'lastReadAt',mine.last_read_at,'pinnedAt',mine.pinned_at,'mutedUntil',mine.muted_until,
    'members',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,
      'avatar',p.avatar_url,'role',p.role,'admin',m.is_admin)), '[]'::jsonb)
      from public.chat_members m join public.profiles p on p.id=m.profile_id where m.conversation_id=c.id),
    'lastMessage',(select jsonb_build_object('body',case when m.deleted_at is null then m.body else 'This message was deleted' end,
      'kind',m.kind,'senderId',m.sender_id,'createdAt',m.created_at) from public.chat_messages m
      where m.conversation_id=c.id and m.created_at>coalesce(mine.cleared_at,'-infinity'::timestamptz)
      order by m.created_at desc,m.id desc limit 1),
    'unread',(select count(*) from public.chat_messages m where m.conversation_id=c.id
      and m.sender_id is distinct from auth.uid() and m.kind<>'system'
      and m.created_at>greatest(coalesce(mine.last_read_at,mine.joined_at),coalesce(mine.cleared_at,'-infinity'::timestamptz))))
  from public.chat_conversations c join public.chat_members mine on mine.conversation_id=c.id
  where c.id=p_conversation_id and mine.profile_id=auth.uid() and public.chat_can_read(c.id);
$$;
create or replace function public.chat_inbox()
returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(public.chat_inbox_item(c.id) order by mine.pinned_at desc nulls last,c.updated_at desc,c.id desc),'[]'::jsonb)
  from public.chat_members mine join public.chat_conversations c on c.id=mine.conversation_id
  where mine.profile_id=auth.uid() and public.chat_can_read(c.id);
$$;
revoke all on function public.chat_inbox_item(uuid) from public,anon;
grant execute on function public.chat_inbox_item(uuid) to authenticated;

-- Cursor pagination retains timestamp ties and supports the complete history.
create function public.chat_messages_before(p_conversation_id uuid,p_before_at timestamptz default null,
  p_before_id uuid default null,p_limit integer default 100)
returns jsonb language sql stable security definer set search_path=public as $$
  select case when public.chat_can_read(p_conversation_id) then
    (select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'senderId',x.sender_id,'senderName',p.full_name,'kind',x.kind,
      'body',case when x.deleted_at is null then x.body else 'This message was deleted' end,'replyTo',x.reply_to,
      'createdAt',x.created_at,'editedAt',x.edited_at,'deletedAt',x.deleted_at,
      'attachmentPath',case when x.deleted_at is null then x.attachment_path end,
      'attachmentName',x.attachment_name,'attachmentType',x.attachment_type,'forwardedFrom',x.forwarded_from,
      'reactions',(select coalesce(jsonb_agg(jsonb_build_object('emoji',r.emoji,'profileId',r.profile_id)),'[]'::jsonb)
        from public.chat_reactions r where r.message_id=x.id),
      'pollOptions',(select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'label',o.label,
        'votes',(select count(*) from public.chat_poll_votes v where v.option_id=o.id),
        'mine',exists(select 1 from public.chat_poll_votes v where v.option_id=o.id and v.profile_id=auth.uid()))
        order by o.sort_order),'[]'::jsonb) from public.chat_poll_options o where o.message_id=x.id)
      ) order by x.created_at,x.id),'[]'::jsonb)
     from (select * from public.chat_messages where conversation_id=p_conversation_id
       and created_at>=coalesce((select cleared_at from public.chat_members where conversation_id=p_conversation_id and profile_id=auth.uid()),'-infinity'::timestamptz)
       and (p_before_at is null or (created_at,id)<(p_before_at,p_before_id))
       order by created_at desc,id desc limit greatest(1,least(coalesce(p_limit,100),200))) x
     left join public.profiles p on p.id=x.sender_id)
    else '[]'::jsonb end;
$$;
create or replace function public.chat_messages_page(p_conversation_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select public.chat_messages_before(p_conversation_id,null,null,100);
$$;
revoke all on function public.chat_messages_before(uuid,timestamptz,uuid,integer) from public,anon;
grant execute on function public.chat_messages_before(uuid,timestamptz,uuid,integer) to authenticated;

create function public.chat_message_detail(p_conversation_id uuid,p_message_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('id',m.id,'senderId',m.sender_id,'senderName',p.full_name,'kind',m.kind,
    'body',case when m.deleted_at is null then m.body else 'This message was deleted' end,
    'replyTo',m.reply_to,'createdAt',m.created_at,'editedAt',m.edited_at,'deletedAt',m.deleted_at,
    'attachmentPath',case when m.deleted_at is null then m.attachment_path end,
    'attachmentName',m.attachment_name,'attachmentType',m.attachment_type,'forwardedFrom',m.forwarded_from,
    'reactions',(select coalesce(jsonb_agg(jsonb_build_object('emoji',r.emoji,'profileId',r.profile_id)),'[]'::jsonb)
      from public.chat_reactions r where r.message_id=m.id),
    'pollOptions',(select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'label',o.label,
      'votes',(select count(*) from public.chat_poll_votes v where v.option_id=o.id),
      'mine',exists(select 1 from public.chat_poll_votes v where v.option_id=o.id and v.profile_id=auth.uid()))
      order by o.sort_order),'[]'::jsonb) from public.chat_poll_options o where o.message_id=m.id))
  from public.chat_messages m left join public.profiles p on p.id=m.sender_id
  join public.chat_members mine on mine.conversation_id=m.conversation_id and mine.profile_id=auth.uid()
  where m.id=p_message_id and m.conversation_id=p_conversation_id and public.chat_can_read(p_conversation_id)
    and m.created_at>=coalesce(mine.cleared_at,'-infinity'::timestamptz);
$$;
revoke all on function public.chat_message_detail(uuid,uuid) from public,anon;
grant execute on function public.chat_message_detail(uuid,uuid) to authenticated;

-- Mark only the messages actually returned to the visible client as read.
create function public.chat_mark_read_through(p_conversation_id uuid,p_message_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_at timestamptz;
begin
  if not public.chat_can_read(p_conversation_id) then raise exception 'Conversation unavailable'; end if;
  select created_at into v_at from public.chat_messages
    where id=p_message_id and conversation_id=p_conversation_id;
  if v_at is null then return; end if;
  update public.chat_members set last_read_at=v_at
  where conversation_id=p_conversation_id and profile_id=auth.uid()
    and (last_read_at is null or last_read_at<v_at);
end $$;
revoke all on function public.chat_mark_read_through(uuid,uuid) from public,anon;
grant execute on function public.chat_mark_read_through(uuid,uuid) to authenticated;

-- Client-generated IDs make retries safe after a lost response.
create function public.chat_send_message(p_conversation_id uuid,p_body text,p_reply_to uuid,p_message_id uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_existing public.chat_messages%rowtype;
begin
  if p_message_id is null or not public.chat_can_read(p_conversation_id)
    or length(trim(coalesce(p_body,''))) not between 1 and 10000 then raise exception 'Cannot send message'; end if;
  if p_reply_to is not null and not exists(select 1 from public.chat_messages
    where id=p_reply_to and conversation_id=p_conversation_id) then raise exception 'Reply unavailable'; end if;
  insert into public.chat_messages(id,conversation_id,sender_id,kind,body,reply_to)
    values(p_message_id,p_conversation_id,auth.uid(),'text',trim(p_body),p_reply_to)
    on conflict(id) do nothing;
  if not found then
    select * into v_existing from public.chat_messages where id=p_message_id;
    if v_existing.sender_id is distinct from auth.uid() or v_existing.conversation_id<>p_conversation_id
      or v_existing.kind<>'text' or v_existing.body<>trim(p_body) or v_existing.reply_to is distinct from p_reply_to then
      raise exception 'Message ID unavailable';
    end if;
  end if;
  return p_message_id;
end $$;
revoke all on function public.chat_send_message(uuid,text,uuid,uuid) from public,anon;
grant execute on function public.chat_send_message(uuid,text,uuid,uuid) to authenticated;

create function public.chat_member_candidates(p_conversation_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'role',p.role,
    'avatar',p.avatar_url,'clientId',c.client_id) order by p.full_name),'[]'::jsonb)
  from public.chat_conversations c join public.profiles p on p.status='active'
  where c.id=p_conversation_id and c.kind='group' and public.chat_is_admin(c.id)
    and not exists(select 1 from public.chat_members m where m.conversation_id=c.id and m.profile_id=p.id)
    and ((c.audience='staff' and p.role<>'client')
      or (c.audience='client' and public.chat_can_message_client(c.client_id,p.id)));
$$;
revoke all on function public.chat_member_candidates(uuid) from public,anon;
grant execute on function public.chat_member_candidates(uuid) to authenticated;

-- Allow uploaders to remove their own abandoned, unreferenced uploads.
create function public.chat_owns_unreferenced_file(p_name text)
returns boolean language sql stable security definer set search_path=public as $$
  select (storage.foldername(p_name))[2]=auth.uid()::text
    and not exists(select 1 from public.chat_messages m where m.attachment_path=p_name)
    and not exists(select 1 from public.chat_conversations c where c.image_path=p_name);
$$;
revoke all on function public.chat_owns_unreferenced_file(text) from public,anon;
grant execute on function public.chat_owns_unreferenced_file(text) to authenticated;
create policy chat_files_own_select on storage.objects for select to authenticated
using(bucket_id='chat-files' and public.chat_owns_unreferenced_file(name));
create policy chat_files_own_delete on storage.objects for delete to authenticated
using(bucket_id='chat-files' and public.chat_owns_unreferenced_file(name));

-- A service-role maintenance job can remove old unreferenced objects via Storage API.
create function public.chat_orphan_files(p_limit integer default 100)
returns table(name text) language sql stable security definer set search_path=public as $$
  select o.name from storage.objects o where o.bucket_id='chat-files'
    and o.created_at<now()-interval '24 hours'
    and not exists(select 1 from public.chat_messages m where m.attachment_path=o.name)
    and not exists(select 1 from public.chat_conversations c where c.image_path=o.name)
  order by o.created_at limit greatest(1,least(coalesce(p_limit,100),500));
$$;
revoke all on function public.chat_orphan_files(integer) from public,anon,authenticated;
grant execute on function public.chat_orphan_files(integer) to service_role;

create function public.chat_prune_typing()
returns void language sql security definer set search_path=public as $$
  delete from public.chat_typing where updated_at<now()-interval '1 minute';
$$;
revoke all on function public.chat_prune_typing() from public,anon,authenticated;
grant execute on function public.chat_prune_typing() to service_role;

notify pgrst,'reload schema';
commit;
