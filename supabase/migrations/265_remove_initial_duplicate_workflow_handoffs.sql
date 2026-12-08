-- Migration 264 can mistake a creation-time Todo event for a later handoff
-- when the same workflow also has a completion-backed activation. Remove
-- only that creation-time duplicate; retain the later, completion-backed row.
begin;

delete from public.task_activity duplicate
using public.tasks next_task,
      public.tasks previous_task
where duplicate.task_id = next_task.id
  and duplicate.action = 'workflow_activated'
  and duplicate.new_value = 'todo'
  and duplicate.created_at = next_task.created_at
  and next_task.task_group_id is not null
  and next_task.assignee_sequence > 1
  and previous_task.task_group_id = next_task.task_group_id
  and previous_task.assignee_sequence = next_task.assignee_sequence - 1
  and duplicate.old_value = previous_task.assignee_id::text
  and exists (
    select 1
      from public.task_activity confirmed_activation
     where confirmed_activation.task_id = next_task.id
       and confirmed_activation.action = 'workflow_activated'
       and confirmed_activation.new_value = duplicate.new_value
       and confirmed_activation.old_value = duplicate.old_value
       and confirmed_activation.created_at > duplicate.created_at
       and exists (
         select 1
           from public.task_activity completion
          where completion.task_id = previous_task.id
            and completion.action = 'status_changed'
            and completion.new_value = 'completed'
            and completion.created_at = confirmed_activation.created_at
       )
  );

commit;
