import type { Metadata, Viewport } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: 'Gupta Fruit Center · Billing',
  description: 'Mobile fruit shop billing and sales reports',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url:'/brand/berry/favicon-32.png', type:'image/png', sizes:'32x32' },
      { url:'/brand/berry/mark.svg', type:'image/svg+xml', sizes:'any' }
    ],
    apple: [{ url:'/brand/berry/apple-touch-icon.png', sizes:'180x180' }]
  }
};
export const viewport:Viewport = { themeColor:'#a3254f' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
