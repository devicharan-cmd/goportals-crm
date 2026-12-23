begin;

alter table public.chat_messages add column forward_count integer not null default 0
  check (forward_count between 0 and 5);

-- Reconstruct the forwarding depth of existing messages, including self-forwards.
-- Avoid emitting a message update for every historical row.
alter table public.chat_messages disable trigger chat_message_signal;
with recursive chain as (
  select id, sender_id, 0 as depth, 0 as count
  from public.chat_messages where forwarded_from is null
  union all
  select child.id, child.sender_id, parent.depth + 1,
    case when parent.count = 0 and child.sender_id is not distinct from parent.sender_id
      then 0 else least(5, parent.count + 1) end
  from public.chat_messages child join chain parent on child.forwarded_from = parent.id
  where parent.depth < 100
)
update public.chat_messages m set forward_count = chain.count
from chain where m.id = chain.id and m.forward_count <> chain.count;
alter table public.chat_messages enable trigger chat_message_signal;

create function public.chat_set_forward_count() returns trigger
language plpgsql security definer set search_path = public as $$
declare source_sender uuid; source_count integer;
begin
  new.forward_count := 0;
  if new.forwarded_from is not null then
    select sender_id, forward_count into source_sender, source_count
    from public.chat_messages where id = new.forwarded_from;
    if found and (source_count > 0 or source_sender is distinct from new.sender_id) then
      new.forward_count := least(5, source_count + 1);
    end if;
  end if;
  return new;
end $$;

create trigger chat_message_forward_count before insert on public.chat_messages
for each row execute function public.chat_set_forward_count();

create or replace function public.chat_file_message_fields(p_id uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  select jsonb_build_object('attachmentSize',case when deleted_at is null then attachment_size end,
    'attachmentThumbnail',case when deleted_at is null then attachment_thumbnail end,
    'attachmentPageCount',case when deleted_at is null then attachment_page_count end,
    'forwardCount',case when deleted_at is null then forward_count else 0 end)
  from public.chat_messages where id=p_id and public.chat_can_read(conversation_id);
$$;

revoke all on function public.chat_set_forward_count() from public,anon,authenticated;
revoke all on function public.chat_file_message_fields(uuid) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
