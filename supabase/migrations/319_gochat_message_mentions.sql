begin;

-- Offsets are Unicode character positions in the trimmed message body.
alter table public.chat_messages add column mentions jsonb not null default '[]'::jsonb
  check (jsonb_typeof(mentions) = 'array');

create function public.chat_validate_mentions(p_conversation_id uuid,p_body text,p_mentions jsonb,p_previous jsonb)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare
  item jsonb; result jsonb := '[]'::jsonb; member_id uuid; label text;
  first_pos integer; last_pos integer; previous_end integer := 0;
begin
  if p_mentions is null or jsonb_typeof(p_mentions) <> 'array' or jsonb_array_length(p_mentions)>100 then
    raise exception 'Invalid mentions';
  end if;
  if jsonb_array_length(p_mentions)=0 then return result; end if;
  if not exists(select 1 from public.chat_conversations where id=p_conversation_id and kind='group')
    or not public.chat_can_read(p_conversation_id) then raise exception 'Mentions require group access'; end if;
  for item in select value from jsonb_array_elements(p_mentions) loop
    label := item->>'label';
    first_pos := (item->>'start')::integer;
    last_pos := (item->>'end')::integer;
    member_id := (item->>'id')::uuid;
    if label is null or length(label)=0 or first_pos is null or last_pos is null
      or first_pos < previous_end or last_pos > char_length(p_body) or last_pos <= first_pos
      or substring(p_body from first_pos+1 for last_pos-first_pos) <> '@'||label then
      raise exception 'Invalid mention position';
    end if;
    if member_id is null then
      if label <> 'all' then raise exception 'Invalid group mention'; end if;
    elsif not exists(select 1 from public.chat_members m join public.profiles p on p.id=m.profile_id
      where m.conversation_id=p_conversation_id and m.profile_id=member_id
        and (p.full_name=label or exists(select 1 from jsonb_array_elements(coalesce(p_previous,'[]'::jsonb)) old
          where old->>'id'=member_id::text and old->>'label'=label))) then
      raise exception 'Mentioned member unavailable';
    end if;
    result := result || jsonb_build_array(jsonb_build_object('id',member_id,'label',label,'start',first_pos,'end',last_pos));
    previous_end := last_pos;
  end loop;
  return result;
end $$;

-- Legacy edits and deletions must never leave stale mention offsets behind.
create function public.chat_clear_changed_mentions() returns trigger language plpgsql as $$
begin
  if new.body is distinct from old.body or new.deleted_at is not null then new.mentions := '[]'::jsonb; end if;
  return new;
end $$;
create trigger chat_clear_changed_mentions before update of body,deleted_at on public.chat_messages
  for each row execute function public.chat_clear_changed_mentions();

create function public.chat_send_with_mentions(p_conversation_id uuid,p_body text,p_reply_to uuid,
  p_message_id uuid,p_mentions jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare validated jsonb; existed boolean; saved jsonb; result uuid;
begin
  select mentions into saved from public.chat_messages where id=p_message_id
    and sender_id=auth.uid() and conversation_id=p_conversation_id;
  existed := found;
  validated := public.chat_validate_mentions(p_conversation_id,trim(p_body),p_mentions,coalesce(saved,'[]'::jsonb));
  result := public.chat_send_message(p_conversation_id,p_body,p_reply_to,p_message_id);
  if existed then
    if saved is distinct from validated then raise exception 'Message ID unavailable'; end if;
  else
    update public.chat_messages set mentions=validated where id=result;
  end if;
  return result;
end $$;

create function public.chat_edit_with_mentions(p_message_id uuid,p_body text,p_mentions jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare conversation_id uuid; previous jsonb; validated jsonb;
begin
  select m.conversation_id,m.mentions into conversation_id,previous from public.chat_messages m
    where m.id=p_message_id and m.sender_id=auth.uid() and m.deleted_at is null
    for update;
  if not found then raise exception 'Message cannot be edited'; end if;
  validated := public.chat_validate_mentions(conversation_id,trim(p_body),p_mentions,previous);
  perform public.chat_edit_message(p_message_id,p_body);
  update public.chat_messages set mentions=validated where id=p_message_id;
end $$;

create function public.chat_mention_fields(p_id uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  select jsonb_build_object('mentions',case when deleted_at is null then mentions else '[]'::jsonb end)
  from public.chat_messages where id=p_id and public.chat_message_visible(id);
$$;

create or replace function public.chat_messages_before(p_conversation_id uuid,p_before_at timestamptz default null,
  p_before_id uuid default null,p_limit integer default 100)
returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(x.value || coalesce(public.chat_file_message_fields((x.value->>'id')::uuid),'{}'::jsonb)
    || coalesce(public.chat_mention_fields((x.value->>'id')::uuid),'{}'::jsonb) order by x.ordinality),'[]'::jsonb)
  from jsonb_array_elements(public.chat_messages_before_base(p_conversation_id,p_before_at,p_before_id,p_limit))
    with ordinality x(value,ordinality);
$$;

create or replace function public.chat_message_detail(p_conversation_id uuid,p_message_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select case when public.chat_message_visible(p_message_id) then
    public.chat_message_detail_base(p_conversation_id,p_message_id)
      || coalesce(public.chat_file_message_fields(p_message_id),'{}'::jsonb)
      || coalesce(public.chat_mention_fields(p_message_id),'{}'::jsonb) end;
$$;

revoke all on function public.chat_validate_mentions(uuid,text,jsonb,jsonb),
  public.chat_clear_changed_mentions(),public.chat_mention_fields(uuid),
  public.chat_send_with_mentions(uuid,text,uuid,uuid,jsonb),public.chat_edit_with_mentions(uuid,text,jsonb)
  from public,anon,authenticated;
grant execute on function public.chat_send_with_mentions(uuid,text,uuid,uuid,jsonb),
  public.chat_edit_with_mentions(uuid,text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
