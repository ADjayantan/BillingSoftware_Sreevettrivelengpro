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

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#ffffff' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // Durga's look on a PC, the new look below 1024 px: the CSS decides by width (specs/sign-out-plan.md).
    <html lang="en-IN" data-look="classic">
      <head>
        {/* Takes away a look this device chose before 8 Dec 2026. */}
        <script dangerouslySetInnerHTML={{ __html: LOOK_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
