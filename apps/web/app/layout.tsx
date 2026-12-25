import type { Metadata, Viewport } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: 'Gupta Fruit Center · Billing',
  description: 'Mobile fruit shop billing and sales reports',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url:'/brand/navy/favicon-32.png', type:'image/png', sizes:'32x32' },
      { url:'/brand/navy/mark.svg', type:'image/svg+xml', sizes:'any' }
    ],
    apple: [{ url:'/brand/navy/apple-touch-icon.png', sizes:'180x180' }]
  }
};
export const viewport:Viewport = { themeColor:'#23345c' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
