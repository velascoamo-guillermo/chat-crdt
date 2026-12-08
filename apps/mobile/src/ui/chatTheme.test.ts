import { describe, it, expect } from 'bun:test';
import {
  chatColors,
  chatTheme,
  chatDarkTheme,
  authorPalette,
  authorPaletteLight,
  type ChatTheme,
} from './chatTheme';
import { blendOver, contrastRatio } from './contrast';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const COLOR_KEYS = [
  'bg',
  'surface',
  'surfaceRaised',
  'bubbleOwn',
  'textPrimary',
  'textSecondary',
  'placeholder',
  'border',
  'accent',
  'accentOn',
] as const;

const HEX = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

function expectComplete(t: ChatTheme): void {
  for (const k of COLOR_KEYS) expect(t[k]).toMatch(HEX);
  expect(t.glassFallback.fill).toMatch(HEX);
  expect(t.glassFallback.border).toMatch(HEX);
  expect(t.status.connected).toMatch(HEX);
  expect(t.status.connecting).toMatch(HEX);
  expect(t.status.offline).toMatch(HEX);
  for (const r of ['sm', 'md', 'lg', 'bubble', 'pill'] as const) {
    expect(typeof t.radius[r]).toBe('number');
  }
  expect(t.authors).toHaveLength(8);
}

describe('chatColors(scheme)', () => {
  it('returns the dark palette for "dark"', () => {
    expect(chatColors('dark')).toBe(chatDarkTheme);
  });

  it('returns the light palette for "light"', () => {
    expect(chatColors('light')).toBe(chatTheme);
  });

  it('falls back to light for null / undefined / "unspecified"', () => {
    expect(chatColors(null)).toBe(chatTheme);
    expect(chatColors(undefined)).toBe(chatTheme);
    expect(chatColors('unspecified')).toBe(chatTheme);
  });

  it('both palettes are complete', () => {
    expectComplete(chatTheme);
    expectComplete(chatDarkTheme);
  });

  it('dark and light palettes are distinct on the surface colors', () => {
    for (const k of ['bg', 'surface', 'surfaceRaised', 'bubbleOwn', 'textPrimary'] as const) {
      expect(chatDarkTheme[k].toLowerCase()).not.toBe(chatTheme[k].toLowerCase());
    }
  });

  it('dark canvas is a cool near-black (blue channel >= red, low luminance)', () => {
    const bg = chatDarkTheme.bg.slice(1);
    const r = parseInt(bg.slice(0, 2), 16);
    const b = parseInt(bg.slice(4, 6), 16);
    expect(b).toBeGreaterThanOrEqual(r);
    expect(r).toBeLessThan(0x30);
  });

  it('carries no Claude brand hex anywhere in the palettes', () => {
    const banned = ['#D97757', '#C6613F', '#C96442', '#FAF9F5', '#F0EEE6', '#F5F4EF', '#1F1E1C'];
    const dump = JSON.stringify([chatTheme, chatDarkTheme, authorPalette, authorPaletteLight]).toLowerCase();
    for (const hex of banned) expect(dump).not.toContain(hex.toLowerCase());
  });

  it('uses the Merge teal accents', () => {
    expect(chatDarkTheme.accent.toLowerCase()).toBe('#2bc2b0');
    expect(chatTheme.accent.toLowerCase()).toBe('#0e7c70');
  });

  it('palettes carry the matching author palette', () => {
    expect(chatDarkTheme.authors).toBe(authorPalette);
    expect(chatTheme.authors).toBe(authorPaletteLight);
  });
});

describe('author palettes', () => {
  const cases = [
    ['dark', authorPalette],
    ['light', authorPaletteLight],
  ] as const;

  for (const [name, palette] of cases) {
    it(`${name}: has exactly 8 entries`, () => {
      expect(palette).toHaveLength(8);
    });

    it(`${name}: has no duplicate bubble colors`, () => {
      const bubbles = palette.map((a) => a.bubble.toLowerCase());
      expect(new Set(bubbles).size).toBe(bubbles.length);
    });

    it(`${name}: every author text reaches WCAG AA (>= 4.5) on its bubble`, () => {
      palette.forEach((a, i) => {
        const ratio = contrastRatio(a.text, a.bubble);
        if (ratio < 4.5) throw new Error(`${name}[${i}] text ${a.text} on ${a.bubble} = ${ratio.toFixed(2)}`);
      });
    });

    it(`${name}: every author name reaches WCAG AA (>= 4.5) on the canvas`, () => {
      const bg = name === 'dark' ? chatDarkTheme.bg : chatTheme.bg;
      palette.forEach((a, i) => {
        const ratio = contrastRatio(a.name, bg);
        if (ratio < 4.5) throw new Error(`${name}[${i}] name ${a.name} on ${bg} = ${ratio.toFixed(2)}`);
      });
    });
  }
});

describe('chat theme contrast', () => {
  for (const [name, t] of [
    ['dark', chatDarkTheme],
    ['light', chatTheme],
  ] as const) {
    it(`${name}: textPrimary on bubbleOwn >= 4.5`, () => {
      expect(contrastRatio(t.textPrimary, t.bubbleOwn)).toBeGreaterThanOrEqual(4.5);
    });

    it(`${name}: textPrimary on bg >= 4.5`, () => {
      expect(contrastRatio(t.textPrimary, t.bg)).toBeGreaterThanOrEqual(4.5);
    });

    it(`${name}: accentOn (send arrow) on accent >= 3 (non-text UI)`, () => {
      expect(contrastRatio(t.accentOn, t.accent)).toBeGreaterThanOrEqual(3);
    });
  }
});


const BOTH = [
  ['dark', chatDarkTheme],
  ['light', chatTheme],
] as const;

describe('single colour source (T21)', () => {
  it('the legacy iOS-blue palette file is gone', () => {
    expect(existsSync(join(import.meta.dir, 'theme.ts'))).toBe(false);
  });

  it('no iOS-blue hex anywhere in app/ or src/', () => {
    const root = join(import.meta.dir, '..', '..');
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(name) && !name.endsWith('chatTheme.test.ts')) {
          const src = readFileSync(full, 'utf8').toLowerCase();
          if (src.includes('#0066ff') || src.includes('#007aff')) offenders.push(full);
        }
      }
    };
    walk(join(root, 'app'));
    walk(join(root, 'src'));
    expect(offenders).toEqual([]);
  });
});

describe('screens primary button + banner pill', () => {
  for (const [name, t] of BOTH) {
    it(`${name}: accentOn on accent >= 4.5 (login/register/rooms primary, 16-17pt semibold)`, () => {
      expect(contrastRatio(t.accentOn, t.accent)).toBeGreaterThanOrEqual(4.5);
    });

    it(`${name}: banner pill label stays >= 4.5 on the translucent accent glass (18%-50% over bg/surface)`, () => {
      for (const base of [t.bg, t.surface, t.surfaceRaised]) {
        for (const alpha of [0.18, 0.35, 0.5]) {
          const fill = blendOver(t.accent, base, alpha);
          const ratio = contrastRatio(t.textPrimary, fill);
          if (ratio < 4.5) throw new Error(`${name} label ${t.textPrimary} on ${fill} (${base}@${alpha}) = ${ratio.toFixed(2)}`);
        }
      }
    });

    it(`${name}: status dots read >= 3:1 on bg and surface`, () => {
      for (const k of ['connected', 'connecting', 'offline'] as const) {
        for (const base of [t.bg, t.surface]) {
          const ratio = contrastRatio(t.status[k], base);
          if (ratio < 3) throw new Error(`${name} status.${k} ${t.status[k]} on ${base} = ${ratio.toFixed(2)}`);
        }
      }
    });

    it(`${name}: error text (status.offline) >= 4.5 on bg; Log-out label stays >= 4.5 on its translucent red glass`, () => {
      expect(contrastRatio(t.status.offline, t.bg)).toBeGreaterThanOrEqual(4.5);
      for (const alpha of [0.18, 0.5]) {
        const fill = blendOver(t.status.offline, t.surface, alpha);
        expect(contrastRatio(t.textPrimary, fill)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

describe('author hues sit with the cool slate palette (T21)', () => {
  const chroma = (hex: string): number => {
    const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return (Math.max(...v) - Math.min(...v)) / 255;
  };
  for (const idx of [6, 7]) {
    it(`dark[${idx}] (violet/pink): name chroma <= 0.24, bubble chroma <= 0.10`, () => {
      expect(chroma(authorPalette[idx].name)).toBeLessThanOrEqual(0.24);
      expect(chroma(authorPalette[idx].bubble)).toBeLessThanOrEqual(0.1);
    });
    it(`light[${idx}] (violet/pink): name chroma <= 0.35, bubble chroma <= 0.08`, () => {
      expect(chroma(authorPaletteLight[idx].name)).toBeLessThanOrEqual(0.35);
      expect(chroma(authorPaletteLight[idx].bubble)).toBeLessThanOrEqual(0.08);
    });
  }
});
