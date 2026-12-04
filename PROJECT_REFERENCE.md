# GoPortals CRM — Project Reference

This is the current, human-readable reference for the product’s behavior and rules. It describes capabilities and boundaries rather than copying source code. The implementation remains in `app/`, `components/`, `lib/`, `types/`, and `supabase/migrations/`.

## How to use this document

- Treat this as the product-behavior reference for role access, visibility, workflows, notifications, and operational rules.
- Treat the database migrations and current code as the implementation authority when this document and the implementation disagree; record the discrepancy here for correction.
- Keep this file updated whenever a durable product rule changes. Do not add temporary debugging notes or trivial UI details.
- Authentication is Supabase Auth. Authorization is enforced redundantly by middleware/page guards, UI capability checks, RLS, triggers, and RPCs.

## Product scope

GoPortals is an internal CRM for an e-commerce agency plus a client portal. Clients raise tickets; staff create and execute internal tasks, review work, manage client accounts and services, and report on workload. A ticket may create one or more linked tasks.

## Current stack and operations

- Next.js 15.5.29 App Router, React 18, TypeScript, Tailwind CSS 4, Supabase Auth/Postgres/Storage, `@dnd-kit` Kanban, `date-fns`, `lucide-react`, `react-icons`, Recharts, Resend.
- Commands: `npm run dev`, `npm run build`, `npm run lint`, `npm run test`, `npm run test:e2e`, `npx tsc --noEmit`.
- Build configuration ignores build-time type/lint failures; always run `npx tsc --noEmit` for type validation.
- Deployment is Vercel. Deploying code does not apply Supabase SQL migrations; migrations are applied separately in Supabase.
- Required environment variables are documented in `README.md` and `.env.local.example`; service-role credentials are server-only.

## Authentication and account lifecycle

1. Supabase Auth authenticates the user.
2. Middleware verifies the access token and forwards the verified user ID to Server Components.
3. `profiles.role` and `profiles.status` determine application access; user metadata is never an authorization source.
4. Staff pages require an active staff profile. Clients are routed to `/portal` or the onboarding/pending/blocked gates.
5. Invited staff remain unavailable until invite setup/password completion is recorded by the database workflow.
6. Client onboarding saves the client company and agreement acceptance. Client approval is a Super Admin action.
7. Suspended or rejected accounts are routed to `/blocked`.

## Roles and effective module access

The current role union is `super_admin`, `manager`, `team_lead`, `employee`, and `client`. There is no current `admin` role in `types/database.ts`; older migrations contain historical admin-role changes.

### Super Admin

- Accesses all staff modules: Dashboard, Tickets, Tasks, Urgent pool, Clients, Team, Reports, Settings, Notifications, Users & invites, Approvals, Platforms & services, and Agreement.
- Has company-wide staff/client/task/ticket visibility subject to special private-task and client-portal rules.
- Can manage roles, account status, capacity, reporting relationships, departments, platforms, services, agreements, approvals, and deletions.
- Can assign tasks to active staff, including other Super Admins, and can override normal task-management restrictions where the database permits it.

### Manager

- Accesses Dashboard, Tickets, Tasks, Urgent pool, Clients, Team, Reports, Settings, Notifications, and Users & invites.
- Does not access Super Admin-only Approvals, Platforms & services, or Agreement administration.
- Has broad company task/ticket/client visibility as defined by the current RLS policies, plus reporting-hierarchy rules where specifically applied.
- Can manage work and assign within the database-defined staff scope; database guards remain authoritative.

### Team Lead

- Accesses Dashboard, Tickets, Tasks, Urgent pool, Clients, Team, Settings, Notifications, and the Users & invites navigation entry.
- Team views use the direct/nested `profiles.reporting_to` hierarchy. Department membership is used for department/client relationships, not as a replacement for reporting hierarchy in team views.
- Can review and manage work within the database-defined visibility and assignment scope.
- The current middleware blocks `/admin/*` for non-Super Admin/non-Manager roles; therefore the Users & invites entry and the page-level Team Lead guard are currently inconsistent and must be reconciled before relying on that route.

### Employee

- Accesses Dashboard, Tasks, Urgent pool, Settings, Notifications, and profile/account surfaces.
- Does not access Team, Clients, Reports, or administrative modules through the current navigation/guards.
- Sees work allowed by RLS, primarily assigned work and permitted urgent work.
- Cannot change protected assignment/due-date fields or perform administrative actions. The current database migration explicitly allows employees to mark tasks urgent; do not reintroduce the older manager-only urgency rule.
- Task creation/self-assignment/assignment targets are controlled by current `can_assign`/write guards and must not be inferred from hidden UI controls.
- Any staff role may reassign a task when they are both its creator and its current self-assignee; the database still enforces the target's normal assignment scope.
- Staff task assignment is cross-hierarchy: an active staff member may assign to any active staff member. Visibility remains hierarchy-based, with the creator, assigner, and every current assignee explicitly able to see their task even when the assignment crosses reporting hierarchies.

### Client

- Uses `/portal` only: Overview, Tasks, My tickets, New ticket, My services, Company profile, and client notifications.
- Sees only their own company’s client-visible records.
- Cannot access internal staff pages, private tasks, internal comments, client-internal data, staff capacity, or staff administration.
- Client task/ticket actions are limited to the database RPCs for their own visible work, including permitted approval, change-request, close, reopen, and deletion flows.

## Visibility and reporting hierarchy

- `profiles.reporting_to` stores one direct reporting POC; descendants are calculated transitively by `profileIdsReportingTo`.
- Team pages and Team Lead dashboard team summaries use direct/nested reporting hierarchy.
- Department membership (`department_members`) controls department relationships and some assignment/client coverage rules; it is not equivalent to reporting hierarchy.
- Super Admin has company-wide staff visibility. Other roles are restricted by current RLS and assignment/history rules.
- Assigned-by and assigned-to relationships preserve access where the migrations explicitly allow it; historical assignee changes must not be treated as a general visibility grant. Department membership alone never grants task visibility.

## Task date filtering

- The task date filter uses a compact manual workflow rather than a calendar picker.
- The user must select the date type (`Due date` or `Assigned date`), select a range option, and enter a valid date as `dd/MM/yyyy` before Apply is enabled.
- Available range options are Today, Tomorrow, and Custom date. The date field remains the final source value used by the task query.
- Clearing the date removes both the date value and its date type; an empty date means no date filter is active.

## Sidebar and route access

Staff navigation is defined in `components/layout/AppShell.tsx`; page guards and middleware are separate enforcement layers.

| Module | Super Admin | Manager | Team Lead | Employee | Client |
|---|---:|---:|---:|---:|---:|
| Dashboard | yes | yes | yes | yes | portal overview |
| Tickets | yes | yes | yes | no staff ticket tab | portal tickets |
| Tasks | yes | yes | yes | yes | portal tasks |
| Urgent pool | yes | yes | yes | yes | no |
| Clients | yes | yes | yes | no | own company only |
| Team | yes | yes | yes | no | no |
| Reports | yes | yes | no | no | no |
| Settings | yes | yes | yes | yes | portal profile |
| Users & invites | yes | yes | currently shown but `/admin` middleware restriction applies | no | no |
| Approvals | yes | no | no | no | no |
| Platforms/services | yes | no | no | no | no |
| Agreement administration | yes | no | no | no | no |

## Tasks

- Tasks are internal work items in `public.tasks`; they may link to a client ticket or be standalone.
- Current task statuses are: `todo`, `in_manual_process`, `in_system_process`, `ready_for_review`, `client_review`, `changes_requested`, `completed`, and `cancelled`.
- `in_manual_process` is the current canonical replacement for the historical `in_progress` task enum value. Ticket statuses are independent and currently `unassigned`, `assigned`, and `closed`.
- Tasks support public/private visibility. Private standalone tasks may have no client; public standalone and ticket-linked tasks require the applicable client relationship. Private tasks cannot enter client-review states.
- A task must have an assignee under the current database rules. Assignment, reassignment, status, due-date, priority, urgency, and deletion permissions are enforced by database guards/RPCs, not by UI alone.
- Internal review is required before normal completion where the current task guard requires it. Client review is reserved for eligible public ticket-linked work; client actions resolve or request changes through RPCs.
- A task must enter `ready_for_review` (In review) before it may be changed to `completed` or `cancelled`. This is enforced by the application transition checks and database status guard; direct cancellation from another status is rejected.
- Due dates are calendar dates entered by the user. `due_at` stores the normalized end-of-day timestamp where applicable. Shared date logic uses the India calendar (`Asia/Kolkata`) and is centralized in `lib/utils.ts`.
- Completed/cancelled tasks are terminal for due-state display and are never shown as overdue.
- Recurring schedules create future occurrences, retain schedule ownership on reassignment, and reuse linked attachments where the migrations allow it.

## Tickets

- Tickets are client requests in `public.tickets`, separate from tasks.
- Client-facing ticket workflow and internal task workflow are independent. Linked task activity can influence ticket handling through database functions, but the current ticket status enum is simplified to `unassigned`, `assigned`, and `closed`.
- Ticket closure/reopen actions use dedicated RPCs. Closed tickets are protected from ordinary conversation/structural edits; permitted existing-task status changes follow later migration rules.
- Ticket visibility depends on role, client ownership, assignment/handling relationships, and current RLS policies. Team Lead ticket visibility follows the current migrations, not the older comments in early migration files.
- Client ticket deletion is limited by ownership and whether work has been assigned/created, as enforced by the latest ticket-deletion migrations.

## Clients, staff, and master data

- `profiles` stores staff/client identity, role, status, reporting POC, job title, timezone, capacity, and avatar URL.
- `departments`, `department_members`, and `client_handling_team` describe department coverage and GoPortals handling relationships. Super Admins and Managers can add or remove handling-team members for any department; Team Leads can view those assignments but cannot edit them. Migration `246_manager_client_team_all_departments.sql` renames the former `client_team` table in place without changing its data, then applies the write policy.
- Super Admin manages platforms, services, departments, agreements, and protected profile fields.
- Client internal data is staff-only. Client company images and staff profile images use the configured Supabase Storage buckets and their current access policies.
- Staff deletion uses the protected transfer/purge workflows so work history, time logs, files, and invitations are handled according to the latest migrations.

## Notifications and realtime

- Notifications are stored per recipient. The header bell count represents unread notifications for the logged-in recipient.
- New task-assignment notifications go only to the selected assignee; the assigner and unrelated Super Admins do not receive that assignment notification.
- Comment, attachment, task-status, assignment, ticket-unread, approval, and related live updates use the configured Supabase Realtime publications/triggers where enabled.
- Notification wording and client-visible history are filtered by audience and comment visibility rules.
- Email notifications are handled by the notify API route when configured; realtime delivery and email delivery are separate concerns.
- The staff shell subscribes to task, task-activity, scheduler, ticket-activity, ticket, notification, and approval-related changes. It refreshes the visible route immediately, retries a dropped channel, and performs a lightweight refresh when the tab regains focus. Migration `216_task_activity_realtime.sql` publishes task activity, scheduler, ticket activity, and chat attachment rows and keeps their replica identities complete; it must be applied manually in Supabase. Migration `217_ticket_query_performance.sql` adds safe ticket/activity/comment indexes for filtered lists and chat loads.

## Database authorization model

- RLS policies define row visibility and write access.
- Triggers such as task/ticket/profile/client write guards reject unauthorized column changes even when a client bypasses UI controls.
- Security-definer RPCs are used for sensitive workflows such as claiming, assigning, closing/reopening tickets, client approval, onboarding, scheduling, deletion, and task review actions.
- Service-role clients are server-only and must still perform explicit profile/role checks in API routes.
- Never duplicate a database permission rule only in React code; UI checks are for usability, not security.

## Important RPC/workflow families

- Auth/onboarding: `needs_agreement`, `save_client_onboarding`, `accept_agreement`, `complete_invite_setup`, `approve_client`, `set_client_status`.
- Staff/task visibility and summaries: `staff_directory`, `staff_shell_counts`, `staff_dashboard_counts`, `staff_task_scope_counts`, `staff_task_page_lookups`, `staff_task_page_bootstrap`, `staff_task_assignee_ids`, `team_task_summary`, `monthly_report_summary`.
- Task actions: `claim_task`, `reassign_task`, `send_task_comment`, `client_approve_task`, `client_request_task_changes`, `create_task_schedule`, `update_task_schedule`, `set_task_schedule_enabled`, deletion and file-preflight RPCs.
- Ticket actions: `close_ticket`, `reopen_ticket`, `ticket_task_assignees`, client ticket/task summary and handling-team RPCs.
- Admin/staff lifecycle: `change_staff_poc`, staff deletion readiness/transfer/purge RPCs.

## Performance and request behavior

- Shared server lookups live in `lib/queries.ts`; `staff_task_page_bootstrap` combines task-page lookups and scope counts, while `staff_task_assignee_ids` resolves the assigned-scope hierarchy in SQL so it can run independently of the full lookup payload. Both preserve the existing RLS and hierarchy rules.
- `AppShell` avoids unnecessary route prefetching for sidebar links; opening a mobile/tablet drawer should not fetch every page.
- Exact count RPCs/partial indexes support task tabs, dashboard metrics, urgent lists, and staff pages. Indexes improve query execution but do not replace correct RLS or request batching.
- A loading skeleton represents pending page data; a button/action spinner is separate feedback. Avoid rendering both for the same state unless the UI has distinct pending operations.
- Task scope badges always reflect the active filter set. In particular, an assignee-filtered All tasks view must never show the unfiltered company-wide total.
- The Tasks table keeps its existing global, cursor-based page size of 50. The Kanban board is intentionally different: it initially loads up to 20 cards for each status, while each status header shows the matching full filtered total rather than merely the loaded-card count. Reaching the bottom of the main board automatically fetches the next 20 cards for every status that still has work; there is no independent column scrollbar or Kanban Load more button.
- Kanban status counts and subsequent card pages preserve the active scope, client, assignee, assigner, department, date, search, RLS, and status rules. Status headers are not duplicate UI elements and their styling/position is unchanged by pagination.
- The Team Lead dashboard calculates workload in the database and requests only the small Team tasks and Pending reviews previews it renders. It must not download the entire open-task history to calculate workload percentages.
- Client ticket tabs request only list-row fields and obtain Open/Closed badge counts in one RLS-respecting aggregate call. The client Overview similarly requests its three ticket metrics as an aggregate and only its eight recent ticket rows; it must not load historical ticket detail payloads to calculate those values.
- Client lists request only the fields displayed in the list. Team-member statistics do not request assignment-history data when that history is not rendered.
- The urgent pool intentionally keeps all visible urgent work available because it is an operational queue; its query indexes and pagination strategy must preserve complete visibility rather than silently truncating urgent items.
- Resize and viewport listeners use throttling where necessary. Search inputs use debouncing, and task/ticket/client lists use cursor or page-based loading rather than fetching the full list on first render.
- Migration 218 (Kanban status pagination and supporting indexes) is applied in Supabase. Migrations 219–221 add the Team Lead workload aggregate, client ticket-tab aggregate, and client Overview aggregate respectively; they must be applied manually in Supabase before the corresponding deployed code is relied upon.
- Migration 222 combines the initial per-status Kanban pages into one RPC. Migration 224 adds each status total to that same response so the initial board no longer needs a separate status-count request; until 224 is applied manually, the app safely falls back to the existing count RPC.
- Migration 225 serves interactive task table pages and initial Kanban view changes through one staff-only, RLS-respecting database request. The task page reuses its authorized staff directory instead of requesting the same assignee/assigner profiles again after every scope, view, search, or pagination action. Until 225 is applied manually, the app safely falls back to the previous server queries.
- The initial `/tasks` render starts its profile/role guard, filter bootstrap, scope counts, and first board/list page concurrently. Do not await the profile lookup before starting the independent RLS-protected task reads, because that serializes network latency on the route's critical path.
- Migration 226 returns the first staff ticket page, the authorized actor role, and all ticket-tab totals in one RLS-respecting request. Ticket tabs and the sidebar disable automatic route prefetching so merely displaying navigation does not execute authenticated ticket page queries in the background. Until 226 is applied manually, the ticket page safely falls back to the previous guarded query.

## Multi-assignee task workflows

- Multi-assignee creation creates one task row per selected assignee. Rows share an internal `task_group_id` and use `assignee_sequence` (`1`, `2`, `3`, …) to preserve the handoff order; each row keeps its own task ID, status, comments, activity, time logs, and performance totals.
- The checkbox selection order is authoritative: sequence 1 starts in the existing Todo flow; when it is completed, the next copy is reset/activated in Todo, and this continues until the final selected assignee completes the work. The existing task statuses are reused; no new workflow status is introduced.
- Each copy keeps the existing task visibility behavior: its assignee, creator/assigner, and super admins continue to see it, including after completion. Sequence only hides waiting future copies from unrelated viewers and determines which copy is actionable; no separate user-facing active/waiting status is added.
- Migration `212_preserve_multi_assignee_visibility.sql` preserves normal visibility for each grouped copy, including the completed first copy. The assigner and super admins retain access, while unrelated users do not see waiting future copies. Migration 212 is applied in Supabase.
- Completed non-final copies are status-locked: they cannot be moved to another status by the assignee or assigner. Only the next assignee's internal change request may move the previous copy to `changes_requested`; the final copy keeps the normal completed-task behavior. Migration `213_lock_completed_multi_assignee_copies.sql` enforces this in the database.
- A non-first assignee can request changes backward. The previous assignee’s copy becomes `changes_requested`; the requesting copy remains stored with its current status but is hidden until the previous copy is completed again, then it returns to `todo`.
- The final assignee may request changes back to the previous assignee. The first assignee cannot request changes backward because there is no previous copy.
- Every copy remains in the database even while hidden. A request-change handoff records the requester, previous assignee, timestamp, and optional feedback in the existing activity/notification system; the next assignee is notified only when their copy becomes active, and the previous assignee is notified when changes are requested.
- Public ticket-linked workflows retain the existing client review/change-request behavior. A client change request affects only the currently active copy.
- Multi-assignee workflows expose the existing Edit form to an authorized workflow actor so the ordered assignee list can be increased or reduced. Single-assignee tasks remain single-selectable in Edit and are not converted into multi-assignee workflows there. The current workflow assignee cannot be removed; completed handoff history remains intact.
- For normal single-assignee tasks, only super admins, managers, and team leads may edit or reassign, and only when they are the current assignee or the original task creator. An authorized actor may reassign to any active staff member regardless of reporting hierarchy. Employees may work on tasks and change status under the status rule, but do not receive edit/reassignment authority.
- For normal single-assignee tasks, status changes are limited to the current assignee and the original task creator. Being the person who assigned or reassigned the task does not by itself grant status-control rights, and Super Admin has no additional status override. Reassignment permissions and visibility remain separate from status control.
- A staff member whose only relationship to a task is a former assignment retains visibility after reassignment but cannot modify it. Current assignees, original creators/assigners, previous assignees/reassigners, and Super Admin retain access.
- Internal change requests are recorded in the existing task activity timeline and notify the previous assignee through the existing notification system.
- Database implementation: migration `210_task_reassignment_permissions.sql` contains the base reassignment guard, migration `211_multi_assignee_task_workflow.sql` adds the multi-assignee workflow, migration `244_task_edit_reassign_actor_permissions.sql` enforces the eligible-role/current-assignee-or-creator rule, and migration `245_update_multi_assignee_workflow.sql` updates only the assignee sequence of an existing workflow while preserving visibility and handoff history. Migrations are applied manually in Supabase.
- Task visibility remains based on the reporting hierarchy plus task participation: the assignee, the original creator/first assigner, and prior assignees/reassigners can see the task; every manager/team lead above the assignee in the reporting hierarchy can also see it. Managers/team leads outside that hierarchy cannot see it unless directly involved. Department membership alone does not grant visibility, and reassignment does not remove existing participant access. Migration `215_remove_department_task_visibility.sql` provides the base rule; migration `243_preserve_task_assignment_visibility.sql` preserves assignment-participant access after handoffs and must be applied manually in Supabase.
- The task detail page displays every visible grouped assignee in sequence order with each copy's own status, and combines grouped task activity into one workflow timeline. Each copy still keeps its own comments, attachments, time logs, and status history.

## Styling and implementation conventions

- Brand colors and shared styles belong in CSS/constants; responsiveness and motion may use the established Tailwind utilities.
- Reuse shared status, priority, role, date, avatar, and notification components/constants rather than inventing per-page variants.
- Server Components authenticate/authorize before querying and parallelize independent lookups. Client writes use the browser Supabase client, friendly error handling, and refresh/navigation after success.
- Keep `types/database.ts`, explicit selects, forms, constants, and migrations synchronized when schema or enum values change.

## Known documentation/code mismatches to resolve

- `README.md` and older sections of `AGENTS.md` still describe Next 14/Tailwind 3, no test suite, the retired `admin` role, old task/ticket statuses, and migrations only through 059. They should be updated separately after this reference is reviewed.
- `components/layout/AppShell.tsx` shows a Users & invites entry to Team Leads, while middleware currently blocks `/admin/*` for them. This is a current behavior mismatch, not a documentation assumption.
- Early migration comments retain historical status/role names. Always use the latest migrations, current types, constants, and live schema for present behavior.

## Primary implementation references

- Authentication/routing: `middleware.ts`, `lib/auth.ts`, `app/(staff)/layout.tsx`, `app/portal/layout.tsx`.
- Navigation: `components/layout/AppShell.tsx`.
- Shared queries and visibility helpers: `lib/queries.ts`, `lib/portal.ts`.
- Product constants/types: `lib/constants.ts`, `types/database.ts`.
- Staff features: `app/(staff)/` and `components/tasks/`, `components/tickets/`, `components/team/`, `components/admin/`.
- Client features: `app/portal/` and `components/portal/`.
- Database source: `supabase/migrations/`.
