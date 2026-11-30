import { useState, useEffect, useCallback } from 'react';

const THEME_KEY = 'mochi_theme';

export function useTheme(initialTheme = 'sakura') {
  const [theme, setThemeState] = useState(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved === 'crimson' || saved === 'sakura' ? saved : initialTheme;
    } catch {
      return initialTheme;
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {}
  }, [theme]);

  const setTheme = useCallback((next) => {
    if (next === 'sakura' || next === 'crimson') {
      setThemeState(next);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'sakura' ? 'crimson' : 'sakura'));
  }, []);

  return { theme, setTheme, toggleTheme };
}
