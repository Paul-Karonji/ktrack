import type { Metadata } from 'next';
import './globals.css';
import { Providers } from '@/components/providers';
import { Navbar } from '@/components/navbar';

export const metadata: Metadata = {
  title: 'VoteWatch | Election Observation Platform',
  description:
    'Independent, verifiable election observation and real-time vote tallying with cryptographic integrity.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full bg-white">
      <body className="flex flex-col min-h-full bg-white text-slate-900 antialiased">
        <Providers>
          <Navbar />
          <main className="flex-1">{children}</main>
          <footer className="w-full bg-white border-t border-slate-200 py-6 text-xs text-slate-500">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-700">VoteWatch</span>
                <span>—</span>
                <span>Cryptographic Election Integrity Platform</span>
              </div>
              <div className="flex items-center gap-4 font-mono tabular-nums">
                <span>Protocol: SHA-256</span>
                <span>Status: Operational</span>
              </div>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
