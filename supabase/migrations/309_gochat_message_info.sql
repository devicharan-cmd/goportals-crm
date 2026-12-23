-- Per-recipient message information for the sender.
begin;

create function public.chat_message_info(p_message_id uuid)
returns table(profile_id uuid, full_name text, avatar_url text, role text,
  delivered_at timestamptz, read_at timestamptz)
language sql stable security definer set search_path=public as $$
  select p.id, p.full_name, p.avatar_url, p.role::text, r.delivered_at, r.read_at
  from public.chat_messages m
  join public.chat_members cm on cm.conversation_id=m.conversation_id
    and cm.profile_id<>m.sender_id
    and (cm.joined_at<=m.created_at or m.id=any(cm.shared_history_ids))
  join public.profiles p on p.id=cm.profile_id
  left join public.chat_message_receipts r on r.message_id=m.id and r.profile_id=p.id
  where m.id=p_message_id and m.sender_id=auth.uid()
    and m.deleted_at is null and m.kind<>'system' and public.chat_message_visible(m.id)
  order by p.full_name, p.id;
$$;

revoke all on function public.chat_message_info(uuid) from public, anon;
grant execute on function public.chat_message_info(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
