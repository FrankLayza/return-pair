import type { ReactNode } from 'react';
import '@fontsource-variable/dm-sans';
import '../src/index.css';
import '../src/style.css';

export const metadata = {
  title: 'Return Pair | Private payments with a way back',
  description:
    'Create a workshop booking link and pair a private return request. Explore the offline refund walkthrough with no wallet required.',
  icons: { icon: '/mark.svg' },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
