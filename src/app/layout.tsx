import type { Metadata, Viewport } from 'next';
import { Big_Shoulders, Schibsted_Grotesk } from 'next/font/google';
import { app } from '@/server/container';
import { AppHeader } from '@/ui/components/AppHeader';
import './globals.css';

const display = Big_Shoulders({ subsets: ['latin'], axes: ['opsz'], variable: '--font-big-shoulders', display: 'swap', adjustFontFallback: false });
const sans = Schibsted_Grotesk({ subsets: ['latin'], variable: '--font-schibsted', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Ticket Bell', template: '%s | Ticket Bell' },
  description: 'WhatsApp alerts for BookMyShow — rings until you answer.',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#1d1a33' },
    { media: '(prefers-color-scheme: dark)', color: '#14121d' },
  ],
};

export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const c = app();
  const [worker, ringing] = await Promise.all([c.settings.worker(), c.repos.alerts.ringing()]);
  return (
    <html lang="en-IN" className={`${display.variable} ${sans.variable}`}>
      <body className="min-h-dvh">
        <AppHeader initial={{ worker, ringing: ringing.length }} />
        {children}
      </body>
    </html>
  );
}
