import palettes from '../brand-themes.json';

export type BrandColor = keyof typeof palettes;
export const brandColors:BrandColor[] = ['berry', ...Object.keys(palettes).filter(c=>c!=='berry') as BrandColor[]];

export function brandColor(value: string | null): BrandColor {
  return value && Object.hasOwn(palettes, value) ? value as BrandColor : 'berry';
}

export function brandThemeId(color: BrandColor, dark: boolean) {
  return color + (dark ? '-dark' : '');
}

export function brandAsset(color: BrandColor, dark: boolean, file: string) {
  return '/brand/' + brandThemeId(color, dark) + '/' + file;
}

export function brandBackground(color: BrandColor, dark: boolean) {
  return dark ? palettes[color].darkBackground : palettes[color].background;
}
