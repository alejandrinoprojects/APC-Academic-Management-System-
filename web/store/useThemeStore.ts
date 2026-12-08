import { create } from 'zustand';
import { useToastStore } from './useToastStore';

type ThemeMode = 'light' | 'dark';

interface ThemeState {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode, notify?: boolean) => void;
  toggleTheme: () => void;
}

const STORAGE_KEY = 'apc_theme';

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage errors
  }
  return 'light';
}

function applyThemeClass(theme: ThemeMode, save: boolean) {
  if (typeof document === 'undefined') return;
  const isDark = theme === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
  if (document.body) {
    document.body.classList.toggle('dark', isDark);
  }
  if (save) {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }
  window.dispatchEvent(new CustomEvent('apcThemeChanged', { detail: { theme } }));
}

const initial = getInitialTheme();
applyThemeClass(initial, false);

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: initial,
  setTheme: (theme, notify = false) => {
    applyThemeClass(theme, true);
    set({ theme });
    if (notify) {
      useToastStore.getState().pushToast(`Theme switched to ${theme.toUpperCase()} MODE`, 'info');
    }
  },
  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next, true);
  },
}));
