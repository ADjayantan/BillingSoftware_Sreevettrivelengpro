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
    // data-look is set by LOOK_SCRIPT before React starts, so <html> may differ from the server's.
    <html lang="en-IN" suppressHydrationWarning>
      <head>
        {/* The look of this device before the first paint (specs/durga-look.md). */}
        <script dangerouslySetInnerHTML={{ __html: LOOK_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
