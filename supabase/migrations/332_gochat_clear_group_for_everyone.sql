-- Apply manually after 331. Clear history without deleting the group or membership.
begin;

create function public.chat_clear_group_for_everyone(p_conversation_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare paths text[]; v_path text; asset record;
begin
  perform 1 from public.chat_conversations
    where id=p_conversation_id and kind='group' for update;
  if not found or not public.chat_can_read(p_conversation_id)
    or not public.chat_is_admin(p_conversation_id) then
    raise exception 'Group admin required';
  end if;

  -- Foreign keys cascade to reactions, polls, receipts and pins.
  with removed as (
    delete from public.chat_messages where conversation_id=p_conversation_id
    returning attachment_path
  ) select coalesce(array_agg(distinct attachment_path) filter(where attachment_path is not null),'{}'::text[])
    into paths from removed;

  update public.chat_members set shared_history_ids='{}'::uuid[]
    where conversation_id=p_conversation_id;

  foreach v_path in array paths loop
    for asset in select id,scope,sha256 from public.chat_file_assets where storage_path=v_path loop
      perform pg_advisory_xact_lock(hashtextextended(asset.scope||':'||asset.sha256,0));
      delete from public.chat_file_assets where id=asset.id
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
  perform public.chat_signal(p_conversation_id,'group_history_cleared',auth.uid());
end $$;

revoke all on function public.chat_clear_group_for_everyone(uuid) from public,anon;
grant execute on function public.chat_clear_group_for_everyone(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
