import type { Metadata } from 'next';
import './styles.css';
import './proto.css';
import './app.css';

export const metadata: Metadata = {
  title: { default: 'Competition Management System', template: '%s · Competition Management System' },
  robots: { index: false, follow: false }, // QA environment
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
