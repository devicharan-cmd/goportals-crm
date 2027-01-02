import type { Metadata } from 'next'
import { PublicInfoLayout } from '@/components/public/PublicInfoLayout'

export const metadata: Metadata = { title: 'About GoPortals and GoChat', description: 'Learn about GoPortals and its GoChat workspace communication tools.' }

export default function AboutPage() {
  return (
    <PublicInfoLayout>
      <p className="text-sm font-semibold uppercase tracking-wider text-[#045E80]">GoPortals workspace</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">About GoPortals and GoChat</h1>
      <section className="mt-8 space-y-3 leading-7">
        <h2 className="text-xl font-semibold text-slate-900">About GoPortals</h2>
        <p>GoPortals helps brands operate and grow across e-commerce and quick-commerce marketplaces. Its services include seller onboarding, catalogue and listing management, account operations, advertising, consultation and training.</p>
        <p>Teams use the GoPortals CRM to coordinate client work, tickets, tasks and updates in one workspace. Access to workspace records depends on the user&apos;s account and permissions.</p>
      </section>
      <section className="mt-8 space-y-3 leading-7">
        <h2 className="text-xl font-semibold text-slate-900">About GoChat</h2>
        <p>GoChat is the messaging area of the GoPortals CRM. Authorized workspace users can use it to exchange messages and files, communicate in conversations and groups, and start calls where available.</p>
        <p>GoChat uses a video meeting service to create meeting spaces and manage invited participants. Participant email addresses and meeting identifiers support invitations and meeting access.</p>
        <p>Access to conversations and meetings is controlled by the workspace and meeting permissions. This public information page does not provide access to messages or CRM records.</p>
      </section>
      <section className="mt-8 space-y-3 leading-7">
        <h2 className="text-xl font-semibold text-slate-900">Privacy and contact</h2>
        <p>Read the <a href="/privacy" className="font-medium text-[#045E80] underline">Privacy Policy</a> to learn how information is handled. For questions, contact <a className="text-[#045E80] underline" href="mailto:support@goportals.co">support@goportals.co</a>.</p>
      </section>
    </PublicInfoLayout>
  )
}
