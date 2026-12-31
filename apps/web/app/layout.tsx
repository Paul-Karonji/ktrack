import type { Metadata, Viewport } from 'next';
import { Providers } from '@/components/providers';
import { Shell } from '@/components/shell';
import '@fontsource-variable/archivo';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'KTrack: unofficial citizen tally', template: '%s | KTrack' },
  description: 'KTrack (Kenya Track) is an independent citizen parallel tally. These are not official election results.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#14213d' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <Shell>{children}</Shell>
        </Providers>
      </body>
    </html>
  );
}
