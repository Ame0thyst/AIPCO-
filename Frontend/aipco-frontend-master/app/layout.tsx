import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AIPCO',
  description: 'AI-Powered End-to-End Pricing, Policy & Costing Assistant',
  icons: {
    icon: '/logo.svg',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id">
      <head>
        <link rel="icon" href="/logo.svg" type="image/svg+xml" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://fonts.googleapis.com/icon?family=Material+Icons+Outlined"
          rel="stylesheet"
        />
      </head>
      <body className="font-[Inter,sans-serif] antialiased">
        {children}
      </body>
    </html>
  );
}
