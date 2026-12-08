// "Merge teal" palette: the single colour source for the whole app (chat,
// rooms, account, auth, navigation header).
// Contrast guarantees (author text on bubble, own text on bubble, send arrow
// on accent) are enforced in chatTheme.test.ts.

export type AuthorColors = {
  /** Muted tint behind the author's messages. */
  bubble: string;
  /** Brighter variant for the author name above a group (on the canvas). */
  name: string;
  /** Message text on `bubble` (WCAG AA). */
  text: string;
};

export type ChatTheme = {
  bg: string;
  surface: string;
  surfaceRaised: string;
  bubbleOwn: string;
  textPrimary: string;
  textSecondary: string;
  placeholder: string;
  border: string;
  accent: string;
  /** Glyph color on top of `accent` (send arrow). */
  accentOn: string;
  /** Translucent fill/border where liquid glass is unavailable (Android). */
  glassFallback: { fill: string; border: string };
  status: { connected: string; connecting: string; offline: string };
  radius: { sm: number; md: number; lg: number; bubble: number; pill: number };
  authors: readonly AuthorColors[];
};

// Semantic connection colours, one set per scheme so each reads >= 3:1 on the
// canvas (dots) and offline reads >= 4.5:1 as error text.
const statusDark = {
  connected: '#22c55e',
  connecting: '#f59e0b',
  offline: '#ef4444',
} as const;

const statusLight = {
  connected: '#15803d',
  connecting: '#b45309',
  offline: '#b91c1c',
} as const;

const radius = { sm: 6, md: 12, lg: 20, bubble: 20, pill: 24 } as const;

// Order matters: authors are picked by hashing userId into this index, so reordering
// changes every author's color. Append-only if it ever grows.
export const authorPalette: readonly AuthorColors[] = [
  { bubble: '#4A2C2A', name: '#F2A39A', text: '#E8ECF1' }, // red
  { bubble: '#4A3524', name: '#F0B486', text: '#E8ECF1' }, // orange
  { bubble: '#463C22', name: '#E6C77A', text: '#E8ECF1' }, // amber
  { bubble: '#2C4130', name: '#98D3A0', text: '#E8ECF1' }, // green
  { bubble: '#22403F', name: '#86D1CC', text: '#E8ECF1' }, // teal
  { bubble: '#26364F', name: '#93B4EE', text: '#E8ECF1' }, // blue
  { bubble: '#322E40', name: '#B3A8D9', text: '#E8ECF1' }, // violet
  { bubble: '#40303A', name: '#DDA5C0', text: '#E8ECF1' }, // pink
];

export const authorPaletteLight: readonly AuthorColors[] = [
  { bubble: '#F9DEDB', name: '#A63A2E', text: '#14171C' },
  { bubble: '#FBE5D3', name: '#9A4F1B', text: '#14171C' },
  { bubble: '#F6ECCB', name: '#7D6212', text: '#14171C' },
  { bubble: '#DCEFDF', name: '#2F7A3D', text: '#14171C' },
  { bubble: '#D5EEEC', name: '#1E7570', text: '#14171C' },
  { bubble: '#DCE6F7', name: '#2F5FA8', text: '#14171C' },
  { bubble: '#E9E5F2', name: '#6B5BA6', text: '#14171C' },
  { bubble: '#F3E2EA', name: '#A24B7A', text: '#14171C' },
];

export const chatDarkTheme: ChatTheme = {
  bg: '#121417',
  surface: '#1C1F24',
  surfaceRaised: '#262A31',
  bubbleOwn: '#2B3038',
  textPrimary: '#E8ECF1',
  textSecondary: '#9AA3AF',
  placeholder: '#7C8591',
  border: '#2F343C',
  accent: '#2BC2B0',
  // Dark glyph: white on this teal is only ~2:1.
  accentOn: '#0A1A18',
  glassFallback: { fill: '#FFFFFF1F', border: '#FFFFFF24' },
  status: statusDark,
  radius,
  authors: authorPalette,
};

export const chatTheme: ChatTheme = {
  bg: '#F7F8FA',
  surface: '#ECEFF3',
  surfaceRaised: '#FFFFFF',
  bubbleOwn: '#E1E6EC',
  textPrimary: '#14171C',
  textSecondary: '#5B6470',
  placeholder: '#848D99',
  border: '#DDE2E8',
  // Darker than the dark-mode accent so the white send arrow keeps ≥ 3:1.
  accent: '#0E7C70',
  accentOn: '#FFFFFF',
  glassFallback: { fill: '#0000000F', border: '#0000001A' },
  status: statusLight,
  radius,
  authors: authorPaletteLight,
};

/** Pure scheme → palette. Anything but "dark" (null, "unspecified") is light. */
export function chatColors(scheme: string | null | undefined): ChatTheme {
  return scheme === 'dark' ? chatDarkTheme : chatTheme;
}
