export type ThemeId = 'obsidian-cyan' | 'slate-gold' | 'nordic-emerald';

export const THEME_STORAGE_KEY = 'mehfooz_theme_v1';
export const DEFAULT_THEME_ID: ThemeId = 'obsidian-cyan';

export interface ThemeOption {
  id: ThemeId;
  name: string;
  description: string;
  swatch: {
    canvas: string;
    surface: string;
    accent: string;
  };
}

export const THEME_OPTIONS: readonly ThemeOption[] = [
  {
    id: 'obsidian-cyan',
    name: 'Obsidian Cyan',
    description: 'Calm obsidian slate with electric cyan command accents.',
    swatch: {
      canvas: '#090C12',
      surface: '#111622',
      accent: '#22D3EE',
    },
  },
  {
    id: 'slate-gold',
    name: 'Slate Gold',
    description: 'Cool midnight slate paired with warm brass-gold accents.',
    swatch: {
      canvas: '#0B0F17',
      surface: '#131A26',
      accent: '#EAB308',
    },
  },
  {
    id: 'nordic-emerald',
    name: 'Nordic Emerald',
    description: 'Deep marine charcoal accented with crisp emerald signals.',
    swatch: {
      canvas: '#080D11',
      surface: '#0F1820',
      accent: '#34D399',
    },
  },
] as const;

export function parseThemeId(raw: unknown): ThemeId {
  if (typeof raw === 'string') {
    const match = THEME_OPTIONS.find((opt) => opt.id === raw);
    if (match) return match.id;
  }
  return DEFAULT_THEME_ID;
}

export function getThemeOption(id: ThemeId): ThemeOption {
  return THEME_OPTIONS.find((opt) => opt.id === id) ?? THEME_OPTIONS[0];
}

export function loadThemeId(): ThemeId {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_THEME_ID;
    }
    return parseThemeId(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME_ID;
  }
}

export function saveThemeId(id: ThemeId): ThemeId {
  const safeId = parseThemeId(id);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(THEME_STORAGE_KEY, safeId);
    }
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
  return safeId;
}

export function applyTheme(id: ThemeId): ThemeId {
  const safeId = parseThemeId(id);
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.theme = safeId;
  }
  return safeId;
}

export function initTheme(): ThemeId {
  return applyTheme(loadThemeId());
}
