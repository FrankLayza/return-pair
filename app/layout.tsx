import type { ReactNode } from 'react';

export const metadata = {
  title: 'Return Pair',
  description: 'Privacy-aware workshop booking and refund coordination.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
