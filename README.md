# GoPortals CRM

Internal CRM for an e-commerce agency and its client portal. Clients submit tickets; staff create and assign tasks to handle the work. The app uses Supabase for authentication, Postgres, and file storage.

## Stack

- Next.js 15 App Router, React 18, TypeScript, Tailwind CSS 4
- Supabase Auth, Postgres, and Storage; database RLS, triggers, and RPCs enforce access and workflow rules
- `@dnd-kit` for task boards, `date-fns`, `lucide-react`, Recharts, and Resend

Install dependencies and start the development server:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Available validation commands include `npm run lint`, `npm run test`, `npm run test:e2e`, and `npx tsc --noEmit`. The production build configuration ignores type and lint errors, so a successful `npm run build` alone does not verify them.

## Supabase setup

1. Create a Supabase project.
2. Configure the environment variables below.
3. Apply the production migrations from `supabase/migrations/` in order, after checking the target database’s existing migration state. Skip development/seed migrations. Do not blindly replay the full folder on an existing database. Deploying the app does not apply SQL migrations.
4. Self-signup is disabled. Bootstrap the first Super Admin through the project’s Supabase administration process; after that, invite staff and clients through the app’s Users & invites flow. Roles come from `profiles`, not user metadata.

Check the target database's migration history before applying pending files.

Set these values in `.env.local` (copy `.env.local.example` first):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — server-only; never expose it in browser code
- `CRON_SECRET` — bearer secret for the GoChat maintenance endpoint

## GoChat

GoChat is available at `/messages` for staff and `/portal/messages` for clients. It supports direct and group chats, private attachments, polls, typing indicators, delivery and read receipts, and offline text retries.

Apply pending GoChat migrations in order

1. `294_messages_core.sql`
2. `295_messages_features.sql`
3. `296_gochat_live_delivery.sql`
4. `297_gochat_receipts.sql`
5. `298_gochat_own_message_deletion.sql`
6. `299_gochat_deleted_unread.sql`
7. `300_gochat_private_replies.sql`
8. `301_gochat_poll_settings.sql`
9. `302_gochat_verified_files.sql`
10. `303_gochat_pdf_cards.sql`

Before applying migration 302, set the Supabase global Storage file size limit to at least 2 GiB on a plan that supports it. The GoChat file verifier requires `SUPABASE_SERVICE_ROLE_KEY` on the server and streams uploads from Storage for SHA-256 verification.

Confirm `public.chat_events` is enabled in the Supabase Realtime publication. The daily maintenance cron uses `CRON_SECRET` and the service-role key to clean up stale typing records and orphaned chat files.

GoChat has its own unread badge. Messages do not appear in the CRM notification drawer, and browser push notifications are not enabled.

### Audio calls

The GoChat Calls tab shows searchable call history with All, Voice, Video and Missed filters. Call info shows grouped records, durations and group participants, with actions to open chats or call again. Apply `344_gochat_call_history.sql` manually in Supabase after migration 343 before using calls or history.

Video calls use the existing GoChat WebRTC and room connections. Camera and microphone permissions are requested when starting or accepting a video call. Group video calls require the same room service configuration as group audio calls.

Apply `338_gochat_audio_calls.sql` after migration 337. Audio calls use browser WebRTC with Opus and built-in echo cancellation, noise suppression, and automatic gain control. Direct calls use peer connections. Group calls use a room service and can switch to a direct connection with at most six participants if the room service's free allowance is exhausted. Set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` on the server for group calls. Direct and fallback calls use the public STUN endpoint. STUN alone cannot connect every network pair.

The room provider's included participant minutes reset on the first day of each calendar month in UTC. A browser tab must remain open to receive a live incoming call. Call history is recorded when a call ends. Audio calls currently use encrypted transport; end-to-end media encryption through the room provider has not been enabled. Do not describe group calls as end-to-end encrypted until that is configured and verified.

## Roles and work items

The application roles are `super_admin`, `manager`, `team_lead`, `employee`, and `client`. Super Admins and Managers have broad staff access; Team Leads have team-scoped management access; Employees use the task and urgent-work views; Clients use `/portal` for their own company.

Employees do not have the staff Tickets tab or full staff ticket-detail page. Task screens may show client identity and limited ticket context only when the relevant rows are returned by RLS. A task assignment alone does not grant access to the linked ticket row.

- **Tickets** are client requests. Clients raise work through New ticket; the separate client task-request flow is removed.
- **Tasks** are staff work items, either linked to a ticket or standalone. Staff assign people to tasks. A ticket’s “Assigned” status is not a person assignment; it reflects its linked-task workflow.
- Staff and client task boards use the same `TaskBoard` component, with different role controls. The client task filter toolbar hides the Department filter.
- Service and Department are separate task fields. The Services master-data page does not store department mappings or default billing values. Per-client service price and billing type are managed on the client profile and shown under the client’s My services page.
- Client points of contact are selected separately from the department handling team. Selection does not grant access to client profiles, tickets, or tasks; a client-facing POC display is not yet implemented.

For the full role matrix, workflow details, database rules, and current UI follow-ups, see [PROJECT_REFERENCE.md](PROJECT_REFERENCE.md). Repository conventions and development guidance are in [AGENTS.md](AGENTS.md).

## Main folders

```text
app/(staff)/          Staff pages
app/portal/           Client portal pages
app/api/              Server API routes
components/           Shared UI and feature components
lib/                  Auth, Supabase, queries, and utilities
types/database.ts     Database row and enum types
supabase/migrations/  Numbered database schema and workflow changes
```

## Deployment

The production app is deployed on Vercel at [agency-crm-gilt-sigma.vercel.app](https://agency-crm-gilt-sigma.vercel.app). Configure the environment variables in the Vercel project, then deploy the app separately from applying any database migrations.
## GoChat Google Meet setup

Video uses Google Meet. The video menu offers a link for later, an instant meeting and a redirect to Google's Calendar event editor. Voice calling retains its existing transport.

1. Enable the Google Meet REST API in a Google Cloud project and configure an OAuth Web application client and consent screen.
2. Authorize the organizer for `https://www.googleapis.com/auth/meetings.space.created` with offline access and obtain a refresh token. The organizer must support Restricted spaces and member management under its Google account policies.
3. Set `GOOGLE_MEET_CLIENT_ID`, `GOOGLE_MEET_CLIENT_SECRET` and `GOOGLE_MEET_REFRESH_TOKEN` in the server environment. Keep these secrets out of source control.
4. Apply `supabase/migrations/368_gochat_google_meet.sql` manually to the target Supabase project before deploying.
5. For an independent backup organizer, configure `GOOGLE_MEET_SECONDARY_CLIENT_ID`, `GOOGLE_MEET_SECONDARY_CLIENT_SECRET` and `GOOGLE_MEET_SECONDARY_REFRESH_TOKEN` for the Sales account. Apply migration 369 before deploying this support. New meetings use the backup only when primary token authorization fails. Existing meetings stay with their original organizer. Do not use multiple accounts to bypass Google limits or policies.

Participants join using the Google identity matching their CRM email. Google controls sign-in and admission. Restricted meetings allow other people to request admission. GoChat's End call and Leave call update GoChat state and remove stored member access. Removing membership does not eject an already connected participant. A separate Meet tab cannot directly report its leave button to GoChat. Google Calendar opens under the browser's selected Google account.
