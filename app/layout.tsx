import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import AppShell from '@/components/layout/AppShell';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap' });

export const metadata: Metadata = {
  title: 'Balaji Conveyors ERP — Complete Indian Accounting, GST & Inventory Software',
  description: 'Enterprise Accounting, GST Tax Invoicing, Inventory Ledger & Financial Statements software for Balaji Conveyors.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${inter.className} bg-slate-100 text-slate-900 antialiased min-h-screen`}>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
