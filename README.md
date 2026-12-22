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

The migration files in this checkout extend through 303. Check the target database's migration history before applying pending files.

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
