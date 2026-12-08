import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { LOOK_SCRIPT } from '@/lib/device-look';
import './globals.css';

export const metadata: Metadata = {
  title: 'StudFlow AI',
  description: 'Crash-proof billing and dispatch for stud threading and job work',
  manifest: '/manifest.json',
  appleWebApp: { capable: true, title: 'StudFlow' },
  icons: { icon: '/icon-192.png', apple: '/apple-touch-icon.png' },
};

// Every device lays the page out 1024 px wide and shows all of it (specs/durga-everywhere-plan.md,
// owner: "Way A"). initialScale stays as a key, undefined: Next then leaves out its own
// initial-scale=1, which would let a phone show only the left of the page.
export const viewport: Viewport = { width: 1024, initialScale: undefined, themeColor: '#ffffff' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // Durga's look on every device (specs/durga-everywhere-plan.md): her CSS rules hang on data-look.
    <html lang="en-IN" data-look="classic">
      <head>
        {/* Takes away a look this device chose before 8 Dec 2026. */}
        <script dangerouslySetInnerHTML={{ __html: LOOK_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
