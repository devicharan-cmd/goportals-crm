import type { Metadata } from 'next'
import { Plus_Jakarta_Sans } from 'next/font/google'
import { SpeedInsights } from '@vercel/speed-insights/next'
import { Toaster } from 'react-hot-toast'
import './globals.css'

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-jakarta-next',
})

export const metadata: Metadata = {
  title: { default: 'GoPortals', template: '%s · GoPortals' },
  description: 'GoPortals — e-commerce & quick-commerce task management',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${jakarta.variable} font-sans`} suppressHydrationWarning>
        {children}
        <SpeedInsights />
        <Toaster
          position="top-right"
          containerStyle={{ top: 76, right: 12 }}
          gutter={10}
          toastOptions={{
            duration: 4000,
            style: {
              width: 'auto',
              minWidth: 280,
              maxWidth: 320,
              minHeight: 48,
              borderRadius: 10,
              border: '1px solid #dbe7ed',
              background: '#ffffff',
              color: '#0f172a',
              padding: '10px 12px',
              fontFamily: 'var(--font-jakarta), system-ui, sans-serif',
              fontSize: 13,
              fontWeight: 600,
              lineHeight: 1.35,
              boxShadow: '0 8px 24px rgba(15,23,42,0.12), 0 2px 8px rgba(15,23,42,0.08)',
            },
            success: {
              style: {
                borderLeft: '4px solid #95C12C',
                background: '#fbfdf7',
              },
              iconTheme: { primary: '#789c20', secondary: '#ffffff' },
            },
            error: {
              style: {
                borderLeft: '4px solid #dc2626',
                background: '#fffafa',
              },
              iconTheme: { primary: '#dc2626', secondary: '#fef2f2' },
            },
          }}
        />
      </body>
    </html>
  )
}
