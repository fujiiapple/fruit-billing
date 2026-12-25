'use client';

import { useEffect } from 'react';
import { brandAsset, brandBackground, type BrandColor } from '../lib/brand-theme';

export default function BrandThemeAssets({ color, dark }: { color: BrandColor; dark: boolean }) {
  useEffect(() => {
    const asset = (file: string) => brandAsset(color, dark, file);
    // The layout supplies default links for browsers before the app hydrates.
    document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]').forEach(link => {
      link.href = asset(link.type === 'image/svg+xml' ? 'mark.svg' : 'favicon-32.png');
    });
    const apple = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (apple) apple.href = asset('apple-touch-icon.png');
    const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (manifest) manifest.href = asset('manifest.webmanifest');
    const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeColor) themeColor.content = brandBackground(color, dark);
    let mask = document.querySelector<HTMLLinkElement>('link[rel="mask-icon"]');
    if (!mask) {
      mask = document.createElement('link');
      mask.rel = 'mask-icon';
      document.head.appendChild(mask);
    }
    mask.href = asset('mask-icon.svg');
    mask.setAttribute('color', brandBackground(color, dark));
  }, [color, dark]);
  return null;
}
