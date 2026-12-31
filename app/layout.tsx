import type { ReactNode } from 'react';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import '@fontsource-variable/dm-sans';
import '../src/index.css';
import '../src/style.css';

export const metadata = {
  title: 'Return Pair | Private payments with a way back',
  description:
    'Create a workshop booking link and pair a private return request. Explore the offline refund walkthrough with no wallet required.',
  icons: { icon: '/mark.svg' },
};

const ttNormsAvailable = ['regular', 'semibold'].every((weight) =>
  existsSync(join(process.cwd(), 'public/fonts', `tt-norms-pro-${weight}.woff2`)),
);

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>
        {ttNormsAvailable && <link rel="stylesheet" href="/fonts/tt-norms.css" />}
        {children}
      </body>
    </html>
  );
}
