import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: 'Gupta Fruit Center · Billing',
  description: 'Mobile fruit shop billing and sales reports'
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
