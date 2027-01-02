import type { Metadata } from 'next'
import { PublicInfoLayout } from '@/components/public/PublicInfoLayout'

export const metadata: Metadata = { title: 'Privacy Policy', description: 'Privacy information for the GoPortals CRM and GoChat.' }

export default function PrivacyPage() {
  return (
    <PublicInfoLayout>
      <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Privacy Policy</h1>
      <p className="mt-3 leading-7">This policy explains how GoPortals handles information in the CRM and its GoChat messaging area. The workspace is for authorized users.</p>
      <div className="mt-8 space-y-7 leading-7">
        <section className="space-y-2">
          <h2 className="text-xl font-semibold text-slate-900">Information used in the workspace</h2>
          <p>We use account details such as your name, email address, role and profile information to sign you in and apply permissions. The CRM also stores work records such as tickets, tasks and client information. GoChat handles messages, attachments, conversation membership and call activity so participants can communicate.</p>
        </section>
        <section className="space-y-2">
          <h2 className="text-xl font-semibold text-slate-900">Meeting information</h2>
          <p>When video meetings are used, GoChat shares invited participants&apos; email addresses with the meeting service to manage membership. It handles meeting links, space identifiers and membership identifiers to provide access and manage invitations. The meeting service processes information under its own privacy terms.</p>
        </section>
        <section className="space-y-2">
          <h2 className="text-xl font-semibold text-slate-900">Google user data</h2>
          <p>When Google authorization is used, GoChat uses Google user data to provide the requested meeting features, including managing invitations and access. This can include account email addresses and meeting membership identifiers. GoChat does not use this data for advertising.</p>
          <p>GoPortals handles Google user data in accordance with the <a href="https://developers.google.com/terms/api-services-user-data-policy" className="text-[#045E80] underline">Google API Services User Data Policy</a>, including its Limited Use requirements.</p>
        </section>
        <section className="space-y-2">
          <h2 className="text-xl font-semibold text-slate-900">Access and service providers</h2>
          <p>Workspace permissions determine which records and conversations users can access. Information is processed by service providers that support the workspace, including authentication, database, storage and meeting services. Access is limited according to the permissions needed for the feature.</p>
        </section>
        <section className="space-y-2">
          <h2 className="text-xl font-semibold text-slate-900">Retention and requests</h2>
          <p>Information is retained as needed for workspace operations and applicable business or legal requirements. To ask about access, correction or deletion of your information, contact GoPortals. We may need to verify your identity and consider records that must be retained.</p>
        </section>
        <section className="space-y-2">
          <h2 className="text-xl font-semibold text-slate-900">Contact</h2>
          <p>For privacy questions or requests, email <a href="mailto:support@goportals.co" className="text-[#045E80] underline">support@goportals.co</a>. Learn more about <a href="/about" className="text-[#045E80] underline">GoPortals and GoChat</a>.</p>
        </section>
      </div>
    </PublicInfoLayout>
  )
}
