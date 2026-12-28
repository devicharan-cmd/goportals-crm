-- Delete a group when its final member exits. Shared files remain available to other chats.
begin;
create table public.chat_file_cleanup_queue (
  path text primary key,
  conversation_id uuid not null,
  created_at timestamptz not null default now()
);
alter table public.chat_file_cleanup_queue enable row level security;
revoke all on public.chat_file_cleanup_queue from public,anon,authenticated;
grant all on public.chat_file_cleanup_queue to service_role;

create or replace function public.chat_leave_group(p_conversation_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_next uuid; v_paths text[]; v_path text; a record;
begin
  perform 1 from public.chat_conversations where id=p_conversation_id and kind='group' for update;
  if not found or not public.chat_can_read(p_conversation_id) then raise exception 'Group unavailable'; end if;
  if not exists(select 1 from public.chat_members where conversation_id=p_conversation_id and profile_id<>auth.uid()) then
    select coalesce(array_agg(distinct path) filter(where path is not null),'{}'::text[]) into v_paths from (
      select attachment_path path from public.chat_messages where conversation_id=p_conversation_id
      union all select image_path from public.chat_conversations where id=p_conversation_id
      union all select name from storage.objects where bucket_id='chat-files'
        and name like p_conversation_id::text || '/%'
    ) files;
    delete from public.chat_conversations where id=p_conversation_id;
    delete from public.chat_events where conversation_id=p_conversation_id;
    insert into public.chat_events(profile_id,conversation_id,event_kind,actor_id)
      values(auth.uid(),null,'state',auth.uid())
      on conflict(profile_id) do update set conversation_id=null,event_kind='state',actor_id=auth.uid(),
        message_id=null,is_typing=null,version=chat_events.version+1,updated_at=now();
    foreach v_path in array v_paths loop
      -- File registration uses this lock to serialize reuse of an asset.
      for a in select id,scope,sha256 from public.chat_file_assets where storage_path=v_path loop
        perform pg_advisory_xact_lock(hashtextextended(a.scope||':'||a.sha256,0));
        delete from public.chat_file_assets where id=a.id
          and not exists(select 1 from public.chat_messages where attachment_path=v_path)
          and not exists(select 1 from public.chat_conversations where image_path=v_path);
      end loop;
      if not exists(select 1 from public.chat_messages where attachment_path=v_path)
        and not exists(select 1 from public.chat_conversations where image_path=v_path)
        and not exists(select 1 from public.chat_file_assets where storage_path=v_path) then
        insert into public.chat_file_cleanup_queue(path,conversation_id) values(v_path,p_conversation_id)
          on conflict(path) do nothing;
      end if;
    end loop;
    return;
  end if;
  delete from public.chat_members where conversation_id=p_conversation_id and profile_id=auth.uid();
  if not exists(select 1 from public.chat_members where conversation_id=p_conversation_id and is_admin) then
    select profile_id into v_next from public.chat_members where conversation_id=p_conversation_id
      order by joined_at,profile_id limit 1;
    update public.chat_members set is_admin=true where conversation_id=p_conversation_id and profile_id=v_next;
  end if;
  insert into public.chat_messages(conversation_id,sender_id,kind,body)
    values(p_conversation_id,auth.uid(),'system','left the group');
  update public.chat_conversations set updated_at=now() where id=p_conversation_id;
end $$;
revoke all on function public.chat_leave_group(uuid) from public,anon;
grant execute on function public.chat_leave_group(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
