-- A task's initial NULL -> Todo status is creation history, not a multi-assignee
-- handoff. Migration 264's historical backfill could mistake it for one when a
-- prior task also had an initial completion status row at the same timestamp.
begin;

delete from public.task_activity false_handoff
using public.tasks next_task,
      public.tasks previous_task
where false_handoff.task_id = next_task.id
  and false_handoff.action = 'workflow_activated'
  and false_handoff.new_value = 'todo'
  and false_handoff.created_at = next_task.created_at
  and next_task.task_group_id is not null
  and next_task.assignee_sequence > 1
  and previous_task.task_group_id = next_task.task_group_id
  and previous_task.assignee_sequence = next_task.assignee_sequence - 1
  and false_handoff.old_value = previous_task.assignee_id::text
  and exists (
    select 1
      from public.task_activity initial_status
     where initial_status.task_id = next_task.id
       and initial_status.action = 'status_changed'
       and initial_status.old_value is null
       and initial_status.new_value = 'todo'
       and initial_status.created_at = next_task.created_at
  );

commit;
