-- Services and departments are independent task attributes. Remove the
-- service-to-department default from the task write guard before dropping the
-- service mapping column; tasks.department_id remains unchanged.
do $migration$
declare
  v_definition text;
  v_updated_definition text;
begin
  v_definition := pg_get_functiondef('public.guard_task_write()'::regprocedure);
  v_updated_definition := regexp_replace(
    v_definition,
    E'\\s*if new\\.department_id is null and new\\.service_id is not null then\\s*new\\.department_id\\s*:=\\s*\\(select department_id from (public\\.)?services where id = new\\.service_id\\);\\s*end if;\\s*',
    E'\n',
    'g'
  );

  if v_updated_definition = v_definition then
    raise exception 'Could not find the service-to-department default in guard_task_write(); refusing to drop the mapping column';
  end if;

  execute v_updated_definition;
end
$migration$;

alter table public.services drop column if exists department_id;
