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
6. Client onboarding saves the client company and agreement acceptance. Client approval is a Super Admin or Manager action.
7. Suspended or rejected accounts are routed to `/blocked`.
8. A suspended client can request reactivation from `/blocked`; the request appears as a badge on the client profile for Super Admins and Managers. Activating the account clears the badge and returns the client to the portal automatically. Existing client, ticket, and task data is retained. Migration 280 must be applied manually before deploying this behavior.
9. Migration 364 schedules daily Supabase session logout for all CRM users, including clients and staff, at midnight Asia/Kolkata, starting at the first midnight after application. Sessions created after the cutoff remain active. Open CRM and client portal tabs sign out and return to login; users may sign in immediately. Apply the migration before deploying the middleware and watcher. Existing access JWTs retain their normal expiry, as with manual Supabase logout.
10. Migration 365 records new Auth sessions for sign-in history. The Team member detail page shows the latest seven entries at a time, with Current week (Monday onward), Current month and All filters in Asia/Kolkata. Only viewers with access to that Team member can read the history. The existing latest sign-in timestamp is imported when available; earlier sign-ins cannot be reconstructed.
11. Migrations 366–367 add one Not signed in row for each day without a sign-in from the start of complete tracking, or account creation if later. Today’s row changes when a sign-in is recorded. Earlier missing days cannot be inferred reliably.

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
- Has the same operational access as a Super Admin inside the Clients module: create, view, edit client records and commercial details, manage handling teams and POCs, invite portal users, approve/reject, change client status, and delete clients without an attached portal owner. This does not grant Super Admin access to other modules.
- Has broad company task/ticket/client visibility as defined by the current RLS policies, plus reporting-hierarchy rules where specifically applied.
- Can manage work and assign within the database-defined staff scope; database guards remain authoritative.

### Team Lead

- Accesses Dashboard, Tickets, Tasks, Urgent pool, Clients, Team, Settings, Notifications, and the Users & invites navigation entry.
- In the Clients tab, sees only clients directly assigned through `client_handling_team` or `client_pocs`; cannot open the client detail drawer/profile. A direct POC assignment exposes the client phone number; handling-team assignment alone does not. Cannot create, edit, approve, change status, invite, manage client teams/POCs, or delete clients. This Clients-tab scope does not change task-related client visibility or task-form client options.
- Team views use the direct/nested `profiles.reporting_to` hierarchy. Department membership is used for department/client relationships, not as a replacement for reporting hierarchy in team views.
- Can review and manage work within the database-defined visibility and assignment scope.
- The current middleware blocks `/admin/*` for non-Super Admin/non-Manager roles; therefore the Users & invites entry and the page-level Team Lead guard are currently inconsistent and must be reconciled before relying on that route.

### Employee

- Accesses Dashboard, Tasks, Urgent pool, Clients, Settings, Notifications, and profile/account surfaces.
- In the Clients tab, sees only clients directly assigned through `client_handling_team` or `client_pocs`; cannot open the client detail drawer/profile. A direct POC assignment exposes the client phone number; handling-team assignment alone does not. Cannot create, edit, approve, change status, invite, manage client teams/POCs, or delete clients. This Clients-tab scope does not change task-related client visibility or task-form client options.
- Does not access Team, Reports, or administrative modules through the current navigation/guards.
- Sees work allowed by RLS, primarily assigned work and permitted urgent work.
- Has the staff Tickets tab and can open ticket details allowed by ticket RLS. An Employee can see and manage a client's tickets only through their own current handling-team or POC assignment. Reporting ancestors and other Employees do not inherit ticket access. Task assignment alone does not grant access to the linked ticket.
- The task form includes Client and Ticket selectors for staff. The client selector contains only client rows returned by RLS; the ticket selector loads only ticket rows the signed-in employee is allowed to read, and shows the ticket code, subject, category, description, and entered non-password request details for those returned rows. This selector is not a general ticket list.
- May edit, reassign, and delete tasks they created regardless of staff role. Reassignment targets and workflow-specific restrictions remain database-enforced. The current database migration explicitly allows employees to mark tasks urgent; do not reintroduce the older manager-only urgency rule.
- Task creation/self-assignment/assignment targets are controlled by current `can_assign`/write guards and must not be inferred from hidden UI controls.
- Any staff role may edit, reassign, and delete a task they created; task assignment targets, multi-assignee workflows, and scheduled-task safeguards remain enforced.
- Staff task assignment is cross-hierarchy: an active staff member may assign to any active staff member. Visibility remains hierarchy-based, with the creator, assigner, and every current assignee explicitly able to see their task even when the assignment crosses reporting hierarchies.

### Client

- Uses `/portal` only: Overview, Tasks, My tickets, New ticket, My services, Company profile, and client notifications.
- Sees only their own company’s client-visible records.
- Cannot access internal staff pages, private tasks, internal comments, client-internal data, staff capacity, or staff administration.
- Clients raise work through New ticket. The separate client task-request form/RPC has been removed; clients do not create tasks directly. They can see public tasks linked to their own tickets in the portal Tasks view.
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
| Tickets | yes | yes | yes | yes, subject to ticket visibility | portal tickets |
| Tasks | yes | yes | yes | yes | portal tasks |
| Urgent pool | yes | yes | yes | yes | no |
| Clients | yes | yes | scoped read-only | scoped read-only | own company only |
| Team | yes | yes | yes | no | no |
| Reports | yes | yes | no | no | no |
| Settings | yes | yes | yes | yes | portal profile |
| Users & invites | yes | yes | currently shown but `/admin` middleware restriction applies | no | no |
| Approvals | yes | no | no | no | no |
| Platforms/services | yes | no | no | no | no |
| Agreement administration | yes | no | no | no | no |

The staff Tasks board and client portal Tasks board both render the shared `TaskBoard` component. Their surrounding controls and permissions differ by role: the client toolbar hides the department filter, and client task actions are restricted to public tasks for that client. The client portal also offers a list view.

## Tasks

- Tasks are internal work items in `public.tasks`; they may link to a client ticket or be standalone.
- Clients cannot create tasks directly. Staff create and assign tasks; clients raise tickets, and staff may create one or more linked tasks from a ticket.
- After staff create a task, the form opens the saved task (or the Tasks list for a recurring schedule). Browser Back returns to the page before the form; Cancel returns to Tasks.
- Current task statuses are: `todo`, `in_manual_process`, `in_system_process`, `ready_for_review`, `client_review`, `changes_requested`, `completed`, and `cancelled`.
- `in_manual_process` is the current canonical replacement for the historical `in_progress` task enum value. Ticket status values are currently `unassigned`, `assigned`, and `closed`; ticket status reflects linked-task workflow and is not a task status.
- Tasks support public/private visibility. Private standalone tasks may have no client; public standalone and ticket-linked tasks require the applicable client relationship. Private tasks cannot enter client-review states.
- A task must have an assignee under the current database rules. Assignment, reassignment, status, due-date, priority, urgency, and deletion permissions are enforced by database guards/RPCs, not by UI alone.
- A public task may have the selected client's account as its sole assignee. Multi-assignee workflows accept staff only; choosing a client in the creation form replaces other assignees. Scheduled staff assignment uses the same cross-hierarchy task rule. The production SQL editor showed migration `255_schedule_cross_hierarchy_task_assignment.sql` completed successfully on 6 Dec 2026; the frontend change still requires deployment.
- Priority and due date are separate task fields. Choosing a priority does not calculate or change the due date; the user selects the deadline separately.
- Internal review is required before normal completion where the current task guard requires it. Client review is reserved for eligible public ticket-linked work; client actions resolve or request changes through RPCs.
- A task must enter `ready_for_review` (In review) before it may be changed to `completed` or `cancelled`. This is enforced by the application transition checks and database status guard; direct cancellation from another status is rejected.
- Due dates are calendar dates entered by the user. `due_at` stores the normalized end-of-day timestamp where applicable. Shared date logic uses the India calendar (`Asia/Kolkata`) and is centralized in `lib/utils.ts`.
- Completed/cancelled tasks are terminal for due-state display and are never shown as overdue.
- Recurring schedules create future occurrences, retain schedule ownership on reassignment, and reuse linked attachments where the migrations allow it.
- Task creation and scheduling confirmations follow successful database writes and attachment saves. Migration 293 adds per-user request receipts for scheduled and multi-assignee creation retries. Apply it in Supabase before deploying these flows.

## Tickets

- Tickets are client requests in `public.tickets`, separate from tasks.
- Client-facing ticket workflow and internal task workflow are separate. There is no current UI action that assigns a client ticket directly to a staff person. Staff assign people to tasks linked to the ticket. “Assigned” is a ticket status label; it does not name the staff assignee.
- Only clients can raise tickets. All active staff roles have the staff Tickets navigation item. Super Admins, Managers, and Team Leads have company-wide ticket visibility. An Employee can see and manage a client's tickets only when directly assigned to that client's handling team or as a client POC. Permitted management includes edits, closing, eligible deletion, and attachment changes. Reporting ancestors do not inherit ticket visibility or linked-task creation rights from another person's assignment. These rules apply to all ticket rows, including historical records, without a separate staff-created ticket access path. Access ends when the relevant direct assignment is removed unless another role rule grants access. Migrations 288 through 290 must be applied manually in Supabase before these visibility rules take effect in production.
- The staff task-creation form’s Ticket selector is dependent on its selected Client and filters to unassigned tickets (apart from the currently selected ticket when editing). Its options can show the ticket code, subject, category, description, and entered non-password category details; RLS limits which rows are returned.
- The current ticket status values are `unassigned`, `assigned`, and `closed`. Open ticket status follows linked-task existence: tickets without linked tasks are Unassigned, and tickets with linked tasks are Assigned. Closing remains an explicit ticket action.
- A client may reopen a closed ticket they created; Super Admins and Managers may reopen any closed ticket. Reopening sets the ticket to Assigned when it has linked tasks, or Unassigned when it has none; the ticket activity records the actor. Closed tickets remain protected from ordinary edits. Migration 274 provides the reopen flow; apply migration 291 after it to keep reopened ticket status consistent with linked tasks.
- Ticket visibility depends on role, client ownership, and the current ticket-specific RLS rules. Employee access is not inferred from visibility of a linked task or client name. Team Lead ticket visibility follows the current migrations, not the older comments in early migration files.
- Client ticket deletion is limited by ownership and whether work has been assigned/created, as enforced by the latest ticket-deletion migrations.

## Clients, staff, and master data

- Client stars are personal staff preferences stored in Supabase, subject to current directory visibility. Migration 292 adds persistence and starred directory pagination. Apply it before deploying the updated directory. Older browser-only stars are not automatically assigned to an account.

- `profiles` stores staff/client identity, role, status, reporting POC, job title, timezone, capacity, and avatar URL.

- `departments`, `department_members`, and `client_handling_team` describe department coverage and GoPortals handling relationships. Super Admins and Managers can add or remove handling-team members for any department; Team Leads can view those assignments but cannot edit them. Migration `246_manager_client_team_all_departments.sql` renames the former `client_team` table in place without changing its data, then applies the write policy.
- In the Clients tab, Team Leads and Employees see only clients directly assigned through `client_handling_team` or `client_pocs`; they see cards only and cannot open the client detail drawer/profile. Only an assigned POC sees the client phone number among these roles. Phone values are reloaded through the RLS-protected private-contact table; unauthorized staff see a disabled call control. POC removal notifies the affected staff member so an open directory can update immediately after migration `277_live_client_poc_changes.sql` is applied. Super Admins and Managers retain full client access, including the drawer and POC filter; their default view is List, while Team Leads and Employees use Cards. Migration `269_secure_client_directory_access.sql` provides the shared paginated directory RPC and protects direct phone-column reads. Apply it manually in Supabase before deploying the code. It leaves `can_see_client()` and task-related client visibility unchanged.
- Client profile Team card has two separate concepts: department-based handling-team assignments and the “Client points of contact” multi-select. POCs are selected from staff and shown in a separate section; selecting a POC does not add a department assignment. A direct current POC can see and manage that client's tickets just like a handling-team member. This does not grant ticket access to the POC's reporting ancestors, general task visibility, or client-profile editing rights.
- POC selection is editable by Super Admins and Managers. Migration `253_client_points_of_contact.sql` stores the client-to-staff links in `client_pocs` and validates that selected contacts are active staff. Client and staff ticket details show both selected POCs and the ticket handling team. POCs include their name, avatar, job title, email, and phone; the client portal's handling-team card shows only name, avatar, and job title, while staff ticket details retain role and contact information. Migrations `254_client_ticket_points_of_contact.sql` and `275_client_ticket_handling_team_current_table.sql` provide ticket-scoped contact RPCs; migration `279_restore_ticket_contact_details.sql` restores full POC details and limits the portal handling-team RPC to the displayed fields. Apply migration 279 manually in Supabase before deploying these changes.
- Services and departments are independent. A task’s Service and Department are separate choices; changing a service does not set a department. Tasks retain a snapshot of the selected service name, so renaming or disabling a Services catalog entry does not rewrite the service displayed on existing tasks; changing the Service on a task captures the newly selected name. The Services master-data list has a name, description, and active state, with duplicate service names rejected and an inline field-level message. Service descriptions grow to fit their text and wrap onto additional lines.
- The Platforms & services screen no longer stores service-to-department mappings or default service price/billing type. Migrations `251_disconnect_services_from_departments.sql` and `252_remove_service_billing_defaults.sql` remove those service-catalog fields. Actual per-client pricing and billing remain on `client_services` and are managed on the client profile; clients see their agreed service price/billing and status in portal My services.
- Super Admin manages platforms, services, departments, agreements, and protected profile fields.
- Client internal data is staff-only. Client company images and staff profile images use the configured Supabase Storage buckets and their current access policies. Uploaded images stay in their original format; CRM profile views serve size-appropriate WebP versions when displayed. Clicking the profile image or its camera control opens the photo upload dialog directly, without entering general profile edit mode. A selected image is previewed before upload, and a successful update or removal shows a notification.
- Staff deletion uses the protected transfer/purge workflows so work history, time logs, files, and invitations are handled according to the latest migrations.

## Messages

- Delete chat in a personal conversation asks for confirmation. It removes the deleting person's history and inbox entry across devices, clears their draft and unpins the chat. The other participant keeps their history. A new message makes the conversation visible again. When both have cleared the same history, migration 359 removes those message rows and queues unreferenced files for cleanup. Migrations 359, 360 and `20270101192928_gochat_hide_deleted_personal_chat.sql` enable this behavior. Explicitly reopening the chat also restores its inbox entry.
- In a personal chat, Clear chat asks for confirmation and clears history only for the signed-in person across devices. The other person keeps their history. When both people have cleared a message, the server permanently removes that message and its dependent records. Messages sent after either person's clear remain available to that person. Personal Clear chat offers a short Undo period. Clearing never removes the conversation from the chat list. Unreferenced attachments are queued for Storage cleanup; files still used by other chats are retained. Apply `359_gochat_direct_clear_cleanup.sql` manually to enable database cleanup.
- Personal chats offer Delete for me on either participant's messages. It hides the selected message for that person across devices. Delete for everyone removes the content of a sender's own message for both participants and leaves a deleted-message placeholder. Clearing a personal chat does not delete the other person's messages for them. Group clear and its admin permissions remain separate.
- Group admins can remove another member, including another admin, directly from Manage members after confirming. Apply `336_gochat_remove_group_admin.sql` manually to enable this database action. Self-removal remains available through Exit group.
- The Messages routes use database-authorized direct and group conversations. Staff can directly message active staff. Client direct chats are limited to the client's active portal account and that client's POCs, handling team, Managers, and Super Admins. A client cannot directly message another client.
- Staff groups can be created by Super Admins, Managers, Team Leads, and staff whose job title is HR or Human Resources. Client groups can be created by a client's POC, any Manager, any Super Admin, or the active client account for its own company. Clients can add only their POCs, handling-team members, Managers, and Super Admins. Apply migration `335_gochat_client_group_creation.sql` manually to enable client creation.
- Inbox visibility and unread counts come from conversation membership and current client access. Attachments use private storage and retain their original bytes and filenames. Images and videos show a download control in the conversation. Files open in the user's system after download, with no in-app viewer. Repeated downloads use the browser's normal filename handling.
- GoChat preserves unsent text, mentions and reply context when switching conversations or reopening the same browser profile. Draft previews appear in the chat list and are removed when the composer is emptied or the message is sent. Drafts are stored per signed-in user in browser storage and do not sync across devices.
- GoChat saves received download bytes in the browser's origin-private file storage, separated by signed-in user. File controls show Download before any bytes, live progress during transfer, and Resume when saved partial bytes remain. Bounded HTTP Range requests resume from the saved byte count. The control disappears after the full file is received and verified; clicking the file in the conversation still saves another copy. Clearing browser storage removes this local state and restores Download. The browser's final save to a user-selected folder cannot be confirmed by GoChat. Transfers require an open browser tab and browser support for origin-private file storage.
- Per-file limits are 25 MiB for images, 100 MiB for videos of any resolution, and 2 GiB for documents and other files. Audio, GIFs, and animated images are unavailable for new uploads. The image limit retains the previous 25 MiB setting.
- The browser calculates SHA-256 and uploads resumably. The server verifies the stored bytes before registering a file. Identical content within the staff or individual client scope shares a bucket object. Each message retains its own filename. Forwarding reuses the existing object.
- Apply pending GoChat migrations `294` through `304` in order. Migration `302_gochat_verified_files.sql` requires the Supabase global Storage file limit to allow 2 GiB. Migration `303_gochat_pdf_cards.sql` adds PDF card page counts. Migration `304_gochat_file_captions.sql` registers attachment captions with verified files. Deploying the app does not apply migrations.
- Selected attachments are saved in the browser's IndexedDB when sent and uploaded individually. Pending uploads resume when GoChat is open and connectivity returns, including after a browser restart. Offline files remain queued with a clock. Failed files offer individual retry or cancellation. If storage is unavailable, new files are held in the current tab and GoChat warns the sender to keep it open. Clearing browser storage can remove pending files. Uploads require an open browser tab and stalled transfers can be retried.
- GoChat uses per-user Realtime signals, authorized message lookups, cursor-based history and retry-safe message IDs. Open conversations reconcile after reconnects and periodically while visible. Typing indicators expire after inactivity.
- Staff groups and client groups share the same group UI and functionality, including mentions, activity previews, pins, media, member management and permissions. Audience determines eligible members and authorized access. Apply group feature fixes to both audiences while preserving role and client-access checks.
- Configure `CRON_SECRET` and `SUPABASE_SERVICE_ROLE_KEY` on Vercel for the daily GoChat maintenance job. It prunes stale typing records, unreferenced file registrations, and orphaned storage objects older than 24 hours. Monitor cron failures and the cleanup backlog. Large-file verification streams through the server and requires sufficient function duration and bandwidth.
- Migration `305_gochat_message_pins.sql` adds shared conversation message pins. Migration `306_gochat_pin_permissions_and_notices.sql` adds an admin-controlled group settings switch for member name, image, and pin changes and publishes pin notices as message events. Apply it manually before using message pinning. Participants can pin messages for 24 hours, 7 days, or always. Up to four active pins are retained, with the oldest removed when a fifth is added. Deleted and expired messages no longer appear in the banner. Pinning a conversation in the inbox remains a separate preference.
- Migration `307_gochat_member_history.sql` adds explicit history sharing when group admins add members. Apply it manually after 306. New members receive future messages by default. Admins can share the last 25 or 40 visible messages and all available visible pins. Existing memberships retain their current history.
- Migration `308_gochat_file_forwarding.sql` adds forwarding a file to multiple accessible conversations with an optional caption. Apply it manually after 307. The picker includes the source group and excludes the current user as a direct recipient. Text forwarding remains unchanged.
- Migration `319_gochat_message_mentions.sql` stores group text mentions using existing profile IDs and text positions. Migration `334_gochat_unread_mentions.sql` adds permission-scoped unread mention and reply counts and navigation targets. Apply migrations manually in order. The inbox shows @ for unread group mentions or replies to the current user. The conversation provides separate mention and bottom controls, with counts for remaining mention targets and unread messages below. Opening a group captures its unread mention targets before advancing its read cursor. WhatsApp Web console measurements are recorded in `docs/chat-reference-styles/whatsapp-styles.json`.

## Notifications and realtime

- Notifications are stored per recipient. The header bell count represents unread notifications for the logged-in recipient.
- New task-assignment notifications go only to the selected assignee; the assigner and unrelated Super Admins do not receive that assignment notification.
- Comment, attachment, task-status, assignment, ticket-unread, approval, and related live updates use the configured Supabase Realtime publications/triggers where enabled.
- Notification wording and client-visible history are filtered by audience and comment visibility rules.
- Contract-renewal reminder emails are handled by the notify API route when configured; overdue task reminders are not emailed. Realtime delivery and email delivery are separate concerns.
- The staff shell subscribes to task, task-activity, scheduler, ticket-activity, ticket, notification, and approval-related changes. It refreshes the visible route immediately, retries a dropped channel, and performs a lightweight refresh when the tab regains focus. Migration `216_task_activity_realtime.sql` publishes task activity, scheduler, ticket activity, and chat attachment rows and keeps their replica identities complete; it must be applied manually in Supabase. Migration `217_ticket_query_performance.sql` adds safe ticket/activity/comment indexes for filtered lists and chat loads.

## Database authorization model

- RLS policies define row visibility and write access.
- Triggers such as task/ticket/profile/client write guards reject unauthorized column changes even when a client bypasses UI controls.
- Security-definer RPCs are used for sensitive workflows such as claiming urgent tasks, closing/reopening tickets, client approval, onboarding, scheduling, deletion, and task review actions. The current client-ticket workflow does not use a direct staff-to-ticket assignment action.
- Service-role clients are server-only and must still perform explicit profile/role checks in API routes.
- Never duplicate a database permission rule only in React code; UI checks are for usability, not security.

## Important RPC/workflow families

- Auth/onboarding: `needs_agreement`, `save_client_onboarding`, `accept_agreement`, `complete_invite_setup`, `approve_client`, `set_client_status`.
- Staff/task visibility and summaries: `staff_directory`, `staff_shell_counts`, `staff_dashboard_counts`, `staff_task_scope_counts`, `staff_task_page_lookups`, `staff_task_page_bootstrap`, `staff_task_assignee_ids`, `team_task_summary`, `monthly_report_summary`.
- Task actions: `claim_task`, `reassign_task`, `send_task_comment`, `client_approve_task`, `client_request_task_changes`, `create_task_schedule`, `update_task_schedule`, `set_task_schedule_enabled`, deletion and file-preflight RPCs.
- Ticket actions: `close_ticket`, `reopen_ticket`, `ticket_task_assignees` (staff assigned to linked tasks), and client ticket/task summary and handling-team RPCs. There is no active `claim_ticket` flow; migration 090 removed it.
- Admin/staff lifecycle: `change_staff_poc`, staff deletion readiness/transfer/purge RPCs.

## Performance and request behavior

- Shared server lookups live in `lib/queries.ts`; `staff_task_page_bootstrap` combines task-page lookups and scope counts, while `staff_task_assignee_ids` resolves the assigned-scope hierarchy in SQL so it can run independently of the full lookup payload. Both preserve the existing RLS and hierarchy rules.
- `AppShell` avoids unnecessary route prefetching for sidebar links; opening a mobile/tablet drawer should not fetch every page.
- Exact count RPCs/partial indexes support task tabs, dashboard metrics, urgent lists, and staff pages. Indexes improve query execution but do not replace correct RLS or request batching.
- A loading skeleton represents pending page data; a button/action spinner is separate feedback. Avoid rendering both for the same state unless the UI has distinct pending operations.
- Task scope badges always reflect the active filter set. In particular, an assignee-filtered All tasks view must never show the unfiltered company-wide total.
- The Tasks table keeps its existing global, cursor-based page size of 50. The Kanban board is intentionally different: it initially loads up to 20 cards for each status, while each status header shows the matching full filtered total rather than merely the loaded-card count. Reaching the bottom of the main board automatically fetches the next 20 cards for every status that still has work; there is no independent column scrollbar or Kanban Load more button.
- Kanban status counts and subsequent card pages preserve the active scope, client, assignee, assigner, department, date, search, RLS, and status rules. Status headers are not duplicate UI elements and their styling/position is unchanged by pagination.
- When the active filters return no tasks, the shared Kanban columns fill the available viewport below the task toolbar and status headers. Staff and client roles use the same board layout while retaining their own data and access rules.
- The Team Lead dashboard calculates workload in the database and requests only the small Team tasks and Pending reviews previews it renders. It must not download the entire open-task history to calculate workload percentages.
- Client ticket tabs request only list-row fields and obtain Open/Closed badge counts in one RLS-respecting aggregate call. The client Overview similarly requests its three ticket metrics as an aggregate and only its eight recent ticket rows; it must not load historical ticket detail payloads to calculate those values.
- Client lists request only the fields displayed in the list. Team-member statistics do not request assignment-history data when that history is not rendered.
- Staff Settings starts its department lookup alongside the authenticated profile load. Its read-only timezone field renders only the selected timezone; the full timezone list and international phone picker load when editing. Opening edit mode on one's own profile fetches only the current reporting person, if assigned; the full staff directory is reserved for an admin editing another person's reporting link.
- The urgent pool intentionally keeps all visible urgent work available because it is an operational queue; its query indexes and pagination strategy must preserve complete visibility rather than silently truncating urgent items.
- Resize and viewport listeners use throttling where necessary. Search inputs use debouncing, and task/ticket/client lists use cursor or page-based loading rather than fetching the full list on first render.
- Migration 218 (Kanban status pagination and supporting indexes) is applied in Supabase. Migrations 219–221 add the Team Lead workload aggregate, client ticket-tab aggregate, and client Overview aggregate respectively; they must be applied manually in Supabase before the corresponding deployed code is relied upon.
- Migration 222 combines the initial per-status Kanban pages into one RPC. Migration 224 adds each status total to that same response so the initial board no longer needs a separate status-count request; until 224 is applied manually, the app safely falls back to the existing count RPC.
- Migration 225 serves interactive task table pages and initial Kanban view changes through one staff-only, RLS-respecting database request. The task page reuses its authorized staff directory instead of requesting the same assignee/assigner profiles again after every scope, view, search, or pagination action. Until 225 is applied manually, the app safely falls back to the previous server queries.
- Migration 284 adds partial task-code prefix matching to task lists, Kanban results, and their filtered counts. Apply it manually in Supabase before relying on searches such as `GP-123`.
- The initial `/tasks` render starts its profile/role guard, filter bootstrap, scope counts, and first board/list page concurrently. Do not await the profile lookup before starting the independent RLS-protected task reads, because that serializes network latency on the route's critical path.
- Migration 226 returns the first staff ticket page, the authorized actor role, and all ticket-tab totals in one RLS-respecting request. Ticket tabs and the sidebar disable automatic route prefetching so merely displaying navigation does not execute authenticated ticket page queries in the background. Until 226 is applied manually, the ticket page safely falls back to the previous guarded query.

## Multi-assignee task workflows

- Multi-assignee creation creates one task row per selected assignee. Rows share an internal `task_group_id` and use `assignee_sequence` (`1`, `2`, `3`, …) to preserve the handoff order; each row keeps its own task ID, status, comments, activity, time logs, and performance totals.
- The checkbox selection order is authoritative: sequence 1 starts in the existing Todo flow; when it is completed, the next copy is reset/activated in Todo, and this continues until the final selected assignee completes the work. The existing task statuses are reused; no new workflow status is introduced.
- Personal My tasks queues and their counts exclude future copies until preceding copies are completed or cancelled. Oversight views retain their existing visibility. The task detail activity combines visible workflow events and identifies the active assignee. Migration `315_release_personal_task_copies_in_order.sql` enforces the personal queue and status guard.
- Each copy keeps the existing task visibility behavior: its assignee, creator/assigner, and super admins continue to see it, including after completion. Sequence only hides waiting future copies from unrelated viewers and determines which copy is actionable; no separate user-facing active/waiting status is added.
- Migration `212_preserve_multi_assignee_visibility.sql` preserves normal visibility for each grouped copy, including the completed first copy. The assigner and super admins retain access, while unrelated users do not see waiting future copies. Migration 212 is applied in Supabase.
- Completed non-final copies are status-locked: they cannot be moved to another status by the assignee or assigner. Only the next assignee's internal change request may move the previous copy to `changes_requested`; the final copy keeps the normal completed-task behavior. Migration `213_lock_completed_multi_assignee_copies.sql` enforces this in the database.
- A non-first assignee can request changes backward. The previous assignee’s copy becomes `changes_requested`; the requesting copy remains stored with its current status but is hidden until the previous copy is completed again, then it returns to `todo`.
- The final assignee may request changes back to the previous assignee. The first assignee cannot request changes backward because there is no previous copy.
- Every copy remains in the database even while hidden. A request-change handoff records the requester, previous assignee, timestamp, and optional feedback in the existing activity/notification system; the next assignee is notified only when their copy becomes active, and the previous assignee is notified when changes are requested.
- Public ticket-linked workflows retain the existing client review/change-request behavior. A client change request affects only the currently active copy.
- Multi-assignee workflows expose the existing Edit form to an authorized workflow actor so the ordered assignee list can be increased or reduced. Single-assignee tasks remain single-selectable in Edit and are not converted into multi-assignee workflows there. The current workflow assignee cannot be removed; completed handoff history remains intact.
- For normal single-assignee tasks, only super admins, managers, and team leads may edit or reassign, and only when they are the current assignee or the original task creator. An authorized actor may reassign to any active staff member regardless of reporting hierarchy. Employees may work on tasks and change status under the status rule, but do not receive edit/reassignment authority.
- For normal single-assignee tasks, only the current assignee may change task status. The original creator, assigner, and Super Admin receive no status-control rights unless they are also the current assignee. Creator edit/reassign/delete permissions are separate from status control.
- The task creator retains visibility after reassignment. A former assignee can view the task only when the current assignee is in that viewer's reporting hierarchy; this rule applies across staff roles, not just Managers and Team Leads. A former assignee outside that hierarchy cannot view the task or its related task data. Super Admins retain company-wide task visibility regardless of reporting hierarchy.
- Hierarchy-based visibility is read-only: only the current assignee may change task status. Existing notifications remain visible and are not deleted or filtered by task visibility; clicking a task notification does not grant access to the task.
- Only the original task creator may delete a task, regardless of role or current assignment. This applies to standalone, ticket-linked, public, private, and multi-assignee tasks, including removal of future workflow copies. The schedule creator may delete the current scheduled task after pausing its schedule.
- Edit includes priority and urgency. Anyone with task edit access can change both in the Edit form or using the task detail controls. Edit access follows the creator and eligible current-assignee and reporting-chain rules. Each workflow copy uses its own assignee's chain. Global visibility alone does not grant management rights. Active workflow copies may be reassigned without changing their sequence; completed history stays fixed. Status and deletion permissions remain separate. Migration 318 applies these rules.
- Internal change requests are recorded in the existing task activity timeline and notify the previous assignee through the existing notification system.
- Database implementation: migration `210_task_reassignment_permissions.sql` contains the base reassignment guard, migration `211_multi_assignee_task_workflow.sql` adds the multi-assignee workflow, migration `244_task_edit_reassign_actor_permissions.sql` enforces the eligible-role/current-assignee-or-creator rule, and migration `245_update_multi_assignee_workflow.sql` updates only the assignee sequence of an existing workflow while preserving visibility and handoff history. Migrations are applied manually in Supabase.
- Task visibility follows the current assignee's reporting hierarchy, alongside the creator's retained access and other existing direct relationships. Historical assignment alone does not grant access: former assignees must qualify through the current assignee's reporting hierarchy. Department membership alone does not grant visibility. Super Admins can view tasks across all reporting hierarchies. Migrations `285_allow_hierarchy_view_after_task_reassignment.sql` and `286_restrict_former_assignee_reads.sql` contain the reassignment visibility changes and must be applied manually in Supabase; verify database access rules against the current task SELECT policy before relying on former-assignee restrictions.
- The task detail page displays every visible grouped assignee in sequence order with each copy's own status, and combines grouped task activity into one workflow timeline. Each copy still keeps its own comments, attachments, time logs, and status history.
- Task status changes are recorded with the profile who made the change and the old/new statuses. Multi-assignee activation is recorded separately on the receiving task, with the receiver as the subject and the completing previous assignee linked by profile ID; internal change requests identify both the requester and the assignee receiving the returned work. Migration `264_record_multi_assignee_handoffs.sql` adds the structured handoff events and backfills handoffs identifiable from existing activity history; apply it manually in Supabase.

## Styling and implementation conventions

- Brand colors and shared styles belong in CSS/constants; responsiveness and motion may use the established Tailwind utilities.
- Reuse shared status, priority, role, date, avatar, and notification components/constants rather than inventing per-page variants.
- Server Components authenticate/authorize before querying and parallelize independent lookups. Client writes use the browser Supabase client, friendly error handling, and refresh/navigation after success.
- Keep `types/database.ts`, explicit selects, forms, constants, and migrations synchronized when schema or enum values change.

## Known documentation/code mismatches to resolve

- `components/layout/AppShell.tsx` shows a Users & invites entry to Team Leads, while middleware currently blocks `/admin/*` for them. This is a current behavior mismatch, not a documentation assumption.
- Early migration comments retain historical status/role names. Always use the latest migrations, current types, constants, and live schema for present behavior.

## Open UI follow-ups

- Compare the client and staff task boards after the shared `TaskBoard` changes. The requested horizontal scrollbar placement inside the board and the vertical gap from the filters card to the board columns still need to be fixed/confirmed in both views.

## GoChat message reactions

Message reactions are stored in `chat_reactions` by message and profile. Each person can have one reaction per message, and changing or removing it updates the same record. The message toolbar, reaction badge, details panel and inbox preview use the shared direct and group chat flow. Reaction selection does not use browser local storage.

Migration `337_gochat_reaction_previews.sql` adds timestamps for reaction previews in the inbox. Apply it manually to the target Supabase database before relying on those previews. Existing reactions remain visible on messages without generating historical inbox previews.

## Primary implementation references

- Authentication/routing: `middleware.ts`, `lib/auth.ts`, `app/(staff)/layout.tsx`, `app/portal/layout.tsx`.
- Navigation: `components/layout/AppShell.tsx`.
- Shared queries and visibility helpers: `lib/queries.ts`, `lib/portal.ts`.
- Product constants/types: `lib/constants.ts`, `types/database.ts`.
- Staff features: `app/(staff)/` and `components/tasks/`, `components/tickets/`, `components/team/`, `components/admin/`.
- Client features: `app/portal/` and `components/portal/`.
- Database source: `supabase/migrations/`.
## GoChat call transport handoff

Voice calls support browser screen sharing for joined participants. The share control opens the browser's screen picker, and the presenter can stop sharing from GoChat or the browser. One participant can present at a time. Other participants cannot start sharing until the presenter stops or leaves. The server arbitrates simultaneous attempts and expires abandoned presenter leases. The shared screen is displayed above participant avatars. Screen video is sent without system audio, and microphone audio continues normally. Mesh calls use separate WebRTC screen connections, and room calls publish a LiveKit screen-share track. Active shares are published to the staged room during a handoff. Apply `352_gochat_single_screen_presenter.sql` manually before enabling this flow.

Migration `351_gochat_staged_room_handoff.sql` enables invitations beyond the six-person WebRTC mesh limit. Group-chat calls with up to six selected participants, including the caller, start on mesh. Calls with more selected participants start on LiveKit. Joined participants prepare a LiveKit room while their existing connections remain active. Once all joined participants acknowledge the room, the call switches and queued invitations are delivered. Preparation times out after 45 seconds and leaves the existing call on mesh if it cannot complete. Apply the migration manually before deploying the updated calling flow. LiveKit credentials and a reachable room service are required for the handoff. Network or browser failures can still cause an audible interruption.
