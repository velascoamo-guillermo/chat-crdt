import type { ChatTheme } from './chatTheme';

// Pure (no react-native import) so tests can assert the exact label/fill pair
// the screens render. modifiers.ts decides the fill per platform; this file
// mirrors those fills as alphas and picks the label colour that clears 4.5:1.

export type PillOs = 'ios' | 'android';

/** Android pillButton/inlinePillButton: tint at 0x2E alpha (see modifiers.ts). */
export const ANDROID_TINT_ALPHA = 0x2e / 255;
/** iOS glass tint opacity is system-decided; guard a generous range. */
export const IOS_GLASS_ALPHAS: readonly number[] = [0.18, 0.35, 0.5];

/** Alphas the tint is painted at under `pillButton(tint)` (login/register/rooms/log-out). */
export function tintedPillAlphas(os: PillOs): readonly number[] {
  return os === 'android' ? [ANDROID_TINT_ALPHA] : IOS_GLASS_ALPHAS;
}

/** Alphas under `glassActionPill(tint)`: Android is a SOLID fill (alpha 1). */
export function actionPillAlphas(os: PillOs): readonly number[] {
  return os === 'android' ? [1] : IOS_GLASS_ALPHAS;
}

/** Label colour on `pillButton(accent|status.offline)`. */
export function tintedPillLabel(t: ChatTheme): string {
  return t.textPrimary;
}

/** Label colour on `glassActionPill(accent)` (banner Reset). */
export function actionPillLabel(t: ChatTheme, os: PillOs): string {
  // Android paints the accent solid -> accentOn; iOS is translucent glass.
  return os === 'android' ? t.accentOn : t.textPrimary;
}

/** Colour of the "No account? Register" style text links, on bg. */
export function linkColor(t: ChatTheme): string {
  return t.accent;
}
